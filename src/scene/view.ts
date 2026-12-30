// The shop as a fixed painted picture (no 3D). Stock on the 18 shelf spots is the full picture shown through
// each spot's region, over the empty picture. People are flat painted sprites that walk along paths on the floor.
import emptyUrl from '../art/shop-empty.webp';
import fullUrl from '../art/shop-full.webp';
import { productIcon } from '../ui/icons';
import {
  ART_H, ART_W, COVER_W, CASHIER, COUNTER_Z, INTERIOR_BOTTOM, CUSTOMERS, DOOR_IN, DOOR_OUT, FACADE_Z, OCCLUDERS, PAVEMENT, PAY, PERSON_H, SHOP_BOTTOM, SHOP_TOP,
  SPOTS, SPRITE, STREET_END, STREET_START, centroid, lowerHalf, type Pt, type Quad,
} from './layout';

const PEOPLE = import.meta.glob('../art/people/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const spriteUrl = (n: string) => PEOPLE[`../art/people/${n}.webp`];

export interface ViewOpts {
  shelves: (string | null)[]; // what is on the shelves now (one entry per owned spot)
  plan: (string | null)[]; // what will be there from 07:00 (also one per owned spot)
  fill: number[]; // 0..1 stock level of each shelf spot
  dirt: number; garbage: number; boxes: number; hour: number; open: boolean; perHour: number; shopName?: string;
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
interface Node { p: Pt; act?: 'enter' | 'leave' | 'end' }
interface Walker {
  el: HTMLElement; img: HTMLElement; sprite: string; x: number; y: number; route: Node[]; stage: 'in' | 'browse' | 'queue' | 'pay' | 'out';
  wait: number; speed: number; bob: number; inside: boolean; spot: number; hold: number; face: 1 | -1; moving: boolean;
}

// walking nodes on the floor, along the front wall; stands hang off them
const LINE = (r: number): Pt => [PAY[0] - r * 17, PAY[1] + r * 21.5];
const SPINE: Pt[] = [DOOR_IN, [290, 500], [360, 530], [420, 550]];
function branchOf(i: number): { k: number; pts: Pt[] } {
  const s = SPOTS[i], st = s.stand;
  if (s.name.startsWith('Fridge')) return { k: 3, pts: [[447, 546], [447, 432], st] };
  if (s.name.startsWith('Counter') || s.name.startsWith('Checkout')) return { k: 3, pts: [[447, 546], st] };
  if (s.name.startsWith('Back wall')) return { k: 0, pts: [[226, 462], st] };
  if (st[0] < 200) return { k: 0, pts: [[175, 449], st] };
  if (s.name.startsWith('Island')) return { k: 2, pts: [st] };
  return { k: 1, pts: [st] };
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rev = <T,>(a: T[]) => [...a].reverse();
const nodes = (pts: Pt[]): Node[] => pts.map((p) => ({ p }));
/** From the spine node `a` to the spine node `b`. */
const spineWalk = (a: number, b: number): Pt[] => (a <= b ? SPINE.slice(a, b + 1) : rev(SPINE.slice(b, a + 1)));

const DIRT: Pt[] = [[300, 490], [236, 452], [188, 436], [372, 530], [330, 512], [455, 520], [492, 508], [264, 440]];
const GARBAGE: Pt[] = [[130, 678], [146, 686], [114, 686], [138, 696], [122, 702], [158, 694]];
const BOXES: Pt[] = [[520, 520], [544, 512], [532, 536], [556, 526], [520, 504], [544, 496], [566, 512], [508, 534]];

export class ShopView {
  private host: HTMLElement;
  private stage: HTMLElement;
  private chips: HTMLElement;
  private spots: SpotView[] = [];
  private people: HTMLElement;
  private walkers: Walker[] = [];
  private cashier: HTMLElement;
  private dirtG: HTMLElement; private garbG: HTMLElement; private boxG: HTMLElement;
  private todM: HTMLElement; private todS: HTMLElement;
  private sign: HTMLElement; private door: HTMLElement;
  private live = { open: true, perHour: 0 };
  private cache = { dirt: -1, garbage: -1, boxes: -1, name: '', open: null as boolean | null, hour: -1 };
  private inset = 70;
  private spawnIn = 3;
  private last = performance.now();
  private owned = 10; private shelvesN = 10;
  private lastOpts: ViewOpts | null = null;
  selected = -1;
  frames = 0; maxFrameMs = 0;

  constructor(host: HTMLElement, private onSpot: (i: number) => void) {
    this.host = host;
    host.innerHTML = '';
    host.classList.add('stagehost');
    const bd = div('backdrop', host); bd.style.backgroundImage = `url(${emptyUrl})`;
    this.stage = div('stage', host);
    this.stage.style.width = ART_W + 'px'; this.stage.style.height = ART_H + 'px';
    const base = document.createElement('img');
    base.className = 'base'; base.src = emptyUrl; base.alt = ''; base.draggable = false;
    base.setAttribute('width', String(ART_W)); base.setAttribute('height', String(ART_H));
    this.stage.appendChild(base);
    // things people can walk behind: a copy of the empty picture in their own layer
    for (const o of OCCLUDERS) piece(this.stage, emptyUrl, o.poly, o.z);
    // stock layers
    for (const [i, s] of SPOTS.entries()) {
      const z = spotZ(s.name);
      const half = s.quads.map((q) => piece(this.stage, fullUrl, lowerHalf(q, 0.45), z));
      const full = s.quads.map((q) => piece(this.stage, fullUrl, [...q], z + 1));
      for (const e of [...half, ...full]) e.classList.add('stock');
      this.spots.push({ half, full, chip: document.createElement('div'), level: 0, sig: '' });
      void i;
    }
    this.dirtG = div('decals', this.stage); this.dirtG.style.zIndex = '3';
    this.people = div('people', this.stage);
    this.garbG = div('decals', this.people); this.boxG = div('decals', this.people);
    this.cashier = this.makePerson('owner', CASHIER[0], CASHIER[1]).el;
    this.cashier.style.zIndex = String(COUNTER_Z - 1);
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

    let down: { x: number; y: number; t: number } | null = null;
    host.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    host.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12 || Date.now() - down.t > 700) { down = null; return; }
      down = null; this.tap(e.clientX, e.clientY);
    });
    window.addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(() => this.stage.classList.add('anim'));
    requestAnimationFrame((t) => this.loop(t));
  }

  // ---- framing ----
  private geo = { tx: 0, ty: 0, s: 1 };
  setInset(px: number) { this.inset = px; this.resize(); }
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
    this.geo = { tx, ty, s };
    this.stage.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
    this.stage.style.setProperty('--inv', String((1 / s) * Math.max(0.76, Math.min(1, s / 0.578))));
  }

  private tap(cx: number, cy: number) {
    const r = this.host.getBoundingClientRect();
    const { tx, ty, s } = this.geo;
    const ax = (cx - r.left - tx) / s, ay = (cy - r.top - ty) / s;
    let best = -1, bd = 1e9;
    for (const [i, sp] of SPOTS.entries()) {
      const inside = sp.quads.some((q) => inQuad(q, ax, ay));
      const d = Math.min(dist([ax, ay], sp.chip), dist([ax, ay], centroid(sp.quads))) * s - (inside ? 22 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0 && bd < 40) this.onSpot(best);
  }

  // ---- state ----
  update(o: ViewOpts) {
    this.lastOpts = o;
    this.live = { open: o.open, perHour: o.perHour };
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
    this.cashier.classList.toggle('gone', !o.open);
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
  private makePerson(sprite: string, x: number, y: number) {
    const el = div('pp', this.people);
    const [w, h] = SPRITE[sprite];
    const k = PERSON_H / SPRITE.owner[1];
    const sh = div('sh', el);
    const img = document.createElement('img');
    img.src = spriteUrl(sprite); img.alt = ''; img.draggable = false;
    img.style.cssText = `width:${px(w * k)};height:${px(h * k)};left:${px(-w * k / 2)};top:${px(-h * k)}`;
    el.appendChild(img);
    el.style.transform = `translate(${x}px,${y}px)`;
    void sh;
    return { el, img };
  }

  private spawn(queue = false, at?: { stand: number } | 'pay'): Walker | null {
    if (this.walkers.length >= 6) return null;
    const used = new Set(this.walkers.map((w) => w.sprite));
    const free = CUSTOMERS.filter((c) => !used.has(c));
    const sprite = free[Math.floor(Math.random() * free.length)] ?? CUSTOMERS[0];
    const w = { sprite, x: STREET_START[0], y: STREET_START[1], route: [] as Node[], stage: 'in', wait: 0, speed: 38 + Math.random() * 14, bob: Math.random() * 6, inside: false, spot: -1, hold: 0, face: 1, moving: false } as Omit<Walker, 'el' | 'img'> as Walker;
    const { el, img } = this.makePerson(sprite, w.x, w.y);
    w.el = el; w.img = img;
    this.walkers.push(w);
    if (at === 'pay') { w.inside = true; w.stage = 'pay'; w.x = PAY[0]; w.y = PAY[1]; w.wait = -1; }
    else if (at) { w.inside = true; w.spot = at.stand; w.x = SPOTS[at.stand].stand[0]; w.y = SPOTS[at.stand].stand[1]; w.stage = 'browse'; w.wait = -Math.random() * 2; }
    else {
      w.route = [{ p: PAVEMENT }, { p: DOOR_OUT, act: 'enter' }];
      if (queue) { w.stage = 'queue'; w.route.push(...nodes(SPINE.slice(1))); w.spot = -2; } else this.pickShelf(w, true);
    }
    this.place(w);
    return w;
  }
  private pickShelf(w: Walker, fromDoor = false) {
    const live = SPOTS.map((_, i) => i).filter((i) => i < this.shelvesN);
    const stocked = live.filter((i) => this.spots[i].level > 0);
    const pool = stocked.length ? stocked : live;
    const i = pool[Math.floor(Math.random() * pool.length)] ?? 0;
    const b = branchOf(i);
    w.spot = i; w.stage = 'in';
    const walk = [...spineWalk(0, b.k).slice(fromDoor ? 1 : 0), ...b.pts];
    w.route.push(...nodes(walk));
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
  rush(n: number) { if (!this.live.open) return; for (let i = 0; i < n; i++) { const w = this.spawn(true); if (w) { w.x = STREET_START[0] - i * 46; this.place(w); } } }
  seedCustomers(n: number) {
    const picks = [3, 2, 5, 0, 6, 8];
    for (let i = 0; i < n; i++) { const s = picks[i % picks.length]; if (s < Math.max(1, this.shelvesN)) this.spawn(false, { stand: s }); }
    this.spawn(true, 'pay');
  }

  private placeZ(w: Walker): number {
    if (!w.inside) return 100_000 + Math.round(w.y * 10);
    let z = FACADE_Z - 5_000 + Math.round(w.y);
    for (const o of OCCLUDERS) if (o.id !== 'facade' && o.id !== 'counter' && o.behind(w.x, w.y)) z = Math.min(z, o.z - 1000 + Math.round(w.y));
    return z;
  }
  private place(w: Walker) {
    const sc = Math.max(0.86, Math.min(1.16, 0.92 + (w.y - 420) / 1500));
    const bob = w.moving ? -Math.abs(Math.sin(w.bob)) * 2.6 : Math.sin(w.bob * 0.35) * 0.6;
    w.el.style.transform = `translate(${px(w.x)},${px(w.y)}) scale(${sc.toFixed(3)})`;
    w.el.style.zIndex = String(this.placeZ(w));
    w.img.style.transform = `translateY(${px(bob)}) scaleX(${w.face})`;
  }

  private step(dt: number) {
    if (!this.live.open) { for (const w of this.walkers) if (w.stage !== 'out') this.toExit(w); }
    else {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        const per = Math.max(2, this.live.perHour);
        this.spawnIn = Math.max(3, 40 / per) * (0.7 + Math.random() * 0.6);
      }
    }
    const line = this.walkers.filter((w) => w.stage === 'queue' || w.stage === 'pay');
    for (const w of [...this.walkers]) {
      w.bob += dt * 10;
      if (w.hold > 0) {
        w.hold -= dt;
        if (w.hold <= 0) {
          const n = w.route.shift();
          if (n?.act === 'enter') { w.x = DOOR_IN[0]; w.y = DOOR_IN[1]; w.inside = true; }
          else if (n?.act === 'leave') { w.x = DOOR_OUT[0]; w.y = DOOR_OUT[1]; w.inside = false; w.route = [{ p: PAVEMENT }, { p: STREET_END, act: 'end' }]; }
          w.img.style.opacity = '1';
        }
        w.moving = false; this.place(w); continue;
      }
      let target: Pt | null = w.route[0]?.p ?? null;
      if (!target && (w.stage === 'queue' || w.stage === 'pay')) {
        const r = line.indexOf(w);
        target = LINE(Math.min(3, Math.max(0, r)));
        if (r === 0 && w.stage === 'queue' && dist(target, [w.x, w.y]) < 2) { w.stage = 'pay'; w.wait = 0; }
      }
      const d = target ? dist(target, [w.x, w.y]) : 0;
      if (target && d > 1.5) {
        const mv = Math.min(d, w.speed * dt);
        const dx = target[0] - w.x, dy = target[1] - w.y;
        w.x += (dx / d) * mv; w.y += (dy / d) * mv;
        if (Math.abs(dx) > 0.6) w.face = dx < 0 ? -1 : 1;
        w.moving = true;
      } else {
        w.moving = false;
        const n = w.route[0];
        if (n) {
          if (n.act === 'enter' || n.act === 'leave') { w.hold = 0.28; w.img.style.opacity = '0'; }
          else if (n.act === 'end') { w.el.remove(); this.walkers.splice(this.walkers.indexOf(w), 1); continue; }
          else w.route.shift();
        } else {
          w.wait += dt;
          if (w.stage === 'in') { w.stage = 'browse'; w.wait = 0; }
          else if (w.stage === 'browse' && w.wait > 2.6) { w.wait = 0; this.toQueue(w); }
          else if (w.stage === 'pay' && w.wait > 1.8) { w.wait = 0; this.toExit(w); }
        }
      }
      this.place(w);
    }
  }

  frameCb: ((fps: number) => void) | null = null;
  private loop(t: number) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.maxFrameMs = Math.max(this.maxFrameMs, t - this.last);
    this.last = t; this.frames++;
    if (!document.hidden) this.step(dt);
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
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
