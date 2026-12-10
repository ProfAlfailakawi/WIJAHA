import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { FX, FXN } from '../../config/palette';
import {
  backdropTexture, blobTexture, cloth, contactShadow, deepGoldMetal, floorPool, glassMaterial, goldMetal, horizonColor, isCoarsePointer,
  isDarkTheme, latheMesh, linenTextures, liquidMaterial, porcelain, prefersReducedMotion, shadowCatcher, silverMetal, studioEnvironment,
  whenFontsReady, woodTextures,
} from './studio';

export type ShowcaseKind = 'table' | 'podium';
export interface ShowcaseOptions {
  /** Arabic first: the name card and the banner are drawn in Arabic, or in English when false. */
  ar?: boolean;
}

const FONT = "'Amiri', 'IBM Plex Sans Arabic', 'Noto Naskh Arabic', serif";

/**
 * A place card / banner drawn at twice the size it is shown, so the lettering stays crisp when the camera comes close.
 * `redraw` is called again once the Arabic display face has loaded.
 */
function cardTexture(text: string, opts: { w?: number; h?: number; ink?: string; ground?: string; accent?: string; size?: number } = {}): THREE.CanvasTexture {
  const w = opts.w ?? 1024;
  const h = opts.h ?? 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const draw = () => {
    const g = c.getContext('2d')!;
    const ground = g.createLinearGradient(0, 0, 0, h);
    ground.addColorStop(0, opts.ground ?? FX['ivory']);
    ground.addColorStop(1, FX['cream']);
    g.fillStyle = ground;
    g.fillRect(0, 0, w, h);
    const accent = opts.accent ?? FX['gold-deep'];
    g.strokeStyle = accent;
    g.lineWidth = 8;
    g.strokeRect(22, 22, w - 44, h - 44);
    g.lineWidth = 2.5;
    g.strokeRect(40, 40, w - 80, h - 80);
    // A small eight-point star at each corner and a diamond rule under the lettering.
    const star = (cx: number, cy: number, r: number) => {
      g.save();
      g.translate(cx, cy);
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const rr = i % 2 ? r * 0.55 : r;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      g.fillStyle = accent;
      g.fill();
      g.restore();
    };
    [[56, 56], [w - 56, 56], [56, h - 56], [w - 56, h - 56]].forEach(([x, y]) => star(x, y, 18));
    g.fillStyle = opts.ink ?? FX['navy'];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.direction = /[؀-ۿ]/.test(text) ? 'rtl' : 'ltr';
    let size = opts.size ?? Math.round(h * 0.36);
    g.font = `700 ${size}px ${FONT}`;
    const maxW = w - 190;
    const mw = g.measureText(text).width;
    if (mw > maxW) {
      size = Math.floor((size * maxW) / mw);
      g.font = `700 ${size}px ${FONT}`;
    }
    g.fillText(text, w / 2, h * 0.47);
    g.fillStyle = accent;
    const ry = h * 0.47 + size * 0.62;
    g.fillRect(w / 2 - 120, ry, 240, 3);
    g.save();
    g.translate(w / 2, ry + 1.5);
    g.rotate(Math.PI / 4);
    g.fillRect(-8, -8, 16, 16);
    g.restore();
    t.needsUpdate = true;
  };
  draw();
  whenFontsReady(draw);
  return t;
}

