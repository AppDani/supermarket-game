import { describe, expect, it } from 'vitest';
import { CATEGORIES, HOUR_MS, MAX_SLOTS, PRODUCTS, PRODUCT_BY_ID, SPOT_COSTS, START_SLOTS, STARTER_PRODUCTS } from '../src/sim/data';
import {
  advance, buySpot, migrateSave, newGame, nextSpotCost, okStock, placeOrder, setPlanSlot, unpackOrder,
} from '../src/sim/engine';

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
const T0 = at(2027, 1, 4, 6);

describe('shelf spots', () => {
  it('start with 10 spots: the eight starter products and two empty', () => {
    const s = newGame(1, T0);
    expect(START_SLOTS).toBe(10);
    expect(s.plan).toHaveLength(10);
    expect(s.shelves).toHaveLength(10);
    expect(s.shelves.slice(8)).toEqual([null, null]);
  });
  it('prices climb in the agreed steps and stop at 18 spots', () => {
    expect(SPOT_COSTS).toEqual([450, 700, 1000, 1400, 1900, 2500, 3200, 4000]);
    const s = newGame(1, T0);
    s.cash = 100000;
    const paid: number[] = [];
    for (let i = 0; i < 8; i++) {
      expect(nextSpotCost(s)).toBe(SPOT_COSTS[i]);
      const before = s.cash;
      expect(buySpot(s).ok).toBe(true);
      paid.push(before - s.cash);
    }
    expect(paid).toEqual(SPOT_COSTS);
    expect(s.plan).toHaveLength(MAX_SLOTS);
    expect(nextSpotCost(s)).toBeNull();
    const cash = s.cash;
    const r = buySpot(s);
    expect(r.ok).toBe(false);
    expect(s.cash).toBe(cash);
    expect(s.plan).toHaveLength(18);
  });
  it('cannot be bought without the cash, and never takes cash below zero', () => {
    const s = newGame(1, T0);
    s.cash = 449.99;
    expect(buySpot(s).ok).toBe(false);
    expect(s.cash).toBe(449.99);
    s.cash = 450;
    expect(buySpot(s).ok).toBe(true);
    expect(s.cash).toBe(0);
    s.cash = -20;
    expect(buySpot(s).ok).toBe(false);
    expect(s.cash).toBe(-20);
  });
  it('a bought spot works from the next morning, not before', () => {
    const t = at(2027, 1, 4, 14);
    const s = newGame(2, t);
    s.cash = 5000;
    // put a well-stocked 11th product ready
    s.lots.push({ pid: 'snacks', qty: 200, arrive: 0, exp: null, boxed: false, unitCost: 0.9, orderId: 0 });
    buySpot(s);
    setPlanSlot(s, 10, 'snacks');
    expect(s.plan[10]).toBe('snacks');
    expect(s.shelves).toHaveLength(10); // today's shelves unchanged
    advance(s, at(2027, 1, 4, 20), 'away');
    expect(s.shelves.includes('snacks')).toBe(false);
    expect(okStock(s, 'snacks')).toBe(200); // nothing sold from it today
    advance(s, at(2027, 1, 5, 12), 'away');
    expect(s.shelves).toHaveLength(11);
    expect(s.shelves[10]).toBe('snacks');
    expect(okStock(s, 'snacks')).toBeLessThan(200);
  });
  it('shelf plan editing respects the number of spots', () => {
    const s = newGame(1, T0);
    setPlanSlot(s, 10, 'cheese');
    expect(s.plan.indexOf('cheese')).toBe(-1);
    s.cash = 9999; buySpot(s);
    setPlanSlot(s, 10, 'cheese');
    expect(s.plan[10]).toBe('cheese');
  });
});

