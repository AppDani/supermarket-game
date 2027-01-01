// The shop as a fixed painted picture (no 3D). Stock on the 18 shelf spots is the full picture shown through
// each spot's region, over the empty picture. People are flat painted sprites that walk along paths on the floor.
import emptyUrl from '../art/shop-empty.webp';
import fullUrl from '../art/shop-full.webp';
import emptyHiUrl from '../art/shop-empty-hi.webp';
import fullHiUrl from '../art/shop-full-hi.webp';
import walkUrl from '../art/owner-walk.webp';
import { frameAt, OWNER_WALK, phaseStep, speedForCycle } from './walkcycle';
import { WALKS } from './walksheets';
import { camToGeo, clampCam, homeCam, panBy, toArt, zoomAt, ZOOM_MAX, type Cam, type CamView, type Geo } from './camera';
import { productIcon } from '../ui/icons';
import {
  ART_H, ART_W, COVER_W, COUNTER_STOCK_OUTLINE, ISLAND_OUTLINE, LONG_SHELF_OUTLINE, behindCounter, CASHIER, COUNTER_Z, INTERIOR_BOTTOM, CUSTOMERS, DOOR_IN, DOOR_OUT, FACADE_Z, OCCLUDERS, PAVEMENT, PAY, PERSON_H, SHOP_BOTTOM, SHOP_TOP,
  ASK, CORNER, LINE, QUEUE_MAX, standGroup, SPOTS, SPRITE, STREET_END, STREET_START, centroid, lowerHalf, type Pt, type Quad,
} from './layout';

const PEOPLE = import.meta.glob('../art/people/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const spriteUrl = (n: string) => PEOPLE[`../art/people/${n}.webp`];
const walkUrlOf = (n: string) => PEOPLE[`../art/people/${n}-walk.webp`];

export interface ViewOpts {
  shelves: (string | null)[]; // what is on the shelves now (one entry per owned spot)
  plan: (string | null)[]; // what will be there from 07:00 (also one per owned spot)
  fill: number[]; // 0..1 stock level of each shelf spot
  dirt: number; garbage: number; boxes: number; hour: number; open: boolean; perHour: number; shopName?: string;
  staff?: string[]; // the employees at work right now (sprite names): tomas takes the till, gus cleans, priya carries
  unpacked?: number; // deliveries Priya has unpacked so far (each one is a trip with a box, in the picture)
  asking?: string | null; // the look of the customer who is asking the player a question (must be one of the people drawn)
}

const div = (cls: string, parent?: HTMLElement) => { const e = document.createElement('div'); e.className = cls; parent?.appendChild(e); return e; };
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const bbox = (pts: Pt[]) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys));
  return { x0, y0, w: Math.ceil(Math.max(...xs)) - x0, h: Math.ceil(Math.max(...ys)) - y0 };
};
/** A piece of the picture `url` clipped to a polygon (art units). */
function piece(parent: HTMLElement, url: string, poly: Pt[], z: number): HTMLElement {
  const b = bbox(poly);
  const e = div('piece', parent);
  e.dataset.src = url === fullUrl ? 'f' : 'e';
  e.style.cssText = `left:${b.x0}px;top:${b.y0}px;width:${b.w}px;height:${b.h}px;z-index:${z};background-image:url(${url});background-size:${ART_W}px ${ART_H}px;background-position:${-b.x0}px ${-b.y0}px;clip-path:polygon(${poly.map((p) => `${px(p[0] - b.x0)} ${px(p[1] - b.y0)}`).join(',')})`;
  return e;
}
/** z-index of the stock layers of a spot: wall units sit under everybody, the units people can walk behind sit in their own layer. */
function spotZ(name: string): number {
  if (name.startsWith('Long shelf')) return 40_001;
  if (name.startsWith('Island')) return 41_001;
  if (name.startsWith('Counter')) return COUNTER_Z + 1;
  return 5;
}

type Level = 0 | 1 | 2;
interface SpotView { half: HTMLElement[]; full: HTMLElement[]; chip: HTMLElement; level: Level; sig: string }
interface Node { p: Pt; act?: 'enter' | 'leave' | 'end' | 'till'; pause?: number }
interface Walker {
  el: HTMLElement; img: HTMLElement; sh: HTMLElement; sprite: string; x: number; y: number; route: Node[]; stage: 'in' | 'browse' | 'queue' | 'pay' | 'out' | 'owner' | 'ask' | 'staff';
  wait: number; speed: number; bob: number; inside: boolean; spot: number; hold: number; face: 1 | -1; moving: boolean;
  v: number; ph: number; ph0: number; fs: -1 | 1; turnIn?: number; // current speed, step phase, personal phase, the side the picture shows now, seconds until it may turn again
  cyc?: number; // walking with real frames: position in the walk cycle (in cycles)
  idleT?: number; // how long a walking customer has been (nearly) still
  delay?: number; // a rush customer who has not come round the corner yet (hidden, drawn nowhere)
  hx?: number; hy?: number; yielding?: boolean; yieldT?: number; noYield?: number; // heading, and keeping a gap to the person ahead
  stay?: number; tasks?: number; // an employee: how long they stay at this stand, how many jobs they have done
  wk?: HTMLElement; walking?: boolean; // a customer's walk layer (made once the sheet is loaded); true while it, not the standing picture, is shown
}

// walking nodes on the floor, along the front wall; stands hang off them
const SPINE: Pt[] = [DOOR_IN, [290, 500], [360, 530], [420, 550]];
function branchOf(i: number): { k: number; pts: Pt[] } {
  const s = SPOTS[i], st = s.stand;
  if (s.name.startsWith('Fridge')) return { k: 3, pts: [[447, 546], [447, 432], st] };
  if (s.name.startsWith('Counter')) return { k: 3, pts: [[447, 546], [447, 500], st] };
  if (s.name.startsWith('Checkout')) return { k: 3, pts: [[447, 546], st] };
  if (s.name.startsWith('Back wall')) return { k: 0, pts: [[226, 462], st] };
  if (st[0] < 200) return { k: 0, pts: [[175, 449], st] };
  if (s.name.startsWith('Island')) return { k: 2, pts: [st] };
  return { k: 1, pts: [st] };
}
/** The way from the end of the spine to the waiting spot of a customer with a question (open floor, away from the line). */
const ASK_WAY: Pt[] = [[470, 542], [520, 516]];
/** Round the left end of the counter to the till, and from the coffee corner to the spine. */
const TILL_WAY: Pt[] = [[441, 452], [441, 408], [480, 394]];
const CORNER_WAY: Pt[] = [[226, 462], [246, 488]];
/** Next to the cashier, behind the counter: where the owner helps out at a rush when an employee has the till. */
const HELP: Pt = [474, 395];
/** After turning round a person keeps that side for this long (seconds), so a crooked path does not make them flick left and right. */
const TURN_REST = 0.35;
/** Which way somebody looks in their pictures: 1 right, -1 left (Priya). */
const looks = (sprite: string) => WALKS[sprite]?.face ?? 1;
const isStaff = (w: { stage: string; sprite: string }) => w.stage === 'staff' || w.sprite === 'tomas' || w.sprite === 'priya' || w.sprite === 'gus';
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rev = <T,>(a: T[]) => [...a].reverse();
const nodes = (pts: Pt[]): Node[] => pts.map((p) => ({ p }));
/** From the spine node `a` to the spine node `b`. */
const spineWalk = (a: number, b: number): Pt[] => (a <= b ? SPINE.slice(a, b + 1) : rev(SPINE.slice(b, a + 1)));

const DIRT: Pt[] = [[300, 490], [236, 452], [188, 436], [372, 530], [330, 512], [455, 520], [492, 508], [264, 440]];
const GARBAGE: Pt[] = [[130, 678], [146, 686], [114, 686], [138, 696], [122, 702], [158, 694]];
/** People going the same way keep at least this far apart (art units); the one behind slows down or waits a moment. */
export const FOLLOW_GAP = 40;
/** The owner's walking speed: a walk cycle (two steps) takes about 1.2 s, and the feet cover the floor at the speed she moves. */
const OWNER_SPEED = speedForCycle(1.2);
/** Where Priya picks up a box: on the pavement beside the door. */
const FETCH: Pt = [150, 692];
const BOXES: Pt[] = [[520, 520], [544, 512], [532, 536], [556, 526], [520, 504], [544, 496], [566, 512], [508, 534]];