/** Abstract tricolour flag, deliberately not any real state's flag. */
function flagTexture(a: string, b: string, c2: string, vertical: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 170;
  const g = c.getContext('2d')!;
  [a, b, c2].forEach((col, i) => {
    g.fillStyle = col;
    if (vertical) g.fillRect((256 / 3) * i, 0, 256 / 3 + 1, 170);
    else g.fillRect(0, (170 / 3) * i, 256, 170 / 3 + 1);
  });
  // Faint woven grain so the cloth does not look like plastic.
  for (let y = 0; y < 170; y += 2) {
    g.fillStyle = `rgba(0,0,0,${0.03 + (y % 4) * 0.01})`;
    g.fillRect(0, y, 256, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function flame(): THREE.Sprite {
  const t = blobTexture('255,226,160', 1);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: FXN['cream'], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  s.scale.set(0.09, 0.13, 1);
  return s;
}

export class ShowcaseScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
  readonly controls: OrbitControls;
  private flags: Array<{ geo: THREE.PlaneGeometry; base: Float32Array; phase: number; dir: 1 | -1 }> = [];
  private raf = 0;
  private running = false;
  private disposed = false;
  private dirty = true;
  private reduce: boolean;
  private env: THREE.Texture;
  private bg: THREE.Texture | null = null;
  private pools: THREE.Mesh[] = [];
  private lights: { key: THREE.DirectionalLight; fill: THREE.HemisphereLight; rim: THREE.DirectionalLight } | null = null;
  private dark = false;
  private fogRef: THREE.Fog;

  constructor(private host: HTMLElement, private kind: ShowcaseKind, private opts: ShowcaseOptions = {}) {
    this.reduce = prefersReducedMotion();
    this.dark = isDarkTheme();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const coarse = isCoarsePointer();
    this.renderer.setPixelRatio(Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = this.renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    el.setAttribute('data-testid', 'showcase-canvas');
    host.appendChild(el);
    el.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onLost?.();
    });

    this.env = studioEnvironment(this.renderer);
    this.scene.environment = this.env;
    this.fogRef = new THREE.Fog(horizonColor(this.dark), 9, 26);
    this.scene.fog = this.fogRef;

    this.controls = new OrbitControls(this.camera, el);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.autoRotate = !this.reduce;
    this.controls.autoRotateSpeed = 0.45;
    this.controls.addEventListener('start', () => (this.controls.autoRotate = false));
    this.controls.addEventListener('change', () => (this.dirty = true));

    if (kind === 'table') this.buildTable();
    else this.buildPodium();
    this.setTheme(this.dark);
    this.resize();
  }

  /** Set by the viewer: the GL context was lost (tab discarded, GPU reset). */
  onLost?: () => void;

  /** Follow the app theme: backdrop gradient, fog, pools of light and the light mix. */
  setTheme(dark: boolean) {
    this.dark = dark;
    this.bg?.dispose();
    this.bg = backdropTexture(dark);
    this.scene.background = this.bg;
    this.fogRef.color.setHex(horizonColor(dark));
    const pod = this.kind === 'podium';
    this.scene.environmentIntensity = (dark ? 0.42 : 0.62) * (pod ? 0.6 : 1);
    this.renderer.toneMappingExposure = (dark ? 0.95 : 1.02) * (pod ? 0.85 : 1);
    if (this.lights) {
      this.lights.key.intensity = (dark ? 2.1 : 2.9) * (pod ? 0.6 : 1);
      this.lights.fill.intensity = (dark ? 0.32 : 0.62) * (pod ? 0.7 : 1);
      this.lights.rim.intensity = dark ? 1.5 : 0.9;
      this.lights.fill.color.setHex(dark ? FXN['slate'] : FXN['cream']);
      this.lights.fill.groundColor.setHex(dark ? FXN['navy-2'] : FXN['taupe']);
    }
    for (const p of this.pools) {
      const fresh = floorPool(1, 0, dark);
      (p.material as THREE.MeshBasicMaterial).map?.dispose();
      (p.material as THREE.MeshBasicMaterial).map = (fresh.material as THREE.MeshBasicMaterial).map;
      (p.material as THREE.MeshBasicMaterial).needsUpdate = true;
      fresh.geometry.dispose();
      (fresh.material as THREE.Material).dispose();
    }
    this.dirty = true;
  }

  private addLights(shadowSpan: number, keyPos: THREE.Vector3Tuple) {
    const key = new THREE.DirectionalLight(FXN['cream'], 2.9);
    key.position.set(...keyPos);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -shadowSpan;
    key.shadow.camera.right = shadowSpan;
    key.shadow.camera.top = shadowSpan;
    key.shadow.camera.bottom = -shadowSpan;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 24;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.012;
    key.shadow.radius = 4;
    const fill = new THREE.HemisphereLight(FXN['cream'], FXN['taupe'], 0.6);
    const rim = new THREE.DirectionalLight(FXN['ivory'], 1);
    rim.position.set(-keyPos[0] * 0.6, keyPos[1] * 0.7, -keyPos[2] * 1.4);
    this.scene.add(key, fill, rim);
    this.lights = { key, fill, rim };
  }

  // ------------------------------------------------------------ place setting
  private buildTable() {
    const ar = this.opts.ar !== false;
    this.addLights(1.7, [-2.4, 4.2, -1.6]);
    const blob = blobTexture('26,16,8', 0.55);

    // Ground: a pool of light plus the shadow of the table, so it stands in a room rather than floating.
    const H = 0.8;
    const pool = floorPool(5.5, -H - 0.002, this.dark);
    this.pools.push(pool);
    this.scene.add(pool, shadowCatcher(12, -H, 0.3), contactShadow(blob, 0, 0.25, 1.75, -H + 0.001));

    // Linen cloth with a faint weave and softly pleated skirt.
    const { map, bump } = linenTextures(`#${new THREE.Color(FX['ivory']).lerp(new THREE.Color(FX['cream']), 0.35).getHexString()}`);
    map.repeat.set(5, 5);
    bump.repeat.set(5, 5);
    const topMat = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 1.1, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(FXN['cream']) });
    const top = new THREE.Mesh(new THREE.CircleGeometry(1.15, 96), topMat);
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    const sMap = map.clone();
    const sBump = bump.clone();
    sMap.repeat.set(16, 3);
    sBump.repeat.set(16, 3);
    sMap.needsUpdate = sBump.needsUpdate = true;
    const skirtGeo = new THREE.CylinderGeometry(1.15, 1.15, H, 220, 30, true);
    const p = skirtGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const th = Math.atan2(z, x);
      const d = (H / 2 - y) / H; // 0 at the table edge, 1 at the floor
      const r = 1.15 * (1 + 0.05 * d * d) + Math.sin(th * 36) * (0.004 + 0.03 * d) + Math.sin(th * 11 + 1) * 0.012 * d;
      p.setXYZ(i, Math.cos(th) * r, y, Math.sin(th) * r);
    }
    skirtGeo.computeVertexNormals();
    const skirt = new THREE.Mesh(skirtGeo, new THREE.MeshPhysicalMaterial({ map: sMap, bumpMap: sBump, bumpScale: 0.8, roughness: 0.92, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(FXN['cream']) }));
    skirt.position.y = -H / 2;
    skirt.castShadow = skirt.receiveShadow = true;
    // Gold hem and an embroidered gold border inside the edge.
    const hem = new THREE.Mesh(new THREE.TorusGeometry(1.152, 0.009, 12, 160), goldMetal(0.3));
    hem.rotation.x = Math.PI / 2;
    hem.position.y = 0.002;
    const border = new THREE.Mesh(new THREE.RingGeometry(0.985, 0.995, 160), deepGoldMetal(0.45));
    border.rotation.x = -Math.PI / 2;
    border.position.y = 0.0022;
    this.scene.add(top, skirt, hem, border);

    // Plates: gold charger, porcelain dinner plate with a gold rim, bread plate with a roll.
    const charger = latheMesh([[0, 0], [0.33, 0], [0.37, 0.016], [0.372, 0.024], [0.34, 0.02], [0.3, 0.012], [0, 0.012]], goldMetal(0.2), 80);
    charger.position.set(0, 0.002, 0.25);
    const dinner = latheMesh([[0, 0.02], [0.2, 0.02], [0.245, 0.034], [0.272, 0.052], [0.27, 0.056], [0.238, 0.04], [0.19, 0.028], [0, 0.028]], porcelain(), 80);
    dinner.position.copy(charger.position);
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.271, 0.0032, 8, 96), goldMetal(0.25));
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.set(0, 0.054, 0.25);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.0022, 8, 96), goldMetal(0.3));
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.set(0, 0.0295, 0.25);
    const bread = latheMesh([[0, 0.002], [0.1, 0.002], [0.13, 0.02], [0.148, 0.034], [0.145, 0.037], [0.12, 0.024], [0, 0.014]], porcelain(), 64);
    bread.position.set(0.6, 0.002, 0.34);
    const breadRim = new THREE.Mesh(new THREE.TorusGeometry(0.1465, 0.0025, 8, 72), goldMetal(0.25));
    breadRim.rotation.x = Math.PI / 2;
    breadRim.position.set(0.6, 0.036, 0.34);
    const roll = new THREE.Mesh(new THREE.SphereGeometry(0.05, 28, 18), new THREE.MeshStandardMaterial({ color: FXN['taupe'], roughness: 0.85 }));
    roll.scale.set(1.25, 0.72, 0.9);
    roll.position.set(0.6, 0.046, 0.34);
    roll.rotation.y = 0.6;
    roll.castShadow = true;
    this.scene.add(charger, dinner, rimRing, innerRing, bread, breadRim, roll);
    this.scene.add(contactShadow(blob, 0.02, 0.22, 0.46), contactShadow(blob, 0.6, 0.31, 0.2));

    // Napkin folded on the plate with a gold ring.
    const napkin = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.036, 0.14, 4, 0.012), cloth(FXN['navy-2'], 0.95));
    napkin.position.set(0, 0.075, 0.25);
    napkin.rotation.y = 0.3;
    napkin.castShadow = true;
    const band = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.042, 0.146, 2, 0.006), goldMetal(0.28));
    band.position.copy(napkin.position);
    band.rotation.y = napkin.rotation.y;
    band.castShadow = true;
    this.scene.add(napkin, band);

    // Cutlery in order of the courses, outside-in: forks on the left, knife (blade towards the plate) and spoon on the right.
    const gilt = deepGoldMetal(0.28);
    const steel = silverMetal(0.2);
    const mark = (g: THREE.Object3D) => g.traverse((n) => ((n as THREE.Mesh).isMesh ? ((n as THREE.Mesh).castShadow = true) : undefined));
    const fork = (x: number, len: number) => {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.007, len, 2, 0.003), gilt);
      handle.position.z = len / 2;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.005, 0.05), steel);
      neck.position.z = len + 0.02;
      const head = new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.005, 0.045, 2, 0.002), steel);
      head.position.z = len + 0.06;
      g.add(handle, neck, head);
      for (let i = -1.5; i <= 1.5; i++) {
        const tine = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.005, 0.065), steel);
        tine.position.set(i * 0.0165, 0, len + 0.12);
        g.add(tine);
      }
      g.position.set(x, 0.005, -0.2);
      mark(g);
      return g;
    };
    this.scene.add(fork(0.5, 0.3), fork(0.42, 0.27));
    const knife = new THREE.Group();
    const kh = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.009, 0.17, 2, 0.003), gilt);
    kh.position.z = 0.085;
    const kb = new THREE.Mesh(new RoundedBoxGeometry(0.026, 0.004, 0.2, 2, 0.0015), steel);
    kb.position.z = 0.27;
    knife.add(kh, kb);
    knife.position.set(-0.43, 0.005, -0.2);
    mark(knife);
    const spoon = new THREE.Group();
    const sh = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.007, 0.25, 2, 0.003), gilt);
    sh.position.z = 0.125;
    const sb = new THREE.Mesh(new THREE.SphereGeometry(0.036, 24, 16), steel);
    sb.scale.set(1, 0.16, 1.5);
    sb.position.z = 0.3;
    spoon.add(sh, sb);
    spoon.position.set(-0.52, 0.005, -0.2);
    mark(spoon);
    this.scene.add(knife, spoon);

    // Glasses above the knife, on the right: water goblet then wine glass; each with its drink.
    const gl = glassMaterial();
    const water = latheMesh([[0.001, 0], [0.036, 0], [0.012, 0.01], [0.012, 0.09], [0.05, 0.17], [0.058, 0.26], [0.052, 0.27], [0.044, 0.18], [0.001, 0.1]], gl, 48);
    water.castShadow = true;
    water.position.set(-0.42, 0, 0.66);
    const waterIn = latheMesh([[0.001, 0.11], [0.04, 0.178], [0.049, 0.225], [0.001, 0.225]], liquidMaterial(FXN['slate'], 0.28), 40);
    waterIn.position.copy(water.position);
    waterIn.castShadow = false;
    const wine = latheMesh([[0.001, 0], [0.03, 0], [0.008, 0.008], [0.008, 0.11], [0.04, 0.17], [0.046, 0.24], [0.03, 0.29], [0.026, 0.285], [0.04, 0.24], [0.034, 0.17], [0.001, 0.12]], gl, 48);
    wine.castShadow = true;
    wine.position.set(-0.64, 0, 0.52);
    const wineIn = latheMesh([[0.001, 0.125], [0.03, 0.172], [0.039, 0.2], [0.041, 0.215], [0.001, 0.215]], liquidMaterial(FXN['red'], 0.82), 40);
    wineIn.position.copy(wine.position);
    wineIn.castShadow = false;
    this.scene.add(water, waterIn, wine, wineIn);
    this.scene.add(contactShadow(blob, -0.42, 0.66, 0.1), contactShadow(blob, -0.64, 0.52, 0.09));

    // Place card: a folded tent, lettered on both faces so it reads from any side. Large, high contrast.
    const text = ar ? 'الضيف الكريم' : 'Honoured Guest';
    const tex = cardTexture(text);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, side: THREE.FrontSide });
    const cw = 0.46;
    const ch = 0.22;
    const tilt = 0.2;
    const tent = new THREE.Group();
    for (const ry of [0, Math.PI]) {
      const side = new THREE.Group();
      side.rotation.y = ry;
      const lean = new THREE.Group();
      lean.position.z = 0.035;
      lean.rotation.x = -tilt;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), faceMat);
      face.position.y = ch / 2;
      face.castShadow = true;
      face.receiveShadow = true;
      lean.add(face);
      side.add(lean);
      tent.add(side);
    }
    const foot = new THREE.Mesh(new RoundedBoxGeometry(cw, 0.006, 0.07, 2, 0.002), new THREE.MeshStandardMaterial({ color: FXN['cream'], roughness: 0.7 }));
    foot.position.y = 0.003;
    tent.add(foot);
    tent.position.set(0, 0.002, 0.9);
    this.scene.add(tent);
    this.scene.add(contactShadow(blob, 0, 0.9, 0.28, 0.0014, 0.55));

    // Two gold candlesticks at the table's heart, each with a living glow.
    for (const sx of [-1, 1]) {
      const cx = sx * 0.4;
      const cz = 1.0;
      const stick = latheMesh([[0.001, 0], [0.05, 0], [0.052, 0.012], [0.03, 0.03], [0.014, 0.06], [0.012, 0.12], [0.022, 0.17], [0.03, 0.2], [0.026, 0.205], [0.015, 0.2], [0.001, 0.2]], goldMetal(0.24), 48);
      stick.position.set(cx, 0, cz);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.22, 24), new THREE.MeshStandardMaterial({ color: FXN['cream'], roughness: 0.5, emissive: FXN['cream'], emissiveIntensity: 0.06 }));
      candle.position.set(cx, 0.31, cz);
      candle.castShadow = true;
      const f = flame();
      f.position.set(cx, 0.46, cz);
      const glow = new THREE.PointLight(FXN['gold'], 0.35, 1.8, 2);
      glow.position.set(cx, 0.47, cz);
      this.scene.add(stick, candle, f, glow, contactShadow(blob, cx, cz, 0.12));
    }

    this.camera.position.set(-0.95, 0.88, -1.5);
    this.controls.target.set(0, 0.06, 0.5);
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 4.2;
  }

  // ------------------------------------------------------------ podium and flags
  private buildPodium() {
    const ar = this.opts.ar !== false;
    this.addLights(7.5, [-3.5, 7, 6]);
    const blob = blobTexture('26,16,8', 0.5);
    const wood = woodTextures();
    wood.map.repeat.set(2, 1);
    wood.bump.repeat.set(2, 1);
    const woodMat = () => new THREE.MeshPhysicalMaterial({ map: wood.map, bumpMap: wood.bump, bumpScale: 0.6, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });

    const pool = floorPool(16, -0.002, this.dark);
    this.pools.push(pool);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial({ color: this.dark ? FXN['navy-2'] : FXN['sand'], roughness: 0.38, metalness: 0.05, envMapIntensity: 0.6 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.004;
    floor.receiveShadow = true;
    floor.userData.floor = true;
    this.scene.add(floor, pool);

    const stage = new THREE.Mesh(new RoundedBoxGeometry(10, 0.5, 3.4, 3, 0.02), woodMat());
    stage.position.set(0, 0.25, -3.2);
    stage.castShadow = stage.receiveShadow = true;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(10.06, 0.035, 3.46), goldMetal(0.3));
    edge.position.set(0, 0.5, -3.2);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(10.04, 0.02, 0.02), goldMetal(0.3));
    lip.position.set(0, 0.34, -1.5);
    this.scene.add(stage, edge, lip);

    // Pleated curtain behind the stage: velvet folds catching the key light.
    const curtainGeo = new THREE.PlaneGeometry(13, 5, 160, 2);
    const cp = curtainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 6.2) * 0.1 + Math.sin(cp.getX(i) * 2.1) * 0.05);
    curtainGeo.computeVertexNormals();
    const curtain = new THREE.Mesh(curtainGeo, new THREE.MeshPhysicalMaterial({ color: FXN['navy-2'], roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(FXN['slate']) }));
    curtain.position.set(0, 2.5, -4.9);
    curtain.receiveShadow = true;
    this.scene.add(curtain);
    const valance = new THREE.Mesh(new THREE.BoxGeometry(13, 0.1, 0.12), goldMetal(0.3));
    valance.position.set(0, 4.98, -4.82);
    this.scene.add(valance);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshStandardMaterial({ map: cardTexture(ar ? 'شعار الجهة' : 'Host emblem', { accent: FX['gold-deep'] }), roughness: 0.6 }));
    banner.position.set(0, 3.45, -4.62);
    this.scene.add(banner);

    // Podium
    const podium = new THREE.Group();
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.95, 1.15, 0.6, 3, 0.015), woodMat());
    body.position.y = 0.575;
    const top = new THREE.Mesh(new RoundedBoxGeometry(1.08, 0.07, 0.72, 3, 0.02), woodMat());
    top.position.y = 1.18;
    top.rotation.x = -0.16;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.025, 0.62), goldMetal(0.3));
    trim.position.y = 1.15;
    const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 14), silverMetal(0.25));
    mic.position.set(0, 1.42, 0.04);
    mic.rotation.x = 0.45;
    const crest = new THREE.Mesh(new THREE.CircleGeometry(0.17, 48), goldMetal(0.28));
    crest.position.set(0, 0.62, 0.304);
    const crestRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.008, 10, 48), goldMetal(0.3));
    crestRing.position.set(0, 0.62, 0.304);
    podium.add(body, top, trim, mic, crest, crestRing);
    podium.position.set(0, 0.5, -3.1);
    podium.traverse((n) => ((n as THREE.Mesh).isMesh ? ((n as THREE.Mesh).castShadow = true) : undefined));
    this.scene.add(podium);

    // Flags: equal pole height, equal cloth size, symmetric on both sides.
    const palettes: Array<[string, string, string, boolean]> = [
      [FX['green'], FX['gold'], FX['navy-2'], true], [FX['navy-2'], FX['gold'], FX['navy'], false], [FX['gold-deep'], FX['ivory'], FX['green'], false],
      [FX['navy-2'], FX['gold'], FX['green'], true], [FX['navy-2'], FX['gold'], FX['navy-2'], false], [FX['green'], FX['ivory'], FX['gold-deep'], true],
    ];
    const poleMat = goldMetal(0.28);
    const place = (x: number, idx: number, dir: 1 | -1) => {
      const g = new THREE.Group();
      g.position.set(x, 0.5, -4.2);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 3.3, 14), poleMat);
      pole.position.y = 1.65;
      pole.castShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 12), poleMat);
      knob.position.y = 3.33;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.05, 28), poleMat);
      base.position.y = 0.025;
      const [a, b, c, v] = palettes[idx % palettes.length];
      const geo = new THREE.PlaneGeometry(1.1, 0.75, 22, 10);
      const flag = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: flagTexture(a, b, c, v), side: THREE.DoubleSide, roughness: 0.82, sheen: 0.8, sheenRoughness: 0.5 }));
      flag.position.set(dir * 0.57, 2.85, 0);
      flag.castShadow = true;
      this.flags.push({ geo, base: (geo.attributes.position.array as Float32Array).slice(), phase: idx * 0.9, dir });
      g.add(pole, knob, base, flag);
      this.scene.add(g);
    };
    [-1.9, -3.3, -4.7].forEach((x, i) => place(x, i, -1));
    [1.9, 3.3, 4.7].forEach((x, i) => place(x, i + 3, 1));

    // Carpet aisle with a gold border, and the reserved front row with numbered cards.
    const cc = document.createElement('canvas');
    cc.width = 128;
    cc.height = 512;
    const cg = cc.getContext('2d')!;
    cg.fillStyle = FX['red'];
    cg.fillRect(0, 0, 128, 512);
    cg.strokeStyle = FX['gold'];
    cg.lineWidth = 6;
    cg.strokeRect(10, 0, 108, 512);
    cg.lineWidth = 2;
    cg.strokeRect(20, 0, 88, 512);
    const carpetTex = new THREE.CanvasTexture(cc);
    carpetTex.colorSpace = THREE.SRGBColorSpace;
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 12), new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.95 }));
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(0, 0.01, 2.2);
    aisle.receiveShadow = true;
    this.scene.add(aisle);
    const chairMat = cloth(FXN['navy-2'], 0.85);
    const legMat = woodMat();
    const chair = (x: number, z: number) => {
      const g = new THREE.Group();
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.08, 0.5, 3, 0.025), chairMat);
      seat.position.y = 0.46;
      const bk = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.55, 0.06, 3, 0.025), chairMat);
      bk.position.set(0, 0.77, -0.23);
      g.add(seat, bk);
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.46), legMat);
        l.position.set(lx * 0.21, 0.23, lz * 0.21);
        g.add(l);
      }
      g.position.set(x, 0, z);
      g.rotation.y = Math.PI;
      g.traverse((n) => ((n as THREE.Mesh).isMesh ? ((n as THREE.Mesh).castShadow = (n as THREE.Mesh).receiveShadow = true) : undefined));
      this.scene.add(g);
    };
    const row = [-3.9, -3.1, -2.3, -1.5, 1.5, 2.3, 3.1, 3.9];
    row.forEach((x) => chair(x, -0.3));
    row.forEach((x) => chair(x, 0.9));
    const tag = (x: number, z: number, n: string) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshStandardMaterial({ map: cardTexture(n, { size: 260 }), roughness: 0.6 }));
      m.position.set(x, 1.12, z + 0.3);
      m.rotation.y = Math.PI;
      this.scene.add(m);
    };
    row.forEach((x, i) => tag(x, -0.3, String(i + 1)));
    this.scene.add(contactShadow(blob, 0, -3.1, 1.2, 0.505, 0.7));

    // Warm pools of stage light on the podium and on the speaker's side.
    const spot = new THREE.SpotLight(FXN['cream'], 120, 18, 0.46, 0.7, 1.4);
    spot.position.set(0, 7.2, 1.6);
    spot.target.position.set(0, 1.3, -3.1);
    this.scene.add(spot, spot.target);
    const washL = new THREE.PointLight(FXN['gold'], 6, 9, 2);
    washL.position.set(-4.5, 3.2, -3.4);
    const washR = washL.clone();
    washR.position.x = 4.5;
    this.scene.add(washL, washR);
    this.camera.position.set(1.2, 2.3, 7.2);
    this.controls.target.set(0, 1.6, -2.2);
    this.controls.minDistance = 2;
    this.controls.maxDistance = 15;
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Narrow (phone) frames: widen the lens so the whole setting fits.
    this.camera.fov = w / h < 1 ? 54 : 36;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    if (!this.running) this.frame(true);
  }

  start() {
    if (this.running || this.disposed) return;
    this.running = true;
    const tick = () => {
      if (!this.running || this.disposed) return;
      this.frame();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Renders only when something changed: with reduced motion, an idle scene costs nothing. */
  private frame(force = false) {
    const t = performance.now() / 1000;
    let animating = false;
    if (!this.reduce && this.flags.length) {
      animating = true;
      for (const f of this.flags) {
        const pos = f.geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = f.base[i * 3];
          // The edge next to the pole stays still; the free edge ripples.
          const k = (x * f.dir + 0.55) / 1.1;
          pos.setZ(i, Math.sin(x * 4 - t * 3 + f.phase) * 0.06 * k);
        }
        pos.needsUpdate = true;
        f.geo.computeVertexNormals();
      }
    }
    const moved = this.controls.update();
    if (force || moved || this.dirty || animating) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
  }

  snapshot(): Promise<Blob> {
    this.frame(true);
    return new Promise((resolve, reject) => this.renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('snapshot'))), 'image/png'));
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.controls.dispose();
    this.scene.traverse((n) => {
      const m = n as THREE.Mesh;
      m.geometry?.dispose();
      const mat = (m as { material?: THREE.Material | THREE.Material[] }).material;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => {
        const s = x as THREE.MeshStandardMaterial;
        s.map?.dispose();
        s.bumpMap?.dispose();
        x.dispose();
      });
    });
    this.bg?.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