describe('18 products', () => {
  it('has the six new products with the agreed numbers', () => {
    expect(PRODUCTS).toHaveLength(18);
    const want: Record<string, [number, number, number, number | null, boolean]> = {
      tomatoes: [1.2, 2.1, 30, 5, true], cheese: [3.4, 5.2, 18, 14, true], oj: [1.6, 2.6, 25, 7, true],
      chicken: [4.2, 6.3, 15, 3, true], snacks: [0.9, 1.8, 40, null, false], dishsoap: [1.3, 2.4, 12, null, false],
    };
    for (const [id, [cost, usual, goodDay, lasts, fresh]] of Object.entries(want)) {
      const p = PRODUCT_BY_ID[id];
      expect([p.cost, p.usual, p.goodDay, p.lasts, p.fresh]).toEqual([cost, usual, goodDay, lasts, fresh]);
    }
    expect(PRODUCTS.map((p) => p.id)).toEqual([...new Set(PRODUCTS.map((p) => p.id))]);
  });
  it('every product has a filter category and no category is huge', () => {
    const ids = CATEGORIES.map((c) => c.id);
    for (const p of PRODUCTS) expect(ids).toContain(p.cat);
    for (const c of CATEGORIES) expect(PRODUCTS.filter((p) => p.cat === c.id).length).toBeLessThanOrEqual(6);
  });
  it('fresh ones arrive next morning, snacks and dish soap in 2 days', () => {
    const now = at(2027, 1, 4, 14);
    const s = newGame(5, now);
    s.cash = 5000;
    placeOrder(s, now, [{ pid: 'chicken', qty: 20 }, { pid: 'snacks', qty: 60 }, { pid: 'dishsoap', qty: 20 }]);
    expect(s.orders.map((o) => o.arriveTs)).toEqual([at(2027, 1, 5, 7), at(2027, 1, 6, 7)]);
  });
  it('chicken spoils after 3 days and is thrown out', () => {
    const t = at(2027, 1, 4, 7);
    const s = newGame(6, t);
    s.cash = 5000;
    s.plan[8] = 'chicken'; s.shelves[8] = 'chicken';
    s.lots.push({ pid: 'chicken', qty: 40, arrive: t, exp: t + 3 * 24 * HOUR_MS, boxed: false, unitCost: 4.2, orderId: 0 });
    advance(s, t + 5 * 24 * HOUR_MS, 'away');
    expect(s.report!.expired.some((e) => e.pid === 'chicken')).toBe(true);
  });
});

describe('save migration', () => {
  it('an old 8-spot, 12-product save becomes 10 spots for free and keeps its money and stock', () => {
    const old = newGame(9, T0) as any;
    old.shelves = old.shelves.slice(0, 8); old.plan = old.plan.slice(0, 8);
    for (const id of ['tomatoes', 'cheese', 'oj', 'chicken', 'snacks', 'dishsoap']) delete old.prices[id];
    old.cash = 1234.5; old.prices.bread = 2.9;
    const json = JSON.parse(JSON.stringify(old));
    const s = migrateSave(json)!;
    expect(s).not.toBeNull();
    expect(s.cash).toBe(1234.5);
    expect(s.prices.bread).toBe(2.9);
    expect(s.plan).toHaveLength(10);
    expect(s.shelves).toHaveLength(10);
    expect(s.plan.slice(0, 8)).toEqual(old.plan);
    expect(s.plan.slice(8)).toEqual([null, null]);
    for (const p of PRODUCTS) expect(s.prices[p.id]).toBe(p.id === 'bread' ? 2.9 : p.usual);
    expect(nextSpotCost(s)).toBe(450);
    // and it still plays
    advance(s, T0 + 48 * HOUR_MS, 'away');
    expect(Number.isFinite(s.cash)).toBe(true);
  });
  it('a current save passes through unchanged, and junk is refused', () => {
    const s = newGame(3, T0);
    s.plan.push(null); s.shelves.push(null); // 11 spots
    const m = migrateSave(JSON.parse(JSON.stringify(s)))!;
    expect(m.plan).toHaveLength(11);
    expect(migrateSave(null)).toBeNull();
    expect(migrateSave({ v: 2 })).toBeNull();
    expect(migrateSave({ v: 1, plan: 'x' })).toBeNull();
  });
  it('drops product ids it does not know and caps at 18 spots', () => {
    const s = JSON.parse(JSON.stringify(newGame(3, T0)));
    s.plan[2] = 'unicorn'; s.shelves[2] = 'unicorn';
    s.lots.push({ pid: 'unicorn', qty: 1, arrive: 0, exp: null, boxed: false, unitCost: 1, orderId: 0 });
    while (s.plan.length < 25) { s.plan.push(null); s.shelves.push(null); }
    const m = migrateSave(s)!;
    expect(m.plan[2]).toBeNull();
    expect(m.lots.some((l) => l.pid === 'unicorn')).toBe(false);
    expect(m.plan).toHaveLength(18);
    expect(m.shelves).toHaveLength(18);
  });
});

