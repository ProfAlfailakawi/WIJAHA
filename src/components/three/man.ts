import * as THREE from 'three';
import dataUrl from './man-assets/man.dat?url';
import hairUrl from './man-assets/hair.webp?url';
import skinUrl from './man-assets/skin.webp?url';
import suitUrl from './man-assets/suit.webp?url';
import { FXN } from '../../config/palette';

/**
 * The man of /posture: a realistic adult in a navy suit, neutral enough for any country.
 * One gzip file holds the skinned meshes, the skeleton and, for every pose, the bones, the folds of the cloth and
 * the soft shade each point receives. Where it comes from and how it is rebuilt: docs/VISUALS.md, «The man of /posture».
 */

type Seven = [number, number, number, number, number, number, number];
interface PartHead {
  name: string; n: number; n0: number; ni: number; lo: [number, number, number]; sc: number;
  pos: number; uv: number; bi: number; bw: number; dup: number; ix: number; ao: number; fold?: number; fs?: number;
}
interface Head {
  order: string[];
  bones: { n: string; p: number; r: Seven }[];
  poses: Record<string, Seven[]>;
  parts: PartHead[];
}

interface Part {
  head: PartHead;
  mesh: THREE.SkinnedMesh;
  rest: Float32Array;
  /** For every point, the first point at its place (seam copies point back). */
  first: Uint16Array;
  /** Per pose: how far the cloth moves off the plain skinned shape, its normals and its shade. */
  folds: Float32Array[] | null;
  normals: (Float32Array | undefined)[];
  shade: Uint8Array[];
}

const SHOES_OFF = new Set(['majlisGood', 'majlisAvoid']);

