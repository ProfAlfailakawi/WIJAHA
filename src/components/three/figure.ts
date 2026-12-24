import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { POSES } from '../../shared/tools/poses.ts';
import { FXN } from '../../config/palette';
import { Man } from './man.ts';
import {
  backdropTexture, blobTexture, contactShadow, floorPool, goldMetal, horizonColor, isDarkTheme, prefersReducedMotion, shadowCatcher, studioEnvironment, woodTextures,
} from './studio';

/** Where the camera looks for each kind of pose: height of the target and how near it stands. */
const FRAME = { none: { y: 0.93, d: 1 }, chair: { y: 0.7, d: 0.86 }, cushion: { y: 0.42, d: 0.76 } } as const;

/** A velvet that keeps its depth in both themes. */
const velvet = () => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(FXN['red']).multiplyScalar(0.3), roughness: 0.9, sheen: 0.7, sheenRoughness: 0.38, sheenColor: new THREE.Color(FXN['red']).multiplyScalar(0.6) });

function solid(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A formal chair: walnut frame, velvet seat and back, gold tips. */
function makeChair(): THREE.Group {
  const g = new THREE.Group();
  const grain = woodTextures(256);
  const wood = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(FXN['taupe']).multiplyScalar(0.55), map: grain.map, bumpMap: grain.bump, bumpScale: 0.4, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  const cloth = velvet();
  const gold = goldMetal(0.28);
  g.add(solid(new RoundedBoxGeometry(0.54, 0.05, 0.52, 4, 0.02), wood, 0, 0.385, 0.03));
  g.add(solid(new RoundedBoxGeometry(0.5, 0.09, 0.48, 6, 0.04), cloth, 0, 0.43, 0.035));
  const back = new THREE.Group();
  back.position.set(0, 0.44, -0.235);
  back.rotation.x = -0.1;
  back.add(solid(new RoundedBoxGeometry(0.52, 0.62, 0.045, 6, 0.022), wood, 0, 0.33, -0.02));
  back.add(solid(new RoundedBoxGeometry(0.44, 0.52, 0.05, 6, 0.024), cloth, 0, 0.34, 0.008));
  for (const x of [-0.245, 0.245]) back.add(solid(new THREE.SphereGeometry(0.018, 16, 12), gold, x, 0.65, -0.02));
  g.add(back);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(solid(new THREE.CylinderGeometry(0.024, 0.014, 0.37, 16), wood, x * 0.235, 0.185, z * 0.22 + 0.03));
    g.add(solid(new THREE.CylinderGeometry(0.0155, 0.0145, 0.03, 16), gold, x * 0.235, 0.016, z * 0.22 + 0.03));
  }
  return g;
}

/** A low majlis seat: a wide velvet mattress edged with a gold cord. */
function makeSeat(): THREE.Group {
  const g = new THREE.Group();
  g.add(solid(new RoundedBoxGeometry(1.5, 0.085, 1.36, 6, 0.036), velvet(), 0, 0.0425, 0.02));
  const r = 0.09;
  const [w, d] = [0.742, 0.672];
  const s = new THREE.Shape();
  s.moveTo(-w + r, -d).lineTo(w - r, -d).quadraticCurveTo(w, -d, w, -d + r).lineTo(w, d - r).quadraticCurveTo(w, d, w - r, d).lineTo(-w + r, d).quadraticCurveTo(-w, d, -w, d - r).lineTo(-w, -d + r).quadraticCurveTo(-w, -d, -w + r, -d);
  const pts = s.getPoints(12).map((p) => new THREE.Vector3(p.x, 0.066, p.y + 0.02));
  g.add(solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1), 220, 0.007, 8, true), goldMetal(0.36)));
  return g;
}