export class ShopView {
  private host: HTMLElement;
  private stage: HTMLElement;
  private chips: HTMLElement;
  private spots: SpotView[] = [];
  private people: HTMLElement;
  private walkers: Walker[] = [];
  /** Who stands at the till: the owner, or Tomás during working hours. `c` is the figure drawn there. */
  private cash!: { el: HTMLElement; bd: HTMLElement; head: HTMLElement | null; greet: number; who: Walker | null };
  private figs: Partial<Record<'owner' | 'tomas', { el: HTMLElement; bd: HTMLElement; head: HTMLElement | null }>> = {};
  private till: 'owner' | 'tomas' | 'nobody' = 'owner';
  private ownerAt: 'till' | 'corner' = 'till'; // where the owner stands when she is not walking
  private idle!: { el: HTMLElement; bd: HTMLElement; sh: HTMLElement }; // the owner in the coffee corner
  private staff: string[] = []; private staffSeen = false;
  private unpacked = -1; private trips = 0; // Priya's boxes still to be carried in
  private base!: HTMLImageElement;
  private t = 0;
  private ownerOut = false;
  private dirtG: HTMLElement; private garbG: HTMLElement; private boxG: HTMLElement;
  private todM: HTMLElement; private todS: HTMLElement;
  private sign: HTMLElement; private door: HTMLElement;
  private live = { open: true, perHour: 0 };
  private cache = { dirt: -1, garbage: -1, boxes: -1, name: '', open: null as boolean | null, hour: -1 };
  private inset = 70;
  private spawnIn = 3;
  /** Customers whose walk sheet has loaded (they walk with real frames; everybody else keeps the old bounce until theirs is ready). */
  walksReady = new Set<string>();
  private sheetImgs = new Map<string, HTMLImageElement>(); // the loaded sheets are kept, so the browser keeps them decoded and a new walker's layer never fetches again
  private asking: string | null = null;
  private rushWait = 0; // rush customers still waiting for a free look
  private last = performance.now();
  private owned = 10; private shelvesN = 10;
  private lastOpts: ViewOpts | null = null;
  selected = -1;
  frames = 0; maxFrameMs = 0;

  constructor(host: HTMLElement, private onSpot: (i: number) => void, private onBox: () => void = () => {}) {
    this.host = host;
    host.innerHTML = '';
    host.classList.add('stagehost');
    const bd = div('backdrop', host); bd.style.backgroundImage = `url(${emptyUrl})`;
    this.stage = div('stage', host);
    this.stage.style.width = ART_W + 'px'; this.stage.style.height = ART_H + 'px';
    const base = document.createElement('img');
    base.className = 'base'; base.src = emptyUrl; base.alt = ''; base.draggable = false;
    base.setAttribute('width', String(ART_W)); base.setAttribute('height', String(ART_H));
    this.stage.appendChild(base); this.base = base;
    // things people can walk behind: a copy of the empty picture in their own layer
    for (const o of OCCLUDERS) piece(this.stage, emptyUrl, o.poly, o.z);
    // stock layers
    // (the stock of the long shelf, island and counter is clipped to the painted silhouette too, so a stock rectangle never paints floor over a person)
    const layers = new Map<string, HTMLElement>();
    const layerFor = (name: string, z: number): { parent: HTMLElement; z0: number } => {
      const key = name.startsWith('Long shelf') ? 'long' : name.startsWith('Island') ? 'island' : name.startsWith('Counter') ? 'counter' : '';
      if (!key) return { parent: this.stage, z0: z };
      let l = layers.get(key);
      if (!l) {
        const o = key === 'long' ? LONG_SHELF_OUTLINE : key === 'island' ? ISLAND_OUTLINE : COUNTER_STOCK_OUTLINE;
        l = div('clipl', this.stage);
        l.style.cssText = `left:0;top:0;width:${ART_W}px;height:${ART_H}px;z-index:${z};clip-path:polygon(${o.map((p) => `${px(p[0])} ${px(p[1])}`).join(',')})`;
        layers.set(key, l);
      }
      return { parent: l, z0: 0 };
    };
    for (const [i, s] of SPOTS.entries()) {
      const z = spotZ(s.name);
      const L = layerFor(s.name, z);
      const under = L.parent === this.stage ? [] : [ // the same stock once more, whole, under everybody: whatever hangs on the wall above the counter stays behind people
        ...s.quads.map((q) => piece(this.stage, fullUrl, lowerHalf(q, 0.45), 5)), ...s.quads.map((q) => piece(this.stage, fullUrl, [...q], 6))];
      const half = [...s.quads.map((q) => piece(L.parent, fullUrl, lowerHalf(q, 0.45), L.z0)), ...under.slice(0, s.quads.length)];
      const full = [...s.quads.map((q) => piece(L.parent, fullUrl, [...q], L.z0 + 1)), ...under.slice(s.quads.length)];
      for (const e of [...half, ...full]) e.classList.add('stock');
      this.spots.push({ half, full, chip: document.createElement('div'), level: 0, sig: '' });
      void i;
    }
    this.dirtG = div('decals', this.stage); this.dirtG.style.zIndex = '3';
    this.people = div('people', this.stage);
    this.garbG = div('decals', this.people); this.boxG = div('decals', this.people);
    const cp = this.makePerson('owner', CASHIER[0], CASHIER[1], true);
    this.figs.owner = cp;
    this.cash = { el: cp.el, bd: cp.bd, head: cp.head, greet: 0, who: null };
    cp.el.style.zIndex = String(COUNTER_Z - 1);
    cp.bd.style.transformOrigin = '50% 100%';
    this.idle = this.makePerson('owner', CORNER[0], CORNER[1]);
    this.idle.el.style.zIndex = String(FACADE_Z - 5_000 + CORNER[1]); this.idle.el.classList.add('gone', 'corner');
    this.todM = div('tod m', this.stage); this.todS = div('tod s', this.stage);
    this.sign = div('namesign', this.stage); this.sign.style.display = 'none';
    this.door = div('doorsign', this.stage);
    this.chips = div('chips', this.stage);
    for (const [i, s] of SPOTS.entries()) {
      const c = div('c3', this.chips);
      c.style.left = s.chip[0] + 'px'; c.style.top = s.chip[1] + 'px';
      c.innerHTML = '<div class="in"><i class="ring"></i><span class="ic"></span></div>';
      this.spots[i].chip = c;
    }
    if (new URLSearchParams(location.search).get('debug') === 'spots') this.debugOverlay();

    this.gestures();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(() => this.stage.classList.add('anim'));
    requestAnimationFrame((t) => this.loop(t));
    this.loadWalks();
  }

  // ---- framing, pan and zoom ----
  private geo: Geo = { tx: 0, ty: 0, s: 1 };
  private cam: Cam = { z: 1, cx: 0, cy: 0 };
  private view: CamView = { W: 390, H: 844, top: 70, bottom: 774, s: 1, tx0: 0, ty0: 0, artW: ART_W, artH: ART_H };
  /** Called the first time the player pans or zooms. */
  onGesture: (() => void) | null = null;
  setInset(px: number) { this.inset = px; this.resize(); }
  get zoom() { return this.cam.z; }
  private resize() {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    if (!W || !H) return;
    const hud = document.getElementById('hud');
    const top = hud ? Math.max(0, hud.getBoundingClientRect().bottom - this.host.getBoundingClientRect().top) + 6 : 70;
    const availH = Math.max(160, H - this.inset - top);
    // Whole shop (front and street included) when there is room; with a tall panel the shop front slides under it.
    const whole = SHOP_BOTTOM - SHOP_TOP;
    // With free height the picture grows a little past the width (the outer 5% of each side is street), centred.
    const s = Math.min(W / COVER_W, Math.max(availH / whole, availH / (INTERIOR_BOTTOM - SHOP_TOP)));
    const tx = (W - ART_W * s) / 2;
    let ty: number;
    if (ART_H * s <= availH) ty = top + (availH - ART_H * s) / 2; // the whole picture fits: centre it, soft edges blend into the backdrop
    else ty = top + (availH - Math.min(whole * s, availH)) / 2 - SHOP_TOP * s;
    this.fit = s;
    this.view = { W, H, top, bottom: top + availH, s, tx0: tx, ty0: ty, artW: ART_W, artH: ART_H };
    this.cam = clampCam(this.cam, this.view);
    this.apply();
  }
  private fit = 1;
  private apply() {
    const g = camToGeo(this.cam, this.view);
    this.geo = g;
    this.stage.style.transform = `translate(${g.tx}px,${g.ty}px) scale(${g.s})`;
    this.stage.style.setProperty('--inv', String((1 / g.s) * Math.max(0.76, Math.min(1, this.fit / 0.578))));
    this.stage.classList.toggle('zoomed', this.cam.z > 1.01);
    if (this.cam.z > 1.3) this.loadHi();
  }

  // hi-res pictures: loaded the first time the player zooms in past 1.3x (about 900 KB), never on the first load
  private hi: 'no' | 'loading' | 'yes' = 'no';
  private loadHi() {
    if (this.hi !== 'no') return;
    this.hi = 'loading';
    const load = (u: string) => new Promise<void>((res) => { const i = new Image(); i.onload = () => res(); i.onerror = () => res(); i.src = u; });
    void Promise.all([load(emptyHiUrl), load(fullHiUrl)]).then(() => {
      this.hi = 'yes';
      this.base.src = emptyHiUrl;
      for (const e of this.stage.querySelectorAll<HTMLElement>('.piece')) e.style.backgroundImage = `url(${e.dataset.src === 'f' ? fullHiUrl : emptyHiUrl})`;
    });
  }
  /** Back to the fit (used by double tap and tests). */
  resetView(animate = true) { this.goTo(homeCam(this.view), animate); }
  setZoom(z: number, fx?: number, fy?: number) { const r = this.host.getBoundingClientRect(); this.goTo(zoomAt(this.cam, this.view, z / this.cam.z, fx ?? this.view.W / 2, (fy ?? (this.view.top + this.view.bottom) / 2)), false); void r; }
  /** Where the owner is while she walks a chore (art units), or null when she is at the till. */
  ownerPos(): { x: number; y: number } | null { const o = this.walkers.find((w) => w.stage === 'owner'); return o ? { x: o.x, y: o.y } : null; }
  /** Centre the free window on an art point at zoom z (also used by tests and screenshots). */
  focusArt(ax: number, ay: number, z: number) { this.goTo({ z, cx: ax, cy: ay }, false); }
  panPx(dx: number, dy: number) { this.cam = panBy(this.cam, this.view, dx, dy); this.apply(); this.moved(); }