async function gunzip(res: Response): Promise<ArrayBuffer> {
  if (!res.ok || !res.body) throw new Error(`figure ${res.status}`);
  const raw = await res.arrayBuffer();
  const b = new Uint8Array(raw, 0, 2);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return raw; // a server that already unpacked it
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Streams are stored component by component as running differences; 16-bit ones as low bytes then high bytes. */
function stream(bytes: Uint8Array, at: number, count: number, comps: number, wide: boolean): Uint16Array | Uint8Array {
  const total = count * comps;
  const out = wide ? new Uint16Array(total) : new Uint8Array(total);
  let acc = 0;
  for (let i = 0; i < total; i++) {
    acc += bytes[at + i] + (wide ? bytes[at + total + i] << 8 : 0);
    out[(i % count) * comps + Math.floor(i / count)] = acc;
  }
  return out;
}

/** A small repeating relief, drawn from a height function. */
function relief(n: number, repeat: number, depth: number, h: (x: number, y: number) => number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const d = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    d.data[i] = 128 + (h(x, y) - h((x + 1) % n, y)) * depth;
    d.data[i + 1] = 128 + (h(x, y) - h(x, (y + 1) % n)) * depth;
    d.data[i + 2] = 235;
    d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** A fine twill so the wool catches light like cloth, not plastic. */
const twill = () => relief(64, 70, 90, (x, y) => Math.sin((((x + y) % 8) / 8) * Math.PI) * 0.75 + Math.sin((((x - y + 64) % 4) / 4) * Math.PI) * 0.25);

/** Skin is never perfectly smooth: soft, uneven grain that breaks up the shine. */
function pores() {
  const n = 128;
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let a = Float32Array.from({ length: n * n }, r);
  const blur = () => a.map((_, i) => {
    const x = i % n;
    const y = (i - x) / n;
    let v = 0;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) v += a[((y + k + n) % n) * n + ((x + j + n) % n)];
    return v / 9;
  });
  a = blur();
  return relief(n, 9, 420, (x, y) => a[y * n + x]);
}

/** Adds the baked soft shade: fully on ambient light, partly on direct light. */
function shaded<T extends THREE.MeshStandardMaterial>(m: T, direct: number, extra?: { vertex?: string; fragment?: string; uniforms?: Record<string, THREE.IUniform> }): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, extra?.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;\nvRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vShade;\nvarying vec3 vRest;\n${extra?.uniforms ? Object.keys(extra.uniforms).map((k) => `uniform ${extra.uniforms![k].value instanceof THREE.Color ? 'vec3' : 'float'} ${k};`).join('\n') : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra?.fragment ?? ''}`)
      .replace('#include <aomap_fragment>', `
        float soft = vShade;
        reflectedLight.indirectDiffuse *= soft;
        reflectedLight.indirectSpecular *= soft * soft;
        reflectedLight.directDiffuse *= mix(1.0, soft, ${direct.toFixed(2)});
        reflectedLight.directSpecular *= mix(1.0, soft, ${direct.toFixed(2)});`);
  };
  m.customProgramCacheKey = () => `shade${direct}${extra?.fragment ?? ''}`;
  return m;
}

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export class Man {
  readonly root = new THREE.Group();
  private bones: THREE.Bone[] = [];
  private inverses: THREE.Matrix4[] = [];
  private parts: Part[] = [];
  private ends: THREE.SkinnedMesh | null = null;
  private byName: Record<string, number> = {};
  /** Height of the lower ankle in every pose: what keeps the feet on the floor while he moves. */
  private ankles: number[] = [];
  private from = 0;
  private to = 0;
  private soleGlow: THREE.IUniform<number> = { value: 0 };
  private soleTo = 0;
  private nextBlink = 1600;
  private look = { x: 0, y: 0, tx: 0, ty: 0, at: 0 };

  private constructor(private head: Head) {}

  static async load(anisotropy = 4): Promise<Man> {
    const loader = new THREE.TextureLoader();
    const tex = async (url: string) => {
      const t = await loader.loadAsync(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = anisotropy;
      return t;
    };
    const [buf, skin, suit, hair] = await Promise.all([fetch(dataUrl).then(gunzip), tex(skinUrl), tex(suitUrl), tex(hairUrl)]);
    const len = new DataView(buf).getUint32(0, true);
    const man = new Man(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Head);
    man.build(new Uint8Array(buf, 4 + len), { skin, suit, hair });
    return man;
  }

  private build(bytes: Uint8Array, t: { skin: THREE.Texture; suit: THREE.Texture; hair: THREE.Texture }) {
    const { head } = this;
    head.bones.forEach((b, i) => {
      const bone = new THREE.Bone();
      bone.name = b.n;
      this.byName[b.n] = i;
      this.bones.push(bone);
      this.place(bone, b.r);
      if (b.p < 0) this.root.add(bone);
      else this.bones[b.p].add(bone);
    });
    this.root.updateMatrixWorld(true);
    this.inverses = this.bones.map((b) => b.matrixWorld.clone().invert());
    const skeleton = new THREE.Skeleton(this.bones, this.inverses);

    const weave = twill();
    const cream = new THREE.Color(FXN['cream']);
    const mats: Record<string, THREE.Material> = {
      skin: shaded(new THREE.MeshPhysicalMaterial({ map: t.skin, normalMap: pores(), normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.53, specularIntensity: 0.6, sheen: 0.18, sheenRoughness: 0.4, sheenColor: new THREE.Color(FXN['red']).lerp(cream, 0.35) }), 0.35),
      eyes: shaded(new THREE.MeshPhysicalMaterial({ map: t.skin, roughness: 0.85, specularIntensity: 0.15, clearcoat: 0.4, clearcoatRoughness: 0.12, envMapIntensity: 0.15 }), 0.55),
      // Hair in two passes: the solid body of it first, then the fine ends blended over the skin.
      hair: shaded(new THREE.MeshStandardMaterial({ map: t.hair, roughness: 0.6, alphaTest: 0.72, side: THREE.DoubleSide }), 0.2),
      ends: shaded(new THREE.MeshStandardMaterial({ map: t.hair, roughness: 0.6, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide }), 0.2),
      suit: shaded(new THREE.MeshPhysicalMaterial({ map: t.suit, normalMap: weave, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.82, specularIntensity: 0.5, sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(FXN['navy-2']), side: THREE.DoubleSide }), 0.5),
      shoes: shaded(new THREE.MeshPhysicalMaterial({ map: t.suit, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.28 }), 0.4),
      // Socks for the majlis; the soles turn red when they are what must not be shown.
      socks: shaded(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(FXN['slate']).multiplyScalar(0.2), normalMap: weave, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.92 }), 0.4, {
        uniforms: { soleGlow: this.soleGlow, soleColor: { value: new THREE.Color(FXN['red']) } },
        fragment: 'diffuseColor.rgb = mix(diffuseColor.rgb, soleColor, soleGlow * (1.0 - smoothstep(0.012, 0.030, vRest.y)));',
      }),
    };

    for (const h of head.parts) {
      const { n, n0 } = h;
      const q = stream(bytes, h.pos, n0, 3, true);
      const uvq = stream(bytes, h.uv, n, 2, true);
      const bi = stream(bytes, h.bi, n0, 4, false);
      const bw = stream(bytes, h.bw, n0, 4, false);
      const dup = stream(bytes, h.dup, n - n0, 1, true);
      const ix = stream(bytes, h.ix, h.ni / 3, 3, true) as Uint16Array;
      const first = Uint16Array.from({ length: n }, (_, i) => (i < n0 ? i : dup[i - n0]));
      const rest = new Float32Array(n * 3);
      const uv = new Float32Array(n * 2);
      const si = new Uint8Array(n * 4);
      const sw = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        const s = first[i];
        // Blender's axes (z up, facing −y) to three's (y up, facing +z).
        rest[i * 3] = q[s * 3] * h.sc + h.lo[0];
        rest[i * 3 + 1] = q[s * 3 + 2] * h.sc + h.lo[2];
        rest[i * 3 + 2] = -(q[s * 3 + 1] * h.sc + h.lo[1]);
        uv[i * 2] = uvq[i * 2] / 8191;
        uv[i * 2 + 1] = uvq[i * 2 + 1] / 8191;
        for (let k = 0; k < 4; k++) {
          si[i * 4 + k] = bi[s * 4 + k];
          sw[i * 4 + k] = bw[s * 4 + k];
        }
      }
      const folds = h.fold === undefined ? null : head.order.map((_, k) => {
        const f = stream(bytes, h.fold! + k * n0 * 6, n0, 3, true);
        const out = new Float32Array(n * 3);
        const v = (x: number) => ((x << 16) >> 16) * h.fs!;
        for (let i = 0; i < n; i++) {
          const s = first[i] * 3;
          out[i * 3] = v(f[s]);
          out[i * 3 + 1] = v(f[s + 2]);
          out[i * 3 + 2] = -v(f[s + 1]);
        }
        return out;
      });
      const shade = head.order.map((_, k) => {
        const a = stream(bytes, h.ao + k * n0, n0, 1, false);
        const out = new Uint8Array(n);
        for (let i = 0; i < n; i++) out[i] = Math.min(255, a[first[i]] * 4);
        return out;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
      g.setAttribute('shade', new THREE.BufferAttribute(shade[0].slice(), 1, true).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(new THREE.BufferAttribute(ix, 1));
      const mesh = new THREE.SkinnedMesh(g, mats[h.name]);
      mesh.name = h.name;
      mesh.frustumCulled = false;
      mesh.castShadow = h.name !== 'eyes';
      mesh.receiveShadow = h.name !== 'eyes';
      mesh.bind(skeleton, new THREE.Matrix4());
      this.root.add(mesh);
      if (h.name === 'hair') {
        const ends = new THREE.SkinnedMesh(g, mats.ends);
        ends.frustumCulled = false;
        ends.renderOrder = 2;
        ends.bind(skeleton, new THREE.Matrix4());
        this.ends = ends;
        this.root.add(ends);
      }
      this.parts.push({ head: h, mesh, rest, first, folds, normals: [], shade });
    }
    this.ankles = head.order.map((id) => {
      this.bones.forEach((b, i) => this.place(b, head.poses[id][i]));
      return this.ankle();
    });
    this.blend('stand', 'stand', 1);
  }

  private place(b: THREE.Bone, r: Seven) {
    b.position.set(r[0], r[1], r[2]);
    b.quaternion.set(r[3], r[4], r[5], r[6]);
  }

  private ankle() {
    this.root.updateMatrixWorld(true);
    return Math.min(...['foot.L', 'foot.R'].map((n) => this.bones[this.byName[n]].matrixWorld.elements[13]));
  }

  /** Normals of one pose, worked out on its real posed shape and carried back to the resting one. */
  private normalsOf(part: Part, k: number): Float32Array {
    const have = part.normals[k];
    if (have) return have;
    const saved = this.bones.map((b) => [b.position.clone(), b.quaternion.clone()] as const);
    this.bones.forEach((b, i) => this.place(b, this.head.poses[this.head.order[k]][i]));
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    this.root.updateMatrixWorld(true);
    const mats = this.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld).multiply(this.inverses[i]).elements);
    this.bones.forEach((b, i) => {
      b.position.copy(saved[i][0]);
      b.quaternion.copy(saved[i][1]);
    });
    this.root.updateMatrixWorld(true);

    const { n, n0 } = part.head;
    const g = part.mesh.geometry;
    const si = g.getAttribute('skinIndex').array;
    const sw = g.getAttribute('skinWeight').array;
    const ix = g.index!.array;
    const fold = part.folds?.[k];
    const x = new Float32Array(n * 3);
    const m = new Float32Array(n0 * 9);
    const { first } = part;
    for (let i = 0; i < n0; i++) {
      const p = [0, 1, 2].map((c) => part.rest[i * 3 + c] + (fold ? fold[i * 3 + c] : 0));
      for (let w = 0; w < 4; w++) {
        const a = sw[i * 4 + w] / 255;
        if (!a) continue;
        const e = mats[si[i * 4 + w]];
        for (let c = 0; c < 3; c++) {
          x[i * 3 + c] += a * (e[c] * p[0] + e[4 + c] * p[1] + e[8 + c] * p[2] + e[12 + c]);
          for (let r = 0; r < 3; r++) m[i * 9 + r * 3 + c] += a * e[r * 4 + c]; // column r, row c
        }
      }
    }
    const nn = new Float32Array(n * 3);
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [first[ix[i]] * 3, first[ix[i + 1]] * 3, first[ix[i + 2]] * 3];
      const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
      const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      for (const p of [a, b, c]) {
        nn[p] += fx;
        nn[p + 1] += fy;
        nn[p + 2] += fz;
      }
    }
    const m3 = new THREE.Matrix3();
    const v = new THREE.Vector3();
    for (let i = 0; i < n0; i++) {
      m3.fromArray(m, i * 9).invert();
      v.fromArray(nn, i * 3).normalize().applyMatrix3(m3).normalize().toArray(nn, i * 3);
    }
    for (let i = n0; i < n; i++) nn.copyWithin(i * 3, first[i] * 3, first[i] * 3 + 3);
    part.normals[k] = nn;
    return nn;
  }

  has(id: string) {
    return id in this.head.poses;
  }

  /** Stand between two poses; `t` runs 0…1. */
  blend(a: string, b: string, t: number) {
    const e = ease(Math.min(1, Math.max(0, t)));
    const pa = this.head.poses[a];
    const pb = this.head.poses[b];
    this.from = this.head.order.indexOf(a);
    this.to = this.head.order.indexOf(b);
    const q = new THREE.Quaternion();
    this.bones.forEach((bone, i) => {
      const [x, y] = [pa[i], pb[i]];
      bone.position.set(x[0] + (y[0] - x[0]) * e, x[1] + (y[1] - x[1]) * e, x[2] + (y[2] - x[2]) * e);
      bone.quaternion.set(x[3], x[4], x[5], x[6]).slerp(q.set(y[3], y[4], y[5], y[6]), e);
    });
    if (e > 0 && e < 1) this.bones[0].position.y += this.ankles[this.from] + (this.ankles[this.to] - this.ankles[this.from]) * e - this.ankle();
    for (const p of this.parts) {
      const g = p.mesh.geometry;
      const na = this.normalsOf(p, this.from);
      const nb = this.normalsOf(p, this.to);
      const normal = g.getAttribute('normal') as THREE.BufferAttribute;
      const shade = g.getAttribute('shade') as THREE.BufferAttribute;
      for (let i = 0; i < na.length; i++) normal.array[i] = na[i] + (nb[i] - na[i]) * e;
      const [sa, sb] = [p.shade[this.from], p.shade[this.to]];
      for (let i = 0; i < sa.length; i++) shade.array[i] = sa[i] + (sb[i] - sa[i]) * e;
      normal.needsUpdate = shade.needsUpdate = true;
      if (p.folds) {
        const pos = g.getAttribute('position') as THREE.BufferAttribute;
        const [fa, fb] = [p.folds[this.from], p.folds[this.to]];
        for (let i = 0; i < fa.length; i++) pos.array[i] = p.rest[i] + fa[i] + (fb[i] - fa[i]) * e;
        pos.needsUpdate = true;
      }
    }
    const off = SHOES_OFF.has(e < 0.5 ? a : b);
    for (const p of this.parts) {
      if (p.head.name === 'shoes') p.mesh.visible = !off;
      if (p.head.name === 'socks') p.mesh.visible = off;
    }
  }

  /** The soles are tinted only in the pose that teaches not to show them. */
  setSoleEmphasis(on: boolean, instant: boolean) {
    this.soleTo = on ? 1 : 0;
    if (instant) this.soleGlow.value = this.soleTo;
  }

  private pose(name: string): THREE.Quaternion {
    const r = this.head.poses[this.head.order[this.to]][this.byName[name]];
    return new THREE.Quaternion(r[3], r[4], r[5], r[6]);
  }

  /** Small signs of life on a still pose: breath, a blink, eyes that wander a little. Never called with reduced motion. */
  live(now: number, dt: number, moving: boolean) {
    this.soleGlow.value += (this.soleTo - this.soleGlow.value) * Math.min(1, dt / 220);
    const turn = (name: string, x: number, y = 0, z = 0) => {
      const b = this.bones[this.byName[name]];
      if (!b) return;
      if (!moving) b.quaternion.copy(this.pose(name));
      b.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
    };
    const breath = Math.sin(now / 1050);
    if (!moving) {
      turn('spine02', breath * 0.006);
      turn('neck02', -breath * 0.005 + Math.sin(now / 2900) * 0.008, Math.sin(now / 3700) * 0.014);
    }
    if (now > this.look.at) {
      this.look.tx = (Math.random() - 0.5) * 0.05;
      this.look.ty = (Math.random() - 0.5) * 0.1;
      this.look.at = now + 900 + Math.random() * 2400;
    }
    this.look.x += (this.look.tx - this.look.x) * Math.min(1, dt / 60);
    this.look.y += (this.look.ty - this.look.y) * Math.min(1, dt / 60);
    if (now > this.nextBlink + 190) this.nextBlink = now + 2300 + Math.random() * 3200;
    const k = Math.min(1, Math.max(0, (now - this.nextBlink) / 190));
    const lid = -Math.sin(k * Math.PI) * 0.4;
    for (const s of ['L', 'R']) {
      if (!moving) turn(`eye.${s}`, this.look.x, 0, this.look.y);
      turn(`orbicularis03.${s}`, lid);
    }
  }

  dispose() {
    for (const p of this.parts) {
      p.mesh.geometry.dispose();
      const m = p.mesh.material as THREE.MeshPhysicalMaterial;
      m.map?.dispose();
      m.normalMap?.dispose();
      m.dispose();
    }
    (this.ends?.material as THREE.Material | undefined)?.dispose();
    this.parts[0]?.mesh.skeleton.dispose();
  }
}