export class PostureScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  readonly controls: OrbitControls;
  private man: Man | null = null;
  private chair = makeChair();
  private seat = makeSeat();
  private cur = 'stand';
  private tween: { from: string; to: string; t0: number; dur: number } | null = null;
  private last = 0;
  private frameAt: { y: number; d: number } = { ...FRAME.none };
  private raf = 0;
  private running = false;
  private disposed = false;
  private dirty = true;
  private reduce: boolean;
  private env: THREE.Texture;
  private bg: THREE.Texture | null = null;
  private pool: THREE.Mesh;
  private fog: THREE.Fog;
  private key: THREE.DirectionalLight;
  private fill: THREE.HemisphereLight;
  private rim: THREE.DirectionalLight;
  onLost?: () => void;

  constructor(private host: HTMLElement) {
    this.reduce = prefersReducedMotion();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = this.renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    el.setAttribute('data-testid', 'posture-canvas');
    host.appendChild(el);
    el.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onLost?.();
    });

    this.env = studioEnvironment(this.renderer);
    this.scene.environment = this.env;
    this.fog = new THREE.Fog(horizonColor(false), 7, 16);
    this.scene.fog = this.fog;

    // Warm key from the front left, soft fill, a thin rim from behind to separate the figure from the backdrop.
    this.key = new THREE.DirectionalLight(FXN['cream'], 2.7);
    this.key.position.set(-2.6, 4.2, 3.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.camera.left = -2;
    this.key.shadow.camera.right = 2;
    this.key.shadow.camera.top = 2.6;
    this.key.shadow.camera.bottom = -1.2;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.01;
    this.key.shadow.radius = 4;
    this.fill = new THREE.HemisphereLight(FXN['cream'], FXN['taupe'], 0.6);
    this.rim = new THREE.DirectionalLight(FXN['ivory'], 1);
    this.rim.position.set(3, 2.8, -3.4);
    this.scene.add(this.key, this.fill, this.rim);

    // The disc: ivory stone with a gold ring and a fine inner line, plus its soft shadow.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.5, 0.06, 96), new THREE.MeshPhysicalMaterial({ color: FXN['ivory'], roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
    disc.position.y = -0.03;
    disc.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.47, 0.02, 12, 128), goldMetal(0.24));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.0;
    const inner = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.006, 8, 128), goldMetal(0.3));
    inner.rotation.x = Math.PI / 2;
    inner.position.y = 0.001;
    this.pool = floorPool(6, -0.062, false);
    this.scene.add(
      disc, ring, inner, this.pool,
      shadowCatcher(8, 0.0006, 0.28), contactShadow(blobTexture('26,16,8', 0.5), 0, 0, 1.0, 0.002),
      this.chair, this.seat,
    );

    this.camera.position.set(1.2, 1.3, 3.35);
    this.controls = new OrbitControls(this.camera, el);
    this.controls.target.set(0, FRAME.none.y, 0);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 6.5;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.autoRotate = !this.reduce;
    this.controls.autoRotateSpeed = 0.7;
    this.controls.addEventListener('start', () => (this.controls.autoRotate = false));
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.setTheme(isDarkTheme());
    this.props('none');
    this.resize();
  }

  /** Fetches the man; the scene has nobody in it until this is done. */
  async load() {
    const man = await Man.load(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    if (this.disposed) {
      man.dispose();
      return;
    }
    this.man = man;
    this.scene.add(man.root);
    this.show(this.cur, this.cur, 1);
    man.setSoleEmphasis(this.cur === 'majlisAvoid', true);
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    if (!this.disposed) this.frame(true);
  }

  private props(kind: 'none' | 'chair' | 'cushion') {
    this.chair.visible = kind === 'chair';
    this.seat.visible = kind === 'cushion';
  }

  private show(from: string, to: string, t: number) {
    this.man?.blend(from, to, t);
    this.props(POSES[t < 0.5 ? from : to].prop);
    this.aim(FRAME[POSES[from].prop], FRAME[POSES[to].prop], t);
  }

  /** Follow the app theme. */
  setTheme(dark: boolean) {
    this.bg?.dispose();
    this.bg = backdropTexture(dark);
    this.scene.background = this.bg;
    this.fog.color.setHex(horizonColor(dark));
    this.scene.environmentIntensity = dark ? 0.45 : 0.65;
    this.renderer.toneMappingExposure = dark ? 0.95 : 1.02;
    this.key.intensity = dark ? 2.4 : 2.8;
    this.fill.intensity = dark ? 0.35 : 0.6;
    this.fill.color.setHex(dark ? FXN['slate'] : FXN['cream']);
    this.fill.groundColor.setHex(dark ? FXN['navy-2'] : FXN['taupe']);
    this.rim.intensity = dark ? 2.6 : 0.9;
    const fresh = floorPool(1, 0, dark);
    const mat = this.pool.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = (fresh.material as THREE.MeshBasicMaterial).map;
    mat.needsUpdate = true;
    fresh.geometry.dispose();
    (fresh.material as THREE.Material).dispose();
    this.dirty = true;
  }

  /** Keeps the person well framed; whatever turn or zoom the visitor chose stays theirs. */
  private aim(a: { y: number; d: number }, b: { y: number; d: number }, t: number) {
    const e = t * t * (3 - 2 * t);
    const y = a.y + (b.y - a.y) * e;
    const d = a.d + (b.d - a.d) * e;
    const { target } = this.controls;
    const off = this.camera.position.clone().sub(target).multiplyScalar(d / this.frameAt.d);
    target.y = y;
    this.camera.position.copy(target).add(off);
    this.frameAt = { y, d };
  }

  setPose(id: string, instant = false) {
    if (!POSES[id]) return;
    const still = instant || this.reduce || !this.man;
    this.man?.setSoleEmphasis(id === 'majlisAvoid', still);
    if (still) {
      this.cur = id;
      this.tween = null;
      this.show(id, id, 1);
    } else if (id !== this.cur || this.tween) {
      // A change of mind mid-way starts again from the nearer of the two poses.
      const k = this.tween ? (performance.now() - this.tween.t0) / this.tween.dur : 1;
      const from = this.tween ? (k < 0.5 ? this.tween.from : this.tween.to) : this.cur;
      this.tween = { from, to: id, t0: performance.now(), dur: 1050 };
      this.cur = id;
    }
    this.dirty = true;
    if (!this.running) this.frame(true);
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait frames: a wider lens keeps the whole figure in view.
    this.camera.fov = w / h < 0.95 ? 41 : 34;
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

  /** Renders only when something changed, so an idle figure (reduced motion) costs nothing. */
  private frame(force = false) {
    const now = performance.now();
    const dt = Math.min(100, now - this.last);
    this.last = now;
    let animating = false;
    if (this.tween) {
      animating = true;
      const k = Math.min(1, (now - this.tween.t0) / this.tween.dur);
      this.show(this.tween.from, this.tween.to, k);
      if (k >= 1) this.tween = null;
    }
    if (!this.reduce && this.man) {
      this.man.live(now, dt, animating);
      animating = true;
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
    this.man?.dispose();
    this.controls.dispose();
    this.scene.traverse((n) => {
      const m = n as THREE.Mesh;
      m.geometry?.dispose();
      const mat = (m as { material?: THREE.Material | THREE.Material[] }).material;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => {
        (x as THREE.MeshBasicMaterial).map?.dispose();
        x.dispose();
      });
    });
    this.bg?.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
