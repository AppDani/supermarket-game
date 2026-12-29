// The 3D shop: a bright, modern corner shop at evening, seen from above at an angle.
// Turn with one finger, zoom with a pinch. Placeholder-quality models built from simple shapes,
// but lit warmly with soft shadows. Static geometry is merged and product packs are instanced.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAX_SLOTS, PRODUCT_BY_ID } from '../sim/data';

// ---------- helpers ----------
interface MatOpts { rough?: number; metal?: number; emissive?: number; emI?: number; opacity?: number }

/** Collects geometry by material and merges it, so a whole shop costs a handful of draw calls. */
const AMBER_EMISSIVE: THREE.MeshStandardMaterial[] = [];
class Static {
  private groups = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>();
  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0, o: MatOpts = {}) {
    const g = geo.index ? geo : geo;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const key = [color, o.rough ?? 0.7, o.metal ?? 0, o.emissive ?? -1, o.emI ?? 0, o.opacity ?? 1].join('|');
    let grp = this.groups.get(key);
    if (!grp) {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0 });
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

const SHIRTS = [0xd1553f, 0x3f7fd1, 0x7a5fc4, 0xe0a13a, 0x3aa59a, 0xc2548a];
const SKINS = [0xe8b894, 0xc98d63, 0x8d5a3b, 0xf2cfae];
const HAIRS = [0x2a2018, 0x5a3a22, 0x1c1c24, 0x9a7a4a];

type PersonOpts = { apron?: boolean; bun?: boolean; bag?: 'tote' | 'backpack' | 'basket'; cap?: number; ponytail?: boolean; pants?: number; jacket?: number; trim?: number };
function makePerson(shirt: number, skin: number, hair: number, o: PersonOpts = {}): THREE.Group {
  const s = new Static();
  const pants = o.pants ?? 0x35405c;
  // rounded low-poly figure: round head, tapered body, legs with shoes, arms with hands, optional bag or cap
  const cap = (r: number, l: number, color: number, x: number, y: number, z: number, rx = 0, rz = 0, sx = 1) => {
    const g = new THREE.CapsuleGeometry(r, l, 3, 8);
    g.scale(sx, 1, 1); g.rotateX(rx); g.rotateZ(rz);
    s.add(g, color, x, y, z, 0, { rough: 0.6 });
  };
  cap(0.08, 0.26, pants, -0.09, 0.3, 0); cap(0.08, 0.26, pants, 0.09, 0.3, 0);
  s.box(0.13, 0.07, 0.22, 0xf2f2f0, -0.09, 0.04, 0.04); s.box(0.13, 0.07, 0.22, 0xf2f2f0, 0.09, 0.04, 0.04); // shoes
  s.add(new THREE.CylinderGeometry(0.17, 0.2, 0.2, 10), pants, 0, 0.58, 0, 0, { rough: 0.6 });                 // hips
  s.add(new THREE.CylinderGeometry(0.2, 0.17, 0.42, 10), o.jacket ?? shirt, 0, 0.88, 0, 0, { rough: 0.6 });      // torso (tapered)
  if (o.jacket !== undefined) s.box(0.1, 0.36, 0.02, shirt, 0, 0.88, 0.2);                                       // shirt showing under a jacket
  s.add(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 8), skin, 0, 1.12, 0);                                      // neck
  cap(0.06, 0.28, o.jacket ?? shirt, -0.27, 0.85, 0.04, 0.35, 0.12); cap(0.06, 0.28, o.jacket ?? shirt, 0.27, 0.85, 0.04, 0.35, -0.12); // arms swing forward
  s.sphere(0.055, skin, -0.3, 0.68, 0.14); s.sphere(0.055, skin, 0.3, 0.68, 0.14);                              // hands
  s.sphere(0.19, skin, 0, 1.3, 0, 1.03);                                                                          // head
  s.sphere(0.2, hair, 0, 1.35, -0.03, 0.88);                                                                      // hair
  s.sphere(0.022, 0x2a2018, -0.07, 1.31, 0.17); s.sphere(0.022, 0x2a2018, 0.07, 1.31, 0.17);                    // eyes
  if (o.bun) s.sphere(0.085, hair, 0, 1.5, -0.1);
  if (o.ponytail) { cap(0.05, 0.2, hair, 0, 1.2, -0.2, 0.5); }
  if (o.cap !== undefined) { s.add(new THREE.CylinderGeometry(0.2, 0.21, 0.1, 12), o.cap, 0, 1.45, -0.01, 0, { rough: 0.7 }); s.box(0.26, 0.03, 0.14, o.cap, 0, 1.42, 0.2); }
  if (o.apron) { s.box(0.34, 0.5, 0.05, 0x2f8f5b, 0, 0.78, 0.2, 0, { rough: 0.8 }); s.box(0.4, 0.06, 0.06, 0x2f8f5b, 0, 0.62, 0.17); s.box(0.12, 0.1, 0.02, 0x266f48, 0, 0.84, 0.24); }
  if (o.bag === 'tote') { s.box(0.22, 0.28, 0.08, o.trim ?? 0xe0b070, 0.34, 0.5, 0.1); s.box(0.03, 0.2, 0.03, o.trim ?? 0xe0b070, 0.34, 0.7, 0.1); }
  if (o.bag === 'backpack') s.box(0.28, 0.36, 0.14, o.trim ?? 0x3b6ea8, 0, 0.9, -0.24);
  if (o.bag === 'basket') { s.box(0.26, 0.14, 0.18, 0xd8423a, 0.34, 0.5, 0.14); s.box(0.03, 0.2, 0.03, 0xd8423a, 0.34, 0.65, 0.14); }
  const g = new THREE.Group();
  s.build(g);
  return g;
}

