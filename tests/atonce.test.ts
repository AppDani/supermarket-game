// Unpacking deliveries of one supplier together, and getting goods or shelf changes at once for a fee (docs/spec.md, section 17).
import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, NOW_MIN, NOW_PCT, PRODUCT_BY_ID, PRODUCTS, SHELVES_NOW } from '../src/sim/data';
import { advance, boxGroups, buySpot, changeShelvesNow, dayTotals, getOrderNow, migrateSave, newGame, okStock, orderNowFee, orderQuote, placeOrder, setPlanSlot, setStanding, shelfChanges, stockValue, unpackCost, unpackFrom } from '../src/sim/engine';
import { nextHint } from '../src/sim/hints';
import { requestState } from '../src/sim/requests';
import { hire } from '../src/sim/staff';
import { bargain, dealToday, listPrice, nowFee, sells, settle } from '../src/sim/suppliers';
import type { GameState, SupplierId } from '../src/sim/types';
import { SENSIBLE, mean, play, type Style } from './players';

const at = (d: number, h = 0, m = 0) => new Date(2027, 0, d, h, m).getTime();
const TUE_13 = at(5, 13);
const game = (seed = 5, cash = 5000, now = TUE_13): GameState => { const s = newGame(seed, now); s.cash = cash; s.opened = true; return s; };
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const SUPS: SupplierId[] = ['hillside', 'dockside', 'greenway'];
const cents = (v: number) => Math.round(v * 100) / 100;

describe('unpacking together', () => {
  const boxes = (from: SupplierId[]) => {
    const s = game(); s.lots = [];
    from.forEach((sup, i) => s.lots.push({ pid: i % 2 ? 'milk' : 'eggs', qty: 10 + i, arrive: at(5, 7) + i, exp: at(9), boxed: true, unitCost: 1, orderId: 50 + i, ...(sup === 'hillside' ? {} : { supplier: sup }) }));
    return s;
  };
  it('costs 10 for one delivery, 20 for two and 25 for three or more: never more than 10 each, never more than 25', () => {
    expect([1, 2, 3, 4, 9].map(unpackCost)).toEqual([10, 20, 25, 25, 25]);
  });
  it('is grouped by supplier: one tap unpacks everything from that one and leaves the others', () => {
    const s = boxes(['hillside', 'hillside', 'dockside', 'hillside', 'hillside']);
    expect(boxGroups(s).map((g) => [g.supplier, g.orders.length, g.cost])).toEqual([['hillside', 4, 25], ['dockside', 1, 10]]);
    expect(boxGroups(s)[0].goods).toEqual([{ pid: 'eggs', qty: 24 }, { pid: 'milk', qty: 24 }]); // (the same product from two deliveries is one line)
    const e = s.energy; expect(unpackFrom(s, TUE_13, 'hillside').ok).toBe(true);
    expect(e - s.energy).toBe(25);
    expect(boxGroups(s).map((g) => g.supplier)).toEqual(['dockside']);
    expect(unpackFrom(s, TUE_13, 'hillside')).toMatchObject({ ok: false, msg: 'Nothing to unpack.' }); expect(e - s.energy).toBe(25);
  });
  it('a delivery with two products is one delivery', () => {
    const s = boxes(['hillside']); s.lots.push({ ...s.lots[0], pid: 'milk' });
    expect(boxGroups(s)[0]).toMatchObject({ orders: [50], cost: 10 });
  });
  it('with too little energy nothing happens, not a part of it', () => {
    const s = boxes(['hillside', 'hillside', 'hillside']); s.energy = 24.9; s.energyTs = TUE_13;
    const was = copy(s); expect(unpackFrom(s, TUE_13, 'hillside').msg).toMatch(/^Too tired/); expect(s).toEqual(was);
  });
  it('the hint and the request list lead to the same action', () => {
    const s = boxes(['dockside', 'dockside']); s.questions = []; s.lots[0].pid = 'apples'; s.plan = s.plan.map((p) => (p === 'apples' ? null : p)); s.shelves = [...s.plan];
    expect(nextHint(s, TUE_13)).toMatchObject({ id: 'unpack', cta: { label: 'Unpack them', act: 'unpack:dockside' } });
    expect(nextHint(s, TUE_13).text).toMatch(/^2 deliveries from Dex are sitting in boxes \(Apples, Milk\)/);
    expect(requestState(s, 'apples', TUE_13).action?.act).toBe('unpack:dockside');
  });
  it('Priya still unpacks what arrives', () => {
    const s = game(); hire(s, TUE_13, 'priya'); placeOrder(s, TUE_13, [{ pid: 'bread', qty: 20 }]); placeOrder(s, TUE_13, [{ pid: 'milk', qty: 20 }]);
    advance(s, at(6, 9), 'away'); expect(boxGroups(s)).toEqual([]); expect(s.staff![0].done.unpacked).toBe(2);
  });
});