  private tw: { from: Cam; to: Cam; t: number; dur: number } | null = null;
  private vel = { x: 0, y: 0 };
  private goTo(to: Cam, animate: boolean) {
    this.vel = { x: 0, y: 0 };
    if (!animate) { this.cam = clampCam(to, this.view); this.tw = null; this.apply(); this.moved(); return; }
    this.tw = { from: { ...this.cam }, to: clampCam(to, this.view), t: 0, dur: 0.3 };
    this.stage.classList.add('gest');
  }
  private movedOnce = false;
  private moved() { if (!this.movedOnce) { this.movedOnce = true; this.onGesture?.(); } }
  private stepCam(dt: number) {
    if (this.tw) {
      const w = this.tw; w.t += dt; const k = Math.min(1, w.t / w.dur), e = 1 - Math.pow(1 - k, 3);
      this.cam = clampCam({ z: w.from.z + (w.to.z - w.from.z) * e, cx: w.from.cx + (w.to.cx - w.from.cx) * e, cy: w.from.cy + (w.to.cy - w.from.cy) * e }, this.view);
      this.apply();
      if (k >= 1) { this.tw = null; this.endGesture(); }
    } else if (Math.abs(this.vel.x) > 0.02 || Math.abs(this.vel.y) > 0.02) {
      this.cam = panBy(this.cam, this.view, this.vel.x * dt * 1000, this.vel.y * dt * 1000);
      const f = Math.pow(0.9, dt * 60); this.vel.x *= f; this.vel.y *= f;
      this.apply();
      if (Math.abs(this.vel.x) <= 0.02 && Math.abs(this.vel.y) <= 0.02) this.endGesture();
    }
  }
  private endTimer = 0;
  private endGesture() {
    clearTimeout(this.endTimer);
    this.endTimer = window.setTimeout(() => this.stage.classList.remove('gest'), 80);
  }