interface Slot { group: THREE.Group; w: number; h: number; tiers: number; depth: number; key: string; label: THREE.Mesh; pos: THREE.Vector3; front: THREE.Vector3 }
interface Walker {
  g: THREE.Group; stage: 'in' | 'browse' | 'queue' | 'pay' | 'out'; target: THREE.Vector3; wait: number; speed: number; bob: number;
}
interface Wall { up: THREE.Group; low: THREE.Group; normal: THREE.Vector3; pos: THREE.Vector3 }

// time-of-day looks: [hour, bg, hemiSky, hemiGround, hemiI, sunColor, sunI, exposure, led, halo, envI]
const LOOKS: { h: number; bg: number; sky: number; gnd: number; hemi: number; sun: number; sunI: number; exp: number; led: number; halo: number; env: number; fog: number }[] = [
  { h: 0, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
  { h: 5.5, bg: 0x0e1630, sky: 0x5f78b8, gnd: 0x3a3340, hemi: 0.6, sun: 0x9db4ff, sunI: 0.4, exp: 1.0, led: 1.3, halo: 0.9, env: 0.3, fog: 0x0e1630 },
  { h: 8, bg: 0x6f9fd0, sky: 0xdbeaff, gnd: 0xe8dccb, hemi: 1.0, sun: 0xfff1d8, sunI: 1.9, exp: 1.0, led: 0.35, halo: 0.2, env: 0.7, fog: 0x8fb4da },
  { h: 15.5, bg: 0x6f9fd0, sky: 0xdbeaff, gnd: 0xe8dccb, hemi: 1.0, sun: 0xfff1d8, sunI: 1.9, exp: 1.0, led: 0.35, halo: 0.2, env: 0.7, fog: 0x8fb4da },
  { h: 17.7, bg: 0x1d2a4d, sky: 0x9a86b0, gnd: 0xe0a870, hemi: 0.5, sun: 0xffb070, sunI: 0.85, exp: 1.2, led: 1.5, halo: 1.0, env: 0.3, fog: 0x1d2a4d },
  { h: 19.5, bg: 0x111a36, sky: 0x8878a8, gnd: 0xc08a58, hemi: 0.45, sun: 0xffa868, sunI: 0.7, exp: 1.2, led: 1.6, halo: 1.0, env: 0.28, fog: 0x111a36 },
  { h: 21.5, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
  { h: 24, bg: 0x0a1020, sky: 0x5a6fb0, gnd: 0x3a3340, hemi: 0.55, sun: 0x8fa8ff, sunI: 0.35, exp: 1.0, led: 1.4, halo: 1.0, env: 0.25, fog: 0x0a1020 },
];

// 18 shelf units in purchase order. The first 10 form the starting shop; the rest fill the floor as spots are bought.
const wall = (x: number, z: number, w = 1.7) => ({ x, z, rot: 0, w, h: 2.1, tiers: 4, depth: 0.6 });
const side = (z: number) => ({ x: -4.55, z, rot: Math.PI / 2, w: 1.7, h: 2.1, tiers: 4, depth: 0.6 });
const isle = (x: number, z: number, w = 1.6) => ({ x, z, rot: 0, w, h: 1.35, tiers: 3, depth: 0.8 });
const SLOT_DEFS: { x: number; z: number; rot: number; w: number; h: number; tiers: number; depth: number }[] = [
  wall(-3.6, -3.55), wall(-1.8, -3.55), wall(0, -3.55), wall(1.8, -3.55), wall(3.6, -3.55),
  side(-1.9), isle(-2.7, -0.7), isle(-0.9, -0.7), isle(0.9, -0.7), side(-0.1),
  isle(-3.0, 1.5), isle(-1.3, 1.5), isle(1.2, 1.5), isle(2.9, 1.5, 1.5), isle(4.35, 1.5, 1.5),
  isle(-2.8, 3.1), isle(1.6, 3.1), isle(3.2, 3.1),
];
const MAX_PACKS = MAX_SLOTS * 11 * 4 + 64;
const PACK_HUES = [0.0, 0.06, 0.12, 0.16, 0.33, 0.48, 0.58, 0.72, 0.9];
const QUEUE = (k: number) => new THREE.Vector3(3.5 - k * 0.55, 0, -0.55);
const PAY = new THREE.Vector3(3.2, 0, -0.9);

export class ShopScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private scene = new THREE.Scene();
  private slots: Slot[] = [];
  private walls: Wall[] = [];
  private walkers: Walker[] = [];
  private owner!: THREE.Group;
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
  frames = 0;
  maxFrameMs = 0;
  fps = 0;
  quality = 0; // 0 = full effects, 1 = lighter, 2 = lightest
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

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    this.scene.fog = new THREE.Fog(0x111a36, 40, 90);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 160);
    this.camera.position.set(10.4, 16.2, 21.4);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(-1.3, 0.5, 1.4);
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
    this.setShopName('Corner Shop');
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
    this.camera.setViewOffset(w, h, 0, (this.inset - 230) * 0.5, w, h);
    this.camera.updateProjectionMatrix();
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
    for (const [x, z, c] of [[-2.8, -1.5, 0xffd7a0], [2.8, -1.2, 0xffd7a0], [-2.5, 2.2, 0xffd7a0], [1.2, 2.5, 0xffd7a0]] as const) {
      const l = new THREE.PointLight(0xffc98a, 11, 8.5, 1.7); l.position.set(x, 2.7, z); sc.add(l); this.lights.push(l);
    }
    this.amberOutside = new THREE.PointLight(0xffa040, 12, 10, 1.6);
    this.amberOutside.position.set(-1, 1.2, 5.6); sc.add(this.amberOutside);
    const fridgeLight = new THREE.PointLight(0x8fe8ff, 5, 4.5, 1.8); fridgeLight.position.set(-3.6, 1.4, 2.0); sc.add(fridgeLight);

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
    const pavTex = tileTex('#7a7488', '#847d92', '#5f5a70'); pavTex.repeat.set(7, 2.5);
    const pav = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 5), new THREE.MeshStandardMaterial({ map: pavTex, roughness: 0.55, metalness: 0.05 }));
    pav.position.set(0, -0.2, 6.8); pav.receiveShadow = true; sc.add(pav);
    const floorTex = tileTex('#dcc29a', '#d3b78c', '#b8996c'); floorTex.repeat.set(10, 8);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.3, 8.4), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.28, metalness: 0.04 }));
    floor.position.set(0, -0.15, 0); floor.receiveShadow = true; sc.add(floor);
    // amber glow spilling on the pavement
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), new THREE.MeshBasicMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.6, toneMapped: false }));
    spill.rotation.x = -Math.PI / 2; spill.position.set(0, 0.02, 6.6); sc.add(spill); this.halos.push(spill as unknown as THREE.Sprite);
    spill.userData.base = 0.6;
    const spill2 = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.2), new THREE.MeshBasicMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9, toneMapped: false }));
    spill2.rotation.x = -Math.PI / 2; spill2.position.set(0, 0.03, 5.3); sc.add(spill2); spill2.userData.base = 0.9; this.halos.push(spill2 as unknown as THREE.Sprite);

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

    // ---- fridge on the right wall, glass doors with a cool glow
    const fr = new THREE.Group(); fr.position.set(-4.55, 0, 2.6); fr.rotation.y = Math.PI / 2; sc.add(fr);
    const FS = new Static();
    FS.box(2.8, 2.2, 0.8, 0xdfe7ee, 0, 1.1, 0, 0, { rough: 0.4 });
    FS.box(2.9, 0.3, 0.9, 0x1f7a78, 0, 2.32, 0.02, 0, { rough: 0.4 });
    FS.box(2.9, 0.05, 0.05, 0xffd9a0, 0, 2.18, 0.46, 0, { emissive: 0xffc27a, emI: 1.4 });
    for (let c = 0; c < 3; c++) FS.box(0.04, 1.9, 0.06, 0xaab4c0, -0.93 + c * 0.93, 1.1, 0.43, 0, { metal: 0.6, rough: 0.3 });
    FS.box(2.7, 1.9, 0.04, 0xcff4ff, 0, 1.1, 0.4, 0, { emissive: 0x9fe7ff, emI: 0.85, rough: 0.15, opacity: 0.9 });
    const pcols = [0xe94f37, 0x3fb06a, 0xf2d13c, 0x4aa8e0, 0xf0f0f0, 0xe8863a];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 11; c++) FS.box(0.15, 0.3, 0.14, pcols[(r * 3 + c) % pcols.length], -1.2 + c * 0.24, 0.45 + r * 0.45, 0.3);
    FS.build(fr);
    blobs.push({ w: 1.6, d: 3.4, x: -4.3, z: 2.6, ry: 0 });
    addHalo(-4.2, 1.2, 2.6, 3.2, 0.35);

    // ---- counter with till and the owner as cashier (owner faces the shop and the camera)
    const ct = new THREE.Group(); ct.position.set(3.2, 0, -1.9); sc.add(ct);
    const CS = new Static();
    CS.box(3.2, 1.0, 0.8, 0xf4f1ea, 0, 0.5, 0, 0, { rough: 0.45 });
    CS.box(3.3, 0.08, 0.95, 0xc58f5c, 0, 1.04, 0.0, 0, { rough: 0.45 });
    CS.box(3.0, 0.04, 0.04, 0xffb25c, 0, 0.12, 0.42, 0, { emissive: 0xffa040, emI: 1.6 });
    CS.box(0.5, 0.12, 0.4, 0x23272f, -0.5, 1.14, 0.1);              // till body
    CS.box(0.34, 0.02, 0.22, 0x6fe0c8, -0.5, 1.21, 0.06, 0, { emissive: 0x4fe0c0, emI: 1.0 }); // till screen
    CS.box(0.48, 0.3, 0.04, 0x23272f, -0.9, 1.3, -0.1);             // monitor
    CS.box(0.42, 0.24, 0.02, 0x3fa9c8, -0.9, 1.3, -0.07, 0, { emissive: 0x3fa9c8, emI: 0.8 });
    CS.box(0.22, 0.04, 0.16, 0xd8dce2, 0.45, 1.1, 0.15);            // card reader
    CS.box(0.34, 0.3, 0.22, 0xc59a63, 1.0, 1.23, 0.1);              // paper bag
    CS.cyl(0.1, 0.08, 0.16, 0xffffff, 1.3, 1.16, -0.1);
    CS.sphere(0.16, 0x4aa56a, 1.3, 1.35, -0.1, 0.9);
    CS.build(ct);
    blobs.push({ w: 3.8, d: 1.6, x: 3.2, z: -1.8, ry: 0 });
    this.owner = makePerson(0xcdb59a, 0xd9a07a, 0x2a2018, { apron: true, bun: true });
    this.owner.position.set(3.0, 0, -2.75);
    sc.add(this.owner);
    addHalo(3.2, 1.4, -1.9, 2.6, 0.3);

    // ---- plants inside and outside, trees on the street
    const plant = (x: number, z: number, s = 1) => {
      const P = new Static();
      P.cyl(0.26 * s, 0.2 * s, 0.4 * s, 0xf1efe9, x, 0.2 * s, z, { rough: 0.5 });
      const greens = [0x3f9a5e, 0x57b36e, 0x2f7f4e];
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9;
        P.sphere(0.2 * s, greens[i % 3], x + Math.cos(a) * 0.17 * s, (0.65 + (i % 3) * 0.18) * s, z + Math.sin(a) * 0.17 * s, 1.5);
      }
      P.build(sc);
      blobs.push({ w: 0.9 * s, d: 0.9 * s, x, z, ry: 0 });
    };
    plant(-4.5, 3.85); plant(-4.5, -2.2, 1.1); plant(0, -2.1, 0.9); plant(4.5, 3.7);
    plant(-4.1, 5.2, 1.5); plant(4.3, 5.3, 1.5);
    const T = new Static();
    // planters with hedges along the pavement + street lamps
    for (const x of [-3.9, 3.9]) { T.box(2.4, 0.5, 0.7, 0xe8e6e0, x, 0.25, 5.0, 0, { rough: 0.5 }); T.box(2.3, 0.35, 0.6, 0x3a8a54, x, 0.65, 5.0, 0, { rough: 0.9 }); }
    for (const [x, z] of [[7.2, 7.2], [-7.2, 7.2], [7.2, -1]] as const) {
      T.cyl(0.05, 0.07, 3.4, 0x252d44, x, 1.7, z); T.sphere(0.2, 0xfff1cf, x, 3.5, z, 1, { emissive: 0xffd58a, emI: 2.2 });
      addHalo(x, 3.5, z, 2.8, 0.9);
    }
    for (const [x, z, r] of [[-9.5, 3, 1.5], [-10.5, -3, 1.9], [9.8, -4, 1.8], [-8, -8, 2.2], [8.5, 10, 1.3]] as const) {
      T.cyl(0.18, 0.25, 1.8, 0x3a2e26, x, 0.9, z);
      T.sphere(r, 0x1f4a37, x, 2.6, z, 0.9); T.sphere(r * 0.7, 0x2a6347, x + 0.5, 3.3, z - 0.2, 0.9);
    }
    T.build(sc);

    // ---- walls: an "up" version (full height) and a "low" cut-away version for the walls that face the camera
    this.buildWalls(addHalo);

    // ---- door: dark frame, amber LED arch, glass leaves
    const D = new Static();
    D.box(0.1, 2.5, 0.34, 0x20283e, -1.05, 1.25, 4.15); D.box(0.1, 2.5, 0.34, 0x20283e, 1.05, 1.25, 4.15); D.box(2.2, 0.12, 0.34, 0x20283e, 0, 2.5, 4.15);
    D.box(0.05, 2.5, 0.05, 0xffb25c, -1.1, 1.25, 4.34, 0, { emissive: 0xffa040, emI: 1.8 });
    D.box(0.05, 2.5, 0.05, 0xffb25c, 1.1, 1.25, 4.34, 0, { emissive: 0xffa040, emI: 1.8 });
    D.box(2.25, 0.05, 0.05, 0xffb25c, 0, 2.58, 4.34, 0, { emissive: 0xffa040, emI: 1.8 });
    D.box(0.95, 2.35, 0.04, 0xbfe3ff, -0.5, 1.2, 4.15, 0, { opacity: 0.22, rough: 0.1 });
    D.box(0.95, 2.35, 0.04, 0xbfe3ff, 0.5, 1.2, 4.15, 0, { opacity: 0.22, rough: 0.1 });
    D.build(sc);
    addHalo(0, 1.3, 4.5, 3.2, 0.5);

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

  private buildWalls(addHalo: (x: number, y: number, z: number, s: number, op?: number) => void) {
    const defs = [
      { kind: 'back', len: 10.4, x: 0, z: -4.15, n: [0, -1] },
      { kind: 'left', len: 8.4, x: -5.15, z: 0, n: [-1, 0] },
      { kind: 'right', len: 8.4, x: 5.15, z: 0, n: [1, 0] },
      { kind: 'front', len: 10.4, x: 0, z: 4.15, n: [0, 1] },
    ];
    const WALL = 0xdcc4a2;
    for (const d of defs) {
      const mk = () => { const g = new THREE.Group(); g.position.set(d.x, 0, d.z); g.rotation.y = Math.atan2(d.n[0], d.n[1]); this.scene.add(g); return g; };
      const up = mk(), low = mk();
      const L = d.len;
      const front = d.kind === 'front';
      // ---- full-height version
      const U = new Static();
      if (front) { U.box(4.2, 3, 0.3, WALL, -3.1, 1.5, 0); U.box(4.2, 3, 0.3, WALL, 3.1, 1.5, 0); }
      else U.box(L, 3, 0.3, WALL, 0, 1.5, 0);
      U.box(L, 0.18, 0.34, 0xc9c6bf, 0, 0.09, 0);
      U.box(L - 0.2, 0.06, 0.05, 0xffc27a, 0, 2.82, -0.17, 0, { emissive: 0xffb25c, emI: 1.6 });
      U.build(up);
      // ---- cut-away version
      const Lo = new Static();
      if (front) {
        for (const sx of [-1, 1]) {
          Lo.box(4.2, 1.35, 0.3, 0x434a62, sx * 3.1, 0.675, 0, 0, { rough: 0.45 });
          Lo.box(4.2, 0.07, 0.36, 0xffc27a, sx * 3.1, 1.38, 0.02, 0, { emissive: 0xffa040, emI: 2.0 });
        }
        
      } else if (d.kind === 'right') {
        Lo.box(L, 0.45, 0.3, 0xe4e2dc, 0, 0.225, 0);
        Lo.box(L, 0.07, 0.36, 0xffc27a, 0, 1.52, 0.02, 0, { emissive: 0xffa040, emI: 2.0 });
        Lo.box(L, 1.0, 0.05, 0xcfe9ff, 0, 1.0, 0, 0, { opacity: 0.2, rough: 0.1 });
        for (let i = 0; i <= 4; i++) Lo.box(0.07, 1.1, 0.1, 0x2a3350, -L / 2 + i * (L / 4), 1.0, 0);
        Lo.box(L, 0.06, 0.12, 0x2a3350, 0, 1.5, 0);
      } else {
        Lo.box(L, 1.1, 0.3, 0x6a6a72, 0, 0.55, 0);
        Lo.box(L, 0.07, 0.36, 0xffc27a, 0, 1.12, 0.02, 0, { emissive: 0xffa040, emI: 2.0 });
      }
      Lo.build(low);
      this.walls.push({ up, low, normal: new THREE.Vector3(d.n[0], 0, d.n[1]), pos: new THREE.Vector3(d.x, 0, d.z) });
      // halos along the lit strips
      if (front) for (let i = -4; i <= 4; i += 2) { if (Math.abs(i) > 0.5) addHalo(i * 1.05, 1.45, 4.35, 1.6, 0.5); }
      if (d.kind === 'right') for (let i = -3; i <= 3; i += 2) addHalo(5.2, 1.55, i * 1.2, 1.5, 0.4);
      if (d.kind === 'back') for (let i = -4; i <= 4; i += 2) addHalo(i, 2.75, -3.9, 1.6, 0.35);
    }
    // ---- shop sign on the front facade (the player's own shop name)
    this.signTex = canvasTex(512, 128, () => {});
    const signMat = new THREE.MeshBasicMaterial({ map: this.signTex, toneMapped: false, transparent: true });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 0.95), signMat);
    sign.position.set(-3.0, 0.7, 0.19);
    // the sign lives on the cut-away front wall (index 3)
    this.walls[3].low.add(sign);
    this.walls[3].up.add(sign.clone());
    this.walls[3].up.children[this.walls[3].up.children.length - 1].position.set(-3.0, 2.2, 0.2);
    addHalo(-3.0, 0.8, 4.5, 4.2, 0.35);
  }

  setShopName(name: string) {
    const n = (name || 'Corner Shop').trim().slice(0, 18);
    if (n === this.signName) return;
    this.signName = n;
    const cv = this.signTex.image as HTMLCanvasElement;
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, 512, 128);
    c.fillStyle = '#20283e'; c.beginPath(); c.roundRect(0, 0, 512, 128, 22); c.fill();
    // cart icon
    c.strokeStyle = '#ffb25c'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(22, 40); c.lineTo(46, 40); c.lineTo(62, 84); c.lineTo(112, 84); c.lineTo(122, 52); c.lineTo(52, 52); c.stroke();
    c.fillStyle = '#ffb25c'; c.beginPath(); c.arc(72, 100, 7, 0, 7); c.arc(104, 100, 7, 0, 7); c.fill();
    c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.textAlign = 'left';
    let fs = 64; c.font = `800 ${fs}px -apple-system, Helvetica, Arial, sans-serif`;
    while (c.measureText(n).width > 350 && fs > 24) { fs -= 4; c.font = `800 ${fs}px -apple-system, Helvetica, Arial, sans-serif`; }
    c.fillText(n, 140, 68);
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
      for (let i = 0; i < Math.min(8, opts.boxes); i++) S.box(0.6, 0.45, 0.5, 0xc59a63, 2.5 + (i % 3) * 0.7, 0.22 + Math.floor(i / 3) * 0.46, 3.95 - Math.floor(i / 3) * 0.05);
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
      mt.opacity = (h.userData.base ?? 0.5) * halo * (this.quality >= 1 ? 0 : 1);
    }
    const day = 1 - Math.min(1, halo);
    this.amberOutside.intensity = 12 * (0.35 + 0.65 * halo);
    const lit = this.isOpen ? 1 : 0.45;
    this.lights.forEach((l) => (l.intensity = (7 * (0.5 + 0.5 * halo) + day * 1.5) * lit));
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
      bag: bags[Math.floor(r() * 4)], bun: r() < 0.2, ponytail: r() < 0.25, cap: r() < 0.25 ? SHIRTS[Math.floor(r() * SHIRTS.length)] : undefined,
      pants: [0x35405c, 0x4a3f36, 0x2c3144, 0x5a6478][Math.floor(r() * 4)], jacket: r() < 0.4 ? [0x4f6b52, 0x6b4f3f, 0x3f4f7a][Math.floor(r() * 3)] : undefined,
      trim: SHIRTS[Math.floor(r() * SHIRTS.length)],
    });
    g.position.copy(browseAt ?? new THREE.Vector3(-0.4 + r() * 0.4, 0, 4.9));
    this.scene.add(g);
    const w: Walker = { g, stage: 'in', target: new THREE.Vector3(), wait: 0, speed: 1.3 + r() * 0.5, bob: r() * 6 };
    if (queue) { w.stage = 'queue'; w.target.copy(QUEUE(this.queueLen())); } else this.pickShelf(w);
    this.walkers.push(w);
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
      if (dist > 0.08) {
        to.normalize();
        pos.addScaledVector(to, Math.min(dist, w.speed * dt));
        w.g.rotation.y = Math.atan2(to.x, to.z);
        w.g.position.y = Math.abs(Math.sin(w.bob)) * 0.04;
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
  private stepOwner(dt: number, now: number) {
    const home = new THREE.Vector3(3.0, 0, -2.75);
    if (this.live.open) {
      const to = home.clone().sub(this.owner.position); to.y = 0;
      if (to.length() > 0.05) { to.normalize(); this.owner.position.addScaledVector(to, 1.4 * dt); this.owner.rotation.y = Math.atan2(to.x, to.z); }
      else { this.owner.rotation.y = 0; this.owner.position.y = Math.sin(now / 600) * 0.008; }
      return;
    }
    // closed: the owner tidies up the shop floor
    const stops = [new THREE.Vector3(1.4, 0, -0.6), new THREE.Vector3(-0.6, 0, -1.6), new THREE.Vector3(-3.0, 0, -0.6), new THREE.Vector3(-0.8, 0, 2.2), new THREE.Vector3(1.8, 0, 2.0)];
    const t = stops[this.tidy.i % stops.length];
    const to = t.clone().sub(this.owner.position); to.y = 0;
    if (to.length() > 0.08) { to.normalize(); this.owner.position.addScaledVector(to, 0.9 * dt); this.owner.rotation.y = Math.atan2(to.x, to.z); this.owner.position.y = Math.abs(Math.sin(now / 160)) * 0.03; }
    else { this.tidy.wait += dt; this.owner.rotation.y += Math.sin(now / 120) * 0.04; if (this.tidy.wait > 2.5) { this.tidy.wait = 0; this.tidy.i++; } }
  }

  private setQuality(q: number) {
    if (q === this.quality) return;
    this.quality = q;
    this.renderer.setPixelRatio(q === 0 ? Math.min(window.devicePixelRatio, 2) : q === 1 ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.sun.castShadow = q < 2;
    this.resize();
    this.lookHour = -1; // re-apply halos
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
    this.renderer.render(this.scene, this.camera);
  };

  dispose() { cancelAnimationFrame(this.raf); this.renderer.dispose(); }
}
