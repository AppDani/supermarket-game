// Three suppliers: prices, arrival times, quality, short deliveries, repeat orders, bargaining, and saves from before they existed.
import { describe, expect, it } from 'vitest';
import { HOUR_MS, PRODUCTS, PRODUCT_BY_ID, SUPPLIERS } from '../src/sim/data';
import { advance, demand, findStanding, migrateSave, newGame, okStock, onOffer, orderQuote, placeOrder, setStanding, standingAt, standingCostPerRun, unpackFrom } from '../src/sim/engine';
import { arrivesAt, askBlock, bargain, dealPct, dealToday, LINES, listPrice, sells, settle, shortRisk, tie, tieWhy, tieWord } from '../src/sim/suppliers';
import type { GameState, SupplierId } from '../src/sim/types';

const at = (d: number, h = 0) => new Date(2027, 0, d, h).getTime();
const MON_10 = at(4, 10);
const game = (seed = 21, cash = 5000, now = MON_10): GameState => { const s = newGame(seed, now); s.cash = cash; s.opened = true; return s; };
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
/** One product for about this much money. */
const worth = (sup: SupplierId, dollars: number, pid = 'eggs') => [{ pid, qty: Math.ceil(dollars / listPrice(sup, pid)) }];

describe('prices and arrival', () => {
  it('Marta is exactly as before: list price, volume discounts, next morning and two days', () => {
    for (const p of PRODUCTS) expect(listPrice('hillside', p.id)).toBe(p.cost);
    expect(orderQuote([{ pid: 'coffee', qty: 90 }])).toMatchObject({ pct: 4, gross: 432 });
    expect(orderQuote([{ pid: 'coffee', qty: 170 }]).pct).toBe(7);
    const s = game(); placeOrder(s, MON_10, [{ pid: 'bread', qty: 10 }, { pid: 'water', qty: 10 }]);
    expect(s.orders.map((o) => o.arriveTs)).toEqual([at(5, 7), at(6, 7)]);
    expect(s.orders.every((o) => o.supplier === undefined && !o.shortRisk)).toBe(true);
  });
  it('Dex is cheaper, most of all for goods that keep, and slower: the second morning, and four days', () => {
    expect(listPrice('dockside', 'coffee')).toBeCloseTo(4.8 * 0.82, 2);
    for (const p of PRODUCTS) expect(listPrice('dockside', p.id)).toBeLessThan(p.cost);
    expect(arrivesAt(MON_10, 'dockside', 'bread')).toBe(at(6, 7));
    expect(arrivesAt(at(5, 6), 'dockside', 'bread')).toBe(at(6, 7)); // a 06:00 repeat order: this morning is the first
    expect(arrivesAt(MON_10, 'dockside', 'water')).toBe(at(8, 7));
    expect(orderQuote([{ pid: 'coffee', qty: 300 }], 'dockside').pct).toBe(0); // no volume discount: with Dex you talk
  });
  it('Noor is dearer, comes the next morning, and sells fresh food and dairy only', () => {
    expect(listPrice('greenway', 'milk')).toBeCloseTo(1.56, 2);
    expect(PRODUCTS.filter((p) => sells('greenway', p.id)).map((p) => p.cat).every((c) => c === 'fresh' || c === 'dairy')).toBe(true);
    expect(arrivesAt(MON_10, 'greenway', 'milk')).toBe(at(5, 7));
    const s = game(); const r = placeOrder(s, MON_10, [{ pid: 'dishsoap', qty: 10 }], { supplier: 'greenway' });
    expect(r).toMatchObject({ ok: false, msg: 'Greenway Farms does not sell dish soap.' });
    expect(s.cash).toBe(5000);
  });
});