  /** One finger or the mouse drags, two fingers pinch, the wheel zooms, a double tap on the floor toggles 1x and 2x. */
  private gestures() {
    const host = this.host;
    const ptrs = new Map<number, { x: number; y: number }>();
    const rel = (e: { clientX: number; clientY: number }) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    let down: { x: number; y: number; t: number } | null = null;
    let wasMoved = false, lastD = 0, lastTap: { x: number; y: number; t: number } | null = null, lastT = 0;
    const mid = () => { const a = [...ptrs.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; };
    let lastMid = { x: 0, y: 0 };
    host.addEventListener('pointerdown', (e) => {
      const p = rel(e);
      ptrs.set(e.pointerId, p);
      this.tw = null; this.vel = { x: 0, y: 0 };
      try { host.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (ptrs.size === 1) { down = { ...p, t: Date.now() }; wasMoved = false; lastT = performance.now(); }
      else if (ptrs.size === 2) { wasMoved = true; const m = mid(); lastD = m.d; lastMid = m; this.stage.classList.add('gest'); }
    });
    host.addEventListener('pointermove', (e) => {
      const prev = ptrs.get(e.pointerId); if (!prev) return;
      const p = rel(e); ptrs.set(e.pointerId, p);
      if (ptrs.size === 1 && down) {
        if (!wasMoved && Math.hypot(p.x - down.x, p.y - down.y) > 10) { wasMoved = true; if (this.cam.z > 1) this.stage.classList.add('gest'); }
        if (wasMoved && this.cam.z > 1) {
          const now = performance.now(), dtm = Math.max(1, now - lastT); lastT = now;
          const dx = p.x - prev.x, dy = p.y - prev.y;
          this.cam = panBy(this.cam, this.view, dx, dy);
          this.vel = { x: this.vel.x * 0.6 + (dx / dtm) * 0.4, y: this.vel.y * 0.6 + (dy / dtm) * 0.4 };
          this.apply(); this.moved();
        }
      } else if (ptrs.size === 2) {
        const m = mid();
        if (lastD > 0) this.cam = zoomAt(this.cam, this.view, m.d / lastD, m.x, m.y);
        this.cam = panBy(this.cam, this.view, m.x - lastMid.x, m.y - lastMid.y);
        lastD = m.d; lastMid = m;
        this.apply(); this.moved();
      }
    });
    const up = (e: PointerEvent, cancel: boolean) => {
      if (!ptrs.has(e.pointerId)) return;
      const p = rel(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size === 1) { const r = [...ptrs.values()][0]; down = null; lastD = 0; void r; return; }
      if (ptrs.size > 1) return;
      const d = down; down = null;
      if (!cancel && d && !wasMoved && Date.now() - d.t < 700 && Math.hypot(p.x - d.x, p.y - d.y) <= 12) {
        if (this.tap(e.clientX, e.clientY)) { lastTap = null; return; }
        const now = Date.now();
        if (lastTap && now - lastTap.t < 330 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 36) {
          lastTap = null;
          this.goTo(this.cam.z > 1.2 ? homeCam(this.view) : zoomAt(this.cam, this.view, ZOOM_MAX / this.cam.z, p.x, p.y), true);
          this.moved();
        } else lastTap = { ...p, t: now };
        return;
      }
      if (wasMoved && this.cam.z > 1) {
        const fast = Math.hypot(this.vel.x, this.vel.y) > 0.15 && performance.now() - lastT < 80;
        if (!fast) { this.vel = { x: 0, y: 0 }; this.endGesture(); }
      } else this.endGesture();
    };
    host.addEventListener('pointerup', (e) => up(e, false));
    host.addEventListener('pointercancel', (e) => up(e, true));
    host.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = rel(e);
      this.stage.classList.add('gest');
      this.cam = zoomAt(this.cam, this.view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
      this.apply(); this.moved(); this.endGesture();
    }, { passive: false });
  }

  /** A tap on the picture. Returns true when it hit a shelf spot or a box. */
  private tap(cx: number, cy: number): boolean {
    const r = this.host.getBoundingClientRect();
    const [ax, ay] = toArt(this.geo, cx - r.left, cy - r.top);
    const s = this.geo.s;
    let best = -1, bd = 1e9;
    for (const [i, sp] of SPOTS.entries()) {
      const inside = sp.quads.some((q) => inQuad(q, ax, ay));
      const d = Math.min(dist([ax, ay], sp.chip), dist([ax, ay], centroid(sp.quads))) * s - (inside ? 22 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    // the boxes stand on the floor beside the shelves: a tap on one goes to unpacking
    for (let i = 0; i < Math.min(BOXES.length, this.lastOpts?.boxes ?? 0); i++) if (Math.abs(ax - BOXES[i][0]) < Math.max(18, 24 / s) && Math.abs(ay - BOXES[i][1] + 11) < Math.max(14, 24 / s)) { this.onBox(); return true; }
    if (best >= 0 && bd < 40) { this.onSpot(best); return true; }
    return false;
  }

  // ---- state ----
  update(o: ViewOpts) {
    this.lastOpts = o;
    this.live = { open: o.open, perHour: o.perHour };
    this.asking = o.open ? o.asking ?? null : null;
    this.owned = o.plan.length; this.shelvesN = o.shelves.length;
    for (const [i, sv] of this.spots.entries()) {
      const pid = o.shelves[i] ?? null, f = o.fill[i] ?? 0;
      const level: Level = !pid || f < 0.04 ? 0 : f < 0.6 ? 1 : 2;
      if (level !== sv.level) {
        sv.level = level;
        sv.half.forEach((e) => e.classList.toggle('on', level >= 1));
        sv.full.forEach((e) => e.classList.toggle('on', level >= 2));
      }
      this.chipFor(i, sv, o, pid, f);
    }
    this.decals(o);
    this.look(o);
    this.staff = o.open ? o.staff ?? [] : [];
    const n = o.unpacked ?? 0;
    if (this.unpacked >= 0 && n > this.unpacked) this.trips = Math.min(4, this.trips + n - this.unpacked);
    this.unpacked = n;
    this.syncStaff();
    this.figures();
  }

  private chipFor(i: number, sv: SpotView, o: ViewOpts, pid: string | null, f: number) {
    const owned = i < o.plan.length, active = i < o.shelves.length;
    const shown = active ? pid : o.plan[i] ?? null;
    const kind = !owned ? (i === o.plan.length ? 'buy' : 'lock') : !shown ? 'empty' : !active ? 'soon' : f < 0.04 ? 'out' : f < 0.3 ? 'low' : 'ok';
    const sig = `${kind}:${shown}:${i === this.selected}:${this.showAll}`;
    if (sig === sv.sig) return;
    sv.sig = sig;
    sv.chip.className = `c3 ${kind}${i === this.selected ? ' sel' : ''}${this.showAll ? ' all' : ''}`;
    const ic = sv.chip.querySelector('.ic') as HTMLElement;
    ic.innerHTML = kind === 'lock' ? LOCK : kind === 'buy' || kind === 'empty' ? PLUS : shown ? productIcon(shown) : PLUS;
  }

  private showAll = false;
  /** Show every chip in full (the Shelves tab is open). */
  setShowAll(v: boolean) { if (v === this.showAll) return; this.showAll = v; this.spots.forEach((s) => (s.sig = '')); if (this.lastOpts) this.update(this.lastOpts); }
  setSelected(i: number) {
    if (i === this.selected) return;
    this.selected = i; this.spots.forEach((s) => (s.sig = ''));
    if (this.lastOpts) this.update(this.lastOpts);
  }

  private decals(o: ViewOpts) {
    const dirtN = Math.min(DIRT.length, Math.round(o.dirt / 12));
    if (dirtN !== this.cache.dirt) {
      this.cache.dirt = dirtN; this.dirtG.innerHTML = '';
      for (let i = 0; i < dirtN; i++) { const d = div('dirt', this.dirtG); d.style.left = DIRT[i][0] + 'px'; d.style.top = DIRT[i][1] + 'px'; d.style.width = 34 + (i % 3) * 14 + 'px'; }
    }
    const gN = Math.min(GARBAGE.length, Math.round(o.garbage / 25));
    if (gN !== this.cache.garbage) {
      this.cache.garbage = gN; this.garbG.innerHTML = '';
      for (let i = 0; i < gN; i++) { const g = div('bag', this.garbG); g.style.left = GARBAGE[i][0] + 'px'; g.style.top = GARBAGE[i][1] + 'px'; g.style.zIndex = String(100_000 + Math.round(GARBAGE[i][1] * 10)); }
    }
    const bN = Math.min(BOXES.length, o.boxes);
    if (bN !== this.cache.boxes) {
      this.cache.boxes = bN; this.boxG.innerHTML = '';
      for (let i = 0; i < bN; i++) { const b = div('box', this.boxG); b.style.left = BOXES[i][0] + 'px'; b.style.top = BOXES[i][1] + 'px'; b.style.zIndex = String(45_000 + Math.round(BOXES[i][1])); }
    }
    const name = (o.shopName ?? 'Corner Shop').trim() || 'Corner Shop';
    if (name !== this.cache.name) {
      this.cache.name = name;
      if (name === 'Corner Shop') this.sign.style.display = 'none';
      else {
        const [a, ...rest] = name.split(/\s+/);
        this.sign.innerHTML = `<span>${esc(a)}</span>${rest.length ? ` <em>${esc(rest.join(' '))}</em>` : ''}`;
        this.sign.style.fontSize = Math.min(30, 232 / Math.max(8, name.length) / 0.6) + 'px';
        this.sign.style.display = 'block';
      }
    }
    if (o.open !== this.cache.open) { this.cache.open = o.open; this.door.className = 'doorsign ' + (o.open ? 'open' : 'closed'); this.door.textContent = o.open ? 'Open' : 'Closed'; }
  }

  /** Time of day: the picture is the open evening; the rest is a colour wash over it. */
  private look(o: ViewOpts) {
    const key = Math.round(o.hour * 4) + (o.open ? 1000 : 0);
    if (key === this.cache.hour) return;
    this.cache.hour = key;
    const h = o.hour;
    // [multiply colour, multiply strength, screen colour, screen strength]
    let m = ['#ffffff', 0], sc = ['#000000', 0];
    if (!o.open) m = h >= 21 || h < 5 ? ['#2a3f96', 0.92] : ['#4a60b0', 0.7]; // night: deep blue
    else if (h < 10) { m = ['#ffe3c4', 0.35]; sc = ['#ffd9a8', 0.22]; } // morning: warm and light
    else if (h < 16) { m = ['#bcd6ff', 0.55]; sc = ['#e3efff', 0.3]; } // midday: cool daylight, not evening
    else if (h < 19) sc = ['#ffc890', 0.1]; // late afternoon
    this.todM.style.background = String(m[0]); this.todM.style.opacity = String(m[1]);
    this.todS.style.background = String(sc[0]); this.todS.style.opacity = String(sc[1]);
  }

  // ---- people ----
  // ---- employees in the shop ----
  /** Show who is at the till and whether the owner stands in the coffee corner. */
  private figures() {
    const open = this.live.open, ownerIn = open && !this.ownerOut;
    const at = this.till === 'tomas' ? 'tomas' : 'owner';
    if (at === 'tomas' && !this.figs.tomas) { const f = this.makePerson('tomas', CASHIER[0], CASHIER[1], true); f.el.style.zIndex = String(COUNTER_Z - 1); f.bd.style.transformOrigin = '50% 100%'; this.figs.tomas = f; }
    const f = this.figs[at]!;
    if (this.cash.el !== f.el) { this.cash.el.classList.add('gone'); this.cash = { ...this.cash, el: f.el, bd: f.bd, head: f.head, greet: 0 }; }
    f.el.classList.toggle('gone', !open || (at === 'owner' && !(ownerIn && this.ownerAt === 'till')));
    this.idle.el.classList.toggle('gone', !(ownerIn && this.ownerAt === 'corner'));
  }
  /** The way from a stand (or the door, -1) to another stand along the floor. */
  private floorWay(from: number, to: number): Pt[] {
    const a = from >= 0 ? branchOf(from) : { k: 0, pts: [] as Pt[] }, b = to >= 0 ? branchOf(to) : { k: 0, pts: [] as Pt[] };
    if (from >= 0 && to >= 0 && a.k === b.k && standGroup(SPOTS[from].name) === standGroup(SPOTS[to].name)) return [SPOTS[to].stand];
    return [...rev(a.pts).slice(1), ...spineWalk(a.k, b.k), ...b.pts];
  }
  /** Free stands for an employee. Gus prefers floor in front of units that are not in use, so customers keep theirs; Priya goes to the stocked ones. */
  private staffStand(id: string, not = -1): number {
    const t = this.takenStands(), free = SPOTS.map((_, i) => i).filter((i) => i !== not && !t.spots.has(i) && !t.groups.has(standGroup(SPOTS[i].name)));
    const like = free.filter((i) => (id === 'priya' ? i < this.shelvesN : i >= this.shelvesN));
    const pool = like.length && (id === 'priya' || Math.random() < 0.6) ? like : free;
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : -1;
  }
  /**
   * Brings the picture in line with who works now. Employees come in from the street at opening and walk out at closing (or when they are let go);
   * when the page opens they are already in the shop. While Tomás has the till the owner stands in the coffee corner; outside those hours
   * she is at the till herself.
   */
  private syncStaff() {
    const first = !this.staffSeen; this.staffSeen = true;
    if (!this.live.open) { // closing: the one at the till walks home, everybody on the floor leaves in step() as the customers do
      if (this.till === 'tomas') this.tomasLeaves();
      this.ownerAt = 'till'; this.trips = 0;
      return;
    }
    for (const id of this.staff) {
      if (this.walkers.some((w) => w.sprite === id) || (id === 'tomas' && this.till === 'tomas')) continue;
      if (first) { // they were here before the page was opened
        if (id === 'tomas') { this.till = 'tomas'; this.ownerAt = 'corner'; } else { const i = this.staffStand(id); if (i >= 0) { const w = this.makeStaff(id, SPOTS[i].stand); w.inside = true; w.spot = i; w.stay = 1 + Math.random() * 3; this.place(w, 0); } }
      } else if (!this.streetBusy()) {
        const w = this.makeStaff(id, STREET_START);
        w.route = [{ p: PAVEMENT }, { p: DOOR_OUT, act: 'enter' }];
        if (id === 'tomas') w.route.push(...nodes([...SPINE.slice(1), [447, 546], ...TILL_WAY]), { p: CASHIER, act: 'till' });
        this.place(w, 0);
      }
    }
    for (const w of this.walkers) if (w.stage === 'staff' && !this.staff.includes(w.sprite) && w.hold <= 0) this.staffLeaves(w);
    if (this.till === 'tomas' && !this.staff.includes('tomas')) this.tomasLeaves();
    const coming = this.walkers.some((w) => w.sprite === 'tomas' && w.stage === 'staff' && w.inside);
    const want = this.till === 'tomas' || coming ? 'corner' : 'till';
    if (this.ownerAt !== want && !this.ownerOut && !this.walkers.some((w) => w.sprite === 'tomas' && w.stage === 'out' && behindCounter(w.x, w.y))) this.ownerMoves(want);
  }
  private makeStaff(id: string, at: Pt): Walker {
    const ws = WALKS[id], { el, bd, sh } = this.makePerson(id, at[0], at[1]);
    const speed = (ws ? ws.cycleDist / ws.cycleSec : 38) * (id === 'priya' ? 1.3 : id === 'gus' ? 1 : 1.15); // Priya is fast, Gus takes his time
    const w: Walker = { el, img: bd, sh, sprite: id, x: at[0], y: at[1], route: [], stage: 'staff', wait: 0, speed, bob: 0, inside: false, spot: -1, hold: 0, face: 1, moving: false, v: 0, ph: 0, ph0: Math.random() * 6, fs: 1, cyc: 0, stay: 0, tasks: 0 };
    this.walkers.push(w);
    return w;
  }
  private tomasLeaves() {
    this.till = 'nobody'; this.figs.tomas?.el.classList.add('gone');
    const w = this.makeStaff('tomas', CASHIER); w.inside = true; w.face = -1; w.fs = -1; w.stage = 'out';
    w.route = [...nodes([...rev(TILL_WAY), [447, 546], ...spineWalk(3, 0)]), { p: DOOR_IN, act: 'leave' }];
    this.place(w, 0);
  }
  /** Home time (closing, or let go): from wherever they are, along the floor and out. */
  private staffLeaves(w: Walker) {
    if (!w.inside) { w.stage = 'out'; w.spot = -1; w.route = [{ p: PAVEMENT }, { p: STREET_END, act: 'end' }]; return; }
    if (w.route.length || w.spot < 0) { this.toExit(w); w.spot = -1; return; }
    w.stage = 'out'; w.route = [...nodes(this.floorWay(w.spot, -1)), { p: DOOR_IN, act: 'leave' }]; w.spot = -1;
  }
  /** The next job. Gus goes round the shop and every fourth time takes a bag out; Priya carries a box in from the street for each delivery, else stands by a shelf. */
  private nextJob(w: Walker) {
    const from = w.spot, id = w.sprite, n = (w.tasks = (w.tasks ?? 0) + 1);
    const to = this.staffStand(id, from);
    w.wait = 0;
    if (to < 0) { w.stay = 2; return; } // everything is taken: wait here a moment
    const out = id === 'gus' ? n % 4 === 0 : this.trips > 0;
    if (id === 'priya' && out) this.trips--;
    w.route = out
      ? [...nodes(this.floorWay(from, -1)), { p: DOOR_IN, act: 'leave' }, { p: id === 'gus' ? GARBAGE[1] : FETCH, pause: 0.9 }, { p: DOOR_OUT, act: 'enter' }, ...nodes(this.floorWay(-1, to).slice(1))]
      : nodes(this.floorWay(from, to));
    w.spot = to;
    w.stay = id === 'gus' ? 3.5 + Math.random() * 3 : out ? 3 + Math.random() * 1.5 : 9 + Math.random() * 7;
  }
  /** The owner changes places between the till and the coffee corner. */
  private ownerMoves(to: 'till' | 'corner') {
    const way: Pt[] = [CORNER, ...CORNER_WAY, ...SPINE.slice(1), [447, 546], ...TILL_WAY, CASHIER];
    this.ownerSets(to === 'till' ? nodes(way.slice(1)) : nodes(rev(way).slice(1)), () => { this.ownerAt = to; });
  }
  private ownerDone: (() => void) | null = null;
  /** The owner leaves where she stands and walks `route`; the standing figure is hidden meanwhile. */
  private ownerSets(route: Node[], done: (() => void) | null = null) {
    const at = this.ownerAt === 'till' ? CASHIER : CORNER;
    const pp = this.makePerson('owner', at[0], at[1], false, true);
    route[route.length - 1] = { ...route[route.length - 1], act: 'end' };
    const o: Walker = {
      el: pp.el, img: pp.bd, sh: pp.sh, sprite: 'owner', x: at[0], y: at[1], route,
      stage: 'owner', wait: 0, speed: OWNER_SPEED, bob: 0, inside: true, spot: -1, hold: 0, face: -1, moving: false, v: 0, ph: 0, ph0: 1, fs: -1, cyc: 0,
    };
    this.walkers.push(o);
    this.ownerDone = done;
    this.ownerOut = true; this.figures(); // the standing figure fades out as the walking owner fades in
    pp.el.style.opacity = '0'; void pp.el.offsetWidth; pp.el.style.opacity = '1';
    this.place(o, 0);
  }

  private makePerson(sprite: string, x: number, y: number, split = false, sheet = false) {
    const el = div('pp', this.people);
    const [w, h] = SPRITE[sprite] ?? [160, 415];
    const k = PERSON_H / SPRITE.owner[1];
    const W = w * k, H = h * k;
    const sh = div('sh', el);
    const bd = div(sheet ? 'bd wk' : 'bd', el);
    if (sheet) { // the owner's walk frames: one frame of the sheet is shown at a time, feet anchored on the ground point
      const kk = PERSON_H / OWNER_WALK.personH, o = OWNER_WALK;
      bd.style.cssText = `width:${px(o.w * kk)};height:${px(o.h * kk)};left:${px(-o.anchorX * kk)};top:${px(-o.anchorY * kk)};transform-origin:${px(o.anchorX * kk)} ${px(o.anchorY * kk)};background-image:url(${walkUrl});background-size:${px(o.w * o.frames * kk)} ${px(o.h * kk)}`;
    } else bd.style.cssText = `width:${px(W)};height:${px(H)};left:${px(-W / 2)};top:${px(-H)}`;
    const mk = (parent: HTMLElement, clip?: string) => {
      const img = document.createElement('img');
      img.src = spriteUrl(sprite) ?? standIn(sprite); img.alt = ''; img.draggable = false;
      if (clip) img.style.clipPath = clip;
      parent.appendChild(img);
    };
    let head: HTMLElement | null = null;
    if (split) { // the cashier: head and body are separate layers (cut at the neck) so the head can nod
      mk(bd, 'inset(26% 0 0 0)');
      head = div('hd', bd);
      mk(head, 'inset(0 0 71% 0)');
    } else if (!sheet) mk(bd);
    el.style.transform = `translate(${x}px,${y}px)`;
    return { el, bd, head, sh };
  }

  /** Somebody is still at the spot where people come round the corner (nobody is put on top of them). */
  private streetBusy(self?: Walker): boolean { return this.walkers.some((w) => w !== self && !(w.delay && w.delay > 0) && !w.inside && dist([w.x, w.y], STREET_START) < FOLLOW_GAP); }
  /** Looks nobody is wearing right now (walking in, browsing, queueing and walking out all count). */
  private freeLooks(): string[] { const used = new Set(this.walkers.map((w) => w.sprite)); return CUSTOMERS.filter((c) => !used.has(c)); }
  private spawn(queue = false, at?: { stand: number } | 'pay' | 'ask', look?: string, fromRush = false): Walker | null {
    if (this.walkers.filter((w) => w.stage !== 'owner' && !isStaff(w)).length >= 8) return null;
    if ((!at || at === 'ask') && !fromRush && this.streetBusy()) return null; // (somebody is just coming round the corner: wait a moment)
    const free = this.freeLooks();
    if (look ? !free.includes(look as (typeof CUSTOMERS)[number]) : !free.length) return null; // no repeat: the customer waits until a look is free
    // one person per stand and a queue of at most QUEUE_MAX: whoever finds no room waits outside (nothing is drawn)
    if (at === 'pay') { if (!this.queueFree()) return null; }
    else if (at === 'ask') { /* has a spot of its own */ }
    else if (at) { const t = this.takenStands(); if (t.spots.has(at.stand) || t.groups.has(standGroup(SPOTS[at.stand].name))) return null; }
    else if (queue) { if (!this.queueFree()) return null; }
    else if (!this.freeStands().length) { if (!this.queueFree()) return null; queue = true; }
    const sprite = look ?? free[Math.floor(Math.random() * free.length)];
    const ws = WALKS[sprite];
    const speed = ws ? (ws.cycleDist / ws.cycleSec) * (1 + Math.random() * 0.45) : 34 + Math.random() * 22; // feet cover the floor as the video's steps do (shorter steps, slower walk for haddad and okafor)
    const w = {
      sprite, x: STREET_START[0], y: STREET_START[1], route: [] as Node[], stage: 'in', wait: 0, speed, bob: 0, inside: false, spot: -1, hold: 0, face: 1, moving: false,
      v: 0, ph: Math.random() * 6.28, ph0: Math.random() * 6.28, fs: 1, cyc: 0,
    } as Omit<Walker, 'el' | 'img' | 'sh'> as Walker;
    const { el, bd, sh } = this.makePerson(sprite, w.x, w.y);
    w.el = el; w.img = bd; w.sh = sh;
    this.walkers.push(w);
    if (at === 'pay') { w.inside = true; w.stage = 'pay'; w.x = PAY[0]; w.y = PAY[1]; w.wait = -1; }
    else if (at === 'ask') { w.route = [{ p: PAVEMENT }, { p: DOOR_OUT, act: 'enter' }, ...nodes([...SPINE.slice(1), ...ASK_WAY, ASK])]; w.stage = 'ask'; w.spot = -3; }
    else if (at) { w.inside = true; w.spot = at.stand; w.x = SPOTS[at.stand].stand[0]; w.y = SPOTS[at.stand].stand[1]; w.stage = 'browse'; w.wait = -Math.random() * 2; }
    else {
      w.route = [{ p: PAVEMENT }, { p: DOOR_OUT, act: 'enter' }];
      if (queue) { w.stage = 'queue'; w.route.push(...nodes(SPINE.slice(1))); w.spot = -2; } else this.pickShelf(w, true);
    }
    this.place(w, 0);
    return w;
  }
  /** Stands somebody is standing at or walking to, and the shelf groups they block. */
  private takenStands(): { spots: Set<number>; groups: Set<string> } {
    const spots = new Set<number>(), groups = new Set<string>();
    for (const w of this.walkers) if (w.spot >= 0 && (w.stage === 'in' || w.stage === 'browse' || w.stage === 'staff')) { spots.add(w.spot); groups.add(standGroup(SPOTS[w.spot].name)); }
    return { spots, groups };
  }
  private freeStands(): number[] {
    const t = this.takenStands();
    return SPOTS.map((_, i) => i).filter((i) => i < this.shelvesN && !t.spots.has(i) && !t.groups.has(standGroup(SPOTS[i].name)));
  }
  private queueFree(): boolean { return this.walkers.filter((w) => w.stage === 'queue' || w.stage === 'pay').length < QUEUE_MAX; }
  /** One person per stand: reserve a free stand (false when there is none). */
  private pickShelf(w: Walker, fromDoor = false): boolean {
    const free = this.freeStands();
    const stocked = free.filter((i) => this.spots[i].level > 0);
    const pool = stocked.length ? stocked : free;
    if (!pool.length) return false;
    const i = pool[Math.floor(Math.random() * pool.length)];
    const b = branchOf(i);
    w.spot = i; w.stage = 'in';
    const walk = [...spineWalk(0, b.k).slice(fromDoor ? 1 : 0), ...b.pts];
    w.route.push(...nodes(walk));
    return true;
  }
  /** Walk from wherever the person is to the end of the queue. */
  private toQueue(w: Walker) {
    const b = w.spot >= 0 ? branchOf(w.spot) : { k: 3, pts: [] as Pt[] };
    w.route = nodes([...rev(b.pts).slice(1), ...(w.spot >= 0 ? [SPINE[b.k]] : []), ...spineWalk(b.k, 3).slice(1)]);
    w.stage = 'queue';
  }
  private toExit(w: Walker) {
    const atPay = dist(PAY, [w.x, w.y]) < 30;
    w.stage = 'out';
    if (!w.inside) { w.route = [{ p: PAVEMENT }, { p: STREET_END, act: 'end' }]; return; }
    let k = 0, bd = 1e9;
    SPINE.forEach((p, i) => { const d = dist(p, [w.x, w.y]); if (d < bd) { bd = d; k = i; } });
    const first: Pt[] = atPay ? [[512, 520], [470, 548]] : [];
    w.route = [...nodes(first), ...nodes(spineWalk(k, 0)), { p: DOOR_IN, act: 'leave' }];
  }
  /**
   * The customer with a question is always one of the people drawn. They wait at ASK (open floor right of the till), never in the line,
   * and everybody else carries on. A person who is just leaving finishes leaving and comes in again.
   */
  private handleAsker() {
    if (!this.live.open || !this.asking) return;
    const a = this.walkers.find((w) => w.sprite === this.asking && w.stage !== 'owner');
    if (!a) { this.spawn(false, 'ask', this.asking); return; }
    if (a.stage === 'ask' || a.stage === 'out' || a.hold > 0 || a.route.length || !a.inside) return; // (walkers on the move are taken once they stand still)
    if (a.stage === 'browse') {
      const b = a.spot >= 0 ? branchOf(a.spot) : { k: 3, pts: [] as Pt[] };
      a.route = nodes([...rev(b.pts).slice(1), ...(a.spot >= 0 ? [SPINE[b.k]] : []), ...spineWalk(b.k, 3).slice(1), ...ASK_WAY, ASK]);
    } else if (a.stage === 'queue' || a.stage === 'pay') a.route = nodes([ASK_WAY[1], ASK]);
    else return;
    a.stage = 'ask'; a.spot = -3; a.wait = 0;
  }
  /** The question is over: the asker pays (when the line has room) or leaves, as any customer would. */
  private releaseAsker(w: Walker) {
    w.wait = 0;
    if (this.queueFree()) { w.stage = 'queue'; w.spot = -2; w.route = []; return; }
    this.toExit(w);
    w.route = [...nodes(rev(ASK_WAY)), ...w.route];
  }
  rush(n: number) { if (!this.live.open) return; let at = 0;
    for (let i = 0; i < n; i++) { // one after another, with an uneven gap (the first one comes straight away)
      const w = this.spawn(true, undefined, undefined, true);
      if (w) { if (i > 0) at += 1.5 + Math.random() * 1.9; w.delay = at + 0.01; w.el.style.visibility = 'hidden'; } else this.rushWait++;
    }
  }
  seedCustomers(n: number) {
    const picks = [3, 2, 5, 0, 6, 8];
    for (let i = 0; i < n; i++) { const s = picks[i % picks.length]; if (s < Math.max(1, this.shelvesN)) this.spawn(false, { stand: s }); }
    this.spawn(true, 'pay');
  }

  /**
   * The owner does a chore: the cashier steps away from the till and walks to the dirt, the bin, the boxes or the door and back.
   * Only the picture changes; the chore itself already happened in the game.
   */
  ownerWalk(kind: 'clean' | 'garbage' | 'unpack' | 'serve') {
    if (this.walkers.some((w) => w.stage === 'owner')) return;
    const till = this.ownerAt === 'till';
    const out: Pt[] = till ? [[480, 394], [441, 408], [441, 452]] : CORNER_WAY; // behind the counter, round its left end; or from the coffee corner to the front
    let there: Node[];
    if (kind === 'clean') { const d = DIRT[Math.floor(Math.random() * Math.max(1, Math.min(DIRT.length, this.cache.dirt)))] ?? DIRT[0]; const q: Pt = [d[0] + 20, d[1] + 22]; there = [...(till ? [] : nodes(q[0] > 350 ? SPINE.slice(1, 3) : [])), { p: q, pause: 0.7 }]; }
    else if (kind === 'unpack') { const b = BOXES[0]; there = [...(till ? [] : nodes(SPINE.slice(1))), { p: [470, 548] }, { p: [b[0] - 8, b[1] + 22], pause: 0.6 }]; }
    else if (kind === 'garbage') there = [...(till ? nodes([SPINE[3], SPINE[2], SPINE[1], SPINE[0]]) : []), { p: DOOR_IN, act: 'leave' }, { p: GARBAGE[1], pause: 0.5 }, { p: DOOR_OUT, act: 'enter' }, ...(till ? nodes([SPINE[1], SPINE[2], SPINE[3]]) : [])];
    else there = till ? [{ p: LINE(1), pause: 0.5 }] : [...nodes([...SPINE.slice(1), [447, 546], ...TILL_WAY.slice(0, 2)]), { p: HELP, pause: 5 }]; // Tomás has the till: she helps beside it
    const home: Node[] = nodes([...rev(out), till ? CASHIER : CORNER]);
    const back = kind === 'garbage' ? [] : rev(there.map((n) => n.p)).slice(1).map((p) => ({ p })); // the way back (the door trip is a loop already)
    this.ownerSets([...nodes(out), ...there, ...back, ...home]);
  }

  /**
   * A customer with a loaded walk sheet: the walk layer plays while they move (frame follows the distance walked, mirrored for the other direction)
   * and hands over to the standing picture when they stop, at the frame with the feet together so nothing jumps. No bounce or sway while walking.
   * Returns false when this person has no sheet yet (the old motion is used then).
   */
  private walkPlace(w: Walker, dt: number, k: number, t: number): boolean {
    const sh = WALKS[w.sprite];
    if (!sh || !this.walksReady.has(w.sprite)) return false;
    if (!w.wk) {
      const kk = PERSON_H / SPRITE.owner[1] / sh.q;
      w.wk = div('bd wk cw', w.el);
      w.wk.style.cssText = `display:none;width:${px(sh.w * kk)};height:${px(sh.h * kk)};left:${px(-sh.anchorX * kk)};top:${px(-sh.anchorY * kk)};transform-origin:${px(sh.anchorX * kk)} ${px(sh.anchorY * kk)};background-image:url(${walkUrlOf(w.sprite)});background-size:${px(sh.w * sh.frames * kk)} ${px(sh.h * kk)}`;
    }
    const kk = PERSON_H / SPRITE.owner[1] / sh.q, calm = sh.calm / sh.frames;
    const moving = w.walking ? w.v > 4 : w.v > 9; // (a little hysteresis: no flicker between the two pictures)
    w.idleT = moving ? 0 : (w.idleT ?? 0) + dt;
    if (moving && !w.walking) { w.walking = true; w.cyc = calm; } // set off from the standing pose
    if (!moving && w.walking) { // coming to a stop: let the step finish (about one step at most), then the standing picture
      const rest = ((calm - (w.cyc ?? 0)) % 1 + 1) % 1, adv = Math.min(rest, dt / sh.cycleSec * 1.4);
      w.cyc = (w.cyc ?? 0) + adv;
      if (rest - adv < 0.02) { w.cyc = calm; if (w.idleT > (w.yielding ? 1.2 : 0.9)) w.walking = false; } // (stands on the calm frame a moment first: a line that shuffles forward does not flick between the pictures)
    }
    const f = w.walking ? frameAt(w.cyc ?? 0, sh.frames) : -1;
    w.wk.style.display = w.walking ? '' : 'none';
    const stand = w.img.firstElementChild as HTMLElement | null; if (stand) stand.style.visibility = w.walking ? 'hidden' : '';
    w.el.dataset.wf = String(f);
    if (w.walking) {
      w.wk.style.backgroundPositionX = px(-f * sh.w * kk);
      w.wk.style.transform = `scale(${(w.fs * looks(w.sprite)).toFixed(3)},1)`; // the frames face the way the standing picture does
      w.sh.style.transform = 'scale(1,1)'; w.sh.style.opacity = '0.85';
    } else { // standing: breathing and a slow sway, as before
      const br = Math.sin(t * 1.9), sway = Math.sin(t * 0.55) * 0.7;
      w.img.style.transform = `rotate(${sway.toFixed(2)}deg) scale(${(w.fs * looks(w.sprite) * (1 - 0.006 * br)).toFixed(3)},${(1 + 0.012 * br).toFixed(3)})`;
      w.sh.style.transform = 'scale(1,1)'; w.sh.style.opacity = '0.92';
    }
    void k;
    return true;
  }
  private sheetsAsked = new Set<string>();
  /** After the shop is on screen: load the six customers' walk sheets one by one, and after that those of the employees. A sheet that fails to load is simply skipped (that person keeps the old motion). */
  private loadWalks() {
    const names: string[] = Object.keys(WALKS).filter((n) => (CUSTOMERS as readonly string[]).includes(n));
    const next = () => {
      const n = names.shift() ?? this.staff.find((id) => WALKS[id] && !this.sheetsAsked.has(id)); // (the customers first, then only the employees who work here)
      if (!n) { setTimeout(next, 2000); return; }
      this.sheetsAsked.add(n);
      const url = walkUrlOf(n); if (!url) { next(); return; }
      const img = new Image();
      img.onload = () => { img.decode().catch(() => {}).finally(() => { this.sheetImgs.set(n, img); this.walksReady.add(n); setTimeout(next, 120); }); };
      img.onerror = () => setTimeout(next, 120);
      img.src = url;
    };
    setTimeout(next, 2500); // (the shop is on screen and settled first)
  }
  private placeZ(w: Walker): number {
    if ((w.stage === 'owner' || w.sprite === 'tomas') && w.inside && behindCounter(w.x, w.y)) return COUNTER_Z - 1;
    if (!w.inside) return 100_000 + Math.round(w.y * 10);
    let z = FACADE_Z - 5_000 + Math.round(w.y);
    for (const o of OCCLUDERS) if (o.id !== 'facade' && o.id !== 'counter' && o.behind(w.x, w.y)) z = Math.min(z, o.z - 1000 + Math.round(w.y));
    return z;
  }
  /** Put a person on the picture with a walking or standing pose: bounce, sway, squash, breathing, a soft shadow under the feet. */
  private place(w: Walker, dt: number) {
    const sc = Math.max(0.86, Math.min(1.16, 0.92 + (w.y - 420) / 1500));
    const k = Math.min(1, w.v / Math.max(20, w.speed));
    const sn = Math.sin(w.ph), t = this.t + w.ph0;
    const bob = -Math.abs(sn) * 2.7 * k;
    const sway = sn * 2.6 * k + (1 - k) * Math.sin(t * 0.55) * 0.7;
    const br = (1 - k) * Math.sin(t * 1.9);
    const c2 = Math.cos(2 * w.ph) * k;
    w.turnIn = Math.max(0, (w.turnIn ?? 0) - dt);
    if (w.fs !== w.face && w.turnIn <= 0) { w.fs = w.face; w.turnIn = TURN_REST; } // turning round: the mirrored picture at once, never squeezed in between
    const mv = w.v > 8 ? '1' : '0'; if (w.el.dataset.mv !== mv) w.el.dataset.mv = mv;
    w.el.style.transform = `translate(${px(w.x)},${px(w.y)}) scale(${sc.toFixed(3)})`;
    w.el.style.zIndex = String(this.placeZ(w));
    if (w.stage !== 'owner' && this.walkPlace(w, dt, k, t)) return; // a customer with a loaded sheet: real walking frames
    if (w.stage === 'owner' && w.cyc !== undefined) { // the owner: real walking frames (frame 0 when she stands), mirrored for the other direction
      const f = w.v > 8 ? frameAt(w.cyc) : 0, kk = PERSON_H / OWNER_WALK.personH;
      w.img.style.backgroundPositionX = px(-f * OWNER_WALK.w * kk);
      const flip = w.fs * -OWNER_WALK.nativeFace; // fs is -1 walking left: the frames already face left
      const br2 = Math.sin(t * 1.9) * (1 - k);
      w.img.style.transform = `scale(${(flip * (1 - 0.004 * br2)).toFixed(3)},${(1 + 0.01 * br2).toFixed(3)})`;
      w.sh.style.transform = 'scale(1,1)'; w.sh.style.opacity = '0.85';
      return;
    }
    w.img.style.transform = `translateY(${px(bob)}) rotate(${sway.toFixed(2)}deg) scale(${(w.fs * looks(w.sprite) * (1 + 0.018 * c2 - 0.006 * br)).toFixed(3)},${(1 - 0.03 * c2 + 0.012 * br).toFixed(3)})`;
    w.sh.style.transform = `scale(${(1 - 0.12 * Math.abs(sn) * k).toFixed(3)},1)`;
    w.sh.style.opacity = String((0.92 - 0.25 * Math.abs(sn) * k).toFixed(2));
  }

  /** The cashier at the till: breathing and idle sway, a greeting when somebody arrives, scanning while they pay. */
  private animCashier(dt: number) {
    const c = this.cash;
    const t = this.t;
    const who = this.walkers.find((w) => w.stage === 'pay' && dist([w.x, w.y], PAY) < 14) ?? null;
    const payer = !!who;
    if (who && who !== c.who) c.greet = 1.3; // somebody new steps up to the till
    c.who = who;
    c.greet = Math.max(0, c.greet - dt);
    let rot = Math.sin(t * 0.55) * 0.7, hop = 0, headRot = Math.sin(t * 0.43 + 1) * 1.6, headY = 0;
    const br = Math.sin(t * 1.8);
    let sy = 1 + 0.012 * br, sx = 1 - 0.005 * br;
    if (c.greet > 0) {
      const p = 1 - c.greet / 1.3;
      hop = -Math.abs(Math.sin(p * Math.PI * 2)) * 5 * Math.min(1, c.greet * 3);
      rot += Math.sin(p * Math.PI * 4) * 3.6; headRot += -9 * Math.sin(p * Math.PI); headY = -0.9 * Math.sin(p * Math.PI);
    } else if (payer) {
      const p = t * 5.4;
      rot += Math.sin(p) * 1.5; hop = -Math.abs(Math.sin(p)) * 0.7;
      headRot += Math.sin(p * 0.5) * 2.4; headY = 0.5 + 0.5 * Math.sin(p * 0.5);
      sy -= 0.01 * Math.abs(Math.sin(p));
    }
    c.bd.style.transform = `translateY(${px(hop)}) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
    if (c.head) c.head.style.transform = `translateY(${px(headY)}) rotate(${headRot.toFixed(2)}deg)`;
    if (this.ownerAt === 'corner') this.idle.bd.style.transform = `rotate(${(Math.sin(t * 0.5 + 2) * 0.7).toFixed(2)}deg) scale(${(1 - 0.005 * Math.sin(t * 1.7)).toFixed(3)},${(1 + 0.012 * Math.sin(t * 1.7)).toFixed(3)})`;
  }

  /**
   * Top speed that keeps a clear gap to whoever is ahead on the same way (within a lane's width, heading much the same way, moving or waiting themselves).
   * People coming the other way are ignored: they pass each other. The owner never gives way, so her trips are no slower; a person who has been held for
   * 3 s ignores the rule for a moment, so two people can never wait for each other.
   */
  private gapCap(w: Walker, dt: number): number {
    if (w.stage === 'owner') return Infinity;
    if (w.noYield && w.noYield > 0) { w.noYield -= dt; return Infinity; }
    const hx = w.hx ?? 0, hy = w.hy ?? 0, me = this.walkers.indexOf(w);
    let cap = Infinity;
    for (let i = 0; i < this.walkers.length; i++) {
      const o = this.walkers[i];
      if (o === w || (o.delay && o.delay > 0)) continue;
      if (!(o.v > 8 || o.yielding || (o.route.length > 0 && o.stage !== 'owner' && o.hold >= 0))) continue; // (people standing at a stand, in the line or at the till are not "ahead"; people just setting off or at the door are)
      const rx = o.x - w.x, ry = o.y - w.y, proj = rx * hx + ry * hy;
      if (proj > FOLLOW_GAP + 40 || proj < -2) continue;
      if (Math.abs(-rx * hy + ry * hx) > 34) continue;
      const dot = (o.hx ?? 0) * hx + (o.hy ?? 0) * hy;
      if (dot < 0.5 || rx * (o.hx ?? 0) + ry * (o.hy ?? 0) <= 0) continue; // (I must be behind them along their way as well: then two people can never both wait for each other)
      if (proj < 0.5 && i > me) continue; // (a tie: the one who came first is ahead)
      cap = Math.min(cap, Math.max(0, o.v * dot + (proj - FOLLOW_GAP) * 2));
    }
    if (cap < 12) { w.yieldT = (w.yieldT ?? 0) + dt; if (w.yieldT > 3) { w.yieldT = 0; w.noYield = 1.5; } } else w.yieldT = 0;
    return cap;
  }

  private step(dt: number) {
    this.t += dt;
    if (!this.live.open) { this.rushWait = 0; for (const w of [...this.walkers]) { if (w.delay && w.delay > 0) { this.walkers.splice(this.walkers.indexOf(w), 1); w.el.remove(); } else if (w.stage === 'staff') { if (w.hold <= 0) this.staffLeaves(w); } else if (w.stage !== 'out' && w.stage !== 'owner') this.toExit(w); } }
    else {
      if (this.rushWait > 0 && this.spawn(true)) this.rushWait--;
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        if (this.spawn()) { const per = Math.max(2, this.live.perHour); this.spawnIn = Math.max(3, 40 / per) * (0.7 + Math.random() * 0.6); }
        else this.spawnIn = 0.6; // every look is in the shop: the next customer waits until one is free
      }
    }
    const line = this.walkers.filter((w) => w.stage === 'queue' || w.stage === 'pay');
    for (const w of this.walkers) { const p = w.route[0]?.p; if (p) { const d = dist(p, [w.x, w.y]); if (d > 1.5) { w.hx = (p[0] - w.x) / d; w.hy = (p[1] - w.y) / d; } } } // (everybody's heading, so the one behind can see who is ahead from the first step)
    for (const w of [...this.walkers]) {
      if (w.delay && w.delay > 0) { w.delay -= dt; if (w.delay <= 0) { if (this.streetBusy(w)) w.delay = 0.15; else { w.delay = 0; w.el.style.visibility = ''; } } if (w.delay > 0) continue; }
      if (w.hold > 0) {
        w.hold -= dt;
        if (w.hold <= 0) {
          const n = w.route.shift();
          if (n?.act === 'enter') { w.x = DOOR_IN[0]; w.y = DOOR_IN[1]; w.inside = true; }
          else if (n?.act === 'leave') { w.x = DOOR_OUT[0]; w.y = DOOR_OUT[1]; w.inside = false; if (w.stage !== 'owner' && w.stage !== 'staff') w.route = [{ p: PAVEMENT }, { p: STREET_END, act: 'end' }]; }
          w.img.style.opacity = '1';
        }
        w.moving = false; w.yielding = false; w.v = 0; this.place(w, dt); continue;
      }
      let target: Pt | null = w.route[0]?.p ?? null;
      if (!target && (w.stage === 'queue' || w.stage === 'pay')) {
        const r = line.indexOf(w);
        target = LINE(Math.min(3, Math.max(0, r)));
        if (r === 0 && w.stage === 'queue' && dist(target, [w.x, w.y]) < 2) { w.stage = 'pay'; w.wait = 0; }
      }
      const d = target ? dist(target, [w.x, w.y]) : 0;
      if (target && d > 1.5) {
        // ease in and out: speed builds up from rest and falls off when the last stop is near
        const last = w.route.length <= 1;
        let vt = last ? Math.min(w.speed, Math.sqrt(2 * 120 * d) + 4) : w.speed;
        const dx = target[0] - w.x, dy = target[1] - w.y;
        w.hx = dx / d; w.hy = dy / d;
        const cap = this.gapCap(w, dt);
        const wait = cap < 12; // too close behind somebody going the same way: stand a moment until the gap is back
        if (cap < vt) vt = wait ? 0 : cap;
        w.yielding = wait;
        w.v += Math.max(-170 * dt, Math.min(110 * dt, vt - w.v));
        const mv = Math.min(d, (wait ? w.v : Math.max(2, w.v)) * dt);
        w.x += (dx / d) * mv; w.y += (dy / d) * mv;
        if (w.cyc !== undefined) w.cyc += phaseStep(mv, Math.max(0.86, Math.min(1.16, 0.92 + (w.y - 420) / 1500)), WALKS[w.sprite]?.cycleDist);
        if (Math.abs(dx) > 0.6 && Math.abs(dx) > d * 0.12) w.face = dx < 0 ? -1 : 1;
        w.ph += dt * w.v * 0.135;
        w.moving = mv > 0.01;
      } else {
        w.moving = false; w.yielding = false; w.v = Math.max(0, w.v - 220 * dt);
        const n = w.route[0];
        if (n) {
          if (n.act === 'enter' || n.act === 'leave') { w.hold = 0.28; w.img.style.opacity = '0'; }
          else if (n.act === 'end') {
            this.walkers.splice(this.walkers.indexOf(w), 1);
            if (w.stage === 'owner') { this.ownerOut = false; this.ownerDone?.(); this.ownerDone = null; this.figures(); w.el.style.opacity = '0'; const el = w.el; setTimeout(() => el.remove(), 450); } else w.el.remove();
            continue;
          }
          else if (n.act === 'till') { this.walkers.splice(this.walkers.indexOf(w), 1); w.el.remove(); this.till = 'tomas'; this.figures(); this.cash.el.style.opacity = ''; continue; }
          else if (n.pause) { w.wait += dt; if (w.wait >= n.pause) { w.wait = 0; w.route.shift(); } }
          else w.route.shift();
        } else {
          w.wait += dt;
          if (w.stage === 'in') { w.stage = 'browse'; w.wait = 0; }
          else if (w.stage === 'staff') { if (w.sprite !== 'tomas' && w.wait > (w.stay ?? 0)) this.nextJob(w); }
          else if (w.stage === 'browse' && w.wait > 2.6) { if (this.queueFree()) { w.wait = 0; this.toQueue(w); } else w.wait = 2; } // (the line is full: keep browsing)
          else if (w.stage === 'ask' && w.inside && this.asking !== w.sprite) this.releaseAsker(w);
          else if (w.stage === 'pay' && w.wait > 3) { w.wait = 0; this.toExit(w); }
        }
      }
      this.place(w, dt);
    }
    this.handleAsker();
    this.syncStaff();
    this.animCashier(dt);
  }

  frameCb: ((fps: number) => void) | null = null;
  private loop(t: number) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.maxFrameMs = Math.max(this.maxFrameMs, t - this.last);
    this.last = t; this.frames++;
    if (!document.hidden) { this.step(dt); this.stepCam(dt); }
    requestAnimationFrame((n) => this.loop(n));
  }

  private debugOverlay() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${ART_W} ${ART_H}`); svg.setAttribute('class', 'dbg');
    const poly = (pts: Pt[], stroke: string, fill: string, dash = '') => { const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', pts.map((q) => q.join(',')).join(' ')); p.setAttribute('stroke', stroke); p.setAttribute('fill', fill); p.setAttribute('stroke-width', '1'); if (dash) p.setAttribute('stroke-dasharray', dash); svg.appendChild(p); };
    const dot = (p: Pt, c: string, r = 3) => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', String(p[0])); e.setAttribute('cy', String(p[1])); e.setAttribute('r', String(r)); e.setAttribute('fill', c); svg.appendChild(e); };
    const text = (p: Pt, s: string, c: string) => { const e = document.createElementNS(NS, 'text'); e.setAttribute('x', String(p[0] + 3)); e.setAttribute('y', String(p[1] - 3)); e.setAttribute('fill', c); e.setAttribute('font-size', '10'); e.textContent = s; svg.appendChild(e); };
    for (const [i, s] of SPOTS.entries()) {
      for (const q of s.quads) poly(q, `hsl(${(i * 47) % 360} 100% 60%)`, `hsla(${(i * 47) % 360} 100% 60% / .18)`);
      for (const q of s.quads) poly(lowerHalf(q, 0.45), 'none', `hsla(${(i * 47) % 360} 100% 60% / .22)`);
      text(centroid(s.quads), String(i + 1), '#fff'); dot(s.stand, '#3f3', 3); dot(s.chip, '#fff', 2);
    }
    for (const o of OCCLUDERS) poly(o.poly as Pt[], '#0ff', 'none', '4 3');
    SPINE.forEach((p, i) => { dot(p, '#f0f', 4); text(p, 'S' + i, '#f0f'); });
    for (let r = 0; r < 4; r++) { dot(LINE(r), '#ff0', 3); text(LINE(r), 'L' + r, '#ff0'); }
    for (const p of [DOOR_IN, DOOR_OUT, CASHIER, PAVEMENT]) dot(p, '#f80', 4);
    this.stage.appendChild(svg);
  }
}

function inQuad(q: Quad, x: number, y: number): boolean {
  let neg = false, pos = false;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c < 0) neg = true; else if (c > 0) pos = true;
  }
  return !(neg && pos);
}
/** No picture for this person yet: a plain grey figure with the name on it (never somebody else's picture). */
const standIn = (name: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 415"><g fill="#8b98ab" stroke="#4c586b" stroke-width="5"><path d="M56 220h20v190H50zM84 220h20l6 190H84z"/><rect x="38" y="82" width="84" height="160" rx="30"/><circle cx="80" cy="42" r="36"/></g><rect x="6" y="122" width="148" height="50" rx="12" fill="#1d2230"/><text x="80" y="158" font-family="sans-serif" font-weight="700" font-size="36" fill="#fff" text-anchor="middle">${name === 'tomas' ? 'Tomás' : name[0].toUpperCase() + name.slice(1)}</text></svg>`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
