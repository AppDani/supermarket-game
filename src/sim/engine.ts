// The simulation: plain functions, no rendering, no browser APIs except Date for local time.
import {
  AWAY_PEAK_FACTOR, CLOSE_HOUR, DAY_MS, ELECTRICITY, ENERGY_MAX, ENERGY_PER_HOUR, ENERGY_EXTRA_MAX, MIN_PER_ENERGY, CHORE_COST, UNPACK_TWO, UNPACK_MORE, SHELVES_NOW, RUSH_COST, COFFEE_PRICE, COFFEE_ENERGY, COFFEE_PER_DAY, GOOD_DAY_CUSTOMERS,
  HOUR_MS, HOUR_WEIGHT, OPENING_CROWD, OPEN_HOUR, OVERDRAFT_DAYS, OVERDRAFT_RATE, PEAK_HOURS, PRODUCTS, STARTER_PRODUCTS,
  PRODUCT_BY_ID, RENT, REQUEST_ITEMS, HOME_SUPPLIER, SUPPLIER_BY_ID, SERVED_FACTOR, SHELF_CAP, START_CASH, START_SLOTS, MAX_SLOTS, SPOT_COSTS, STANDING_HOUR,
  BARE_LOST, BARE_UNITS, CASHIER_PEAK, CASHIER_REP, CLEAN_DRAW, CLEAN_PER_HOUR, FRONTING, MOST_LOST, STAFF_BY_ID,
} from './data';
import { anchor, atHour, dateNo, doneDates, openingNow } from './clock';
import { hash, mulberry32, normal } from './rng';
import { credit, daysOwedBy, oldWages, onShift, owedBy, pace, staffAsks, staffEvening, staffMorning } from './staff';
import { whereNow } from './goods';
import { cranePull } from './rival';
import { arrivesAt, dealPct, dealToday, feltPrice, grossOf, listPrice, noteOrder, nowFee, qualityDraw, sells, shortOf, shortRisk, sizePct, supplierOf, suppliersEvening } from './suppliers';
import type { DayStats, GameState, Lot, Order, Presence, Question, RepCause, Report, Short, StaffId, StandingFields, StandingOrder, StandingRun, SupplierId } from './types';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function hourStart(ts: number): number {
  const d = new Date(ts);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

export function localHour(ts: number): number { return new Date(ts).getHours(); }

/** 07:00 local on the day `dayOffset` days from `ts` (strictly after `ts` when offset is 0). */
export function morningAfter(ts: number, dayOffset: number): number {
  const d = new Date(ts);
  d.setHours(OPEN_HOUR, 0, 0, 0);
  if (dayOffset === 0) {
    if (d.getTime() <= ts) d.setDate(d.getDate() + 1);
  } else {
    d.setDate(d.getDate() + dayOffset);
  }
  return d.getTime();
}

export function isOpenHour(ts: number): boolean {
  const h = localHour(ts);
  return h >= OPEN_HOUR && h < CLOSE_HOUR;
}

const emptyDay = (): DayStats => ({
  sales: 0, units: 0, customers: 0, lost: 0, cogs: 0, waste: 0, bills: 0, interest: 0, priceWeighted: 0, soldOut: [],
});

export function newGame(seed: number, nowTs: number): GameState {
  const prices: Record<string, number> = {};
  const lots: Lot[] = [];
  const day = dateNo(nowTs);
  for (const p of PRODUCTS) prices[p.id] = p.usual;
  for (const p of STARTER_PRODUCTS) {
    // Starter stock: about a day and a half of a good day, already on site and unpacked.
    lots.push({
      pid: p.id, qty: Math.ceil(p.goodDay * 1.5), arrive: atHour(day, OPEN_HOUR),
      ...spoils(p.id, day), boxed: false, unitCost: p.cost, orderId: 0,
    });
  }
  const shelves: (string | null)[] = STARTER_PRODUCTS.map((p) => p.id);
  while (shelves.length < START_SLOTS) shelves.push(null);
  return {
    v: 1, seed, startTs: nowTs, skipMs: 0, nextHour: hourStart(nowTs),
    cash: START_CASH, rep: 50, energy: ENERGY_MAX, energyTs: nowTs, energyScale: 100, dayNo: 0,
    prices, shelves: [...shelves], plan: [...shelves], lots, orders: [], nextOrderId: 1,
    dirt: 0, garbage: 0, questions: [], nextQId: 1, requests: {},
    overdraftSince: null, bankrupt: null, today: emptyDay(), days: [],
    life: { sales: 0, cogs: 0, waste: 0, lost: 0, bills: 0, interest: 0, ordered: 0, days: 0 },
    report: null, servedHours: {}, serveCount: 0, opened: false,
  };
}

// ---------- stock helpers ----------

/** Food dated like the morning of `day` is thrown out at 07:00 when its days are over, also when the clock changed in between. */
const spoils = (pid: string, day: number): Pick<Lot, 'exp' | 'expDay'> => { const n = PRODUCT_BY_ID[pid].lasts; return n ? { exp: atHour(day + n, OPEN_HOUR), expDay: day + n } : { exp: null }; };

export function okStock(s: GameState, pid: string): number {
  let n = 0;
  for (const l of s.lots) if (l.pid === pid && !l.boxed) n += l.qty;
  return n;
}
export function boxedStock(s: GameState, pid: string): number {
  let n = 0;
  for (const l of s.lots) if (l.pid === pid && l.boxed) n += l.qty;
  return n;
}
export function incomingStock(s: GameState, pid: string): number {
  let n = 0;
  for (const o of s.orders) if (!o.arrived) for (const l of o.lines) if (l.pid === pid) n += l.qty;
  return n;
}
export function stockValue(s: GameState): number {
  let v = 0;
  for (const l of s.lots) v += l.qty * l.unitCost;
  return v;
}

/** Take units out of the oldest sellable lots first. Returns cost of goods taken. */
function takeStock(s: GameState, pid: string, qty: number): number {
  const lots = s.lots
    .filter((l) => l.pid === pid && !l.boxed && l.qty > 0)
    .sort((a, b) => (a.exp ?? Infinity) - (b.exp ?? Infinity) || a.arrive - b.arrive);
  let cost = 0;
  let left = qty;
  for (const l of lots) {
    const k = Math.min(l.qty, left);
    l.qty -= k;
    left -= k;
    cost += k * l.unitCost;
    if (left <= 0) break;
  }
  s.lots = s.lots.filter((l) => l.qty > 0);
  return cost;
}

// ---------- demand ----------

export function elasticity(price: number, usual: number): number {
  if (price <= 0) return 1.5;
  return Math.max(0, Math.min(1.5, Math.pow(usual / price, 2.5)));
}

/** The supplier of the batch that is sold next (the oldest one unpacked): what customers find on the shelf. */
export function onOffer(s: GameState, pid: string): SupplierId {
  let best: Lot | undefined;
  for (const l of s.lots) if (l.pid === pid && !l.boxed && l.qty > 0 && (!best || (l.exp ?? Infinity) < (best.exp ?? Infinity) || (l.exp === best.exp && l.arrive < best.arrive))) best = l;
  return supplierOf(best);
}
export interface Pull { want: number; toCrane: number; felt: number }
/**
 * How much of a product customers want at your price, against a normal day at the usual price (1): the usual price, the quality on the shelf and
 * the shop across the street. `toCrane` is the part that goes to Crane's Market because of the price; `felt` is what the price feels like.
 */
export function demand(s: GameState, pid: string, sup: SupplierId = onOffer(s, pid), price = s.prices[pid]): Pull {
  const p = PRODUCT_BY_ID[pid], felt = feltPrice(sup, price, p.usual), base = elasticity(felt, p.usual) * qualityDraw(sup), pull = cranePull(s, pid, felt);
  return { want: base * (1 - pull.lost) * (1 + pull.won), toCrane: base * pull.lost, felt };
}

/** What the reputation alone does to the number of customers: 1 at 50 points. */
export const repDraw = (rep: number) => 0.6 + (0.8 * rep) / 100;
export const FILTHY = 80; // above this much dirt some people turn round at the door
export const FILTHY_DRAW = 0.92;
export function traffic(s: GameState): number {
  return repDraw(s.rep) * (s.dirt > FILTHY ? FILTHY_DRAW : 1);
}

function dayFactor(s: GameState): number {
  return 0.92 + 0.16 * mulberry32(hash(s.seed, s.dayNo, 77))();
}

export function expectedCustomers(s: GameState, ts: number, presence: Presence, served: boolean): number {
  const h = localHour(ts);
  const w = HOUR_WEIGHT[h] ?? 0;
  return GOOD_DAY_CUSTOMERS * w * traffic(s) * dayFactor(s) * cleanFactor(s, ts) * Math.max(tillFactor(h, presence, served), cashierFactor(s, ts));
}
const cleanFactor = (s: GameState, ts: number) => (s.dirt < 25 && s.garbage < 25 && onShift(s, 'gus', ts) ? CLEAN_DRAW : 1);
/** The till without a cashier: serving yourself brings more, being away at a busy hour loses some. */
function tillFactor(h: number, presence: Presence, served: boolean): number {
  return served ? SERVED_FACTOR : presence === 'away' && PEAK_HOURS.has(h) ? AWAY_PEAK_FACTOR : 1;
}
/** The till at a busy hour with Tomás behind it (slower when the mood is low), 0 without a cashier. */
function cashierFactor(s: GameState, ts: number): number {
  const m = PEAK_HOURS.has(localHour(ts)) ? onShift(s, 'tomas', ts) : undefined;
  return m ? AWAY_PEAK_FACTOR + (CASHIER_PEAK - AWAY_PEAK_FACTOR) * pace(m.mood) : 0;
}

/** Food on its last selling day sells faster while Priya puts the oldest in front. Null when she is not at work. */
function frontedNow(s: GameState, ts: number): { pids: Set<string>; k: number } | null {
  const m = onShift(s, 'priya', ts); if (!m) return null;
  const end = morningAfter(ts, 0);
  return { pids: new Set(s.lots.filter((l) => l.exp !== null && l.exp <= end && !l.boxed).map((l) => l.pid)), k: 1 + FRONTING * pace(m.mood) };
}

interface SellResult { sales: number; units: number; buyers: number; lost: number; lostBoxed: number }

function sellBatch(
  s: GameState, n: number, rng: () => number, R: Report | null, shelfSold: Record<string, number>, ts: number,
): SellResult {
  const out: SellResult = { sales: 0, units: 0, buyers: 0, lost: 0, lostBoxed: 0 };
  const front = frontedNow(s, ts);
  let saved = 0;
  const pulls: Record<string, Pull> = {}; // looked up again only when a batch may have run out
  for (let c = 0; c < n; c++) {
    const before = out.units;
    for (const p of PRODUCTS) {
      const old = !!front && front.pids.has(p.id);
      const pull = (pulls[p.id] ??= demand(s, p.id));
      const q = (p.goodDay / GOOD_DAY_CUSTOMERS) * pull.want * (old ? front!.k : 1);
      const r = rng();
      const want = Math.floor(q) + (r < q - Math.floor(q) ? 1 : 0);
      const price = s.prices[p.id];
      const onShelf = s.shelves.includes(p.id);
      if (R && onShelf && pull.toCrane > 0 && okStock(s, p.id) > 0) (R.crane ??= {})[p.id] = (R.crane[p.id] ?? 0) + (p.goodDay / GOOD_DAY_CUSTOMERS) * pull.toCrane * price;
      if (want <= 0) continue;
      if (!onShelf) continue; // customers do not miss what you never stocked
      let got = 0;
      if (onShelf) {
        const room = SHELF_CAP - (shelfSold[p.id] ?? 0);
        const avail = Math.min(room, okStock(s, p.id));
        got = Math.min(want, Math.max(0, avail));
      }
      if (got > 0) {
        const cost = takeStock(s, p.id, got);
        shelfSold[p.id] = (shelfSold[p.id] ?? 0) + got;
        const rev = got * price;
        out.sales += rev;
        out.units += got;
        if (old) saved += got * (1 - 1 / front!.k);
        s.today.cogs += cost;
        s.life.cogs += cost;
        s.today.priceWeighted += rev * (pull.felt / p.usual);
        delete pulls[p.id];
      }
      const miss = want - got;
      if (miss > 0) {
        const lostVal = miss * price;
        out.lost += lostVal;
        if (R) R.lostByPid[p.id] = (R.lostByPid[p.id] ?? 0) + lostVal;
        if (onShelf && okStock(s, p.id) === 0 && boxedStock(s, p.id) > 0) out.lostBoxed += lostVal;
      }
    }
    if (out.units > before) out.buyers++;
  }
  s.cash += out.sales;
  s.today.sales += out.sales;
  s.today.units += out.units;
  s.today.customers += n;
  s.today.lost += out.lost;
  s.life.sales += out.sales;
  s.life.lost += out.lost;
  s.dirt = Math.min(100, s.dirt + n * 0.5);
  s.garbage = Math.min(100, s.garbage + n * 0.6);
  if (saved > 0) credit(s, R, 'priya', { saved });
  return out;
}

function markSoldOut(s: GameState, R: Report | null, t: number, touched: Record<string, number>) {
  for (const pid of s.shelves) {
    if (!pid || !(pid in touched)) continue;
    if (okStock(s, pid) === 0 && !s.today.soldOut.some((x) => x.pid === pid)) {
      s.today.soldOut.push({ pid, at: t });
      if (R) R.soldOut.push({ pid, at: t });
    }
  }
}

// ---------- questions ----------

function makeQuestion(s: GameState, rng: () => number, t: number, R: Report | null, queue = true) {
  const r = rng();
  const q: Question = { id: s.nextQId++, kind: 'req', ts: t };
  if (r < 0.3) {
    q.kind = 'fresh';
    if (R) R.questionsLeft++;
  } else if (r < 0.5) {
    q.kind = 'price';
    const onShelf = s.shelves.filter((x): x is string => !!x);
    q.pid = onShelf.length ? onShelf[Math.floor(rng() * onShelf.length)] : 'bread';
    if (R) R.questionsLeft++;
  } else {
    q.kind = 'req';
    const it = REQUEST_ITEMS[Math.floor(rng() * REQUEST_ITEMS.length)];
    q.item = it.id;
    // Stocking the product satisfies most of those requests.
    const r2 = rng();
    if (it.pid && s.shelves.includes(it.pid) && r2 < 0.85) return;
    s.requests[q.item] = (s.requests[q.item] ?? 0) + 1; // requests are counted when heard
    (s.reqLast ??= {})[q.item] = t;
    if (R) R.requests[q.item] = (R.requests[q.item] ?? 0) + 1;
  }
  if (!queue) return;
  s.questions.push(q);
  if (s.questions.length > 6) s.questions.shift();
}

// ---------- energy ----------

export function regenEnergy(s: GameState, ts: number) {
  if (ts > s.energyTs) {
    // Energy comes back only below ENERGY_MAX; coffee extra above it stays until used.
    if (s.energy < ENERGY_MAX) s.energy = Math.min(ENERGY_MAX, s.energy + ((ts - s.energyTs) / HOUR_MS) * ENERGY_PER_HOUR);
    s.energyTs = ts;
  }
}

/** Minutes of game time until `cost` energy is available (0 when there is enough). */
export function minutesUntilEnergy(s: GameState, ts: number, cost: number): number {
  regenEnergy(s, ts);
  return s.energy + 1e-9 >= cost ? 0 : Math.ceil((cost - s.energy) * MIN_PER_ENERGY - 1e-9);
}

export function coffeesLeft(s: GameState): number {
  return s.coffeeDay === s.dayNo ? Math.max(0, COFFEE_PER_DAY - (s.coffees ?? 0)) : COFFEE_PER_DAY;
}

/** Buy a coffee at the corner: $4, +25 energy, may go above 100 up to 125, 4 per shop day. No overdraft. */
export function buyCoffee(s: GameState, now: number): ActionResult {
  regenEnergy(s, now);
  if (coffeesLeft(s) <= 0) return fail(`That is ${COFFEE_PER_DAY} coffees today. More tomorrow.`);
  if (s.energy >= ENERGY_EXTRA_MAX - 1e-9) return fail('You are as awake as you can get.');
  if (s.cash < COFFEE_PRICE) return fail(`Not enough cash for a coffee ($${COFFEE_PRICE}).`);
  s.cash = round2(s.cash - COFFEE_PRICE);
  s.energy = Math.min(ENERGY_EXTRA_MAX, s.energy + COFFEE_ENERGY);
  if (s.coffeeDay !== s.dayNo) { s.coffeeDay = s.dayNo; s.coffees = 0; }
  s.coffees = (s.coffees ?? 0) + 1;
  return { ok: true, msg: `Coffee: +${COFFEE_ENERGY} energy.` };
}

// ---------- the hourly step ----------

function ensureReport(s: GameState, t: number): Report {
  if (!s.report) {
    s.report = {
      fromTs: t, toTs: t, hours: 0, sales: 0, units: 0, customers: 0, lost: 0, lostBoxed: 0, cogs: 0, questionsLeft: s.leftoverQuestions ?? 0, lostByPid: {},
      soldOut: [], expired: [], bills: [], interest: 0, requests: {}, questions: 0, deliveries: [],
      cashStart: s.cash, cashEnd: s.cash, repStart: s.rep, repEnd: s.rep, boxedHours: 0, notes: [],
    };
    s.leftoverQuestions = 0;
    if (s.bargained) { s.report.bargained = s.bargained; s.bargained = 0; }
    if (s.fees) { s.report.fees = s.fees; s.fees = 0; }
  }
  return s.report;
}

function goBankrupt(s: GameState, t: number) {
  const L = s.life;
  const gross = L.sales - L.cogs;
  const causes: { amt: number; text: string }[] = [
    { amt: L.bills, text: `Rent and electricity took $${L.bills.toFixed(0)}, while the shop made only $${gross.toFixed(0)} after paying for the goods it sold.` },
    { amt: L.wages ?? 0, text: `Wages took $${(L.wages ?? 0).toFixed(0)}. A wage has to bring in more than it costs.` },
    { amt: L.fees ?? 0, text: `Getting things at once cost $${(L.fees ?? 0).toFixed(0)} in fees. Ordered a day or two earlier, the same goods come without a fee.` },
    { amt: L.waste, text: `$${L.waste.toFixed(0)} of food expired and was thrown away. You paid for it and never sold it.` },
    { amt: L.lost, text: `Empty or missing shelves lost about $${L.lost.toFixed(0)} in sales.` },
    { amt: L.interest * 4, text: `Overdraft interest added $${L.interest.toFixed(0)} to the hole.` },
    { amt: Math.max(0, L.ordered - L.cogs - L.waste), text: `$${(L.ordered).toFixed(0)} went into stock orders; only $${L.cogs.toFixed(0)} of it was sold and $${L.waste.toFixed(0)} wasted.` },
  ];
  causes.sort((a, b) => b.amt - a.amt);
  s.bankrupt = { ts: t, reasons: causes.filter((c) => c.amt > 0).slice(0, 3).map((c) => c.text) };
}

export function stepHour(s: GameState, presence: Presence): void {
  if (s.bankrupt) return;
  const t = s.nextHour;
  const h = localHour(t);
  const R = presence === 'away' ? ensureReport(s, t) : null;
  const hourIdx = Math.floor(t / HOUR_MS);
  const rng = mulberry32(hash(s.seed, hourIdx));

  if (R) R.hours++;

  // A new date: what the clock jumped over on the dates before is made up first, then midnight.
  const day = dateNo(t), done = (s.clock = { ...doneDates(s) });
  anchor(s);
  while (done.night < day) {
    const d = done.night;
    if (done.run < d) repeatOrders(s, R, d);
    if (done.open < d) openDay(s, R, d);
    if (done.close < d) closing(s, R, d);
    midnight(s, R, d + 1);
  }

  // Deliveries arrive (boxed until you unpack them).
  for (const o of s.orders) {
    if (!o.arrived && o.arriveTs <= t) {
      const short = deliver(s, o, o.arriveTs, true);
      if (short && R) (R.short ??= []).push({ orderId: o.id, ts: o.arriveTs, supplier: supplierOf(o), ...short });
      if (R) R.deliveries.push({ orderId: o.id, ts: o.arriveTs });
    }
  }
  s.orders = s.orders.filter((o) => !o.arrived || s.lots.some((l) => l.orderId === o.id) || t - o.arriveTs < 3 * DAY_MS);

  // Expiry.
  const keep: Lot[] = [];
  for (const l of s.lots) {
    if (l.exp !== null && l.exp <= t) {
      const cost = l.qty * l.unitCost;
      s.today.waste += cost;
      s.life.waste += cost;
      if (R) R.expired.push({ pid: l.pid, qty: l.qty, cost });
    } else keep.push(l);
  }
  s.lots = keep;

  if (h >= STANDING_HOUR && done.run < day) repeatOrders(s, R, day);
  if (h >= OPEN_HOUR && done.open < day) openDay(s, R, day);
  staffAsks(s, R, t);
  unpackByStaff(s, R, t);

  // Trading.
  const open = h >= OPEN_HOUR && h < CLOSE_HOUR;
  const shelfSold: Record<string, number> = {};
  if (open) {
    const served = !!s.servedHours[hourIdx];
    const mu = expectedCustomers(s, t, presence, served);
    const n = Math.max(0, Math.round(mu + normal(rng) * Math.sqrt(mu) * 0.4));
    // Deliveries sitting in boxes cost sales.
    if (R && s.lots.some((l) => l.boxed)) R.boxedHours++;
    const cogsBefore = s.life.cogs;
    const res = sellBatch(s, n, rng, R, shelfSold, t);
    if (cashierFactor(s, t) > 0) { // what an empty till would have lost
      const more = Math.max(0, 1 - tillFactor(h, presence, served) / Math.max(tillFactor(h, presence, served), cashierFactor(s, t)));
      credit(s, R, 'tomas', { came: n * more, customers: res.buyers * more, sales: res.sales * more });
    }
    cleanByStaff(s, R, t);
    if (R) {
      R.cogs += s.life.cogs - cogsBefore;
      R.sales += res.sales; R.units += res.units; R.customers += n; R.lost += res.lost; R.lostBoxed += res.lostBoxed;
    }
    markSoldOut(s, R, t, shelfSold);
    // Customers talk. Serving in person means you hear more.
    const pq = Math.min(0.6, n * 0.035 * (served ? 1.5 : 1));
    if (rng() < pq) makeQuestion(s, rng, t, R, presence === 'present');
  }

  trackRequests(s, R, t, shelfSold);

  if (h === CLOSE_HOUR - 1) dropQuestions(s, R);
  if (h >= CLOSE_HOUR && done.close < day) closing(s, R, day);

  // Money state.
  if (s.cash < 0) {
    if (s.overdraftSince === null) s.overdraftSince = t + HOUR_MS;
  } else s.overdraftSince = null;
  // Bankruptcy: 7 days in overdraft without getting back above zero.
  if (s.cash < 0 && s.overdraftSince !== null && t + HOUR_MS - s.overdraftSince >= OVERDRAFT_DAYS * DAY_MS) {
    goBankrupt(s, t + HOUR_MS);
  }

  regenEnergy(s, t + HOUR_MS);
  s.nextHour = done.next = t + HOUR_MS;
  if (R) {
    R.toTs = t + HOUR_MS;
    R.cashEnd = s.cash;
    R.repEnd = s.rep;
  }
}

// ----- once for every calendar date (clock.ts). Each is dated at its own hour of that date, also when it is made up later. -----

/** Midnight: interest, and the figures of the day before are put away. */
function midnight(s: GameState, R: Report | null, day: number) {
  s.clock!.night = day;
  s.dayNo++;
  s.life.days++;
  if (s.cash < 0) {
    const interest = round2(-s.cash * OVERDRAFT_RATE);
    s.cash -= interest;
    s.today.interest += interest;
    s.life.interest += interest;
    if (R) R.interest += interest;
  }
  s.days.push({ ...s.today, dayNo: s.dayNo - 1, ts: atHour(day - 1, 0) });
  if (s.days.length > 21) s.days.shift();
  s.today = emptyDay();
}
/** 06:00 */
function repeatOrders(s: GameState, R: Report | null, day: number) { s.clock!.run = day; runStandingOrders(s, R, atHour(day, STANDING_HOUR)); }
/** 07:00: the shelves as planned, the weekly bills, and the staff. */
function openDay(s: GameState, R: Report | null, day: number) {
  s.clock!.open = day;
  const t = atHour(day, OPEN_HOUR), payday = s.dayNo > 0 && s.dayNo % 7 === 0;
  s.shelves = [...s.plan];
  s.servedHours = {};
  if (payday) {
    for (const [name, amount] of [['Rent', RENT], ['Electricity', ELECTRICITY]] as const) {
      s.cash -= amount;
      s.today.bills += amount;
      s.life.bills += amount;
      if (R) R.bills.push({ name, amount, ts: t });
    }
  }
  staffMorning(s, R, t, payday);
}
/**
 * Closing: the day is judged with the customers who came. When the clock jumped over it, that happens at the next hour, before midnight: the hours that
 * were jumped over had no customers, so they bring nothing and cost nothing. Without any customer the reputation stays as it is.
 */
function closing(s: GameState, R: Report | null, day: number) {
  s.clock!.close = day;
  const t = atHour(day, CLOSE_HOUR);
  dropQuestions(s, R);
  closeDay(s, R, t); staffEvening(s, R, t, s.today); suppliersEvening(s, t);
}
/** Questions nobody answered go into the report. */
function dropQuestions(s: GameState, R: Report | null) {
  if (R) R.questionsLeft += s.questions.length; else s.leftoverQuestions = (s.leftoverQuestions ?? 0) + s.questions.length;
  s.questions = [];
}

/** The goods of an order come in, in boxes or already on the shelves. What is missing is paid back at once. */
function deliver(s: GameState, o: Order, dated: number, boxed: boolean): Short | null {
  o.arrived = true;
  const short = shortOf(s, o);
  if (short) {
    o.short = short;
    s.cash = round2(s.cash + short.refund);
    s.life.ordered = round2(s.life.ordered - short.refund);
  }
  for (const l of cameIn(o)) {
    s.lots.push({
      pid: l.pid, qty: l.qty, arrive: o.arriveTs, ...spoils(l.pid, dateNo(dated)),
      boxed, unitCost: l.unitCost, orderId: o.id, ...(o.supplier ? { supplier: o.supplier } : {}),
    });
  }
  return short;
}
/** What really came of an order. */
const cameIn = (o: Order) => o.lines.map((l) => ({ ...l, qty: l.qty - (o.short?.lines.find((m) => m.pid === l.pid)?.qty ?? 0) })).filter((l) => l.qty > 0);

/** Priya unpacks what has arrived, before the shop trades. In a low mood it takes her a few hours. */
function unpackByStaff(s: GameState, R: Report | null, t: number) {
  const m = onShift(s, 'priya', t); if (!m) return;
  const wait = Math.round((1 - pace(m.mood)) * 8) * HOUR_MS;
  const ids = new Set<number>();
  for (const l of s.lots) if (l.boxed && l.arrive + wait <= t) { l.boxed = false; ids.add(l.orderId); }
  if (ids.size) credit(s, R, 'priya', { unpacked: ids.size });
}
/** Gus takes away some dirt and garbage every open hour. */
function cleanByStaff(s: GameState, R: Report | null, t: number) {
  const m = onShift(s, 'gus', t); if (!m) return;
  const can = CLEAN_PER_HOUR * pace(m.mood);
  const cleaned = Math.min(s.dirt, can), bags = Math.min(s.garbage, can);
  s.dirt -= cleaned; s.garbage -= bags;
  credit(s, R, 'gus', { cleaned, bags });
}

/**
 * Request bookkeeping (display only: the economy reads s.requests and never these).
 * A request clears itself once its product has been on the shelf, in stock, for a full day.
 */
function trackRequests(s: GameState, R: Report | null, t: number, sold: Record<string, number>) {
  const since = (s.reqSince ??= {}), soldSince = (s.reqSold ??= {}), base = (s.reqBase ??= {});
  const handled = (s.handled ??= []);
  for (const it of REQUEST_ITEMS) {
    if (!it.pid) continue;
    if (!s.shelves.includes(it.pid) || okStock(s, it.pid) <= 0) { delete since[it.id]; delete soldSince[it.id]; continue; }
    since[it.id] ??= t;
    soldSince[it.id] = (soldSince[it.id] ?? 0) + (sold[it.pid] ?? 0);
    const asked = (s.requests[it.id] ?? 0) - (base[it.id] ?? 0);
    if (asked > 0 && t + HOUR_MS - since[it.id] >= DAY_MS) {
      const h = { id: it.id, ts: t + HOUR_MS, asked, sold: soldSince[it.id] };
      handled.unshift(h);
      if (handled.length > 6) handled.length = 6;
      (R ? (R.handled ??= []) : []).push(h);
      base[it.id] = s.requests[it.id] ?? 0;
      soldSince[it.id] = 0;
    }
  }
}

/** Dismiss a request nobody can satisfy (for example oat milk): it leaves the list until someone asks again. */
export function dismissRequest(s: GameState, id: string): ActionResult {
  (s.reqBase ??= {})[id] = s.requests[id] ?? 0;
  return { ok: true, msg: 'Request dismissed. It comes back if customers ask again.' };
}

/**
 * What the day so far does to the reputation at the closing of `t`, point by point. Null without customers: then nothing changes.
 * The closing itself and the "tonight" list on the reputation panel both come from here.
 */
export function judgeDay(s: GameState, t: number): { why: Partial<Record<RepCause, number>>; d: number; to: number } | null {
  const T = s.today;
  if (T.customers <= 0) return null;
  const why: Partial<Record<RepCause, number>> = {};
  const lostRatio = T.lost / Math.max(1, T.sales + T.lost);
  const pr = T.sales > 0 ? T.priceWeighted / T.sales : 1;
  // Hardly anything was sold to all those people (and not because of high prices): the shelves were as good as empty, planned or not.
  const bare = lostRatio > BARE_LOST || (pr <= 1.15 && T.units < T.customers * BARE_UNITS);
  const letDown = bare || lostRatio > MOST_LOST;
  if (letDown) why.empty = -4; else if (lostRatio > 0.2) why.empty = -2; else if (lostRatio > 0.1) why.empty = -1; else if (lostRatio < 0.03) why.full = 1;
  if (pr > 1.3) why.pricey = -2; else if (pr > 1.15) why.pricey = -1; else if (pr <= 1.02 && !bare) why.fair = 1; // (no fair price without a sale)
  if (s.dirt >= 70) why.dirty = -2; else if (s.dirt >= 45) why.dirty = -1; else if (s.dirt < CLEAN_BELOW) why.clean = 1;
  if (s.garbage >= 80) why.garbage = -1;
  if (s.lots.some((l) => l.boxed)) why.boxes = -1;
  // Regulars who asked for something and now find it on the shelf are happy.
  if (REQUEST_ITEMS.some((it) => it.pid && (s.requests[it.id] ?? 0) >= 3 && s.shelves.includes(it.pid) && okStock(s, it.pid) > 0)) why.asked = 1;
  let d = Math.max(-4, Math.min(3, Object.values(why).reduce((x, y) => x + y, 0)));
  const till = letDown ? undefined : onShift(s, 'tomas', t - HOUR_MS); // regulars like the cashier, but not a wasted trip
  if (till) { why.cashier = CASHIER_REP * pace(till.mood); d += why.cashier; }
  d = round2(d);
  return { why, d, to: Math.max(0, Math.min(100, s.rep + d)) };
}
export const CLEAN_BELOW = 25; // dirt under this counts as a clean shop

/** Closing time. */
function closeDay(s: GameState, R: Report | null, t: number) {
  const j = judgeDay(s, t);
  if (!j) return;
  const { why } = j;
  s.repLast = { ts: t, why, from: s.rep, to: j.to };
  s.repSince = [];
  s.rep = j.to;
  if (R) {
    R.repDays = (R.repDays ?? 0) + 1; R.repTs = t;
    const sum = (R.repWhy ??= {});
    for (const k of Object.keys(why) as RepCause[]) sum[k] = (sum[k] ?? 0) + why[k]!;
  }
}

/** The closing the "tonight" list is about: still to come today, already done, or nobody has come in yet. */
export function tonight(s: GameState): { state: 'done' | 'nobody' } | ({ state: 'open'; customers: number } & NonNullable<ReturnType<typeof judgeDay>>) {
  const c = doneDates(s);
  if (dateNo(s.nextHour) > c.night) return { state: 'nobody' }; // (until the hour of midnight is played, `today` is still yesterday)
  if (c.close >= c.night) return { state: 'done' };
  const j = judgeDay(s, atHour(c.night, CLOSE_HOUR));
  return j ? { state: 'open', customers: s.today.customers, ...j } : { state: 'nobody' };
}

const REP_WHY: Record<RepCause, string> = {
  empty: 'customers found empty shelves', full: 'the shelves were full', pricey: 'the prices were high', fair: 'the prices were fair', dirty: 'the floor was dirty', clean: 'the shop was clean',
  garbage: 'the garbage was full', boxes: 'deliveries sat in boxes', asked: 'people found what they had asked for', cashier: 'regulars like Tomás at the till',
};
/** For the report, one line for the whole period: how much the reputation changed, and the main reason. Null when no day was closed. */
export function repLine(r: Report): string | null {
  if (!r.repDays) return null;
  const when = r.repDays === 1 ? `on ${new Date(r.repTs ?? r.toTs).toLocaleDateString('en-US', { weekday: 'long' })}` : `in ${r.repDays} days`;
  const d = Math.round((r.repEnd - r.repStart) * 10) / 10;
  const best = (sign: number) => (Object.entries(r.repWhy ?? {}) as [RepCause, number][]).filter(([, v]) => v * sign > 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]?.[0];
  if (d === 0) {
    const up = best(1), down = best(-1);
    if (r.repEnd >= 100) return 'It cannot get any better.';
    if (r.repEnd <= 0) return `It cannot get any worse.${down ? ` Main reason: ${REP_WHY[down]}.` : ''}`;
    return `No change ${when}${up && down ? `: ${REP_WHY[up]}, but ${REP_WHY[down]}` : ''}.`;
  }
  const main = best(Math.sign(d));
  return `${d > 0 ? '+' : '−'}${Math.abs(d)} ${when}.${main ? ` Main reason: ${REP_WHY[main]}.` : ''}`;
}

/** Simulate every whole hour that has finished by `nowTs`. */
export function advance(s: GameState, nowTs: number, presence: Presence): number {
  let steps = 0;
  while (!s.bankrupt && s.nextHour + HOUR_MS <= nowTs) {
    stepHour(s, presence);
    steps++;
  }
  return steps;
}

// ---------- player actions ----------

export type ActionResult = { ok: boolean; msg: string };
const fail = (msg: string): ActionResult => ({ ok: false, msg });

function spend(s: GameState, now: number, cost: number): boolean {
  regenEnergy(s, now);
  if (s.energy + 1e-9 < cost) return false;
  s.energy -= cost;
  return true;
}

export function setPrice(s: GameState, pid: string, price: number) {
  s.prices[pid] = Math.max(0.05, Math.min(PRODUCT_BY_ID[pid].usual * 3, round2(price)));
}

export function setPlanSlot(s: GameState, slot: number, pid: string | null) {
  if (slot < 0 || slot >= s.plan.length) return;
  if (pid) {
    const other = s.plan.indexOf(pid);
    if (other >= 0 && other !== slot) s.plan[other] = s.plan[slot];
  }
  s.plan[slot] = pid;
}

/** Price of the next shelf spot, or null when all 12 are bought. */
export function nextSpotCost(s: GameState): number | null {
  const n = s.plan.length;
  return n >= MAX_SLOTS ? null : SPOT_COSTS[n - START_SLOTS] ?? null;
}

/** Buy one more shelf spot. Cash must cover it in full: buying never pushes you below $0. It works from the next 07:00. */
export function buySpot(s: GameState): ActionResult {
  const cost = nextSpotCost(s);
  if (cost === null) return fail(`You already have all ${MAX_SLOTS} shelf spots.`);
  if (s.cash + 1e-9 < cost) return fail(`A new shelf spot costs $${cost.toLocaleString('en-US')}. You have $${Math.max(0, s.cash).toFixed(2)}.`);
  s.cash = round2(s.cash - cost);
  s.plan.push(null);
  return { ok: true, msg: `Shelf spot ${s.plan.length} bought for $${cost.toLocaleString('en-US')}. It works from 07:00 tomorrow.` };
}

export interface ShelfChange { slot: number; from: string | null; to: string | null; isNew: boolean }
/**
 * Changes to the shelves that wait for 07:00. `sells`: they put something new on sale (not only on another spot, or off the shelf). `soon`: the 07:00 they wait for
 * has struck and this hour is already sold with them.
 */
export function shelfChanges(s: GameState, now: number): { list: ShelfChange[]; sells: boolean; soon: boolean } {
  const list: ShelfChange[] = [];
  for (let i = 0; i < s.plan.length; i++) {
    const from = s.shelves[i] ?? null, to = s.plan[i], isNew = i >= s.shelves.length;
    if (isNew || from !== to) list.push({ slot: i, from, to, isNew });
  }
  return { list, sells: s.plan.some((p) => p && !s.shelves.includes(p)), soon: openingNow(s, now) };
}
/** Pay to have every waiting change now, new spots included. Only while the shop is open: closed, nothing sells before 07:00 anyway. */
export function changeShelvesNow(s: GameState, now: number): ActionResult {
  const c = shelfChanges(s, now);
  if (!c.list.length) return fail('Nothing is waiting: your shelves are as you set them.');
  if (!isOpenHour(now)) return fail('The shop is closed. Your changes are ready at 07:00, for free.');
  if (c.soon || !c.sells) return fail('That puts nothing new on sale before 07:00. It is free then.');
  if (s.cash + 1e-9 < SHELVES_NOW) return fail(`Changing the shelves now costs $${SHELVES_NOW}. You have $${Math.max(0, s.cash).toFixed(2)}.`);
  payFee(s, SHELVES_NOW);
  s.shelves = [...s.plan];
  return { ok: true, msg: `The shelves are changed. You paid $${SHELVES_NOW}.` };
}
/** A fee for getting something at once: a cost of today, counted apart. */
function payFee(s: GameState, fee: number) {
  s.cash = round2(s.cash - fee);
  s.today.fees = round2((s.today.fees ?? 0) + fee);
  s.life.fees = round2((s.life.fees ?? 0) + fee);
  s.fees = round2((s.fees ?? 0) + fee);
}

/** Bring an older or foreign save up to date: 8 spots and 12 products become 18 products and a growable shelf. Returns null if unusable. */
export function migrateSave(raw: unknown): GameState | null {
  const s = raw as GameState | null;
  if (!s || typeof s !== 'object' || s.v !== 1 || !Array.isArray(s.plan) || !Array.isArray(s.shelves) || !s.prices || !Array.isArray(s.lots)) return null;
  for (const p of PRODUCTS) if (typeof s.prices[p.id] !== 'number') s.prices[p.id] = p.usual;
  const known = (x: unknown): string | null => (typeof x === 'string' && PRODUCT_BY_ID[x] ? x : null);
  const n = Math.max(START_SLOTS, Math.min(MAX_SLOTS, s.plan.length, Math.max(s.plan.length, s.shelves.length)));
  s.plan = Array.from({ length: n }, (_, i) => known(s.plan[i]));
  s.shelves = Array.from({ length: Math.max(START_SLOTS, Math.min(MAX_SLOTS, s.shelves.length)) }, (_, i) => known(s.shelves[i]));
  s.lots = s.lots.filter((l) => PRODUCT_BY_ID[l.pid]);
  if (s.energyScale !== 100) { s.energy = (Number.isFinite(s.energy) ? s.energy : 10) * 10; s.energyScale = 100; } // old saves held 0..10
  s.energy = Math.max(0, Math.min(ENERGY_EXTRA_MAX, s.energy));
  if (s.clock && ![s.clock.night, s.clock.run, s.clock.open, s.clock.close, s.clock.next].every(Number.isFinite)) delete s.clock;
  s.requests ??= {};
  s.standing ??= [];
  s.nextStandingId ??= 1 + Math.max(0, ...s.standing.map((o) => o.id));
  s.standing = s.standing.filter((o) => PRODUCT_BY_ID[o.pid]);
  for (const o of s.standing) o.supplier = supplierOf(o); // (orders and stock without a supplier count as Hillside's, see supplierOf)
  if (s.staff) s.staff = s.staff.filter((m) => m && STAFF_BY_ID[m.id] && Number.isFinite(m.mood)); // (old saves have no staff: nothing is added)
  oldWages(s);
  return s;
}

// ---------- standing orders ----------

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const runAt = (day: number) => atHour(day, STANDING_HOUR);

/** The first 06:00 run strictly after `now`: changes made now start there. (With the shop: not on a date whose run is done, after a flight west.) */
export function nextRunAfter(now: number, s?: GameState): number {
  let day = dateNo(now);
  if (s) day = Math.max(day, doneDates(s).run + 1);
  return runAt(day) <= now ? runAt(day + 1) : runAt(day);
}

/** The settings a standing order has at the run at `runTs` (a pending change applies from its start). */
export function standingAt(so: StandingOrder, runTs: number): StandingFields & { cancelled: boolean } {
  const p = so.pending;
  if (p && runTs >= p.from) return { qty: p.qty, days: p.days, paused: p.paused, supplier: p.supplier ?? supplierOf(so), cancelled: !!p.cancel };
  return { qty: so.qty, days: so.days, paused: so.paused, supplier: supplierOf(so), cancelled: false };
}

/** Next run that will actually place an order, or null when paused, cancelled or no days chosen. */
export function nextStandingRun(so: StandingOrder, now: number, s?: GameState): number | null {
  let t = nextRunAfter(now - 1, s); // a run exactly at `now` has not been simulated yet
  for (let i = 0; i < 15; i++) {
    const f = standingAt(so, t);
    if (f.cancelled) return null;
    if (t >= so.from && !f.paused && f.days.includes(new Date(t).getDay()) && f.qty > 0) return t;
    t = runAt(dateNo(t) + 1);
  }
  return null;
}

export function standingCostPerRun(pid: string, qty: number, sup: SupplierId = HOME_SUPPLIER): number { return round2(qty * listPrice(sup, pid)); }

export function findStanding(s: GameState, pid: string): StandingOrder | undefined { return (s.standing ?? []).find((o) => o.pid === pid); }

/** The order as the player should see it: a cancel that starts at the next run already counts as gone. */
export function liveStanding(s: GameState, pid: string, now: number): StandingOrder | undefined {
  const so = findStanding(s, pid);
  return so && !standingAt(so, nextRunAfter(now, s)).cancelled ? so : undefined;
}

/** What the editor starts from: the order's settings at the next run (paused stays paused), or defaults for a new one. */
export function standingDraft(so: StandingOrder | undefined, now: number, s?: GameState): StandingFields {
  const eff = so ? standingAt(so, nextRunAfter(now, s)) : null;
  return { qty: eff?.qty ?? 10, days: eff ? [...eff.days] : [...EVERY_DAY], paused: eff && !eff.cancelled ? eff.paused : false, supplier: eff?.supplier ?? HOME_SUPPLIER };
}

/** Set up or change the standing order for a product. Changes start at the next 06:00 run, never mid-run. */
export function setStanding(s: GameState, now: number, pid: string, patch: Partial<StandingFields>): ActionResult {
  if (!PRODUCT_BY_ID[pid]) return fail('Unknown product.');
  if (patch.supplier && !sells(patch.supplier, pid)) return fail(`${SUPPLIER_BY_ID[patch.supplier].name} does not sell ${PRODUCT_BY_ID[pid].name.toLowerCase()}.`);
  s.standing ??= [];
  const from = nextRunAfter(now, s), fromDay = dateNo(from);
  let so = findStanding(s, pid);
  if (!so) {
    const qty = Math.max(1, Math.min(500, Math.round(patch.qty ?? 10)));
    so = { id: (s.nextStandingId ??= 1), pid, supplier: patch.supplier ?? HOME_SUPPLIER, qty, days: [...(patch.days ?? EVERY_DAY)].sort(), paused: !!patch.paused, from, fromDay };
    s.nextStandingId = so.id + 1;
    s.standing.push(so);
    return { ok: true, msg: `Repeat order set: ${qty} ${PRODUCT_BY_ID[pid].name}. First run ${runWord(now, from)} 06:00.` };
  }
  const cur = so.pending && so.pending.from === from ? so.pending : { ...standingAt(so, from), from };
  const next = {
    from, fromDay, cancel: false,
    qty: Math.max(1, Math.min(500, Math.round(patch.qty ?? cur.qty))),
    days: [...(patch.days ?? cur.days)].sort(), paused: patch.paused ?? cur.paused, supplier: patch.supplier ?? cur.supplier ?? supplierOf(so),
  };
  // Also keep earlier pending changes that have not started yet.
  so.pending = next;
  return { ok: true, msg: `Change saved. It starts ${runWord(now, from)} 06:00.` };
}

export function cancelStanding(s: GameState, now: number, pid: string): ActionResult {
  const so = findStanding(s, pid);
  if (!so) return fail('No repeat order for this product.');
  const from = nextRunAfter(now, s), fromDay = dateNo(from);
  if (from <= so.from) s.standing = (s.standing ?? []).filter((o) => o !== so); // never ran: just remove it
  else so.pending = { ...standingAt(so, from), from, fromDay, cancel: true };
  return { ok: true, msg: 'Repeat order cancelled.' };
}

function runWord(now: number, ts: number): string {
  const n = Math.round((new Date(ts).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / DAY_MS);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : 'on ' + new Date(ts).toLocaleDateString('en-US', { weekday: 'short' });
}

/** 06:00: place every due standing order at the normal price. Skipped whole when cash is short. Deterministic, no randomness. */
function runStandingOrders(s: GameState, R: Report | null, t: number) {
  if (!s.standing?.length) return;
  const log = (s.standingLog ??= []);
  const keep: StandingOrder[] = [];
  for (const so of [...s.standing].sort((a, b) => a.id - b.id)) {
    if (so.pending && t >= so.pending.from) {
      const p = so.pending;
      so.pending = undefined;
      if (p.cancel) continue; // gone
      so.qty = p.qty; so.days = p.days; so.paused = p.paused; so.supplier = p.supplier ?? supplierOf(so);
    }
    keep.push(so);
    if (t < so.from || so.paused || so.qty <= 0 || !so.days.includes(new Date(t).getDay())) continue;
    const supplier = supplierOf(so), cost = standingCostPerRun(so.pid, so.qty, supplier);
    const run: StandingRun = { ts: t, pid: so.pid, qty: so.qty, cost, ok: false, supplier };
    if (s.cash + 1e-9 >= cost) {
      const r = placeOrder(s, t, [{ pid: so.pid, qty: so.qty }], { discount: false, standing: so.id, supplier });
      run.ok = r.ok; run.arriveTs = r.arriveTs;
    }
    log.unshift(run);
    if (log.length > 20) log.length = 20;
    if (R) (R.standing ??= []).push(run);
  }
  s.standing = keep;
}

export interface Quote { gross: number; pct: number; total: number; size: number; deal: number }
/** What an order costs now. The volume discount and a bargained one do not add up: the better one counts. */
export function orderQuote(lines: { pid: string; qty: number }[], sup: SupplierId = HOME_SUPPLIER, s?: GameState): Quote {
  const gross = grossOf(sup, lines), size = sizePct(sup, gross), deal = s ? dealPct(s, sup, gross) : 0, pct = Math.max(size, deal);
  return { gross, pct, total: round2(gross * (1 - pct / 100)), size, deal };
}

export function placeOrder(
  s: GameState, now: number, lines: { pid: string; qty: number }[], opts: { discount?: boolean; standing?: number; supplier?: SupplierId; atOnce?: boolean } = {},
): ActionResult & { arriveTs?: number; total?: number; fee?: number } {
  const sup = opts.supplier ?? HOME_SUPPLIER;
  lines = lines.filter((l) => l.qty > 0);
  if (!lines.length) return fail('Nothing to order.');
  const strange = lines.find((l) => !sells(sup, l.pid));
  if (strange) return fail(`${SUPPLIER_BY_ID[sup].name} does not sell ${PRODUCT_BY_ID[strange.pid].name.toLowerCase()}.`);
  let q = orderQuote(lines, sup, s);
  if (opts.discount === false) q = { gross: q.gross, pct: 0, total: q.gross, size: 0, deal: 0 };
  if (q.total > s.cash + 1e-9) return fail('Not enough cash for this order.');
  const most = opts.atOnce ? nowFee(sup, lines) : 0; // (less when something is missing)
  if (round2(q.total + most) > s.cash + 1e-9) return fail(`Not enough cash: with the fee it costs $${round2(q.total + most).toFixed(2)}.`);
  const f = 1 - q.pct / 100, bargained = q.deal > q.size, risk = shortRisk(sup, bargained ? q.pct : 0);
  const first = s.orders.length;
  // Fresh and other goods travel separately.
  for (const fresh of [true, false]) {
    const part = lines.filter((l) => PRODUCT_BY_ID[l.pid].fresh === fresh);
    if (!part.length) continue;
    s.orders.push({
      id: s.nextOrderId++,
      lines: part.map((l) => ({ pid: l.pid, qty: l.qty, unitCost: round2(listPrice(sup, l.pid) * f) })),
      placedTs: now, arriveTs: arrivesAt(now, sup, part[0].pid),
      total: round2(part.reduce((a, l) => a + l.qty * listPrice(sup, l.pid) * f, 0)), arrived: false, ...(opts.standing ? { standing: opts.standing } : {}),
      ...(sup === HOME_SUPPLIER ? {} : { supplier: sup }), ...(q.pct ? { pct: q.pct } : {}), ...(bargained ? { bargained } : {}), ...(risk ? { shortRisk: risk } : {}),
    });
  }
  s.cash = round2(s.cash - q.total);
  s.life.ordered += q.total;
  if (s.cash >= 0) s.overdraftSince = null;
  if (bargained) { dealToday(s, sup)!.used = true; s.bargained = round2((s.bargained ?? 0) + (q.gross * (q.deal - q.size)) / 100); }
  noteOrder(s, sup, q.gross, now);
  if (opts.atOnce) return { ...bringNow(s, now, s.orders.slice(first)), total: q.total };
  return { ok: true, msg: `Ordered from ${SUPPLIER_BY_ID[sup].name} for $${q.total.toFixed(2)}.`, arriveTs: s.orders[s.orders.length - 1].arriveTs, total: q.total };
}

/** The fee to have an order that is on the way at once. */
export const orderNowFee = (o: Order) => nowFee(supplierOf(o), o.lines);
/** Pay the fee and have an order that is already paid and on the way at once, unpacked. */
export function getOrderNow(s: GameState, now: number, orderId: number): ActionResult & { fee?: number } {
  const o = s.orders.find((x) => x.id === orderId);
  if (!o || o.arrived || o.arriveTs <= now) return fail('That delivery is already here.');
  const most = orderNowFee(o);
  if (most > s.cash + 1e-9) return fail(`Getting it now costs $${most.toFixed(2)}. You have $${Math.max(0, s.cash).toFixed(2)}.`);
  return bringNow(s, now, [o]);
}
/** These paid orders come in now, unpacked. The fee is one for all of them, and only for what really came. */
function bringNow(s: GameState, now: number, orders: Order[]): ActionResult & { fee: number } {
  const sup = supplierOf(orders[0]);
  const shorts: Short[] = [];
  for (const o of orders) {
    o.arriveTs = now;
    const short = deliver(s, o, morningOf(now), false);
    if (short) shorts.push(short);
  }
  const fee = nowFee(sup, orders.flatMap(cameIn));
  payFee(s, fee);
  const names = (l: { pid: string; qty: number }[]) => l.map((x) => `${x.qty} ${PRODUCT_BY_ID[x.pid].name}`).join(', ');
  const miss = shorts.length ? ` But it came short: ${names(shorts.flatMap((x) => x.lines))} missing, $${round2(shorts.reduce((a, x) => a + x.refund, 0)).toFixed(2)} paid back.` : '';
  return { ok: true, fee, msg: `It is here, unpacked. The fee was $${fee.toFixed(2)}.${miss}` };
}
/** Food that comes at once is dated like that morning's delivery (after closing: like the next morning's), so it never outlasts a normal one. */
function morningOf(now: number): number {
  const d = new Date(now);
  if (d.getHours() >= CLOSE_HOUR) d.setDate(d.getDate() + 1);
  return d.setHours(OPEN_HOUR, 0, 0, 0);
}

/** Unpacking deliveries of one supplier together: 10 energy for one, 20 for two, 25 for three or more. */
export const unpackCost = (n: number) => (n <= 1 ? CHORE_COST : n === 2 ? UNPACK_TWO : UNPACK_MORE);
export interface BoxGroup { supplier: SupplierId; orders: number[]; goods: { pid: string; qty: number }[]; cost: number }
/** What is waiting in boxes, by supplier, the longest waiting first. */
export function boxGroups(s: GameState): BoxGroup[] {
  const out: BoxGroup[] = [];
  for (const l of s.lots.filter((x) => x.boxed).sort((a, b) => a.arrive - b.arrive)) {
    const supplier = supplierOf(l);
    let g = out.find((x) => x.supplier === supplier);
    if (!g) out.push((g = { supplier, orders: [], goods: [], cost: 0 }));
    if (!g.orders.includes(l.orderId)) g.orders.push(l.orderId);
    const same = g.goods.find((x) => x.pid === l.pid);
    if (same) same.qty += l.qty; else g.goods.push({ pid: l.pid, qty: l.qty });
    g.cost = unpackCost(g.orders.length);
  }
  return out;
}
/** Unpack everything from one supplier, or nothing when there is too little energy. `noShelf`: what nobody can buy yet, because it has no shelf. */
export function unpackFrom(s: GameState, now: number, supplier: SupplierId): ActionResult & { noShelf?: string[] } {
  const g = boxGroups(s).find((x) => x.supplier === supplier);
  if (!g) return fail('Nothing to unpack.');
  if (!spend(s, now, g.cost)) return fail('Too tired. Energy comes back 1 point every 9 minutes, or have a coffee.');
  for (const l of s.lots) if (l.boxed && supplierOf(l) === supplier) l.boxed = false;
  const where = whereNow(s, now, g.goods.map((l) => l.pid));
  return { ok: true, msg: `Unpacked${g.orders.length > 1 ? ` ${g.orders.length} deliveries` : ''}. ${where.text}`, noShelf: where.noShelf };
}

export function cleanShop(s: GameState, now: number): ActionResult {
  if (s.dirt < 5) return fail('The shop is already clean.');
  if (!spend(s, now, CHORE_COST)) return fail('Too tired. Energy comes back 1 point every 9 minutes, or have a coffee.');
  s.dirt = 0;
  return { ok: true, msg: 'Floors cleaned.' };
}

export function takeOutGarbage(s: GameState, now: number): ActionResult {
  if (s.garbage < 5) return fail('No garbage to take out.');
  if (!spend(s, now, CHORE_COST)) return fail('Too tired. Energy comes back 1 point every 9 minutes, or have a coffee.');
  s.garbage = 0;
  return { ok: true, msg: 'Garbage taken out.' };
}

/** First visit: an opening crowd of about 10 customers, at any hour. */
export function openingCrowd(s: GameState, now: number): ActionResult & { sales?: number; customers?: number } {
  if (s.opened) return fail('Already opened.');
  s.opened = true;
  regenEnergy(s, now);
  s.energy = Math.max(0, s.energy - RUSH_COST); // serving a rush costs 20
  const rng = mulberry32(hash(s.seed, 4242));
  const sold: Record<string, number> = {};
  const res = sellBatch(s, OPENING_CROWD, rng, null, sold, now);
  if (isOpenHour(now)) makeQuestion(s, rng, now, null);
  return { ok: true, msg: `${OPENING_CROWD} customers came in and spent $${res.sales.toFixed(2)}.`, sales: res.sales, customers: OPENING_CROWD };
}

export function rushSize(s: GameState, now: number): number {
  return Math.max(3, Math.round(expectedCustomers(s, now, 'present', true) * 0.4));
}

export function canServe(s: GameState, now: number): boolean {
  if (!isOpenHour(now)) return false;
  return !s.servedHours[Math.floor(hourStart(now) / HOUR_MS)];
}

/** Serve the queue at the counter yourself. Costs 20 energy, sells extra, and you hear more. */
export function serveRush(s: GameState, now: number): ActionResult & { sales?: number; customers?: number } {
  if (!isOpenHour(now)) return fail('The shop is closed.');
  const hi = Math.floor(hourStart(now) / HOUR_MS);
  if (s.servedHours[hi]) return fail('You already served this hour.');
  if (!spend(s, now, RUSH_COST)) return fail('Too tired. Energy comes back 1 point every 9 minutes, or have a coffee.');
  s.servedHours[hi] = true;
  s.serveCount++;
  const n = rushSize(s, now);
  const rng = mulberry32(hash(s.seed, hi, 9000 + s.serveCount));
  const res = sellBatch(s, n, rng, null, {}, now);
  if (rng() < 0.7) makeQuestion(s, rng, now, null);
  return { ok: true, msg: `Served ${n} customers: $${res.sales.toFixed(2)}.`, sales: res.sales, customers: n };
}

// ---------- reading the shop ----------

export function dayTotals(s: GameState): { sales: number; profit: number; waste: number } {
  const T = s.today;
  return { sales: T.sales, waste: T.waste, profit: T.sales - T.cogs - T.waste - T.bills - T.interest - (T.wages ?? 0) - (T.extra ?? 0) - (T.fees ?? 0) };
}

export function nextBills(s: GameState, now: number): { inDays: number; total: number; fixed: number; wages: { id: StaffId; name: string; days: number; amount: number }[] } {
  // Bills hit at 07:00 on the morning when the day counter is a multiple of 7. The counter belongs to the date of the last midnight.
  const c = doneDates(s), count = (d: number) => s.dayNo + d - c.night;
  let day = c.open + 1;
  while (count(day) <= 0 || count(day) % 7 !== 0 || atHour(day, OPEN_HOUR) <= now) day++;
  const fixed = RENT + ELECTRICITY;
  const wages = (s.staff ?? []).map((m) => { const days = daysOwedBy(m, c.open + 1, day); return { id: m.id, name: STAFF_BY_ID[m.id].name, days, amount: owedBy(m, days) }; }).filter((w) => w.days > 0);
  return { inDays: Math.max(0, Math.ceil((atHour(day, OPEN_HOUR) - now) / DAY_MS)), total: round2(fixed + wages.reduce((a, w) => a + w.amount, 0)), fixed, wages };
}

export function overdraftDaysLeft(s: GameState, now: number): number | null {
  if (s.cash >= 0 || s.overdraftSince === null) return null;
  const left = (s.overdraftSince + OVERDRAFT_DAYS * DAY_MS - now) / DAY_MS;
  return Math.max(0, Math.ceil(left));
}
