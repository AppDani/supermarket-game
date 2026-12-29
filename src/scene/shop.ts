// The 3D shop: plain shapes, flat colours, seen from above at an angle. Turn with one finger, zoom with a pinch.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PRODUCT_BY_ID, SHELF_SLOTS } from '../sim/data';

const INK = 0x1b2030;
const edgeMat = new THREE.LineBasicMaterial({ color: INK });
const matCache = new Map<number, THREE.MeshStandardMaterial>();
function mat(color: number): THREE.MeshStandardMaterial {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02 }); matCache.set(color, m); }
  return m;
}

function box(
  parent: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number,
  outline = true, shadow = true,
): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  if (outline) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat));
  parent.add(m);
  return m;
}

interface Slot { group: THREE.Group; items: THREE.Group; w: number; tiers: number; key: string; spots: THREE.Vector3 }
interface Walker {
  g: THREE.Group; stage: 'in' | 'browse' | 'queue' | 'pay' | 'out'; target: THREE.Vector3; wait: number; speed: number;
  bob: number;
}

const SHIRTS = [0xd1553f, 0x3f7fd1, 0x7a5fc4, 0xe0a13a, 0x3aa59a, 0xc2548a];

export class ShopScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private scene = new THREE.Scene();
  private slots: Slot[] = [];
  private walls: { mesh: THREE.Mesh; normal: THREE.Vector3; pos: THREE.Vector3 }[] = [];
  private walkers: Walker[] = [];
  private owner!: THREE.Group;
  private dirtGroup = new THREE.Group();
  private garbageGroup = new THREE.Group();
  private boxGroup = new THREE.Group();
  private lights: THREE.PointLight[] = [];
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private signMat!: THREE.MeshStandardMaterial;
    private spawnIn = 2;
  private live = { open: false, perHour: 0 };
  private inset = 0;
  private raf = 0;
  frames = 0;
  maxFrameMs = 0;
  private last = performance.now();
  private cache = { dirt: -1, garbage: -1, boxes: -1 };

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.5, 160);
    this.camera.position.set(13, 19, 25);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.6, 0.4);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.7;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 48;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = 1.15;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.update();

    this.build();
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
    // Push the shop up so it sits in the free area above the menu panel.
    this.camera.setViewOffset(w, h, 0, (this.inset - 120) * 0.5, w, h);
    this.camera.updateProjectionMatrix();
  }

  // ---------- building the shop ----------
  private build() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a3128, 1.0);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 1.3);
    this.sun.position.set(6, 14, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
    s.add(this.sun);
    for (const [x, z] of [[-2.5, -1.5], [2.5, -1.5], [0, 2]]) {
      const l = new THREE.PointLight(0xffd9a0, 8, 9, 1.6);
      l.position.set(x, 3.0, z);
      s.add(l); this.lights.push(l);
    }

    // street + pavement
    box(s, 40, 0.1, 40, 0x252b38, 0, -0.35, 0, false, false);
    box(s, 13, 0.2, 3.2, 0x8d93a1, 0, -0.1, 5.8, false);
    // shop floor
    box(s, 10.4, 0.3, 8.4, 0xe9e2d3, 0, -0.15, 0);
    for (let i = -4; i <= 4; i++) box(s, 0.02, 0.01, 8.2, 0xcfc7b4, i + 0.5, 0.01, 0, false, false);

    // walls (back, left, right, front). Walls facing the camera are lowered so you can always see in.
    const wallColor = 0xd9dde6;
    const mk = (w: number, d: number, x: number, z: number, nx: number, nz: number) => {
      const g = new THREE.BoxGeometry(w, 3, d);
      g.translate(0, 1.5, 0);
      const m = new THREE.Mesh(g, mat(wallColor));
      m.position.set(x, 0, z);
      m.castShadow = true; m.receiveShadow = true;
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat));
      s.add(m);
      this.walls.push({ mesh: m, normal: new THREE.Vector3(nx, 0, nz), pos: new THREE.Vector3(x, 0, z) });
    };
    mk(10.4, 0.3, 0, -4.15, 0, -1);
    mk(0.3, 8.4, -5.15, 0, -1, 0);
    mk(0.3, 8.4, 5.15, 0, 1, 0);
    // front wall in two pieces with a door gap, plus a sign
    const front = new THREE.Group();
    s.add(front);
    const fl = new THREE.BoxGeometry(4.2, 3, 0.3); fl.translate(0, 1.5, 0);
    const fr = new THREE.BoxGeometry(4.2, 3, 0.3); fr.translate(0, 1.5, 0);
    for (const [geo, x] of [[fl, -3.1], [fr, 3.1]] as const) {
      const m = new THREE.Mesh(geo, mat(wallColor));
      m.position.set(x, 0, 4.15); m.castShadow = true;
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
      s.add(m);
      this.walls.push({ mesh: m, normal: new THREE.Vector3(0, 0, 1), pos: new THREE.Vector3(x, 0, 4.15) });
    }
    // door frame + sign over the door (always visible)
    box(s, 2.0, 0.5, 0.3, 0x2c3a52, 0, 2.75, 4.15);
    this.signMat = new THREE.MeshStandardMaterial({ color: 0xf0a23a, emissive: 0xf0a23a, emissiveIntensity: 0.6, roughness: 0.6 });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 0.1), this.signMat);
    sign.position.set(0, 2.75, 4.35); s.add(sign);
    box(s, 0.12, 2.4, 0.3, 0x2c3a52, -1.05, 1.2, 4.15);
    box(s, 0.12, 2.4, 0.3, 0x2c3a52, 1.05, 1.2, 4.15);
    // glass door (slightly open)
    const door = box(s, 0.9, 2.2, 0.06, 0x9fc7e0, -0.55, 1.1, 4.3, true, false);
    door.rotation.y = -0.9; door.position.x = -1.0; door.position.z = 4.55;
    (door.material as THREE.MeshStandardMaterial) = new THREE.MeshStandardMaterial({ color: 0x9fc7e0, transparent: true, opacity: 0.5, roughness: 0.2 });

    // shelves: 4 on the back wall, 2 gondolas, 2 on the left wall
    const defs: { x: number; z: number; rot: number; w: number; h: number; tiers: number; color: number }[] = [
      { x: -3.6, z: -3.55, rot: 0, w: 2.2, h: 2.0, tiers: 4, color: 0xb98a5e },
      { x: -1.2, z: -3.55, rot: 0, w: 2.2, h: 2.0, tiers: 4, color: 0xb98a5e },
      { x: 1.2, z: -3.55, rot: 0, w: 2.2, h: 2.0, tiers: 4, color: 0xb98a5e },
      { x: 3.6, z: -3.55, rot: 0, w: 2.2, h: 2.0, tiers: 4, color: 0xb98a5e },
      { x: -1.6, z: -0.5, rot: 0, w: 2.6, h: 1.3, tiers: 3, color: 0xc89c6c },
      { x: 1.6, z: -0.5, rot: 0, w: 2.6, h: 1.3, tiers: 3, color: 0xc89c6c },
      { x: -4.55, z: 0.2, rot: Math.PI / 2, w: 2.4, h: 2.0, tiers: 4, color: 0xb98a5e },
      { x: -4.55, z: 2.7, rot: Math.PI / 2, w: 2.0, h: 2.0, tiers: 4, color: 0xb98a5e },
    ];
    for (let i = 0; i < SHELF_SLOTS; i++) {
      const d = defs[i];
      const g = new THREE.Group();
      g.position.set(d.x, 0, d.z);
      g.rotation.y = d.rot;
      s.add(g);
      const depth = i >= 4 && i < 6 ? 0.9 : 0.6;
      box(g, d.w, 0.12, depth, 0x3a4256, 0, 0.06, 0);
      box(g, 0.08, d.h, depth, 0x3a4256, -d.w / 2 + 0.04, d.h / 2, 0);
      box(g, 0.08, d.h, depth, 0x3a4256, d.w / 2 - 0.04, d.h / 2, 0);
      if (i < 4 || i >= 6) box(g, d.w, d.h, 0.05, 0x59627a, 0, d.h / 2, -depth / 2 + 0.025);
      for (let t = 0; t < d.tiers; t++) box(g, d.w - 0.1, 0.06, depth, d.color, 0, 0.12 + (t * (d.h - 0.2)) / d.tiers, 0);
      const items = new THREE.Group();
      g.add(items);
      this.slots.push({ group: g, items, w: d.w, tiers: d.tiers, key: '', spots: new THREE.Vector3(d.x, 0, d.z) });
    }

    // fridge on the right wall (decor)
    const fridge = new THREE.Group();
    fridge.position.set(4.5, 0, -1.2); fridge.rotation.y = -Math.PI / 2; s.add(fridge);
    box(fridge, 2.6, 2.1, 0.8, 0xc9d3e0, 0, 1.05, 0);
    box(fridge, 2.4, 1.8, 0.05, 0x7fb4d6, 0, 1.05, 0.42, true, false);
    for (let i = 0; i < 3; i++) box(fridge, 0.03, 1.8, 0.06, 0xc9d3e0, -0.8 + i * 0.8, 1.05, 0.44, false, false);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) box(fridge, 0.22, 0.28, 0.2, c % 3 === 0 ? 0xf4e3b5 : 0xe8f1ff, -1.0 + c * 0.28, 0.4 + r * 0.38, 0.1, false, false);

    // counter with till, owner behind it
    const counter = new THREE.Group();
    counter.position.set(3.2, 0, 1.9); s.add(counter);
    box(counter, 3.2, 1.0, 0.8, 0x3a4a6a, 0, 0.5, 0);
    box(counter, 3.3, 0.08, 0.95, 0xe7c9a0, 0, 1.04, 0);
    box(counter, 0.5, 0.3, 0.4, 0x2a2e3a, -0.5, 1.23, 0);        // till
    box(counter, 0.4, 0.02, 0.28, 0x6fe0a0, -0.5, 1.39, -0.02, false); // till screen
    box(counter, 0.3, 0.2, 0.25, 0xd8d8d8, 0.4, 1.18, 0.1);      // card reader
    // owner as cashier
    this.owner = this.makePerson(0x2f8f5b, 0xe8b894, true);
    this.owner.position.set(3.0, 0, 2.75);
    this.owner.rotation.y = Math.PI;
    s.add(this.owner);

    // plants and decor
    for (const [x, z] of [[-4.5, 3.6], [4.5, 3.6], [0, -2.0]] as const) {
      const pg = new THREE.Group(); pg.position.set(x, 0, z); s.add(pg);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.4, 10), mat(0xa65f3f)); pot.position.y = 0.2; pot.castShadow = true; pg.add(pot);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), mat(0x4aa56a)); bush.position.y = 0.75; bush.castShadow = true; pg.add(bush);
    }

    s.add(this.dirtGroup, this.garbageGroup, this.boxGroup);
    // street lamp
    box(s, 0.12, 4, 0.12, 0x2c3a52, 6.6, 2, 6.0);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffd58a, emissiveIntensity: 1.2 }));
    lamp.position.set(6.6, 4.1, 6.0); s.add(lamp);
  }

  private makePerson(shirt: number, skin: number, apron = false): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.75, 10), mat(shirt));
    body.position.y = 0.75; body.castShadow = true; g.add(body);
    if (apron) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), mat(0xf2f2ee)); a.position.set(0, 0.7, 0.2); g.add(a); }
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 8), mat(0x2b2f3d)); legs.position.y = 0.2; legs.castShadow = true; g.add(legs);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), mat(skin)); head.position.y = 1.28; head.castShadow = true; g.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(apron ? 0x4a3322 : 0x2a2018));
    hair.position.y = 1.31; g.add(hair);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.2, 0.26, 0.75, 10)), edgeMat)).position.y = 0.75;
    return g;
  }

  // ---------- reacting to the game ----------
  update(opts: {
    shelves: (string | null)[]; fill: number[]; dirt: number; garbage: number; boxes: number; hour: number; open: boolean;
    perHour: number;
  }) {
    this.live = { open: opts.open, perHour: opts.perHour };
    // shelf contents
    opts.shelves.forEach((pid, i) => {
      const sl = this.slots[i];
      const fillN = Math.round(Math.max(0, Math.min(1, opts.fill[i] ?? 0)) * 10);
      const key = `${pid}:${fillN}`;
      if (key === sl.key) return;
      sl.key = key;
      sl.items.clear();
      if (!pid) return;
      const color = PRODUCT_BY_ID[pid].color;
      const perTier = Math.max(2, Math.floor((sl.w - 0.3) / 0.3));
      const total = perTier * sl.tiers;
      const n = Math.ceil((fillN / 10) * total);
      const tierH = ((sl.tiers === 3 ? 1.3 : 2.0) - 0.2) / sl.tiers;
      for (let k = 0; k < n; k++) {
        const tier = Math.floor(k / perTier);
        const col = k % perTier;
        const x = -((perTier - 1) * 0.3) / 2 + col * 0.3;
        const y = 0.12 + tier * tierH + 0.2;
        box(sl.items, 0.24, 0.3, 0.3, color, x, y, 0.02, false, false);
      }
      // a small price-tag strip so the slot reads as "this product"
      box(sl.items, sl.w - 0.2, 0.05, 0.03, color, 0, 0.12, 0.33, false, false);
    });
    // dirt, garbage, boxes
    const dirtN = Math.round(opts.dirt / 12);
    if (dirtN !== this.cache.dirt) {
      this.cache.dirt = dirtN; this.dirtGroup.clear();
      for (let i = 0; i < dirtN; i++) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.25 + (i % 3) * 0.12, 8), new THREE.MeshBasicMaterial({ color: 0x5b4a3a, transparent: true, opacity: 0.55 }));
        m.rotation.x = -Math.PI / 2; m.position.set(-3 + ((i * 2.37) % 6.4), 0.02, -2 + ((i * 1.91) % 5.6)); this.dirtGroup.add(m);
      }
    }
    const garbN = Math.round(opts.garbage / 25);
    if (garbN !== this.cache.garbage) {
      this.cache.garbage = garbN; this.garbageGroup.clear();
      for (let i = 0; i < garbN; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 7), mat(0x2b3040));
        b.scale.y = 0.85; b.position.set(2.6 + (i % 2) * 0.55, 0.28 + Math.floor(i / 2) * 0.4, 3.5 - (i % 3) * 0.1); b.castShadow = true; this.garbageGroup.add(b);
      }
    }
    if (opts.boxes !== this.cache.boxes) {
      this.cache.boxes = opts.boxes; this.boxGroup.clear();
      for (let i = 0; i < Math.min(8, opts.boxes); i++) {
        box(this.boxGroup, 0.6, 0.45, 0.5, 0xc59a63, 1.2 + (i % 3) * 0.7, 0.22 + Math.floor(i / 3) * 0.46, 3.2 - Math.floor(i / 3) * 0.05);
      }
    }
    // time of day lighting: open = bright and warm, closed = dusk
    const open = opts.open;
    this.hemi.intensity = open ? 1.05 : 0.55;
    this.sun.intensity = open ? 1.2 : 0.5;
    this.lights.forEach((l) => (l.intensity = open ? 6 : 14));
    this.signMat.emissiveIntensity = open ? 0.5 : 1.2;
    document.documentElement.style.setProperty('--sky-top', open ? '#2d4a72' : '#0d1424');
    document.documentElement.style.setProperty('--sky-bottom', open ? '#8a7a68' : '#2b2438');
  }

  /** Make a few customers rush to the counter (when you serve in person). */
  rush(n: number) {
    for (let i = 0; i < n; i++) this.spawn(true);
  }

  private spawn(queue = false) {
    if (this.walkers.length >= 9) return;
    const g = this.makePerson(SHIRTS[Math.floor(Math.random() * SHIRTS.length)], [0xe8b894, 0xc98d63, 0x8d5a3b, 0xf2cfae][Math.floor(Math.random() * 4)]);
    g.position.set(-0.6 + Math.random() * 0.4, 0, 4.9);
    this.scene.add(g);
    const w: Walker = { g, stage: 'in', target: new THREE.Vector3(), wait: 0, speed: 1.3 + Math.random() * 0.5, bob: Math.random() * 6 };
    if (queue) { w.stage = 'queue'; w.target.set(3.0 - (this.queueLen() % 4) * 0.5, 0, 1.0 + Math.floor(this.queueLen() / 4) * 0.5); }
    else this.pickShelf(w);
    this.walkers.push(w);
  }
  private queueLen() { return this.walkers.filter((w) => w.stage === 'queue' || w.stage === 'pay').length; }
  private pickShelf(w: Walker) {
    const sl = this.slots[Math.floor(Math.random() * this.slots.length)];
    const p = sl.spots;
    // stand in front of the unit
    const off = sl.group.rotation.y === 0 ? new THREE.Vector3(0, 0, 1.0) : new THREE.Vector3(1.0, 0, 0);
    if (p.z > -1 && sl.group.rotation.y === 0) off.set(0, 0, 1.0);
    w.target.set(p.x + off.x + (Math.random() - 0.5) * 0.8, 0, p.z + off.z);
    w.stage = 'in';
  }

  private stepWalkers(dt: number) {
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
        if (w.stage === 'in' && w.wait > 2.5) {
          w.wait = 0; w.stage = 'queue';
          w.target.set(3.0 - (this.queueLen() % 4) * 0.5, 0, 1.0 + Math.floor(this.queueLen() / 4) * 0.5);
        } else if (w.stage === 'queue' && w.wait > 0.4) {
          const idx = this.walkers.filter((x) => x.stage === 'queue' || x.stage === 'pay');
          if (idx[0] === w) { w.stage = 'pay'; w.wait = 0; w.target.set(3.0, 0, 1.0); }
        } else if (w.stage === 'pay' && w.wait > 1.6) {
          w.stage = 'out'; w.wait = 0; w.target.set(-0.6, 0, 5.2);
        } else if (w.stage === 'out') {
          this.scene.remove(w.g);
          this.walkers.splice(this.walkers.indexOf(w), 1);
        }
      }
      // face the counter when waiting at it
      if (w.stage === 'pay') w.g.rotation.y = Math.atan2(0, 1);
    }
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const ms = now - this.last;
    this.last = now;
    if (ms > this.maxFrameMs && this.frames > 5) this.maxFrameMs = ms;
    this.frames++;
    const dt = Math.min(0.1, ms / 1000);
    this.controls.update();
    this.stepWalkers(dt);
    this.owner.position.y = Math.sin(now / 600) * 0.01;
    // lower walls that stand between the camera and the shop
    const cam = this.camera.position;
    for (const w of this.walls) {
      const toCam = cam.clone().sub(w.pos); toCam.y = 0; toCam.normalize();
      const facing = toCam.dot(w.normal) > 0.1;
      const target = facing ? 0.1 : 1;
      w.mesh.scale.y += (target - w.mesh.scale.y) * 0.2;
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() { cancelAnimationFrame(this.raf); this.renderer.dispose(); }
}