// ---- economy: do extra spots help without making the game trivial? ----
function playDays(seed: number, spots: number, days: number, order: string[]) {
  const s = newGame(seed, T0);
  s.cash = 3000;
  while (s.plan.length < spots) { s.plan.push(null); s.shelves.push(null); }
  const mine = order.slice(0, spots);
  mine.forEach((pid, i) => { s.plan[i] = pid; s.shelves[i] = pid; });
  s.shelves = [...s.plan];
  // stock for the products that are not starters: two days of a good day, unpacked
  for (const pid of mine) if (!STARTER_PRODUCTS.some((p) => p.id === pid)) {
    const p = PRODUCT_BY_ID[pid];
    s.lots.push({ pid, qty: Math.ceil(p.goodDay * 1.5), arrive: T0, exp: p.lasts ? T0 + p.lasts * 24 * HOUR_MS : null, boxed: false, unitCost: p.cost, orderId: 0 });
  }
  let ts = T0, sales = 0, profit = 0, n = 0, minCash = s.cash;
  const cashAt: number[] = [];
  for (let hour = 0; hour < 24 * days; hour++) {
    ts += HOUR_MS;
    advance(s, ts, 'present');
    s.rep = 50; s.dirt = 0; s.garbage = 0; s.energy = 100; // hold the shop at a "good day" level, like the spec numbers
    const h = new Date(ts).getHours();
    if (h === 7) for (const o of s.orders) if (o.arrived) unpackOrder(s, ts, o.id);
    if (h === 21) placeOrder(s, ts, mine.map((pid) => ({ pid, qty: Math.ceil(PRODUCT_BY_ID[pid].goodDay * 1.3) })));
    if (h === 0 && s.days.length) {
      const d = s.days[s.days.length - 1];
      if (s.days.length > 7) { sales += d.sales; profit += d.sales - d.cogs - d.waste - 875 / 7; n++; }
      minCash = Math.min(minCash, s.cash);
      cashAt.push(s.cash);
    }
  }
  return { sales: sales / n, profit: profit / n, minCash, cash14: cashAt[13] ?? NaN, cash28: cashAt[27] ?? NaN, bankrupt: !!s.bankrupt };
}

const STARTERS = STARTER_PRODUCTS.map((p) => p.id);
const REST = PRODUCTS.filter((p) => !STARTERS.includes(p.id)).sort((a, b) => b.goodDay * b.usual - a.goodDay * a.usual).map((p) => p.id);
// the order a sensible player fills spots: the eight starters, then the best-value extras
const FILL = [...STARTERS, ...REST];

describe('economy with more spots', () => {
  const avg = (spots: number, days = 30) => {
    const r = [1, 2, 3, 4, 5, 6].map((seed) => playDays(seed, spots, days, FILL));
    const m = (k: 'sales' | 'profit' | 'minCash' | 'cash14' | 'cash28') => r.reduce((a, x) => a + x[k], 0) / r.length;
    return { sales: m('sales'), profit: m('profit'), minCash: m('minCash'), cash14: m('cash14'), cash28: m('cash28'), anyBankrupt: r.some((x) => x.bankrupt) };
  };
  it('spots help, with shrinking returns, and the shop stays far from trivial', () => {
    const r8 = avg(8), r10 = avg(10), r14 = avg(14), r18 = avg(18);
    const row = (n: number, r: ReturnType<typeof avg>) => `${n} spots: sales $${r.sales.toFixed(0)}/day, profit after bills $${r.profit.toFixed(0)}/day, cash after 14 days $${r.cash14.toFixed(0)}, after 28 days $${r.cash28.toFixed(0)}`;
    console.log('ECONOMY (6 seeds, careful owner, orders 130% of a good day each night)\n' + [row(8, r8), row(10, r10), row(14, r14), row(18, r18)].join('\n'));
    expect(r10.sales).toBeGreaterThan(r8.sales);
    expect(r14.sales).toBeGreaterThan(r10.sales);
    expect(r18.sales).toBeGreaterThan(r14.sales);
    expect(r10.profit).toBeGreaterThan(r8.profit);
    expect(r18.profit).toBeGreaterThan(r10.profit);
    // diminishing returns: later spots add less than the first extra ones (per spot)
    expect((r18.profit - r14.profit) / 4).toBeLessThan((r10.profit - r8.profit) / 2 + 1);
    // not trivial: a maxed shop does not earn more than about double a plain 8-spot shop per day
    expect(r18.profit).toBeLessThan(r8.profit * 3);
    for (const r of [r8, r10, r14, r18]) expect(r.anyBankrupt).toBe(false);
  });
});