describe('quality', () => {
  it('a price up to 12% higher costs no customers for Noor\'s food, and they buy a little more', () => {
    const s = game(); s.dirt = 0;
    const usual = 3.8, calm = demand(s, 'eggs', 'hillside', usual).want;
    const hers = demand(s, 'eggs', 'greenway', usual * 1.12);
    expect(hers.felt).toBeCloseTo(usual, 5);
    expect(hers.want).toBeCloseTo(calm * 1.08, 5);
    expect(demand(s, 'eggs', 'hillside', usual * 1.12).want).toBeLessThan(calm * 0.8);
    expect(demand(s, 'eggs', 'greenway', usual * 1.3).want).toBeLessThan(calm);
  });
  it('the oldest batch is sold first, whoever it came from, and each batch keeps its supplier', () => {
    const s = game(3); s.lots = s.lots.filter((l) => l.pid !== 'eggs');
    placeOrder(s, MON_10, [{ pid: 'eggs', qty: 40 }]);
    advance(s, at(5, 9), 'present'); unpackFrom(s, at(5, 9), 'hillside');
    placeOrder(s, at(5, 9), [{ pid: 'eggs', qty: 40 }], { supplier: 'greenway' });
    advance(s, at(6, 8), 'present'); unpackFrom(s, at(6, 8), 'greenway');
    const left = () => ({ marta: s.lots.filter((l) => l.pid === 'eggs' && !l.supplier).reduce((a, l) => a + l.qty, 0), noor: s.lots.filter((l) => l.pid === 'eggs' && l.supplier === 'greenway').reduce((a, l) => a + l.qty, 0) });
    expect(onOffer(s, 'eggs')).toBe('hillside');
    let hers = 0;
    for (let t = at(6, 9); t < at(9); t += HOUR_MS) { advance(s, t, 'present'); const x = left(); if (x.marta > 0) expect(x.noor).toBe(40); else if (x.noor > 0) { hers++; expect(onOffer(s, 'eggs')).toBe('greenway'); } }
    expect(hers).toBeGreaterThan(0);
  });
});

describe('short deliveries', () => {
  const many = (sup: SupplierId, risk?: number) => { let short = 0; const parts: number[] = []; for (let k = 1; k <= 400; k++) { const s = game(k, 5000, at(4, 22)); placeOrder(s, at(4, 22), [{ pid: 'eggs', qty: 100 }], { supplier: sup }); if (risk) s.orders[0].shortRisk = risk; advance(s, at(6, 8), 'away'); const o = s.orders[0]; if (o.short) { short++; parts.push(o.short.lines[0].qty); } } return { short, parts }; };
  it('about one of Dex\'s deliveries in four comes 10 to 30% short; the others never do', () => {
    const d = many('dockside');
    expect(d.short / 400).toBeGreaterThan(0.2); expect(d.short / 400).toBeLessThan(0.3);
    expect(Math.min(...d.parts)).toBeGreaterThanOrEqual(10); expect(Math.max(...d.parts)).toBeLessThanOrEqual(30);
    expect(many('hillside').short).toBe(0); expect(many('greenway').short).toBe(0);
  });
  it('the missing goods are refunded on arrival at what you paid, and the report says so; waiting and coming back later give the same', () => {
    let seen = 0;
    for (let k = 1; k <= 30; k++) {
      const s = game(k, 1000, at(4, 22)); s.lots = []; s.plan = s.plan.map(() => null); s.shelves = [...s.plan]; // nothing sells: only the order moves the cash
      placeOrder(s, at(4, 22), [{ pid: 'eggs', qty: 40 }, { pid: 'milk', qty: 30 }], { supplier: 'dockside' });
      const paid = 1000 - s.cash, b = copy(s);
      advance(s, at(6, 12), 'away');
      for (let t = at(4, 22); t <= at(6, 12); t += HOUR_MS) advance(b, t, 'present');
      expect(b.cash).toBe(s.cash); expect(b.lots.map((l) => [l.pid, l.qty])).toEqual(s.lots.map((l) => [l.pid, l.qty]));
      const o = s.orders[0];
      if (!o.short) { expect(s.cash).toBeCloseTo(1000 - paid, 2); expect(s.report!.short).toBeUndefined(); continue; }
      seen++;
      expect(o.short.refund).toBeCloseTo(o.short.lines.reduce((a, l) => a + l.qty * listPrice('dockside', l.pid), 0), 2);
      expect(s.cash).toBeCloseTo(1000 - paid + o.short.refund, 2);
      for (const l of o.lines) expect(s.lots.filter((x) => x.pid === l.pid).reduce((a, x) => a + x.qty, 0)).toBe(l.qty - (o.short.lines.find((m) => m.pid === l.pid)?.qty ?? 0));
      expect(s.report!.short).toHaveLength(1);
      expect(s.report!.short![0]).toMatchObject({ supplier: 'dockside', refund: o.short.refund });
    }
    expect(seen).toBeGreaterThan(2);
  });
  it('a hard-won discount makes it more likely, and the chance is fixed when the order is placed', () => {
    expect(shortRisk('dockside')).toBe(0.25); expect(shortRisk('dockside', 4)).toBe(0.25); expect(shortRisk('dockside', 12)).toBeCloseTo(0.41, 5); expect(shortRisk('hillside', 12)).toBe(0);
    expect(many('dockside', 0.41).short / 400).toBeGreaterThan(0.35);
  });
});

