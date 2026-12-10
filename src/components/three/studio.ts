import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FX, FXN } from '../../config/palette';

/**
 * Shared "photo studio" kit for the 3D scenes (/showcase and /posture only):
 * a theme-following gradient backdrop, a procedural linen weave, a soft contact shadow,
 * PBR-ish materials and an image-based environment so gold really reads as metal.
 * Every colour comes from the fixed --fx-* palette (src/config/palette.ts).
 */

export const isDarkTheme = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isCoarsePointer = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

/** A studio sweep: soft pool of light behind the subject, falling off to the edges. Light theme is ivory paper, dark theme is navy velvet. */
export function backdropTexture(dark: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  const top = dark ? FX['navy'] : FX['sand'];
  const mid = dark ? FX['navy-2'] : FX['cream'];
  const low = dark ? FX['navy'] : FX['ivory'];
  const v = g.createLinearGradient(0, 0, 0, 512);
  v.addColorStop(0, top);
  v.addColorStop(0.55, mix(top, mid, 0.55));
  v.addColorStop(1, low);
  g.fillStyle = v;
  g.fillRect(0, 0, 512, 512);
  const r = g.createRadialGradient(256, 300, 10, 256, 300, 340);
  r.addColorStop(0, dark ? 'rgba(246,231,193,0.20)' : 'rgba(255,253,248,0.85)');
  r.addColorStop(0.5, dark ? 'rgba(226,192,122,0.05)' : 'rgba(246,231,193,0.35)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 512, 512);
  // Vignette: the corners settle so the eye stays on the table.
  const vg = g.createRadialGradient(256, 270, 160, 256, 270, 420);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, dark ? 'rgba(4,8,18,0.55)' : 'rgba(110,81,38,0.20)');
  g.fillStyle = vg;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Colour of the floor/fog at the horizon: close to the backdrop's lower third. */
export function horizonColor(dark: boolean): number {
  return new THREE.Color(dark ? mix(FX['navy'], FX['navy-2'], 0.35) : mix(FX['cream'], FX['ivory'], 0.55)).getHex();
}

/** Seeded noise so the weave looks the same on every load. */
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Linen: warp and weft threads with slubs. Returns the colour map and a matching greyscale bump. */
export function linenTextures(base: string = FX['ivory'], size = 512): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const mk = (colour: boolean) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = colour ? base : '#808080';
    g.fillRect(0, 0, size, size);
    const r = rand(colour ? 11 : 11);
    const step = 3;
    for (let y = 0; y < size; y += step) {
      const a = 0.05 + r() * 0.09;
      g.fillStyle = colour ? `rgba(110,81,38,${a})` : `rgba(0,0,0,${a * 2})`;
      g.fillRect(0, y, size, 1);
      if (r() < 0.12) {
        g.fillStyle = colour ? `rgba(255,253,248,${0.25 + r() * 0.25})` : 'rgba(255,255,255,0.35)';
        g.fillRect(r() * size * 0.5, y, 30 + r() * 140, 1);
      }
    }
    for (let x = 0; x < size; x += step) {
      const a = 0.04 + r() * 0.08;
      g.fillStyle = colour ? `rgba(110,81,38,${a})` : `rgba(0,0,0,${a * 2})`;
      g.fillRect(x, 0, 1, size);
      if (r() < 0.1) {
        g.fillStyle = colour ? `rgba(255,253,248,${0.2 + r() * 0.25})` : 'rgba(255,255,255,0.3)';
        g.fillRect(x, r() * size * 0.5, 1, 30 + r() * 140);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(true), bump: mk(false) };
}

/** Warm wood grain for stages and podiums. */
export function woodTextures(size = 512): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const mk = (colour: boolean) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = colour ? FX['wood'] : '#909090';
    g.fillRect(0, 0, size, size);
    const r = rand(7);
    for (let i = 0; i < 260; i++) {
      const y = r() * size;
      const a = 0.05 + r() * 0.2;
      g.strokeStyle = colour ? (r() < 0.5 ? `rgba(40,20,8,${a})` : `rgba(226,192,122,${a * 0.6})`) : (r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.5})`);
      g.lineWidth = 0.6 + r() * 1.6;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= size; x += 64) g.lineTo(x, y + Math.sin(x * 0.02 + i) * (2 + r() * 3));
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(true), bump: mk(false) };
}

/** A soft radial blob used for contact shadows and glows. */
export function blobTexture(rgb = '0,0,0', peak = 0.55): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, `rgba(${rgb},${peak})`);
  r.addColorStop(0.55, `rgba(${rgb},${peak * 0.35})`);
  r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A contact-shadow blob lying on the surface at height y. */
export function contactShadow(tex: THREE.Texture, x: number, z: number, radius: number, y = 0.0012, squash = 1): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2 * squash),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.renderOrder = 1;
  return m;
}

/** A radial floor: the pool of light the subject stands in, fading to nothing so there is no horizon line. */
export function floorPool(radius: number, y: number, dark: boolean): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const col = dark ? '34,52,95' : '233,223,202';
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, `rgba(${col},${dark ? 0.85 : 0.95})`);
  r.addColorStop(0.6, `rgba(${col},${dark ? 0.4 : 0.55})`);
  r.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.userData.pool = true;
  return m;
}

export function shadowCatcher(size: number, y: number, opacity: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity, color: 0x1a1008 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

/** Image-based light so metals and clear coats have something to reflect. */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pm = new THREE.PMREMGenerator(renderer);
  const env = new RoomEnvironment();
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  env.dispose();
  return tex;
}

// ----------------------------------------------------------------- materials
export const goldMetal = (rough = 0.26) => new THREE.MeshStandardMaterial({ color: FXN['gold'], metalness: 1, roughness: rough, envMapIntensity: 1.25 });
export const deepGoldMetal = (rough = 0.32) => new THREE.MeshStandardMaterial({ color: FXN['gold-deep'], metalness: 1, roughness: rough, envMapIntensity: 1.3 });
export const silverMetal = (rough = 0.22) => new THREE.MeshStandardMaterial({ color: FXN['sand'], metalness: 1, roughness: rough, envMapIntensity: 1.1 });
export const porcelain = (rough = 0.18) => new THREE.MeshPhysicalMaterial({ color: FXN['ivory'], roughness: rough, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.8 });
export const cloth = (c: number, rough = 0.92) => new THREE.MeshPhysicalMaterial({ color: c, roughness: rough, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(FXN['cream']) });

/** Clear glass: physical material with strong reflections; cheaper than real transmission and fine on phones. */
export function glassMaterial(tint: number = FXN['ivory'], opacity = 0.22): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: tint, roughness: 0.02, metalness: 0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
    ior: 1.5, specularIntensity: 1, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0.02,
  });
}

export function liquidMaterial(c: number, opacity: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, transparent: true, opacity, depthWrite: false, envMapIntensity: 1.4, clearcoat: 1 });
}

export function latheMesh(points: Array<[number, number]>, mat: THREE.Material, seg = 56): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Make sure the display face is loaded before drawing Arabic into a canvas; redraw once it is. */
export function whenFontsReady(redraw: () => void) {
  const f = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!f) return;
  void Promise.all([f.load("700 80px Amiri", 'اسم'), f.load("700 60px 'IBM Plex Sans Arabic'", 'اسم')]).then(() => redraw()).catch(() => undefined);
}