describe('get it now: orders', () => {
  const one = (sup: SupplierId, qty = 40) => [{ pid: 'eggs', qty }];
  it('the fee is a part of the list price, at least the smallest one, and no discount counts for it', () => {
    expect([NOW_PCT, NOW_MIN, SHELVES_NOW]).toEqual([30, 15, 25]);
    for (const sup of SUPS) { const q = orderQuote(one(sup), sup); expect(nowFee(sup, one(sup))).toBeCloseTo(Math.max(15, q.gross * 0.3), 1); expect(nowFee(sup, one(sup, 1))).toBe(15); }
    expect(nowFee('hillside', [])).toBe(0);
    const big = [{ pid: 'coffee', qty: 170 }], q = orderQuote(big); // the volume discount is for the goods
    expect(q.pct).toBe(7); expect(nowFee('hillside', big)).toBe(cents(q.gross * 0.3));
    const s = game(); const r = placeOrder(s, TUE_13, big, { atOnce: true });
    expect(r.fee).toBe(cents(q.gross * 0.3)); expect(s.cash).toBe(cents(5000 - q.total - r.fee!));
  });
  it('a bargained discount counts for the goods and is used up, the fee stays', () => {
    const s = game(); s.ties = undefined; const l = [{ pid: 'coffee', qty: 100 }], g = orderQuote(l, 'dockside').gross;
    bargain(s, TUE_13, 'dockside', 4, l); if (dealToday(s, 'dockside')!.open) settle(s, 'dockside', true);
    const pct = dealToday(s, 'dockside')!.pct; expect(pct).toBeGreaterThan(0);
    const r = placeOrder(s, TUE_13, l, { supplier: 'dockside', atOnce: true }); const o = s.orders.at(-1)!;
    expect(r.total).toBe(cents(g * (1 - pct / 100))); if (!o.short) expect(r.fee).toBe(cents(g * 0.3));
    expect(dealToday(s, 'dockside')).toBeNull(); expect(s.ties!.dockside!.deal!.used).toBe(true);
  });
  for (const sup of SUPS) for (const h of [0, 6, 7, 10, 20, 21, 23]) it(`${sup}, ${h}:10: here at once, unpacked, for sale, and never fresher than that morning's delivery`, () => {
    const now = at(5, h, 10), s = game(7, 5000, now); s.lots = []; advance(s, now, 'present');
    const l = [{ pid: 'eggs', qty: 40 }, { pid: 'cheese', qty: 10 }], e = s.energy, r = placeOrder(s, now, l, { supplier: sup, atOnce: true });
    expect(r.ok).toBe(true); expect(s.energy).toBe(e); expect(s.orders.every((o) => o.arrived && o.arriveTs === now)).toBe(true); expect(boxGroups(s)).toEqual([]);
    const miss = s.orders.flatMap((o) => o.short?.lines ?? []).reduce((a, x) => a + x.qty, 0);
    expect(okStock(s, 'eggs') + okStock(s, 'cheese')).toBe(50 - miss); if (sup !== 'dockside') expect(miss).toBe(0);
    for (const x of s.lots) { expect(x.supplier ?? 'hillside').toBe(sup); expect(x.exp).toBe(at(h >= 21 ? 6 : 5, 7) + PRODUCT_BY_ID[x.pid].lasts! * DAY_MS); }
  });
  it('sells from this very hour', () => {
    const s = game(); s.lots = s.lots.filter((l) => l.pid !== 'bread'); advance(s, TUE_13, 'present'); placeOrder(s, TUE_13, [{ pid: 'bread', qty: 60 }], { atOnce: true });
    advance(s, at(5, 15), 'away'); expect(okStock(s, 'bread')).toBeLessThan(60);
  });
  it('needs the cash for goods and fee, to the cent; otherwise nothing happens', () => {
    const l = one('hillside'), cost = cents(orderQuote(l).total + nowFee('hillside', l)), s = game(5, cents(cost - 0.01)), was = copy(s);
    expect(placeOrder(s, TUE_13, l, { atOnce: true })).toMatchObject({ ok: false, msg: `Not enough cash: with the fee it costs $${cost.toFixed(2)}.` }); expect(s).toEqual(was);
    s.cash = cost; expect(placeOrder(s, TUE_13, l, { atOnce: true }).ok).toBe(true); expect(s.cash).toBe(0);
  });
  it('a supplier still sells only its own goods, and an empty order is nothing', () => {
    const s = game(), was = copy(s); expect(sells('greenway', 'rice')).toBe(false);
    expect(placeOrder(s, TUE_13, [{ pid: 'rice', qty: 10 }], { supplier: 'greenway', atOnce: true }).ok).toBe(false); expect(placeOrder(s, TUE_13, [], { atOnce: true }).ok).toBe(false); expect(s).toEqual(was);
  });
  it('an order on the way: only the fee, once, and then it is here', () => {
    const s = game(); placeOrder(s, TUE_13, [{ pid: 'eggs', qty: 40 }]); const o = s.orders[0], cash = s.cash, had = okStock(s, 'eggs');
    expect(orderNowFee(o)).toBe(nowFee('hillside', o.lines)); s.cash = cents(orderNowFee(o) - 0.01);
    expect(getOrderNow(s, TUE_13, o.id).ok).toBe(false); expect(o.arrived).toBe(false); s.cash = cash;
    expect(getOrderNow(s, TUE_13, o.id)).toMatchObject({ ok: true, fee: orderNowFee(o) }); expect(s.cash).toBe(cents(cash - orderNowFee(o))); expect(okStock(s, 'eggs')).toBe(had + 40);
    const was = copy(s); expect(getOrderNow(s, TUE_13, o.id).ok).toBe(false); expect(s).toEqual(was); // (a second tap)
    advance(s, at(6, 9), 'present'); expect(s.lots.filter((l) => l.orderId === o.id).every((l) => !l.boxed)).toBe(true); expect(s.lots.filter((l) => l.orderId === o.id)).toHaveLength(1);
  });
  it('a delivery on the way comes short exactly as it would have: same goods, same refund; the fee is only for what came', () => {
    let shorts = 0;
    for (let k = 0; k < 60; k++) {
      const s = game(k); placeOrder(s, TUE_13, [{ pid: 'coffee', qty: 60 }], { supplier: 'dockside' }); const o = s.orders[0], wait = copy(s);
      advance(wait, o.arriveTs + HOUR_MS, 'present'); const c = s.cash, r = getOrderNow(s, TUE_13, o.id);
      expect(o.short).toEqual(wait.orders[0].short);
      const came = 60 - (o.short?.lines[0].qty ?? 0); expect(r.fee).toBe(nowFee('dockside', [{ pid: 'coffee', qty: came }])); expect(s.cash).toBe(cents(c + (o.short?.refund ?? 0) - r.fee!));
      if (o.short) { shorts++; expect(r.fee!).toBeLessThan(nowFee('dockside', o.lines)); expect(r.msg).toMatch(/it came short: \d+ Coffee missing, \$[\d.]+ paid back/); }
    }
    expect(shorts).toBeGreaterThan(5); expect(shorts).toBeLessThan(28);
  });
  it('repeat orders are never rushed by themselves; one run that is on the way can be', () => {
    const s = game(); setStanding(s, TUE_13, 'milk', { qty: 20, days: [0, 1, 2, 3, 4, 5, 6], paused: false });
    advance(s, at(8, 6, 30), 'away'); expect(s.life.fees ?? 0).toBe(0); expect(s.orders.filter((o) => o.standing).length).toBeGreaterThanOrEqual(2);
    advance(s, at(9, 7, 5), 'present'); // the 06:00 run is on the way until this hour is over
    const o = s.orders.find((x) => x.standing && !x.arrived); if (o && o.arriveTs > at(9, 7, 5)) expect(getOrderNow(s, at(9, 7, 5), o.id).ok).toBe(true);
    const t = game(); setStanding(t, TUE_13, 'rice', { qty: 20, days: [0, 1, 2, 3, 4, 5, 6], paused: false }); advance(t, at(6, 9), 'present');
    const run = t.orders.find((x) => x.standing && !x.arrived)!; expect(getOrderNow(t, at(6, 9), run.id).ok).toBe(true); expect(t.life.fees).toBe(orderNowFee(run));
    advance(t, at(7, 6, 30), 'present'); expect(t.orders.filter((x) => x.standing).length).toBeGreaterThanOrEqual(1); expect(t.life.fees).toBe(orderNowFee(run));
  });
});

