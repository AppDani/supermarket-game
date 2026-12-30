// The 3D shop: a bright, modern corner shop at evening, seen from above at an angle.
// Turn with one finger, zoom with a pinch. Placeholder-quality models built from simple shapes,
// but lit warmly with soft shadows. Static geometry is merged and product packs are instanced.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { MAX_SLOTS, PRODUCT_BY_ID } from '../sim/data';
import { loadModel, makeKenneyPerson, setMoving, PropBatch, CHARACTERS, EMPLOYEE, type Person } from './models';

// ---------- helpers ----------
interface MatOpts { rough?: number; metal?: number; emissive?: number; emI?: number; opacity?: number }

/** Collects geometry by material and merges it, so a whole shop costs a handful of draw calls. */
const AMBER_EMISSIVE: THREE.MeshStandardMaterial[] = [];
class Static {
  /** vc: bake each part's colour into vertex colours so everything (a whole person) merges into one draw call. */
  constructor(private vc = false) {}
  private groups = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>();
  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0, o: MatOpts = {}) {
    const g = geo.index ? geo : geo;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (this.vc) {
      const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      color = 0xffffff;
    }
    const key = [this.vc ? 'vc' : '', color, o.rough ?? 0.7, o.metal ?? 0, o.emissive ?? -1, o.emI ?? 0, o.opacity ?? 1].join('|');
    let grp = this.groups.get(key);
    if (!grp) {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, vertexColors: this.vc });
      if (o.emissive !== undefined) {
        mat.emissive = new THREE.Color(o.emissive); mat.emissiveIntensity = o.emI ?? 1;
        if (o.emissive === 0xffa040 || o.emissive === 0xffb25c || o.emissive === 0xffc27a || o.emissive === 0xffd58a) { mat.userData.base = o.emI ?? 1; AMBER_EMISSIVE.push(mat); }
      }
      if (o.opacity !== undefined && o.opacity < 1) { mat.transparent = true; mat.opacity = o.opacity; mat.depthWrite = false; }
      grp = { mat, geos: [] };
      this.groups.set(key, grp);
    }
    grp.geos.push(g);
  }
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, ry = 0, o: MatOpts = {}) {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, ry, o);
  }
  cyl(rt: number, rb: number, h: number, color: number, x: number, y: number, z: number, o: MatOpts = {}, seg = 12) {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, 0, o);
  }
  sphere(r: number, color: number, x: number, y: number, z: number, sy = 1, o: MatOpts = {}) {
    const g = new THREE.SphereGeometry(r, 10, 8); g.scale(1, sy, 1);
    this.add(g, color, x, y, z, 0, o);
  }
  build(parent: THREE.Object3D, shadow = true): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const { mat, geos } of this.groups.values()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, mat);
      const transparent = mat.transparent;
      m.castShadow = shadow && !transparent; m.receiveShadow = true;
      parent.add(m); out.push(m);
    }
    return out;
  }
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const glowTex = () => canvasTex(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,200,120,1)'); g.addColorStop(0.35, 'rgba(255,170,70,0.45)'); g.addColorStop(1, 'rgba(255,150,40,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});
const blobTex = () => canvasTex(64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});
const tileTex = (a: string, b: string, line: string) => {
  const t = canvasTex(128, 128, (c) => {
    c.fillStyle = a; c.fillRect(0, 0, 128, 128);
    c.fillStyle = b; c.fillRect(0, 0, 64, 64); c.fillRect(64, 64, 64, 64);
    c.strokeStyle = line; c.lineWidth = 2; c.strokeRect(0, 0, 128, 128); c.beginPath(); c.moveTo(64, 0); c.lineTo(64, 128); c.moveTo(0, 64); c.lineTo(128, 64); c.stroke();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/** The Reflector's shader, but see-through: a faint mirror image laid over the tiles. */
const GLOSS = {
  name: 'GlossShader',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: (Reflector as unknown as { ReflectorShader: { vertexShader: string } }).ReflectorShader.vertexShader,
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj( tDiffuse, vUv );
      float lum = dot( base.rgb, vec3( 0.3, 0.55, 0.15 ) );
      gl_FragColor = vec4( base.rgb * color * 1.1, clamp( 0.22 + lum * 0.16, 0.0, 0.42 ) );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

const SHIRTS = [0xd1553f, 0x3f7fd1, 0x7a5fc4, 0xe0a13a, 0x3aa59a, 0xc2548a];
const SKINS = [0xe8b894, 0xc98d63, 0x8d5a3b, 0xf2cfae];
const HAIRS = [0x2a2018, 0x5a3a22, 0x1c1c24, 0x9a7a4a];

export type PersonOpts = { apron?: boolean; bun?: boolean; bag?: 'tote' | 'backpack' | 'basket' | 'paper'; cap?: number; ponytail?: boolean; long?: boolean; skirt?: number; pants?: number; jacket?: number; trim?: number; glasses?: boolean };
/** A stylised adult: seven heads tall-ish, rounded limbs, hair with volume, clothes with collars and cuffs, bags. */
export function makePerson(shirt: number, skin: number, hair: number, o: PersonOpts = {}): THREE.Group {
  const s = new Static(true);
  const pants = o.pants ?? 0x35405c;
  const top = o.jacket ?? shirt;
  const cap = (r: number, l: number, color: number, x: number, y: number, z: number, rx = 0, rz = 0, sx = 1) => {
    const g = new THREE.CapsuleGeometry(r, l, 3, 8);
    g.scale(sx, 1, 1); g.rotateX(rx); g.rotateZ(rz);
    s.add(g, color, x, y, z, 0, { rough: 0.6 });
  };
  // legs (or a skirt over thinner legs), shoes
  if (o.skirt !== undefined) {
    cap(0.055, 0.5, skin, -0.075, 0.36, 0); cap(0.055, 0.5, skin, 0.075, 0.36, 0);
    s.add(new THREE.CylinderGeometry(0.15, 0.27, 0.36, 12), o.skirt, 0, 0.7, 0, 0, { rough: 0.7 });
  } else {
    cap(0.07, 0.5, pants, -0.085, 0.38, 0); cap(0.07, 0.5, pants, 0.085, 0.38, 0);
    s.add(new THREE.CylinderGeometry(0.15, 0.17, 0.2, 10), pants, 0, 0.78, 0, 0, { rough: 0.6 });
  }
  s.box(0.12, 0.06, 0.24, o.skirt !== undefined ? 0x2b2f3d : 0xf4f4f0, -0.085, 0.035, 0.04); s.box(0.12, 0.06, 0.24, o.skirt !== undefined ? 0x2b2f3d : 0xf4f4f0, 0.085, 0.035, 0.04);
  // torso, shoulders, neck
  s.add(new THREE.CylinderGeometry(0.19, 0.15, 0.5, 12), top, 0, 1.05, 0, 0, { rough: 0.6 });
  s.sphere(0.075, top, -0.2, 1.27, 0, 1); s.sphere(0.075, top, 0.2, 1.27, 0, 1);
  if (o.jacket !== undefined) s.box(0.1, 0.4, 0.02, shirt, 0, 1.05, 0.18);
  s.add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, 0, 1.33, 0);
  s.box(0.17, 0.035, 0.1, top, 0, 1.31, 0.03, 0, { rough: 0.6 });                                                  // collar
  // arms: sleeves, forearms, hands
  cap(0.058, 0.26, top, -0.255, 1.08, 0.05, 0.3, 0.1); cap(0.058, 0.26, top, 0.255, 1.08, 0.05, 0.3, -0.1);
  cap(0.045, 0.2, skin, -0.29, 0.83, 0.14, 0.5); cap(0.045, 0.2, skin, 0.29, 0.83, 0.14, 0.5);
  s.sphere(0.05, skin, -0.3, 0.72, 0.2); s.sphere(0.05, skin, 0.3, 0.72, 0.2);
  // head: round skull, ears, brows, eyes, nose, hair shell
  s.sphere(0.16, skin, 0, 1.5, 0, 1.08);
  s.sphere(0.03, skin, -0.16, 1.5, 0, 1); s.sphere(0.03, skin, 0.16, 1.5, 0, 1);
  s.sphere(0.022, 0xffffff, -0.06, 1.52, 0.145, 0.9); s.sphere(0.022, 0xffffff, 0.06, 1.52, 0.145, 0.9);
  s.sphere(0.013, 0x2a2018, -0.06, 1.52, 0.162); s.sphere(0.013, 0x2a2018, 0.06, 1.52, 0.162);
  s.box(0.07, 0.012, 0.015, hair, -0.06, 1.56, 0.15); s.box(0.07, 0.012, 0.015, hair, 0.06, 1.56, 0.15);
  s.sphere(0.02, skin, 0, 1.47, 0.16);
  s.box(0.06, 0.012, 0.01, 0xb2544a, 0, 1.42, 0.15);                                                                // mouth
  s.sphere(0.175, hair, 0, 1.56, -0.03, 0.9);                                                                      // hair cap
  s.sphere(0.16, hair, 0, 1.52, -0.08, 1.0);                                                                       // hair volume at the back
  if (o.long) { cap(0.12, 0.36, hair, 0, 1.3, -0.1); }
  if (o.bun) s.sphere(0.075, hair, 0, 1.7, -0.07);
  if (o.ponytail) cap(0.04, 0.3, hair, 0, 1.4, -0.2, 0.4);
  if (o.glasses) { s.box(0.09, 0.012, 0.01, 0x222222, -0.06, 1.52, 0.17); s.box(0.09, 0.012, 0.01, 0x222222, 0.06, 1.52, 0.17); }
  if (o.cap !== undefined) { s.add(new THREE.CylinderGeometry(0.165, 0.17, 0.09, 12), o.cap, 0, 1.64, -0.01, 0, { rough: 0.7 }); s.box(0.22, 0.025, 0.12, o.cap, 0, 1.6, 0.17); }
  if (o.apron) { s.box(0.3, 0.55, 0.04, 0x2f9d62, 0, 0.98, 0.17, 0, { rough: 0.8 }); s.box(0.2, 0.2, 0.04, 0x2f9d62, 0, 1.28, 0.16); s.box(0.36, 0.045, 0.05, 0x1f7a49, 0, 0.8, 0.15); s.box(0.12, 0.09, 0.02, 0x1f7a49, 0, 0.95, 0.2); s.box(0.03, 0.14, 0.02, 0x1f7a49, -0.13, 1.3, 0.1); s.box(0.03, 0.14, 0.02, 0x1f7a49, 0.13, 1.3, 0.1); }
  if (o.bag === 'tote') { s.box(0.2, 0.26, 0.08, o.trim ?? 0xe0b070, 0.33, 0.55, 0.12); s.box(0.025, 0.2, 0.025, o.trim ?? 0xe0b070, 0.33, 0.72, 0.12); }
  if (o.bag === 'backpack') s.box(0.26, 0.38, 0.13, o.trim ?? 0x3b6ea8, 0, 1.08, -0.2);
  if (o.bag === 'basket') { s.box(0.26, 0.14, 0.18, 0xd8423a, 0.33, 0.55, 0.16); s.box(0.025, 0.2, 0.025, 0xd8423a, 0.33, 0.7, 0.16); }
  if (o.bag === 'paper') { s.box(0.2, 0.26, 0.14, 0xc59a63, 0.12, 0.86, 0.36); s.box(0.12, 0.05, 0.02, 0xa87c46, 0.12, 1.0, 0.43); }
  const g = new THREE.Group();
  s.build(g);
  return g;
}

interface Slot { group: THREE.Group; w: number; h: number; tiers: number; depth: number; key: string; label: THREE.Mesh; pos: THREE.Vector3; front: THREE.Vector3 }
interface Walker {
  g: THREE.Group; p?: Person; stage: 'in' | 'browse' | 'queue' | 'pay' | 'out'; target: THREE.Vector3; wait: number; speed: number; bob: number;
}
interface Wall { up: THREE.Group; low: THREE.Group; normal: THREE.Vector3; pos: THREE.Vector3 }

// time-of-day looks: [hour, bg, hemiSky, hemiGround, hemiI, sunColor, sunI, exposure, led, halo, envI]
const LOOKS: { h: number; bg: number; sky: number; gnd: number; hemi: number; sun: number; sunI: number; exp: number; led: number; halo: number; env: number; fog: number }[] = [
  { h: 0, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
  { h: 5.5, bg: 0x0e1630, sky: 0x5f78b8, gnd: 0x3a3340, hemi: 0.6, sun: 0x9db4ff, sunI: 0.4, exp: 1.0, led: 1.3, halo: 0.9, env: 0.3, fog: 0x0e1630 },
  { h: 8, bg: 0x6f9fd0, sky: 0xdbeaff, gnd: 0xe8dccb, hemi: 1.0, sun: 0xfff1d8, sunI: 1.9, exp: 1.0, led: 0.35, halo: 0.2, env: 0.7, fog: 0x8fb4da },
  { h: 15.5, bg: 0x6f9fd0, sky: 0xdbeaff, gnd: 0xe8dccb, hemi: 1.0, sun: 0xfff1d8, sunI: 1.9, exp: 1.0, led: 0.35, halo: 0.2, env: 0.7, fog: 0x8fb4da },
  { h: 17.7, bg: 0x10232f, sky: 0x8a86b8, gnd: 0xb88a60, hemi: 0.42, sun: 0xffb070, sunI: 0.7, exp: 1.0, led: 1.5, halo: 1.0, env: 0.3, fog: 0x10232f },
  { h: 19.5, bg: 0x0f1830, sky: 0x7a78aa, gnd: 0xa87a50, hemi: 0.4, sun: 0xffa868, sunI: 0.6, exp: 1.0, led: 1.6, halo: 1.0, env: 0.28, fog: 0x111a36 },
  { h: 21.5, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
  { h: 24, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
];

// 18 shelf units in purchase order. The first 10 form the starting shop; the rest fill the floor as spots are bought.
const SX = 0.8; // the shop is 8.4 x 8.4: nearly square, so it fills the phone width
const wall = (x: number, z: number, w = 1.7) => ({ x: x * SX, z, rot: 0, w: w * SX, h: 2.1, tiers: 4, depth: 0.6 });
const side = (z: number) => ({ x: -3.82, z, rot: Math.PI / 2, w: 1.7, h: 2.1, tiers: 4, depth: 0.6 });
const isle = (x: number, z: number, w = 1.6) => ({ x: x * SX, z, rot: 0, w: w * SX, h: 1.35, tiers: 3, depth: 0.8 });
const SLOT_DEFS: { x: number; z: number; rot: number; w: number; h: number; tiers: number; depth: number }[] = [
  wall(-3.6, -3.55), wall(-1.8, -3.55), wall(0, -3.55), wall(1.8, -3.55), wall(3.6, -3.55),
  side(-1.9), isle(-2.7, -0.7), isle(-0.9, -0.7), isle(0.9, -0.7), side(-0.1),
  isle(-3.0, 1.5), isle(-1.3, 1.5), isle(1.2, 1.5), isle(2.9, 1.5, 1.5), isle(4.35, 1.5, 1.5),
  isle(-2.8, 3.1), isle(1.6, 3.1), isle(3.2, 3.1),
];
const MAX_PACKS = MAX_SLOTS * 11 * 4 + 64;
const PACK_HUES = [0.0, 0.06, 0.12, 0.16, 0.33, 0.48, 0.58, 0.72, 0.9];
const QUEUE = (k: number) => new THREE.Vector3(3.1 - k * 0.55, 0, -0.55);
const PAY = new THREE.Vector3(2.7, 0, -0.9);
const TIDY_STOPS = [new THREE.Vector3(1.2, 0, -0.6), new THREE.Vector3(-0.6, 0, -1.6), new THREE.Vector3(-2.5, 0, -0.6), new THREE.Vector3(-0.8, 0, 2.2), new THREE.Vector3(1.6, 0, 2.0)];
const OWNER_HOME = new THREE.Vector3(2.5, 0, -2.75);

export class ShopScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private scene = new THREE.Scene();
  private slots: Slot[] = [];
  private walls: Wall[] = [];
  private walkers: Walker[] = [];
  private owner!: THREE.Group;
  private ownerP?: Person;
  private models = false;
  private kenneyReady = false;
  private dirtGroup = new THREE.Group();
  private garbageGroup = new THREE.Group();
  private boxGroup = new THREE.Group();
  private lights: THREE.PointLight[] = [];
  private amberOutside!: THREE.PointLight;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private halos: THREE.Sprite[] = [];
  private packs!: THREE.InstancedMesh;
  private labelsInst!: THREE.InstancedMesh;
  private signTex!: THREE.CanvasTexture;
  private signName = '';
  private nameTex = new Map<string, THREE.CanvasTexture>();
  private spawnIn = 1;
  private live = { open: false, perHour: 0 };
  private inset = 0;
  private raf = 0;
  private rngFx = (() => { let a = 4242; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
  frames = 0;
  maxFrameMs = 0;
  fps = 0;
  quality = 0; // 0 = bloom + floor reflections, 1 = no bloom or reflections (glow sprites instead), 2 = lightest
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private reflector?: Reflector;
  /** Frames per second measured with the nice effects on and with them off (for the report). */
  fpsByQuality: Record<number, number> = {};
  adaptive = true;
  private fpsAcc = { t: 0, n: 0 };
  private last = performance.now();
  private cache = { dirt: -1, garbage: -1, boxes: -1 };
  private tmpM = new THREE.Matrix4();
  private rng = (() => { let a = 12345; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';
    const q = new URLSearchParams(location.search).get('q');
    if (q === 'high') this.adaptive = false;
    if (q === 'low') { this.adaptive = false; this.quality = 1; }
    if (q === 'lowest') { this.adaptive = false; this.quality = 2; }

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    this.scene.fog = new THREE.Fog(0x111a36, 40, 90);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 160);
    this.camera.position.set(13.8, 18.1, 21.9);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(-0.2, 0.5, 0.8);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.7;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 46;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.15;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.update();

    this.build();
    void this.addModels();
    this.setShopName('Corner Shop');
    const q0 = this.quality; this.quality = -1; this.setQuality(q0); // applies renderer settings for the starting level
    this.applyLook(18);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.loop();
  }

  setInset(px: number) { this.inset = px; this.resize(); }

  resize() {
    const w = this.host.clientWidth || 390;
    const h = this.host.clientHeight || 844;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    // The shop sits in the window between the HUD and the panel: zoom out when the panel is tall, and centre it in that window.
    const topH = Math.min(120, h * 0.14), vis = Math.max(120, h - this.inset - topH);
    this.camera.zoom = Math.max(0.58, Math.min(0.88, vis / 300));
    this.camera.setViewOffset(w, h, 0, this.inset / 2 - topH / 2 + 8, w, h);
    this.camera.updateProjectionMatrix();
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.bloom?.resolution.set(w / 2, h / 2);
  }

  /** Bloom + output pass. Made on first use so the lighter levels never pay for it. */
  private ensureComposer() {
    if (this.composer) return;
    const w = this.host.clientWidth || 390, h = this.host.clientHeight || 844;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.34, 0.55, 1.4);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  // ---------- building the shop ----------
  private build() {
    const sc = this.scene;
    this.hemi = new THREE.HemisphereLight(0x7d93d0, 0xd9b48a, 0.8);
    sc.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffc690, 1.4);
    this.sun.position.set(-7, 15, 10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    const sh = this.sun.shadow.camera as THREE.OrthographicCamera;
    sh.left = -10; sh.right = 10; sh.top = 10; sh.bottom = -10; sh.near = 1; sh.far = 45;
    sc.add(this.sun);
    for (const [x, z, c] of [[-2.3, -1.5, 0xffd7a0], [2.3, -1.2, 0xffd7a0], [-2.0, 2.2, 0xffd7a0], [1.0, 2.5, 0xffd7a0]] as const) {
      const l = new THREE.PointLight(0xffc98a, 11, 8.5, 1.7); l.position.set(x, 2.7, z); sc.add(l); this.lights.push(l);
    }
    this.amberOutside = new THREE.PointLight(0xffa040, 6, 9, 1.8);
    this.amberOutside.position.set(-1, 1.2, 6.4); sc.add(this.amberOutside);
    const fridgeLight = new THREE.PointLight(0x8fe8ff, 5, 4.5, 1.8); fridgeLight.position.set(-2.9, 1.4, 2.1); sc.add(fridgeLight);

    const halo = glowTex();
    const addHalo = (x: number, y: number, z: number, s: number, op = 0.8) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op, toneMapped: false }));
      sp.position.set(x, y, z); sp.scale.set(s, s, 1); sp.userData.base = op; sc.add(sp); this.halos.push(sp);
    };

    // ---- ground: road, pavement, floor
    const S = new Static();
    S.box(120, 0.1, 120, 0x1a2342, 0, -0.45, 0, 0, { rough: 0.95 });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(120, 6), new THREE.MeshStandardMaterial({ color: 0x20294a, roughness: 0.8 }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, -0.38, 13.5); road.receiveShadow = true; sc.add(road);
    const pavTex = tileTex('#34475a', '#3b4e62', '#26364a'); pavTex.repeat.set(7, 2.5);
    const pav = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 5), new THREE.MeshStandardMaterial({ map: pavTex, roughness: 0.55, metalness: 0.05 }));
    pav.position.set(0, -0.2, 6.8); pav.receiveShadow = true; sc.add(pav);
    const floorTex = tileTex('#f2dcb4', '#ead0a2', '#c9aa78'); floorTex.repeat.set(8, 8);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.3, 8.4), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.2, metalness: 0.06 }));
    floor.position.set(0, -0.15, 0); floor.receiveShadow = true; sc.add(floor);
    // glossy floor: the shop mirrored faintly in the tiles (only at the best quality level)
    const rw = Math.round((this.host.clientWidth || 390) * 0.7), rh = Math.round((this.host.clientHeight || 844) * 0.7);
    const refl = new Reflector(new THREE.PlaneGeometry(8.4, 8.4), { textureWidth: rw, textureHeight: rh, clipBias: 0.003, multisample: 0, color: 0xffffff, shader: GLOSS });
    refl.rotation.x = -Math.PI / 2; refl.position.set(0, 0.006, 0);
    (refl.material as THREE.ShaderMaterial).transparent = true; (refl.material as THREE.ShaderMaterial).depthWrite = false;
    refl.visible = this.quality <= 0; sc.add(refl); this.reflector = refl;
    // amber glow spilling on the pavement
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), new THREE.MeshBasicMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.4, toneMapped: false }));
    spill.rotation.x = -Math.PI / 2; spill.position.set(0, 0.02, 6.6); sc.add(spill); this.halos.push(spill as unknown as THREE.Sprite);
    spill.userData.base = 0.4;
    const spill2 = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.2), new THREE.MeshBasicMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false }));
    spill2.rotation.x = -Math.PI / 2; spill2.position.set(0, 0.03, 5.3); sc.add(spill2); spill2.userData.base = 0.55; this.halos.push(spill2 as unknown as THREE.Sprite);

    // ---- shelves (static frames) + contact shadows
    const blobs: { w: number; d: number; x: number; z: number; ry: number }[] = [];
    SLOT_DEFS.forEach((d, i) => {
      const g = new THREE.Group(); g.position.set(d.x, 0, d.z); g.rotation.y = d.rot; sc.add(g);
      const st = new Static();
      st.box(d.w, 0.1, d.depth, 0x3a3f55, 0, 0.05, 0);
      st.box(0.06, d.h, d.depth, 0x2c3144, -d.w / 2 + 0.03, d.h / 2, 0, 0, { rough: 0.4 });
      st.box(0.06, d.h, d.depth, 0x2c3144, d.w / 2 - 0.03, d.h / 2, 0, 0, { rough: 0.4 });
      st.box(d.w, d.h, 0.04, 0x30354a, 0, d.h / 2, -d.depth / 2 + 0.02);
      st.box(d.w, 0.06, d.depth, 0x2c3144, 0, d.h, 0, 0, { rough: 0.4 });
      for (let t = 0; t < d.tiers; t++) st.box(d.w - 0.1, 0.04, d.depth, 0x8a6a4a, 0, 0.12 + (t * (d.h - 0.25)) / d.tiers, 0, 0, { rough: 0.5 });
      st.box(d.w - 0.1, 0.03, 0.02, 0xffd9a0, 0, d.h - 0.03, d.depth / 2 - 0.02, 0, { emissive: 0xffc27a, emI: 1.2 });
      st.build(g);
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.9, d.w - 0.3), 0.3), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }));
      lab.position.set(0, d.h + 0.2, d.depth / 2 + 0.01); g.add(lab);
      const front = new THREE.Vector3(Math.sin(d.rot), 0, Math.cos(d.rot));
      this.slots.push({ group: g, w: d.w, h: d.h, tiers: d.tiers, depth: d.depth, key: '', label: lab, pos: new THREE.Vector3(d.x, 0, d.z), front });
      const sh = new THREE.Mesh(this.blobGeo ??= (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })(), this.blobMat ??= new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.7, toneMapped: false }));
      sh.scale.set(d.w + 0.5, 1, d.depth + 0.9); sh.position.set(0, 0.012, 0.2); sh.renderOrder = 1; g.add(sh);
    });

    // ---- fridge bank on the left wall: real models are added in addModels(); the cool glow and its contact shadow live here
    blobs.push({ w: 1.7, d: 3.0, x: -3.7, z: 2.1, ry: 0 });
    addHalo(-3.5, 1.2, 2.1, 3.2, 0.4);

    // ---- counter with till and the owner as cashier (owner faces the shop and the camera)
    const ct = new THREE.Group(); ct.position.set(2.7, 0, -1.9); sc.add(ct);
    const CS = new Static();
    CS.box(2.8, 1.0, 0.8, 0xf4f1ea, 0, 0.5, 0, 0, { rough: 0.45 });
    CS.box(2.9, 0.08, 0.95, 0xc58f5c, 0, 1.04, 0.0, 0, { rough: 0.45 });
    CS.box(2.6, 0.04, 0.04, 0xffb25c, 0, 0.12, 0.42, 0, { emissive: 0xffa040, emI: 1.6 });
    CS.box(0.48, 0.3, 0.04, 0x23272f, -0.9, 1.3, -0.1);             // monitor
    CS.box(0.42, 0.24, 0.02, 0x3fa9c8, -0.9, 1.3, -0.07, 0, { emissive: 0x3fa9c8, emI: 0.8 });
    CS.box(0.22, 0.04, 0.16, 0xd8dce2, 0.45, 1.1, 0.15);            // card reader
    CS.box(0.34, 0.3, 0.22, 0xc59a63, 1.0, 1.23, 0.1);              // paper bag
    CS.cyl(0.1, 0.08, 0.16, 0xffffff, 1.3, 1.16, -0.1);
    CS.sphere(0.16, 0x4aa56a, 1.3, 1.35, -0.1, 0.9);
    CS.build(ct);
    blobs.push({ w: 3.4, d: 1.6, x: 2.7, z: -1.8, ry: 0 });
    this.owner = makePerson(0xf2efe6, 0xd9a07a, 0x2a1c14, { apron: true, bun: true, bag: 'paper' });
    this.owner.position.set(OWNER_HOME.x, 0, OWNER_HOME.z);
    sc.add(this.owner);
    addHalo(2.7, 1.4, -1.9, 2.6, 0.3);

    // ---- trees on the street (potted plants are real models, see addModels)
    const T = new Static();
    // planters with hedges along the pavement + street lamps
    for (const x of [-3.6, 3.6]) { T.box(2.0, 0.5, 0.7, 0xe8e6e0, x, 0.25, 5.0, 0, { rough: 0.5 }); T.box(1.9, 0.35, 0.6, 0x3a8a54, x, 0.65, 5.0, 0, { rough: 0.9 }); }
    for (const [x, z] of [[7.2, 7.2], [-7.2, 7.2], [7.2, -1]] as const) {
      T.cyl(0.05, 0.07, 3.4, 0x252d44, x, 1.7, z); T.sphere(0.2, 0xfff1cf, x, 3.5, z, 1, { emissive: 0xffd58a, emI: 2.2 });
      addHalo(x, 3.5, z, 2.8, 0.9);
    }
    const rr = this.rngFx;
    for (const [x, z, r] of [[-8.2, 5.2, 1.5], [-10.5, -1, 1.9], [9.8, -4, 1.8], [-8, -8, 2.2], [8.6, 9, 1.4], [9.2, 4.5, 1.6]] as const) {
      T.cyl(0.16, 0.24, 2.2, 0x3a2e26, x, 1.1, z);
      T.sphere(r, 0x1f4a37, x, 3.0, z, 0.9); T.sphere(r * 0.75, 0x2a6347, x + 0.5, 3.8, z - 0.2, 0.9); T.sphere(r * 0.6, 0x2f6e4c, x - 0.6, 3.5, z + 0.4, 0.9);
      for (let i = 0; i < 16; i++) {   // fairy lights in the branches
        const a2 = rr() * 6.28, h2 = 2.2 + rr() * 2.1, rad = r * (0.7 + rr() * 0.45) * (1.2 - (h2 - 2.2) * 0.12);
        T.sphere(0.055, 0xffe2a0, x + Math.cos(a2) * rad, h2 + 0.3, z + Math.sin(a2) * rad, 1, { emissive: 0xffd58a, emI: 2.6 });
      }
    }
    T.build(sc);

    // ---- walls: an "up" version (full height) and a "low" cut-away version for the walls that face the camera
    this.buildWalls(addHalo);

    // ---- door: dark frame, amber LED arch, glass leaves
    const D = new Static();
    D.box(0.1, 2.12, 0.34, 0x20283e, -1.05, 1.06, 4.15); D.box(0.1, 2.12, 0.34, 0x20283e, 1.05, 1.06, 4.15); D.box(2.2, 0.1, 0.34, 0x20283e, 0, 2.1, 4.15);
    D.box(0.05, 2.12, 0.05, 0xffb25c, -1.1, 1.06, 4.34, 0, { emissive: 0xffa040, emI: 2.4 });
    D.box(0.05, 2.12, 0.05, 0xffb25c, 1.1, 1.06, 4.34, 0, { emissive: 0xffa040, emI: 2.4 });
    D.box(2.25, 0.05, 0.05, 0xffb25c, 0, 2.16, 4.34, 0, { emissive: 0xffa040, emI: 2.4 });
    D.box(0.95, 2.0, 0.04, 0xbfe3ff, -0.5, 1.05, 4.15, 0, { opacity: 0.2, rough: 0.1 });
    D.box(0.95, 2.0, 0.04, 0xbfe3ff, 0.5, 1.05, 4.15, 0, { opacity: 0.2, rough: 0.1 });
    D.box(0.95, 2.0, 0.03, 0xffd9a0, 0, 1.05, 4.1, 0, { opacity: 0.18, emissive: 0xffc27a, emI: 0.8 });
    for (const x of [-0.5, 0.5]) D.box(0.04, 0.5, 0.04, 0xc8ccd4, x + (x < 0 ? 0.4 : -0.4), 1.0, 4.2, 0, { metal: 0.7, rough: 0.3 });
    D.build(sc);
    addHalo(0, 1.3, 4.5, 2.4, 0.3);

    this.decorate(addHalo, blobs);

    // ---- contact shadows (cheap ambient occlusion feel)
    const bt = blobTex();
    const bgeos: THREE.BufferGeometry[] = [];
    for (const b of blobs) {
      const g = new THREE.PlaneGeometry(b.w, b.d); g.rotateX(-Math.PI / 2); g.translate(b.x, 0.012, b.z);
      g.deleteAttribute('normal'); bgeos.push(g);
    }
    const bm = new THREE.Mesh(mergeGeometries(bgeos)!, new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, opacity: 0.7, toneMapped: false }));
    bm.renderOrder = 1; sc.add(bm);

    // ---- instanced product packs and their little labels
    const pg = new THREE.BoxGeometry(1, 1, 1);
    this.packs = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 }), MAX_PACKS);
    this.labelsInst = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), MAX_PACKS);
    this.packs.castShadow = false; this.packs.count = 0; this.labelsInst.count = 0;
    this.packs.frustumCulled = false; this.labelsInst.frustumCulled = false;
    sc.add(this.packs, this.labelsInst);

    sc.add(this.dirtGroup, this.garbageGroup, this.boxGroup);
  }


  private gl = new Map<string, Awaited<ReturnType<typeof loadModel>>>();
  /** Fetch the CC0 models (once, lazily), bake the props into a few merged meshes, and swap the stand-in people for real ones. */
  private async addModels() {
    const names = ['freezers-standing', 'pottedPlant', 'cash-register', 'shopping-basket', 'shopping-cart', 'display-fruit', 'display-bread', 'shelf-boxes', 'shelf-bags', 'kitchenCoffeeMachine', 'bottle-return', EMPLOYEE, ...CHARACTERS];
    const got = await Promise.all(names.map((n) => loadModel(n)));
    names.forEach((n, i) => this.gl.set(n, got[i]));
    const m = (n: string) => this.gl.get(n) ?? null;
    const B = new PropBatch();
    // fridge bank on the left wall (two glass-door units, fronts facing into the shop)
    for (const z of [1.45, 2.8]) B.add(m('freezers-standing'), -3.55, 0, z, Math.PI / 2, [1.35, 2.0, 1.35]);
    // plants: two big ones by the entrance outside, one in the shop
    B.add(m('pottedPlant'), -3.7 - 0.1, 0, 5.4, 0, 2.6); B.add(m('pottedPlant'), 3.45 - 0.1, 0, 5.4, 0, 2.6);
    B.add(m('pottedPlant'), -0.1, 0, -2.1, 0, 1.6); B.add(m('pottedPlant'), 3.3, 0, -3.4, 0, 1.7);
    // checkout: real cash register and a stack of baskets
    B.add(m('cash-register'), 2.05, 1.08, -1.86, Math.PI, 1.0);
    for (let i = 0; i < 3; i++) B.add(m('shopping-basket'), 3.5, 1.08 + i * 0.15, -1.9, 0.3 * i, 1.0);
    B.add(m('kitchenCoffeeMachine'), -3.9, 1.0, -3.55, Math.PI / 2, 1.6);
    // street front: fruit and bread stands, trolleys, bottle return
    B.add(m('display-fruit'), -1.95, 0, 5.75, 0, 2.3); B.add(m('display-fruit'), 1.95, 0, 5.75, 0.5, 2.3);
    B.add(m('shopping-cart'), -0.2, 0, 6.2, -0.4, 2.2); B.add(m('shopping-cart'), 0.4, 0, 6.35, -0.2, 2.2);
    B.add(m('bottle-return'), 4.6, 0, 3.4, -Math.PI / 2, 1.5);
    // overflow stock on top of the back-wall shelves
    [-2.88, -1.44, 0, 1.44, 2.88].forEach((x, i) => B.add(m(i % 2 ? 'shelf-bags' : 'shelf-boxes'), x, 2.1, -3.62, 0, [1.65, 0.8, 1.2]));
    B.build(this.scene);
    // the cool glow in the glass doors
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glass.position.set(-3.0, 1.0, 2.1); glass.rotation.y = Math.PI / 2; this.scene.add(glass);
    // people
    const emp = m(EMPLOYEE);
    if (emp) {
      const p = makeKenneyPerson(emp, 1.55);
      p.g.position.copy(this.owner.position); p.g.rotation.copy(this.owner.rotation);
      this.scene.remove(this.owner); this.owner = p.g; this.ownerP = p; this.scene.add(p.g);
    }
    this.kenneyReady = CHARACTERS.every((n) => m(n));
    if (this.kenneyReady) for (const w of this.walkers) if (!w.p) this.swapWalker(w);
    this.models = true;
  }
  private swapWalker(w: Walker) {
    const gl = this.gl.get(CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)]);
    if (!gl) return;
    const p = makeKenneyPerson(gl, 1.4 + Math.random() * 0.2);
    p.g.position.copy(w.g.position); p.g.rotation.copy(w.g.rotation);
    this.scene.remove(w.g); w.g = p.g; w.p = p; this.scene.add(p.g);
  }

  /** Coffee corner, hanging plants, signs, light pools, neighbouring buildings. */
  private decorate(addHalo: (x: number, y: number, z: number, s: number, op?: number) => void, blobs: { w: number; d: number; x: number; z: number; ry: number }[]) {
    const sc = this.scene;
    const pool = (x: number, z: number, sx: number, sz: number, op: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshBasicMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); m.renderOrder = 2; sc.add(m); m.userData.base = op; this.halos.push(m as unknown as THREE.Sprite);
    };
    for (const [x, z] of [[-2.1, -1.4], [2.0, -1.1], [-1.9, 2.4], [1.2, 2.6]] as const) pool(x, z, 4.6, 3.8, 0.2);
    pool(2.7, -0.8, 3.4, 2.2, 0.2);

    // ---- coffee corner on the left wall, back end: counter, two machines, grinder, cups, lit cup sign
    const C = new Static();
    const cx = -3.9, cz = -3.2;
    C.box(0.5, 0.95, 1.15, 0xf2eee6, cx, 0.475, cz, 0, { rough: 0.4 });
    C.box(0.56, 0.06, 1.2, 0x9a6a40, cx, 0.98, cz, 0, { rough: 0.4 });
    C.box(0.5, 0.03, 1.15, 0xffb25c, cx, 0.1, cz + 0.02, 0, { emissive: 0xffa040, emI: 1.6 });
    for (const dz of [-0.3, 0.12]) {
      C.box(0.36, 0.46, 0.34, 0x2b2f3a, cx - 0.04, 1.24, cz + dz, 0, { metal: 0.5, rough: 0.35 });
      C.box(0.38, 0.06, 0.36, 0xcfd3da, cx - 0.04, 1.5, cz + dz, 0, { metal: 0.8, rough: 0.25 });
      C.box(0.04, 0.06, 0.2, 0x6fe0c8, cx + 0.16, 1.28, cz + dz, 0, { emissive: 0x4fe0c0, emI: 1.6 });
      C.box(0.08, 0.12, 0.08, 0xcfd3da, cx + 0.14, 1.08, cz + dz, 0, { metal: 0.8, rough: 0.3 });
    }
    C.cyl(0.06, 0.05, 0.1, 0xffffff, cx + 0.1, 1.06, cz + 0.42); C.cyl(0.06, 0.05, 0.1, 0xffffff, cx + 0.1, 1.06, cz + 0.52);
    C.box(0.2, 0.32, 0.2, 0x3a2e26, cx - 0.04, 1.14, cz + 0.42);
    C.build(sc);
    blobs.push({ w: 1.0, d: 1.6, x: cx + 0.1, z: cz, ry: 0 });
    const cupTex = canvasTex(128, 128, (c) => {
      c.fillStyle = '#2a2f3d'; c.beginPath(); c.roundRect(2, 2, 124, 124, 22); c.fill();
      c.strokeStyle = '#ffd9a0'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(34, 62); c.lineTo(34, 84); c.quadraticCurveTo(34, 98, 52, 98); c.lineTo(70, 98); c.quadraticCurveTo(88, 98, 88, 84); c.lineTo(88, 62); c.closePath(); c.stroke();
      c.beginPath(); c.moveTo(88, 68); c.quadraticCurveTo(106, 68, 104, 82); c.quadraticCurveTo(102, 92, 86, 90); c.stroke();
      c.lineWidth = 5; for (const x of [46, 62, 78]) { c.beginPath(); c.moveTo(x, 50); c.quadraticCurveTo(x - 8, 40, x, 32); c.quadraticCurveTo(x + 8, 24, x, 16); c.stroke(); }
    });
    const cup = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: cupTex, toneMapped: false }));
    cup.position.set(-4.08, 2.05, cz); cup.rotation.y = Math.PI / 2; sc.add(cup);
    addHalo(-4.0, 2.05, cz, 1.8, 0.45);
    const coffeeLight = new THREE.PointLight(0xffb870, 4, 4, 1.8); coffeeLight.position.set(-3.5, 1.9, cz); sc.add(coffeeLight);

    // ---- hanging plants on the back and left walls
    const H = new Static();
    for (const [x, z, rot] of [[-2.2, -3.78, 0], [0.7, -3.78, 0], [2.4, -3.78, 0], [-4.05, -0.6, 1], [-4.05, 1.0, 1]] as const) {
      const hx = x, hz = z;
      if (rot) H.box(0.3, 0.04, 0.04, 0x252d44, hx - 0.1, 2.88, hz); else H.box(0.04, 0.04, 0.3, 0x252d44, hx, 2.88, hz - 0.1);
      H.cyl(0.012, 0.012, 0.3, 0x252d44, hx, 2.74, hz);
      H.cyl(0.2, 0.13, 0.2, 0xf1efe9, hx, 2.56, hz, { rough: 0.5 });
      for (let i = 0; i < 9; i++) {
        const a2 = i * 0.7, len = 0.35 + (i % 4) * 0.18;
        H.sphere(0.1, i % 2 ? 0x3f9a5e : 0x57b36e, hx + Math.cos(a2) * 0.2, 2.5 - len / 2, hz + Math.sin(a2) * 0.2, 1 + len * 2.2);
      }
      H.sphere(0.17, 0x57b36e, hx, 2.66, hz, 0.45);
    }
    H.build(sc);

    // ---- "Checkout" sign over the till, on the back wall
    const coTex = canvasTex(256, 64, (c) => {
      c.fillStyle = '#2a2f3d'; c.beginPath(); c.roundRect(0, 0, 256, 64, 14); c.fill();
      c.strokeStyle = '#ffd9a0'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(16, 20); c.lineTo(26, 20); c.lineTo(34, 42); c.lineTo(58, 42); c.lineTo(63, 26); c.lineTo(30, 26); c.stroke();
      c.fillStyle = '#ffd9a0'; c.beginPath(); c.arc(40, 52, 3.5, 0, 7); c.arc(54, 52, 3.5, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = '800 34px -apple-system, Helvetica, Arial, sans-serif'; c.textBaseline = 'middle'; c.fillText('Checkout', 80, 34);
    });
    const co = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshBasicMaterial({ map: coTex, toneMapped: false }));
    co.position.set(2.6, 2.62, -3.97); sc.add(co);
    addHalo(2.6, 2.62, -3.8, 2.2, 0.3);

    // ---- neighbouring buildings with lit windows (the street at dusk)
    const winTex = canvasTex(128, 256, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, 128, 256);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) if (this.rngFx() < 0.55) { c.fillStyle = this.rngFx() < 0.7 ? '#ffd08a' : '#bfe0ff'; c.fillRect(8 + x * 20, 8 + y * 20, 11, 13); }
    });
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
    const bmat = new THREE.MeshStandardMaterial({ color: 0x1b2340, roughness: 0.9, emissive: 0xffc27a, emissiveMap: winTex, emissiveIntensity: 0.7 });
    bmat.userData.base = 0.9; AMBER_EMISSIVE.push(bmat);
    for (const [x, z, w, h, d] of [[-16, -20, 8, 9, 6], [-6, -26, 9, 12, 6], [6, -24, 9, 8, 6], [17, -19, 8, 10, 6], [-27, -2, 6, 8, 9], [28, 0, 6, 10, 9], [-26, 14, 8, 8, 6], [26, 16, 8, 9, 6]] as const) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bmat); m.position.set(x, h / 2 - 0.4, z); sc.add(m);
    }
  }

  private buildWalls(addHalo: (x: number, y: number, z: number, s: number, op?: number) => void) {
    const defs = [
      { kind: 'back', len: 8.4, x: 0, z: -4.15, n: [0, -1] },
      { kind: 'left', len: 8.4, x: -4.2, z: 0, n: [-1, 0] },
      { kind: 'right', len: 8.4, x: 4.2, z: 0, n: [1, 0] },
      { kind: 'front', len: 8.4, x: 0, z: 4.15, n: [0, 1] },
    ];
    const WALL = 0xc9ad88;
    for (const d of defs) {
      const mk = () => { const g = new THREE.Group(); g.position.set(d.x, 0, d.z); g.rotation.y = Math.atan2(d.n[0], d.n[1]); this.scene.add(g); return g; };
      const up = mk(), low = mk();
      const L = d.len;
      const front = d.kind === 'front';
      // ---- full-height version
      const U = new Static();
      if (front) { U.box(3.1, 3, 0.3, WALL, -2.65, 1.5, 0); U.box(3.1, 3, 0.3, WALL, 2.65, 1.5, 0); }
      else U.box(L, 3, 0.3, WALL, 0, 1.5, 0);
      U.box(L, 0.18, 0.34, 0xc9c6bf, 0, 0.09, 0);
      U.box(L - 0.2, 0.06, 0.05, 0xffc27a, 0, 2.82, -0.17, 0, { emissive: 0xffb25c, emI: 1.6 });
      U.build(up);
      // ---- cut-away version
      const Lo = new Static();
      if (front) {
        // facade: stone plinth, shop windows with mullions and a warm interior veil, a dark sign band, neon trim top and bottom
        for (const sx of [-1, 1]) {
          const cx = sx * 2.65;
          Lo.box(3.1, 0.32, 0.3, 0x3d4358, cx, 0.16, 0, 0, { rough: 0.5 });
          Lo.box(3.1, 0.92, 0.04, 0xcfe9ff, cx, 0.78, 0.02, 0, { opacity: 0.16, rough: 0.05 });
          Lo.box(4.1, 0.9, 0.03, 0xffd9a0, cx, 0.78, -0.02, 0, { opacity: 0.3, emissive: 0xffc27a, emI: 0.9, rough: 0.2 });
          for (let i = 0; i <= 3; i++) Lo.box(0.07, 0.95, 0.1, 0x1d2236, cx - 1.55 + i * 1.033, 0.78, 0.02, 0, { metal: 0.4, rough: 0.4 });
          Lo.box(3.1, 0.07, 0.12, 0x1d2236, cx, 0.3, 0.02); Lo.box(3.1, 0.07, 0.12, 0x1d2236, cx, 1.25, 0.02);
          Lo.box(3.1, 0.88, 0.3, 0x464c60, cx, 1.68, 0, 0, { rough: 0.45 });                                     // sign band
          Lo.box(3.1, 0.06, 0.36, 0xffa040, cx, 1.24, 0.04, 0, { emissive: 0xffa040, emI: 1.9 });                // neon under the band
          Lo.box(3.1, 0.06, 0.36, 0xffa040, cx, 2.12, 0.04, 0, { emissive: 0xffa040, emI: 1.9 });                // neon on top
          Lo.box(0.06, 0.88, 0.36, 0xffa040, sx * 1.1, 1.68, 0.04, 0, { emissive: 0xffa040, emI: 2.2 });
        }
      } else if (d.kind === 'right') {
        Lo.box(L, 0.45, 0.3, 0xe4e2dc, 0, 0.225, 0);
        Lo.box(L, 0.07, 0.36, 0xffc27a, 0, 1.52, 0.02, 0, { emissive: 0xffa040, emI: 2.0 });
        Lo.box(L, 1.0, 0.05, 0xcfe9ff, 0, 1.0, 0, 0, { opacity: 0.16, rough: 0.1 });
        Lo.box(L - 0.1, 0.95, 0.03, 0xffd9a0, 0, 1.0, -0.04, 0, { opacity: 0.28, emissive: 0xffc27a, emI: 0.9, rough: 0.2 });
        for (let i = 0; i <= 4; i++) Lo.box(0.07, 1.1, 0.1, 0x2a3350, -L / 2 + i * (L / 4), 1.0, 0);
        Lo.box(L, 0.06, 0.12, 0x2a3350, 0, 1.5, 0);
      } else {
        Lo.box(L, 1.1, 0.3, 0x6a6a72, 0, 0.55, 0);
        Lo.box(L, 0.07, 0.36, 0xffc27a, 0, 1.12, 0.02, 0, { emissive: 0xffa040, emI: 2.0 });
      }
      Lo.build(low);
      this.walls.push({ up, low, normal: new THREE.Vector3(d.n[0], 0, d.n[1]), pos: new THREE.Vector3(d.x, 0, d.z) });
      // halos along the lit strips
      if (front) for (let i = -3; i <= 3; i += 2) { if (Math.abs(i) > 0.5) addHalo(i * 1.0, 1.3, 4.35, 1.3, 0.22); }
      if (d.kind === 'right') for (let i = -3; i <= 3; i += 2) addHalo(4.25, 1.55, i * 1.2, 1.3, 0.2);
      if (d.kind === 'back') for (let i = -3; i <= 3; i += 2) addHalo(i, 2.75, -3.9, 1.6, 0.35);
    }
    // ---- shop sign on the front facade (the player's own shop name)
    this.signTex = canvasTex(512, 128, () => {});
    const signMat = new THREE.MeshBasicMaterial({ map: this.signTex, toneMapped: false, transparent: true });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.85), signMat);
    sign.position.set(-2.65, 1.68, 0.2);
    // the sign lives on the cut-away front wall (index 3)
    this.walls[3].low.add(sign);
    this.walls[3].up.add(sign.clone());
    this.walls[3].up.children[this.walls[3].up.children.length - 1].position.set(-2.65, 2.2, 0.2);
    addHalo(-2.65, 1.7, 4.6, 3.6, 0.16);
  }

  setShopName(name: string) {
    const n = (name || 'Corner Shop').trim().slice(0, 18);
    if (n === this.signName) return;
    this.signName = n;
    const cv = this.signTex.image as HTMLCanvasElement;
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, 512, 128);
    c.shadowColor = 'rgba(255,160,60,.9)'; c.shadowBlur = 14;
    c.strokeStyle = '#ffb25c'; c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(16, 38); c.lineTo(38, 38); c.lineTo(54, 84); c.lineTo(104, 84); c.lineTo(114, 52); c.lineTo(46, 52); c.stroke();
    c.fillStyle = '#ffb25c'; c.beginPath(); c.arc(64, 102, 7, 0, 7); c.arc(96, 102, 7, 0, 7); c.fill();
    c.shadowBlur = 0; c.textBaseline = 'middle'; c.textAlign = 'left';
    const words = n.split(' '); const w1 = words[0], w2 = words.slice(1).join(' ');
    let fs = 70; const font = () => `800 ${fs}px -apple-system, Helvetica, Arial, sans-serif`;
    c.font = font();
    while (c.measureText(n).width > 360 && fs > 24) { fs -= 4; c.font = font(); }
    c.shadowColor = 'rgba(255,255,255,.35)'; c.shadowBlur = 6;
    c.fillStyle = w2 ? '#ffffff' : '#ffd9a0'; c.fillText(w1, 132, 66);
    if (w2) { const x = 132 + c.measureText(w1 + ' ').width; c.shadowColor = 'rgba(255,150,40,.8)'; c.fillStyle = '#ffb030'; c.fillText(w2, x, 66); }
    this.signTex.needsUpdate = true;
  }

  private nameTexture(pid: string): THREE.CanvasTexture {
    let t = this.nameTex.get(pid);
    if (!t) {
      const p = PRODUCT_BY_ID[pid];
      t = canvasTex(256, 40, (c) => {
        c.fillStyle = 'rgba(32,40,62,0.92)'; c.beginPath(); c.roundRect(0, 0, 256, 40, 12); c.fill();
        c.fillStyle = '#' + p.color.toString(16).padStart(6, '0'); c.beginPath(); c.arc(22, 20, 9, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.font = '700 24px -apple-system, Helvetica, Arial, sans-serif'; c.textBaseline = 'middle'; c.fillText(p.name, 42, 21);
      });
      this.nameTex.set(pid, t);
    }
    return t;
  }

  // ---------- reacting to the game ----------
  private setPacks(shelves: (string | null)[], fill: number[]) {
    let n = 0;
    const col = new THREE.Color();
    const key = shelves.map((p, i) => `${p}:${Math.round(Math.max(0, Math.min(1, fill[i] ?? 0)) * 10)}`).join(',');
    if (key === this.packKey) return;
    this.packKey = key;
    this.rng = (() => { let a = 777; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
    shelves.forEach((pid, i) => {
      const sl = this.slots[i];
      const lab = sl.label.material as THREE.MeshBasicMaterial;
      sl.label.visible = !!pid;
      if (!pid) return;
      lab.map = this.nameTexture(pid); lab.needsUpdate = true;
      const base = new THREE.Color(PRODUCT_BY_ID[pid].color);
      const pw = 0.17, perTier = Math.floor((sl.w - 0.2) / (pw + 0.02));
      const tierH = (sl.h - 0.25) / sl.tiers;
      const total = perTier * sl.tiers;
      const cnt = Math.ceil((Math.round(Math.max(0, Math.min(1, fill[i] ?? 0)) * 10) / 10) * total);
      sl.group.updateMatrixWorld(true);
      for (let k = 0; k < cnt && n < MAX_PACKS; k++) {
        const tier = Math.floor(k / perTier), c = k % perTier;
        const h = 0.2 + this.rng() * 0.1;
        const x = -((perTier - 1) * (pw + 0.02)) / 2 + c * (pw + 0.02);
        const y = 0.14 + tier * tierH + h / 2 + 0.02;
        this.tmpM.compose(new THREE.Vector3(x, y, 0.02), new THREE.Quaternion(), new THREE.Vector3(pw, h, sl.depth * 0.6));
        this.tmpM.premultiply(sl.group.matrixWorld);
        this.packs.setMatrixAt(n, this.tmpM);
        if (this.rng() < 0.45) col.setHSL(PACK_HUES[Math.floor(this.rng() * PACK_HUES.length)], 0.78, 0.5);
        else { col.copy(base); const hsl = { h: 0, s: 0, l: 0 }; col.getHSL(hsl); col.setHSL(hsl.h + (this.rng() - 0.5) * 0.08, Math.min(1, hsl.s * 0.6 + 0.45), Math.min(0.58, Math.max(0.38, hsl.l * 0.8))); }
        this.packs.setColorAt(n, col);
        // a light label stripe on the front of each pack
        this.tmpM.compose(new THREE.Vector3(x, y + h * 0.05, 0.02 + sl.depth * 0.3 + 0.005), new THREE.Quaternion(), new THREE.Vector3(pw * 0.8, h * 0.4, 0.01));
        this.tmpM.premultiply(sl.group.matrixWorld);
        this.labelsInst.setMatrixAt(n, this.tmpM);
        n++;
      }
    });
    this.packs.count = n; this.labelsInst.count = n;
    this.packs.instanceMatrix.needsUpdate = true; this.labelsInst.instanceMatrix.needsUpdate = true;
    if (this.packs.instanceColor) this.packs.instanceColor.needsUpdate = true;
  }
  private packKey = '';
  private blobGeo?: THREE.PlaneGeometry;
  private blobMat?: THREE.MeshBasicMaterial;

  update(opts: {
    shelves: (string | null)[]; fill: number[]; dirt: number; garbage: number; boxes: number; hour: number; open: boolean;
    perHour: number; shopName?: string;
  }) {
    this.live = { open: opts.open, perHour: opts.perHour };
    if (opts.open !== this.isOpen) { this.isOpen = opts.open; this.lookHour = -1; }
    if (opts.shopName) this.setShopName(opts.shopName);
    for (let i = 0; i < this.slots.length; i++) this.slots[i].group.visible = i < opts.shelves.length;
    this.setPacks(opts.shelves, opts.fill);
    const dirtN = Math.round(opts.dirt / 12);
    if (dirtN !== this.cache.dirt) {
      this.cache.dirt = dirtN; this.dirtGroup.clear();
      for (let i = 0; i < dirtN; i++) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.25 + (i % 3) * 0.12, 8), new THREE.MeshBasicMaterial({ color: 0x8a7a66, transparent: true, opacity: 0.5 }));
        m.rotation.x = -Math.PI / 2; m.position.set(-3 + ((i * 2.37) % 6.4), 0.02, -2 + ((i * 1.91) % 5.6)); this.dirtGroup.add(m);
      }
    }
    const garbN = Math.round(opts.garbage / 25);
    if (garbN !== this.cache.garbage) {
      this.cache.garbage = garbN; this.garbageGroup.clear();
      for (let i = 0; i < garbN; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 7), new THREE.MeshStandardMaterial({ color: 0x2b3040, roughness: 0.5 }));
        b.scale.y = 0.85; b.position.set(1.0 + (i % 2) * 0.55, 0.28 + Math.floor(i / 2) * 0.4, 3.95 - (i % 3) * 0.05); b.castShadow = true; this.garbageGroup.add(b);
      }
    }
    if (opts.boxes !== this.cache.boxes) {
      this.cache.boxes = opts.boxes; this.boxGroup.clear();
      const S = new Static();
      for (let i = 0; i < Math.min(8, opts.boxes); i++) S.box(0.6, 0.45, 0.5, 0xc59a63, 2.0 + (i % 3) * 0.7, 0.22 + Math.floor(i / 3) * 0.46, 3.95 - Math.floor(i / 3) * 0.05);
      S.build(this.boxGroup);
    }
    this.applyLook(opts.hour);
  }

  private isOpen = true;
  private lookHour = -1;
  private applyLook(hour: number) {
    if (Math.abs(hour - this.lookHour) < 0.01) return;
    this.lookHour = hour;
    let a = LOOKS[0], b = LOOKS[1];
    for (let i = 0; i < LOOKS.length - 1; i++) if (hour >= LOOKS[i].h && hour <= LOOKS[i + 1].h) { a = LOOKS[i]; b = LOOKS[i + 1]; break; }
    const k = (hour - a.h) / Math.max(0.0001, b.h - a.h);
    const s = k * k * (3 - 2 * k);
    const mix = (x: number, y: number) => x + (y - x) * s;
    const mc = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), s);
    this.scene.background = mc(a.bg, b.bg);
    (this.scene.fog as THREE.Fog).color.copy(mc(a.fog, b.fog));
    this.hemi.color.copy(mc(a.sky, b.sky)); this.hemi.groundColor.copy(mc(a.gnd, b.gnd)); this.hemi.intensity = mix(a.hemi, b.hemi);
    this.sun.color.copy(mc(a.sun, b.sun)); this.sun.intensity = mix(a.sunI, b.sunI);
    this.renderer.toneMappingExposure = mix(a.exp, b.exp);
    this.scene.environmentIntensity = mix(a.env, b.env);
    const led = mix(a.led, b.led), halo = mix(a.halo, b.halo);
    for (const m of AMBER_EMISSIVE) m.emissiveIntensity = (m.userData.base as number) * (led / 1.3);
    for (const h of this.halos) {
      const mt = h.material as THREE.SpriteMaterial | THREE.MeshBasicMaterial;
      mt.opacity = (h.userData.base ?? 0.5) * halo * (this.quality >= 2 ? 0 : this.quality === 1 ? 1 : 0.3);
    }
    const day = 1 - Math.min(1, halo);
    this.amberOutside.intensity = 6 * (0.35 + 0.65 * halo);
    const lit = this.isOpen ? 1 : 0.45;
    this.lights.forEach((l) => (l.intensity = (5.2 * (0.5 + 0.5 * halo) + day * 1.5) * lit));
    this.hemi.intensity *= this.isOpen ? 1 : 0.8;
    const sky = mc(a.bg, b.bg).getStyle();
    document.documentElement.style.setProperty('--sky-top', sky);
    document.documentElement.style.setProperty('--sky-bottom', sky);
  }

  /** Make a few customers rush to the counter (when you serve in person). */
  rush(n: number) { for (let i = 0; i < n; i++) this.spawn(true); }

  private spawn(queue = false, browseAt?: THREE.Vector3) {
    if (this.walkers.length >= 9) return;
    const r = () => Math.random();
    const bags = ['tote', 'backpack', 'basket', undefined] as const;
    const g = makePerson(SHIRTS[Math.floor(r() * SHIRTS.length)], SKINS[Math.floor(r() * SKINS.length)], HAIRS[Math.floor(r() * HAIRS.length)], {
      bag: bags[Math.floor(r() * 4)], bun: r() < 0.15, ponytail: r() < 0.15, long: r() < 0.25, glasses: r() < 0.2,
      skirt: r() < 0.2 ? [0x6b4f7a, 0x3f6a8a, 0x8a4a4a][Math.floor(r() * 3)] : undefined, cap: r() < 0.2 ? SHIRTS[Math.floor(r() * SHIRTS.length)] : undefined,
      pants: [0x35405c, 0x4a3f36, 0x2c3144, 0x5a6478][Math.floor(r() * 4)], jacket: r() < 0.4 ? [0x4f6b52, 0x6b4f3f, 0x3f4f7a][Math.floor(r() * 3)] : undefined,
      trim: SHIRTS[Math.floor(r() * SHIRTS.length)],
    });
    g.position.copy(browseAt ?? new THREE.Vector3(-0.4 + r() * 0.4, 0, 4.9));
    this.scene.add(g);
    const w: Walker = { g, stage: 'in', target: new THREE.Vector3(), wait: 0, speed: 1.3 + r() * 0.5, bob: r() * 6 };
    if (queue) { w.stage = 'queue'; w.target.copy(QUEUE(this.queueLen())); } else this.pickShelf(w);
    this.walkers.push(w);
    if (this.kenneyReady) this.swapWalker(w);
  }
  private queueLen() { return this.walkers.filter((w) => w.stage === 'queue' || w.stage === 'pay').length; }
  private pickShelf(w: Walker) {
    const live = this.slots.filter((x) => x.group.visible);
    const sl = live[Math.floor(Math.random() * live.length)] ?? this.slots[0];
    const off = sl.front.clone().multiplyScalar(sl.depth / 2 + 0.55);
    w.target.set(sl.pos.x + off.x + (sl.front.z ? (Math.random() - 0.5) * 1.0 : 0), 0, sl.pos.z + off.z + (sl.front.x ? (Math.random() - 0.5) * 1.0 : 0));
    w.stage = 'in';
  }
  /** Customers already browsing when you arrive, so an open shop never looks empty. */
  seedCustomers(n: number) {
    for (let i = 0; i < n; i++) {
      const live = this.slots.filter((x) => x.group.visible);
      const sl = live[(i * 3 + 1) % live.length] ?? this.slots[0];
      const p = sl.pos.clone().add(sl.front.clone().multiplyScalar(sl.depth / 2 + 0.55));
      this.spawn(false, p);
      const w = this.walkers[this.walkers.length - 1];
      if (w) { w.target.copy(p); w.g.rotation.y = Math.atan2(-sl.front.x, -sl.front.z); w.wait = -3 - i * 2; }
    }
    // one customer already at the till being served
    this.spawn(true, PAY.clone()); const w = this.walkers[this.walkers.length - 1]; if (w) { w.stage = 'pay'; w.target.copy(PAY); w.wait = -1; }
  }

  private stepWalkers(dt: number) {
    if (!this.live.open) for (const w of this.walkers) if (w.stage !== 'out') { w.stage = 'out'; w.target.set(-0.4, 0, 5.4); w.wait = 0; }
    if (this.live.open) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        const per = Math.max(2, this.live.perHour);
        this.spawnIn = Math.max(2.5, 40 / per) * (0.7 + Math.random() * 0.6);
      }
    }
    for (const w of [...this.walkers]) {
      const pos = w.g.position;
      const to = w.target.clone().sub(pos); to.y = 0;
      const dist = to.length();
      w.bob += dt * 9;
      if (w.p) { setMoving(w.p, dist > 0.08); w.p.mixer.update(dt); }
      if (dist > 0.08) {
        to.normalize();
        pos.addScaledVector(to, Math.min(dist, w.speed * dt));
        w.g.rotation.y = Math.atan2(to.x, to.z);
        if (!w.p) w.g.position.y = Math.abs(Math.sin(w.bob)) * 0.04;
      } else {
        w.wait += dt;
        if (w.stage === 'in' && w.wait > 2.5) { w.wait = 0; w.stage = 'queue'; w.target.copy(QUEUE(this.queueLen())); }
        else if (w.stage === 'queue' && w.wait > 0.4) {
          const idx = this.walkers.filter((x) => x.stage === 'queue' || x.stage === 'pay');
          if (idx[0] === w) { w.stage = 'pay'; w.wait = 0; w.target.copy(PAY); }
        } else if (w.stage === 'pay' && w.wait > 1.6) { w.stage = 'out'; w.wait = 0; w.target.set(-0.4, 0, 5.4); }
        else if (w.stage === 'out') { this.scene.remove(w.g); this.walkers.splice(this.walkers.indexOf(w), 1); }
      }
      if (w.stage === 'pay' && dist <= 0.08) w.g.rotation.y = Math.PI; // face the cashier (she is behind the counter, to the back)
    }
  }

  private tidy = { i: 0, wait: 0 };
  private tidyStop() { return TIDY_STOPS[this.tidy.i % TIDY_STOPS.length]; }
  private stepOwner(dt: number, now: number) {
    const op = this.ownerP;
    if (op) {
      const target = this.live.open ? OWNER_HOME : this.tidyStop();
      const to = target.clone().sub(this.owner.position); to.y = 0;
      const d = to.length();
      setMoving(op, d > 0.08); op.mixer.update(dt);
      if (d > 0.08) { to.normalize(); this.owner.position.addScaledVector(to, (this.live.open ? 1.4 : 0.9) * dt); this.owner.rotation.y = Math.atan2(to.x, to.z); }
      else if (this.live.open) this.owner.rotation.y = 0;
      else { this.tidy.wait += dt; this.owner.rotation.y += Math.sin(now / 120) * 0.04; if (this.tidy.wait > 2.5) { this.tidy.wait = 0; this.tidy.i++; } }
      return;
    }
    const home = OWNER_HOME;
    if (this.live.open) {
      const to = home.clone().sub(this.owner.position); to.y = 0;
      if (to.length() > 0.05) { to.normalize(); this.owner.position.addScaledVector(to, 1.4 * dt); this.owner.rotation.y = Math.atan2(to.x, to.z); }
      else { this.owner.rotation.y = 0; this.owner.position.y = Math.sin(now / 600) * 0.008; }
      return;
    }
    // closed: the owner tidies up the shop floor
    const stops = TIDY_STOPS;
    const t = stops[this.tidy.i % stops.length];
    const to = t.clone().sub(this.owner.position); to.y = 0;
    if (to.length() > 0.08) { to.normalize(); this.owner.position.addScaledVector(to, 0.9 * dt); this.owner.rotation.y = Math.atan2(to.x, to.z); this.owner.position.y = Math.abs(Math.sin(now / 160)) * 0.03; }
    else { this.tidy.wait += dt; this.owner.rotation.y += Math.sin(now / 120) * 0.04; if (this.tidy.wait > 2.5) { this.tidy.wait = 0; this.tidy.i++; } }
  }

  private setQuality(q: number) {
    if (q === this.quality) return;
    this.quality = q;
    this.renderer.setPixelRatio(q <= 0 ? Math.min(window.devicePixelRatio, 1.75) : q === 1 ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.sun.castShadow = q < 2;
    if (q <= 0) this.ensureComposer();
    if (this.reflector) this.reflector.visible = q <= 0;
    this.resize();
    this.lookHour = -1; // re-apply halos and glow levels
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const ms = now - this.last;
    this.last = now;
    if (ms > this.maxFrameMs && this.frames > 5) this.maxFrameMs = ms;
    this.frames++;
    // adaptive quality: drop effects if the frame rate stays low
    this.fpsAcc.t += ms; this.fpsAcc.n++;
    if (this.fpsAcc.t > 2000) {
      this.fps = (this.fpsAcc.n * 1000) / this.fpsAcc.t;
      this.fpsByQuality[this.quality] = this.fps;
      if (this.adaptive && !document.hidden && this.fps < 26 && this.quality < 2 && ms < 500) this.setQuality(this.quality + 1);
      this.fpsAcc = { t: 0, n: 0 };
    }
    const dt = Math.min(0.1, ms / 1000);
    this.controls.update();
    this.stepWalkers(dt);
    this.stepOwner(dt, now);
    const cam = this.camera.position;
    for (const w of this.walls) {
      const toCam = cam.clone().sub(w.pos); toCam.y = 0; toCam.normalize();
      const facing = toCam.dot(w.normal) > 0.1;
      w.up.visible = !facing; w.low.visible = facing;
    }
    if (this.quality <= 0 && this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  };

  dispose() { cancelAnimationFrame(this.raf); this.renderer.dispose(); }
}
