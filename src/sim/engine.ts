// The simulation: plain functions, no rendering, no browser APIs except Date for local time.
import {
  AWAY_PEAK_FACTOR, CLOSE_HOUR, DAY_MS, ELECTRICITY, ENERGY_MAX, ENERGY_PER_HOUR, GOOD_DAY_CUSTOMERS,
  HOUR_MS, HOUR_WEIGHT, OPENING_CROWD, OPEN_HOUR, OVERDRAFT_DAYS, OVERDRAFT_RATE, PEAK_HOURS, PRODUCTS, STARTER_PRODUCTS,
  PRODUCT_BY_ID, RENT, REQUEST_ITEMS, SERVED_FACTOR, SHELF_CAP, SHELF_SLOTS, START_CASH,
} from './data';
import { hash, mulberry32, normal } from './rng';
import type { DayStats, GameState, Lot, Presence, Question, Report } from './types';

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
  const day7 = new Date(nowTs);
  day7.setHours(OPEN_HOUR, 0, 0, 0);
  for (const p of PRODUCTS) prices[p.id] = p.usual;
  for (const p of STARTER_PRODUCTS) {
    // Starter stock: about a day and a half of a good day, already on site and unpacked.
    lots.push({
      pid: p.id, qty: Math.ceil(p.goodDay * 1.5), arrive: day7.getTime(),
      exp: p.lasts ? day7.getTime() + p.lasts * DAY_MS : null, boxed: false, unitCost: p.cost, orderId: 0,
    });
  }
  const shelves = STARTER_PRODUCTS.map((p) => p.id);
  return {
    v: 1, seed, startTs: nowTs, skipMs: 0, nextHour: hourStart(nowTs),
    cash: START_CASH, rep: 50, energy: ENERGY_MAX, energyTs: nowTs, dayNo: 0,
    prices, shelves: [...shelves], plan: [...shelves], lots, orders: [], nextOrderId: 1,
    dirt: 0, garbage: 0, questions: [], nextQId: 1, requests: {},
    overdraftSince: null, bankrupt: null, today: emptyDay(), days: [],
    life: { sales: 0, cogs: 0, waste: 0, lost: 0, bills: 0, interest: 0, ordered: 0, days: 0 },
    report: null, servedHours: {}, serveCount: 0, opened: false,
  };
}

// ---------- stock helpers ----------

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

export function traffic(s: GameState): number {
  let t = 0.6 + (0.8 * s.rep) / 100;
  if (s.dirt > 80) t *= 0.92;
  return t;
}

function dayFactor(s: GameState): number {
  return 0.92 + 0.16 * mulberry32(hash(s.seed, s.dayNo, 77))();
}

export function expectedCustomers(s: GameState, ts: number, presence: Presence, served: boolean): number {
  const h = localHour(ts);
  const w = HOUR_WEIGHT[h] ?? 0;
  let mu = GOOD_DAY_CUSTOMERS * w * traffic(s) * dayFactor(s);
  if (served) mu *= SERVED_FACTOR;
  if (presence === 'away' && !served && PEAK_HOURS.has(h)) mu *= AWAY_PEAK_FACTOR;
  return mu;
}

interface SellResult { sales: number; units: number; lost: number; lostBoxed: number }

function sellBatch(
  s: GameState, n: number, rng: () => number, R: Report | null, shelfSold: Record<string, number>,
): SellResult {
  const out: SellResult = { sales: 0, units: 0, lost: 0, lostBoxed: 0 };
  for (let c = 0; c < n; c++) {
    for (const p of PRODUCTS) {
      const q = (p.goodDay / GOOD_DAY_CUSTOMERS) * elasticity(s.prices[p.id], p.usual);
      const r = rng();
      const want = Math.floor(q) + (r < q - Math.floor(q) ? 1 : 0);
      if (want <= 0) continue;
      const price = s.prices[p.id];
      const onShelf = s.shelves.includes(p.id);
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
        s.today.cogs += cost;
        s.life.cogs += cost;
        s.today.priceWeighted += rev * (price / p.usual);
      }
      const miss = want - got;
      if (miss > 0) {
        const lostVal = miss * price;
        out.lost += lostVal;
        if (R) R.lostByPid[p.id] = (R.lostByPid[p.id] ?? 0) + lostVal;
        if (onShelf && okStock(s, p.id) === 0 && boxedStock(s, p.id) > 0) out.lostBoxed += lostVal;
      }
    }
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
    if (R) R.requests[q.item] = (R.requests[q.item] ?? 0) + 1;
  }
  if (!queue) return;
  s.questions.push(q);
  if (s.questions.length > 6) s.questions.shift();
}