describe('change the shelves now', () => {
  const waiting = (now = TUE_13) => { const s = game(5, 5000, now); advance(s, now, 'present'); setPlanSlot(s, 0, null); setPlanSlot(s, 1, PRODUCTS.find((p) => !s.plan.includes(p.id) && !s.shelves.includes(p.id))!.id); buySpot(s); setPlanSlot(s, s.plan.length - 1, PRODUCTS.find((p) => !s.plan.includes(p.id) && !s.shelves.includes(p.id))!.id); return s; };
  it('applies every waiting change at once, a new spot included, for the flat fee', () => {
    const s = waiting(), c = s.cash, plan = [...s.plan];
    expect(shelfChanges(s, TUE_13)).toMatchObject({ sells: true, soon: false }); expect(shelfChanges(s, TUE_13).list.map((x) => [x.slot, x.isNew])).toEqual([[0, false], [1, false], [plan.length - 1, true]]);
    expect(changeShelvesNow(s, TUE_13).ok).toBe(true); expect(s.shelves).toEqual(plan); expect(s.plan).toEqual(plan); expect(s.cash).toBe(c - 25); expect(s.life.fees).toBe(25);
    const was = copy(s); expect(changeShelvesNow(s, TUE_13).ok).toBe(false); expect(s).toEqual(was); // nothing is waiting any more
  });
  it('waiting stays free', () => { const s = waiting(); advance(s, at(6, 8), 'present'); expect(s.shelves).toEqual(s.plan); expect(s.life.fees ?? 0).toBe(0); });
  it('is refused while closed, in the hour in which the changes start anyway, when nothing new goes on sale, and without the cash', () => {
    for (const now of [at(5, 5), at(5, 21, 5), at(5, 23)]) { const s = waiting(now), was = copy(s); expect(changeShelvesNow(s, now).msg).toMatch(/closed.*free/); expect(s).toEqual(was); }
    { const s = waiting(at(5, 6, 30)); advance(s, at(5, 7, 10), 'present'); expect(shelfChanges(s, at(5, 7, 10)).soon).toBe(true); expect(changeShelvesNow(s, at(5, 7, 10)).ok).toBe(false); }
    { const s = game(); [s.plan[0], s.plan[1]] = [s.plan[1], s.plan[0]]; expect(shelfChanges(s, TUE_13)).toMatchObject({ sells: false }); expect(changeShelvesNow(s, TUE_13).ok).toBe(false); }
    { const s = game(); setPlanSlot(s, 0, null); buySpot(s); setPlanSlot(s, s.plan.length - 1, null); expect(shelfChanges(s, TUE_13).sells).toBe(false); }
    { const s = waiting(); s.cash = 24.99; const was = copy(s); expect(changeShelvesNow(s, TUE_13).msg).toBe('Changing the shelves now costs $25. You have $24.99.'); expect(s).toEqual(was); }
  });
});