describe('repeat orders with a supplier', () => {
  it('default to Hillside, can go to another one at the full listed price, and the change starts at the next run', () => {
    const s = game();
    setStanding(s, MON_10, 'milk', { qty: 20 });
    expect(findStanding(s, 'milk')!.supplier).toBe('hillside');
    advance(s, at(5, 9), 'away');
    expect(s.orders.find((o) => o.standing)!.supplier).toBeUndefined();
    setStanding(s, at(5, 9), 'milk', { supplier: 'greenway' });
    expect(findStanding(s, 'milk')!.supplier).toBe('hillside'); // until 06:00
    expect(standingAt(findStanding(s, 'milk')!, at(6, 6)).supplier).toBe('greenway');
    advance(s, at(6, 12), 'away');
    const run = s.standingLog![0];
    expect(run).toMatchObject({ ok: true, supplier: 'greenway', cost: standingCostPerRun('milk', 20, 'greenway') });
    expect(run.cost).toBeCloseTo(20 * 1.56, 2);
    expect(s.orders.find((o) => o.supplier === 'greenway')).toMatchObject({ total: run.cost });
    expect(s.orders.find((o) => o.supplier === 'greenway')!.pct).toBeUndefined();
  });
  it('are refused for something the supplier does not sell', () => {
    const s = game();
    expect(setStanding(s, MON_10, 'water', { qty: 20, supplier: 'greenway' }).ok).toBe(false);
    expect(findStanding(s, 'water')).toBeUndefined();
  });
  it('never use a bargained discount, and count as regular business', () => {
    const s = game(5);
    setStanding(s, MON_10, 'coffee', { qty: 50, supplier: 'dockside' });
    advance(s, at(12, 9), 'away');
    expect(s.standingLog!.every((r) => r.cost === standingCostPerRun('coffee', 50, 'dockside'))).toBe(true);
    expect(tie(s, 'dockside').orders).toBeGreaterThan(5);
    expect(tie(s, 'dockside').rel).toBeGreaterThan(55);
  });
});