// ---------- energy ----------

export function regenEnergy(s: GameState, ts: number) {
  if (ts > s.energyTs) {
    s.energy = Math.min(ENERGY_MAX, s.energy + ((ts - s.energyTs) / HOUR_MS) * ENERGY_PER_HOUR);
    s.energyTs = ts;
  }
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
  }
  return s.report;
}

function goBankrupt(s: GameState, t: number) {
  const L = s.life;
  const gross = L.sales - L.cogs;
  const causes: { amt: number; text: string }[] = [
    { amt: L.bills, text: `Rent and electricity took $${L.bills.toFixed(0)}, while the shop made only $${gross.toFixed(0)} after paying for the goods it sold.` },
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

  // New day: interest, roll stats.
  if (h === 0) {
    s.dayNo++;
    s.life.days++;
    if (s.cash < 0) {
      const interest = round2(-s.cash * OVERDRAFT_RATE);
      s.cash -= interest;
      s.today.interest += interest;
      s.life.interest += interest;
      if (R) R.interest += interest;
    }
    s.days.push({ ...s.today, dayNo: s.dayNo - 1, ts: t - DAY_MS });
    if (s.days.length > 21) s.days.shift();
    s.today = emptyDay();
  }

  // Deliveries arrive (boxed until you unpack them).
  for (const o of s.orders) {
    if (!o.arrived && o.arriveTs <= t) {
      o.arrived = true;
      for (const l of o.lines) {
        const p = PRODUCT_BY_ID[l.pid];
        s.lots.push({
          pid: l.pid, qty: l.qty, arrive: o.arriveTs, exp: p.lasts ? o.arriveTs + p.lasts * DAY_MS : null,
          boxed: true, unitCost: l.unitCost, orderId: o.id,
        });
      }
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

  if (h === OPEN_HOUR) {
    s.shelves = [...s.plan];
    s.servedHours = {};
    // Weekly bills.
    if (s.dayNo > 0 && s.dayNo % 7 === 0) {
      for (const [name, amount] of [['Rent', RENT], ['Electricity', ELECTRICITY]] as const) {
        s.cash -= amount;
        s.today.bills += amount;
        s.life.bills += amount;
        if (R) R.bills.push({ name, amount, ts: t });
      }
    }
  }

  // Trading.
  const open = h >= OPEN_HOUR && h < CLOSE_HOUR;
  if (open) {
    const served = !!s.servedHours[hourIdx];
    const mu = expectedCustomers(s, t, presence, served);
    const n = Math.max(0, Math.round(mu + normal(rng) * Math.sqrt(mu) * 0.4));
    const shelfSold: Record<string, number> = {};
    // Deliveries sitting in boxes cost sales.
    if (R && s.lots.some((l) => l.boxed)) R.boxedHours++;
    const cogsBefore = s.life.cogs;
    const res = sellBatch(s, n, rng, R, shelfSold);
    if (R) {
      R.cogs += s.life.cogs - cogsBefore;
      R.sales += res.sales; R.units += res.units; R.customers += n; R.lost += res.lost; R.lostBoxed += res.lostBoxed;
    }
    markSoldOut(s, R, t, shelfSold);
    // Customers talk. Serving in person means you hear more.
    const pq = Math.min(0.6, n * 0.035 * (served ? 1.5 : 1));
    if (rng() < pq) makeQuestion(s, rng, t, R, presence === 'present');
  }

  // Shop closes: questions nobody answered are dropped and go into the report.
  if (h === CLOSE_HOUR - 1) {
    if (R) R.questionsLeft += s.questions.length; else s.leftoverQuestions = (s.leftoverQuestions ?? 0) + s.questions.length;
    s.questions = [];
  }

  // Close of day: reputation.
  if (h === CLOSE_HOUR) closeDay(s, R, t);

  // Money state.
  if (s.cash < 0) {
    if (s.overdraftSince === null) s.overdraftSince = t + HOUR_MS;
  } else s.overdraftSince = null;
  // Bankruptcy: 7 days in overdraft without getting back above zero.
  if (s.cash < 0 && s.overdraftSince !== null && t + HOUR_MS - s.overdraftSince >= OVERDRAFT_DAYS * DAY_MS) {
    goBankrupt(s, t + HOUR_MS);
  }

  regenEnergy(s, t + HOUR_MS);
  s.nextHour = t + HOUR_MS;
  if (R) {
    R.toTs = t + HOUR_MS;
    R.cashEnd = s.cash;
    R.repEnd = s.rep;
  }
}

function closeDay(s: GameState, R: Report | null, _t: number) {
  const T = s.today;
  if (T.customers <= 0) return;
  let d = 0;
  const lostRatio = T.lost / Math.max(1, T.sales + T.lost);
  if (lostRatio > 0.2) d -= 2; else if (lostRatio > 0.1) d -= 1; else if (lostRatio < 0.03) d += 1;
  const pr = T.sales > 0 ? T.priceWeighted / T.sales : 1;
  if (pr <= 1.02) d += 1; else if (pr > 1.3) d -= 2; else if (pr > 1.15) d -= 1;
  if (s.dirt >= 70) d -= 2; else if (s.dirt >= 45) d -= 1; else if (s.dirt < 25) d += 1;
  if (s.garbage >= 80) d -= 1;
  if (s.lots.some((l) => l.boxed)) d -= 1;
  // Regulars who asked for something and now find it on the shelf are happy.
  if (REQUEST_ITEMS.some((it) => it.pid && (s.requests[it.id] ?? 0) >= 3 && s.shelves.includes(it.pid) && okStock(s, it.pid) > 0)) d += 1;
  d = Math.max(-4, Math.min(3, d));
  s.rep = Math.max(0, Math.min(100, s.rep + d));
  if (R) R.notes.push(`Reputation ${d >= 0 ? '+' : ''}${d} for the day.`);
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
  if (slot < 0 || slot >= SHELF_SLOTS) return;
  if (pid) {
    const other = s.plan.indexOf(pid);
    if (other >= 0 && other !== slot) s.plan[other] = s.plan[slot];
  }
  s.plan[slot] = pid;
}

export const SUPPLIER_DISCOUNTS = [{ min: 800, pct: 7 }, { min: 400, pct: 4 }];

export function orderQuote(lines: { pid: string; qty: number }[]) {
  let gross = 0;
  for (const l of lines) gross += l.qty * PRODUCT_BY_ID[l.pid].cost;
  const tier = SUPPLIER_DISCOUNTS.find((d) => gross >= d.min);
  const pct = tier ? tier.pct : 0;
  return { gross: round2(gross), pct, total: round2(gross * (1 - pct / 100)) };
}

export function placeOrder(s: GameState, now: number, lines: { pid: string; qty: number }[]): ActionResult {
  lines = lines.filter((l) => l.qty > 0);
  if (!lines.length) return fail('Nothing to order.');
  const q = orderQuote(lines);
  if (q.total > s.cash + 1e-9) return fail('Not enough cash for this order.');
  const f = 1 - q.pct / 100;
  const fresh = lines.some((l) => PRODUCT_BY_ID[l.pid].fresh);
  const slow = lines.some((l) => !PRODUCT_BY_ID[l.pid].fresh);
  // Fresh and other goods travel separately.
  const groups: { fresh: boolean; lines: typeof lines }[] = [];
  if (fresh) groups.push({ fresh: true, lines: lines.filter((l) => PRODUCT_BY_ID[l.pid].fresh) });
  if (slow) groups.push({ fresh: false, lines: lines.filter((l) => !PRODUCT_BY_ID[l.pid].fresh) });
  for (const g of groups) {
    const total = g.lines.reduce((a, l) => a + l.qty * PRODUCT_BY_ID[l.pid].cost * f, 0);
    s.orders.push({
      id: s.nextOrderId++,
      lines: g.lines.map((l) => ({ pid: l.pid, qty: l.qty, unitCost: round2(PRODUCT_BY_ID[l.pid].cost * f) })),
      placedTs: now,
      arriveTs: g.fresh ? morningAfter(now, 0) : morningAfter(now, 2),
      total: round2(total), arrived: false,
    });
  }
  s.cash = round2(s.cash - q.total);
  s.life.ordered += q.total;
  if (s.cash >= 0) s.overdraftSince = null;
  return { ok: true, msg: `Ordered for $${q.total.toFixed(2)}.` };
}

export function unpackOrder(s: GameState, now: number, orderId: number): ActionResult {
  const lots = s.lots.filter((l) => l.orderId === orderId && l.boxed);
  if (!lots.length) return fail('Nothing to unpack.');
  if (!spend(s, now, 1)) return fail('Too tired. Energy comes back 1 per 90 minutes.');
  for (const l of lots) l.boxed = false;
  return { ok: true, msg: 'Unpacked. The goods are on the shelves.' };
}

export function cleanShop(s: GameState, now: number): ActionResult {
  if (s.dirt < 5) return fail('The shop is already clean.');
  if (!spend(s, now, 1)) return fail('Too tired. Energy comes back 1 per 90 minutes.');
  s.dirt = 0;
  return { ok: true, msg: 'Floors cleaned.' };
}

export function takeOutGarbage(s: GameState, now: number): ActionResult {
  if (s.garbage < 5) return fail('No garbage to take out.');
  if (!spend(s, now, 1)) return fail('Too tired. Energy comes back 1 per 90 minutes.');
  s.garbage = 0;
  return { ok: true, msg: 'Garbage taken out.' };
}

/** First visit: an opening crowd of about 10 customers, at any hour. */
export function openingCrowd(s: GameState, now: number): ActionResult & { sales?: number; customers?: number } {
  if (s.opened) return fail('Already opened.');
  s.opened = true;
  regenEnergy(s, now);
  s.energy = Math.max(0, s.energy - 2); // serving a rush costs 2
  const rng = mulberry32(hash(s.seed, 4242));
  const sold: Record<string, number> = {};
  const res = sellBatch(s, OPENING_CROWD, rng, null, sold);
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

/** Serve the queue at the counter yourself. Costs 2 energy, sells extra, and you hear more. */
export function serveRush(s: GameState, now: number): ActionResult & { sales?: number; customers?: number } {
  if (!isOpenHour(now)) return fail('The shop is closed.');
  const hi = Math.floor(hourStart(now) / HOUR_MS);
  if (s.servedHours[hi]) return fail('You already served this hour.');
  if (!spend(s, now, 2)) return fail('Too tired. Energy comes back 1 per 90 minutes.');
  s.servedHours[hi] = true;
  s.serveCount++;
  const n = rushSize(s, now);
  const rng = mulberry32(hash(s.seed, hi, 9000 + s.serveCount));
  const res = sellBatch(s, n, rng, null, {});
  if (rng() < 0.7) makeQuestion(s, rng, now, null);
  return { ok: true, msg: `Served ${n} customers: $${res.sales.toFixed(2)}.`, sales: res.sales, customers: n };
}

// ---------- reading the shop ----------

export function dayTotals(s: GameState): { sales: number; profit: number; waste: number } {
  const T = s.today;
  return { sales: T.sales, waste: T.waste, profit: T.sales - T.cogs - T.waste - T.bills - T.interest };
}

export function nextBills(s: GameState, now: number): { inDays: number; total: number } {
  // Bills hit at 07:00 on the morning when the day counter is a multiple of 7.
  const morning = new Date(now);
  morning.setHours(OPEN_HOUR, 0, 0, 0);
  let k = (7 - (s.dayNo % 7)) % 7;
  if (k === 0 && (s.dayNo === 0 || now >= morning.getTime())) k = 7;
  morning.setDate(morning.getDate() + k);
  return { inDays: Math.max(0, Math.ceil((morning.getTime() - now) / DAY_MS)), total: RENT + ELECTRICITY };
}

export function overdraftDaysLeft(s: GameState, now: number): number | null {
  if (s.cash >= 0 || s.overdraftSince === null) return null;
  const left = (s.overdraftSince + OVERDRAFT_DAYS * DAY_MS - now) / DAY_MS;
  return Math.max(0, Math.ceil(left));
}