describe('the fees in the books', () => {
  it('are a cost of the day, named in the next report once, and kept in the save', () => {
    let s = game(); const before = dayTotals(s).profit, r = placeOrder(s, TUE_13, [{ pid: 'eggs', qty: 40 }], { atOnce: true });
    expect(dayTotals(s).profit).toBe(cents(before - r.fee!)); setPlanSlot(s, 0, PRODUCTS.find((p) => !s.plan.includes(p.id) && !s.shelves.includes(p.id))!.id); changeShelvesNow(s, TUE_13);
    s = migrateSave(copy(s))!; const fees = cents(r.fee! + 25); expect(s.fees).toBe(fees);
    advance(s, at(6, 9), 'away'); expect(s.report!.fees).toBe(fees); expect(s.fees).toBe(0); expect(s.days.at(-1)!.fees).toBe(fees); expect(s.life.fees).toBe(fees);
    s.report = null; advance(s, at(7, 9), 'away'); expect(s.report!.fees ?? 0).toBe(0);
  });
});

describe('no loop makes money, and rushing is a rescue', () => {
  const worthOf = (s: GameState) => s.cash + stockValue(s) + s.orders.filter((o) => !o.arrived).reduce((a, o) => a + o.total, 0);
  it('every rushed order makes you poorer by its fee, whatever the supplier, the size, the discount and the missing goods', () => {
    for (let k = 0; k < 400; k++) {
      const sup = SUPS[k % 3], s = game(k, 9000), ids = PRODUCTS.filter((p) => sells(sup, p.id)), l = [0, 1].map((i) => ({ pid: ids[(k * 7 + i * 5) % ids.length].id, qty: 1 + ((k * 13 + i * 31) % 90) })).filter((x, i, a) => a.findIndex((y) => y.pid === x.pid) === i);
      if (k % 2) { bargain(s, TUE_13, sup, [4, 8, 12][k % 3], l); if (dealToday(s, sup)?.open) settle(s, sup, true); }
      const w = worthOf(s), way = k % 5 === 0; let fee = 0;
      if (way) { placeOrder(s, TUE_13, l, { supplier: sup }); for (const o of s.orders) fee += getOrderNow(s, TUE_13, o.id).fee!; } else fee = placeOrder(s, TUE_13, l, { supplier: sup, atOnce: true }).fee!;
      expect(fee).toBeGreaterThanOrEqual(15); expect(worthOf(s)).toBeCloseTo(w - fee, 0); // (unit prices are rounded to the cent)
    }
  });
  it('a sold-out best seller on a good day: getting the rest of the day\'s goods at once usually pays', () => {
    const share: number[] = [];
    for (const pid of ['bread', 'milk', 'eggs', 'coffee', 'chicken', 'cheese']) for (const h of [9, 12, 15]) for (const seed of [1, 2, 3, 4]) {
      const now = at(8, h, 5), s = game(seed, 5000, at(8, 6)); s.rep = 70; if (!s.shelves.includes(pid)) { s.shelves[0] = pid; s.plan[0] = pid; }
      for (const x of s.shelves) if (x && x !== pid) s.lots.push({ pid: x, qty: 200, arrive: at(8, 6), exp: at(20), boxed: false, unitCost: PRODUCT_BY_ID[x].cost, orderId: 1 });
      s.lots = s.lots.filter((x) => x.pid !== pid); advance(s, now, 'present');
      const a = copy(s), b = copy(s), rest = { 9: 0.9, 12: 0.7, 15: 0.5 }[h as 9]; placeOrder(b, now, [{ pid, qty: Math.ceil(PRODUCT_BY_ID[pid].goodDay * rest) }], { atOnce: true });
      for (const x of [a, b]) advance(x, at(9, 1), 'away'); share.push(worthOf(b) - worthOf(a));
    }
    const pays = share.filter((x) => x > 0).length / share.length; console.log(`rescue pays in ${Math.round(pays * 100)}% of ${share.length} cases, on average $${mean(share).toFixed(0)}`);
    expect(pays).toBeGreaterThan(0.7); expect(mean(share)).toBeGreaterThan(5);
  });
  it('always rushing earns at least 10% less than planning ahead; a rescue now and then does no harm (40 days)', { timeout: 300_000 }, () => {
    const mix = (p: string): SupplierId => (PRODUCT_BY_ID[p].fresh ? 'greenway' : 'dockside'), dex = (): SupplierId => 'dockside', usual = (_: GameState, p: string, sup: SupplierId) => PRODUCT_BY_ID[p].usual * (sup === 'greenway' ? 1.12 : 1);
    const ask = { dockside: 12, greenway: 8 } as const, seeds = [1, 2, 3, 4];
    const worth = (x: Partial<Style>) => mean(seeds.map((k) => { const r = play(k, { ...SENSIBLE, pricing: usual, ...x }); expect(r.bankruptDay).toBeNull(); return r.rows[39].worth + r.rows[39].onTheWay; }));
    for (const [name, visits, hand] of [['four visits', [8, 13, 18, 21], true], ['two visits', [12, 21], true], ['one visit at 20:00', [20], false]] as const) {
      const v = { visits: [...visits] }, plan = worth({ ...v, hand, from: mix, ask }), rescue = worth({ ...v, hand, from: mix, ask, atOnce: 'rescue' });
      const rush = Math.max(...(['always', 'daily'] as const).flatMap((atOnce) => [worth({ ...v, atOnce, from: dex, ask }), worth({ ...v, atOnce, from: mix, ask })]));
      console.log(`${name}: planning $${Math.round(plan)}, the best that always rushes $${Math.round(rush)} (${Math.round((rush / plan - 1) * 100)}%), planning with rescues $${Math.round(rescue)} (${((rescue / plan - 1) * 100).toFixed(1)}%)`);
      expect(rush / plan, name).toBeLessThan(0.9); expect(rescue / plan, name).toBeGreaterThan(0.98);
    }
  });
});