describe('bargaining', () => {
  const lines = (sup: SupplierId, dollars = 300) => worth(sup, dollars);
  it('needs an order of about $150, costs no energy, and works once per supplier per shop day', () => {
    const s = game(); s.energy = 3;
    expect(bargain(s, MON_10, 'hillside', 4, lines('hillside', 100))).toBeNull();
    expect(askBlock(s, 'hillside', 100)).toBe('small');
    expect(bargain(s, MON_10, 'hillside', 4, lines('hillside'))).not.toBeNull();
    expect(s.energy).toBe(3);
    expect(askBlock(s, 'hillside', 300)).toBe('spent');
    expect(bargain(s, MON_10, 'hillside', 12, lines('hillside', 900))).toBeNull();
    expect(bargain(s, MON_10, 'dockside', 4, lines('dockside'))).not.toBeNull(); // the others still talk
    advance(s, at(5, 9), 'present');
    expect(askBlock(s, 'hillside', 300)).toBeNull();
  });
  it('the try is spent and the answer kept through a save, and asking again from the same save gives the same answer', () => {
    for (let k = 1; k <= 20; k++) for (const x of SUPPLIERS) {
      const s = game(k), b = copy(s);
      const d = bargain(s, MON_10, x.id, 8, lines(x.id))!, again = migrateSave(copy(s))!;
      expect(askBlock(again, x.id, 300)).toBe('spent');
      expect(dealToday(again, x.id)).toEqual(d);
      expect(bargain(b, MON_10, x.id, 8, lines(x.id))).toEqual(d);
    }
  });
  it('a counter-offer waits for take or leave; the order can always be placed without it', () => {
    let k = 0, s: GameState, d;
    do { s = game(++k); d = bargain(s, MON_10, 'dockside', 12, lines('dockside')); } while (d!.answer !== 'counter');
    const plain = orderQuote(lines('dockside'), 'dockside').total;
    expect(d!.pct).toBeGreaterThan(0); expect(d!.pct).toBeLessThan(12);
    expect(orderQuote(lines('dockside'), 'dockside', s).total).toBe(plain); // not taken yet
    const taken = copy(s), left = copy(s);
    settle(taken, 'dockside', true); settle(left, 'dockside', false);
    expect(orderQuote(lines('dockside'), 'dockside', taken)).toMatchObject({ pct: d!.pct });
    expect(orderQuote(lines('dockside'), 'dockside', left).total).toBe(plain);
    expect(placeOrder(left, MON_10, lines('dockside'), { supplier: 'dockside' })).toMatchObject({ ok: true, total: plain });
    expect(settle(left, 'dockside', true)).toBeNull(); // no second thoughts
  });
  it('the deal is for one order of about that size, today', () => {
    const s = game(2); s.ties = { dockside: { rel: 95, why: [], orders: 9 } };
    let d = bargain(s, MON_10, 'dockside', 8, lines('dockside', 400))!; if (d.open) d = settle(s, 'dockside', true)!;
    expect(d.pct).toBeGreaterThan(0);
    expect(d.min).toBe(360);
    expect(dealPct(s, 'dockside', 300)).toBe(0);
    expect(dealPct(s, 'dockside', 380)).toBe(d.pct);
    const tomorrow = copy(s); advance(tomorrow, at(5, 9), 'present');
    expect(dealPct(tomorrow, 'dockside', 400)).toBe(0);
    placeOrder(s, MON_10, lines('dockside', 400), { supplier: 'dockside' });
    expect(dealPct(s, 'dockside', 400)).toBe(0);
    expect(s.orders[0]).toMatchObject({ bargained: true, pct: d.pct, shortRisk: shortRisk('dockside', d.pct) });
  });
  it('the volume discount and the bargained one do not add up: the better one counts', () => {
    const s = game(1); s.ties = { hillside: { rel: 100, why: [], orders: 20 } };
    const big = worth('hillside', 900), d = bargain(s, MON_10, 'hillside', 8, big)!;
    expect(d.answer).toBe('yes');
    expect(orderQuote(big, 'hillside', s)).toMatchObject({ size: 7, deal: 8, pct: 8 });
    placeOrder(s, MON_10, big);
    expect(s.bargained).toBeCloseTo(orderQuote(big).gross * 0.01, 1); // only what it saved on top of the 7%
    // and when the price list is as good, she says so instead
    const b = game(1); b.ties = { hillside: { rel: 100, why: [], orders: 20 } };
    const e = bargain(b, MON_10, 'hillside', 4, big)!;
    expect(e).toMatchObject({ answer: 'no', pct: 0 }); expect(e.line).toContain('7%');
    expect(orderQuote(big, 'hillside', b).pct).toBe(7);
  });
  const share = (sup: SupplierId, ask: number, dollars: number, rel: number, what: 'yes' | 'no' | 'counter') => { let n = 0; for (let k = 1; k <= 200; k++) { const s = game(k); s.ties = { [sup]: { rel, why: [], orders: 5 } }; if (bargain(s, MON_10, sup, ask, worth(sup, dollars))!.answer === what) n++; } return n / 200; };
  it('character: Marta rewards size and regular business, Dex often says yes to a bold ask, Noor does not until she knows you well', () => {
    expect(share('hillside', 8, 1200, 85, 'yes')).toBeGreaterThan(0.9);
    expect(share('hillside', 8, 200, 50, 'yes')).toBe(0);
    expect(share('hillside', 12, 300, 50, 'yes')).toBe(0);
    expect(share('dockside', 12, 400, 60, 'yes')).toBeGreaterThan(0.3);
    expect(share('dockside', 12, 900, 85, 'yes')).toBeGreaterThan(0.5);
    expect(share('dockside', 12, 400, 60, 'no')).toBe(0);
    expect(share('greenway', 12, 400, 60, 'no')).toBe(1);
    expect(share('greenway', 8, 400, 95, 'yes')).toBeGreaterThan(0.9);
    expect(share('greenway', 8, 400, 50, 'yes')).toBe(0);
  });
  it('a bold ask annoys Noor for some days; Marta shrugs it off', () => {
    const s = game(4); s.lots = [];
    bargain(s, MON_10, 'greenway', 12, lines('greenway')); bargain(s, MON_10, 'hillside', 12, lines('hillside'));
    expect(tie(s, 'greenway').rel).toBe(32); expect(tie(s, 'hillside').rel).toBe(50);
    expect(tieWord(tie(s, 'greenway'))).toBe('Annoyed');
    expect(tieWhy(tie(s, 'greenway'), MON_10)).toBe('You asked for a big discount on good food.');
    advance(s, at(6, 9), 'away'); expect(tie(s, 'greenway').rel).toBeLessThan(45);
    advance(s, at(12, 9), 'away'); expect(tie(s, 'greenway').rel).toBe(50);
  });
  it('regular orders win them over, one step a day; without orders it cools down again', () => {
    const s = game(6);
    expect(tieWord(tie(s, 'greenway'))).toBe('New customer');
    for (let d = 4; d < 18; d++) { advance(s, at(d, 10), 'away'); s.cash = 5000; placeOrder(s, at(d, 10), [{ pid: 'milk', qty: 20 }], { supplier: 'greenway' }); placeOrder(s, at(d, 10), [{ pid: 'eggs', qty: 5 }], { supplier: 'greenway' }); }
    const t = tie(s, 'greenway');
    expect(t.orders).toBe(14); expect(t.rel).toBeGreaterThan(75); expect(tieWhy(t, at(17, 10))).toBe('You order regularly.');
    advance(s, at(30, 10), 'away'); expect(tie(s, 'greenway').rel).toBeLessThan(t.rel + 1e-9);
    expect(tieWhy(tie(s, 'greenway'), at(30, 10))).toContain('not ordered for a while');
  });
  it('has two or three different lines for each situation, with every number filled in', () => {
    for (const x of SUPPLIERS) for (const set of Object.values(LINES[x.id])) { expect(set!.length).toBeGreaterThanOrEqual(2); expect(new Set(set).size).toBe(set!.length); }
    for (let k = 1; k < 60; k++) for (const x of SUPPLIERS) for (const ask of [4, 8, 12]) expect(bargain(game(k), MON_10, x.id, ask, lines(x.id, 150 + k * 20))!.line).not.toMatch(/[{}]|undefined|NaN/);
  });
});

describe('saves from before the suppliers', () => {
  it('open orders, repeat orders and stock without a supplier are Hillside\'s, and nothing else changes', () => {
    const s = game();
    placeOrder(s, MON_10, [{ pid: 'milk', qty: 30 }, { pid: 'pasta', qty: 20 }]);
    setStanding(s, MON_10, 'bread', { qty: 40, days: [1, 2] });
    const raw = copy(s); delete raw.ties; delete (raw as any).bargained;
    const text = JSON.stringify(raw), m = migrateSave(JSON.parse(text))!;
    expect(JSON.stringify(m)).toBe(text);
    expect(onOffer(m, 'bread')).toBe('hillside');
    advance(m, at(6, 9), 'away');
    expect(m.lots.filter((l) => ['pasta', 'bread'].includes(l.pid)).every((l) => l.supplier === undefined)).toBe(true);
    expect(m.standingLog![0]).toMatchObject({ pid: 'bread', cost: 40 * PRODUCT_BY_ID.bread.cost, ok: true, supplier: 'hillside' });
    expect(okStock(m, 'pasta')).toBeGreaterThanOrEqual(0);
    const odd = copy(s); (odd.standing![0] as any).supplier = 'somebody'; expect(migrateSave(odd)!.standing![0].supplier).toBe('hillside');
  });
});
