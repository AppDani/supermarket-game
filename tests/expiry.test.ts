import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, PRODUCT_BY_ID } from '../src/sim/data';
import { advance, migrateSave, newGame, okStock, placeOrder, unpackOrder } from '../src/sim/engine';
import { batchesOf, expiringSoon, expiryBadge, expiryWhen, lastsUntil, lifeLabel, lastSellingDay } from '../src/sim/expiry';
import { nextHint } from '../src/sim/hints';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const MON_7 = at(2027, 1, 4, 7);
const lot = (pid: string, qty: number, exp: number | null, over: object = {}) => ({ pid, qty, arrive: MON_7, exp, boxed: false, unitCost: 1, orderId: 0, ...over }) as any;

describe('shelf life wording', () => {
  it('says how long each product lasts, in words', () => {
    expect(lifeLabel('bread')).toBe('Lasts 2 days');
    expect(lifeLabel('chicken')).toBe('Lasts 3 days');
    expect(lifeLabel('water')).toBe('Long life');
    const one = PRODUCT_BY_ID.bread; const was = one.lasts; one.lasts = 1;
    expect(lifeLabel('bread')).toBe('Lasts 1 day'); one.lasts = was;
  });
  it('a batch arriving 07:00 that lasts 2 days can be sold Mon and Tue, and goes Wed 07:00', () => {
    const exp = MON_7 + 2 * DAY_MS;
    expect(new Date(lastSellingDay(exp)).getDay()).toBe(2); // Tue
    expect(expiryWhen(MON_7, exp)).toEqual({ days: 1, text: 'tomorrow' });
    expect(expiryWhen(at(2027, 1, 5, 10), exp)).toEqual({ days: 0, text: 'today' });
    expect(expiryWhen(at(2027, 1, 5, 23), exp).text).toBe('today');
    expect(expiryWhen(at(2027, 1, 4, 3), MON_7 + 6 * DAY_MS).text).toBe('Sat');
  });
  it('"Will last until" for a delivery', () => {
    const arrive = at(2027, 1, 5, 7); // Tue
    expect(lastsUntil('bread', arrive)).toBe('Will last until Wed'); // sells Tue and Wed
    expect(lastsUntil('milk', arrive)).toBe('Will last until Mon'); // 7 days: Tue..Mon
    expect(lastsUntil('water', arrive)).toBeNull();
  });
});

describe('batches: oldest sold first, expiry on the right day', () => {
  it('sells the batch that expires first, whatever order they arrived in', () => {
    const s = newGame(1, MON_7);
    s.lots = [lot('bread', 30, MON_7 + 5 * DAY_MS), lot('bread', 30, MON_7 + 2 * DAY_MS), lot('bread', 30, MON_7 + 3 * DAY_MS)];
    advance(s, at(2027, 1, 4, 12), 'present');
    const left = (exp: number) => s.lots.find((l) => l.exp === exp)?.qty ?? 0;
    const sold = 90 - okStock(s, 'bread');
    expect(sold).toBeGreaterThan(0);
    expect(left(MON_7 + 2 * DAY_MS)).toBeLessThanOrEqual(30 - Math.min(30, sold));
    if (sold <= 30) { expect(left(MON_7 + 3 * DAY_MS)).toBe(30); expect(left(MON_7 + 5 * DAY_MS)).toBe(30); }
  });
  it('expires at 07:00 on day N: still there Tue 23:00, gone Wed 07:00', () => {
    const s = newGame(2, MON_7);
    s.shelves = s.shelves.map(() => null); s.plan = [...s.shelves]; // nothing sells, so only expiry acts
    s.lots = [lot('bread', 10, MON_7 + 2 * DAY_MS, { unitCost: 1.4 })];
    advance(s, at(2027, 1, 5, 23), 'away');
    expect(okStock(s, 'bread')).toBe(10);
    advance(s, at(2027, 1, 6, 8), 'away');
    expect(okStock(s, 'bread')).toBe(0);
  });
  it('groups batches by their last selling day and sorts soonest first, long life last', () => {
    const s = newGame(3, MON_7);
    s.lots = [lot('milk', 5, null), lot('milk', 8, MON_7 + 4 * DAY_MS), lot('milk', 12, MON_7 + 2 * DAY_MS), lot('milk', 4, MON_7 + 2 * DAY_MS + HOUR_MS * 0)];
    const b = batchesOf(s, 'milk', MON_7);
    expect(b.map((x) => x.qty)).toEqual([16, 8, 5]);
    expect(b[0].when!.text).toBe('tomorrow');
    expect(b[2].when).toBeUndefined();
  });
});

describe('expiry badges and the hint', () => {
  const s0 = () => { const s = newGame(4, MON_7); s.opened = true; s.dirt = 0; s.garbage = 0; s.energy = 0; s.questions = []; s.lots = s.shelves.filter((p): p is string => !!p).map((p) => lot(p, 500, null)); return s; };
  it('flags stock that expires today or tomorrow, with the count', () => {
    const s = s0();
    s.lots.push(lot('bread', 12, MON_7 + 2 * DAY_MS)); // tomorrow (Tue is its last day)
    expect(expiryBadge(s, 'bread', MON_7)).toEqual({ qty: 12, days: 1, text: '12 expire tomorrow' });
    s.lots.push(lot('bread', 3, MON_7 + 1 * DAY_MS)); // Mon is its last day
    expect(expiryBadge(s, 'bread', MON_7)).toEqual({ qty: 3, days: 0, text: '3 expire today' });
    expect(expiryBadge(s, 'milk', MON_7)).toBeNull();
  });
  it('lists products with the most urgent first', () => {
    const s = s0();
    s.lots.push(lot('bread', 12, MON_7 + 2 * DAY_MS), lot('eggs', 4, MON_7 + 1 * DAY_MS), lot('milk', 30, MON_7 + 2 * DAY_MS));
    expect(expiringSoon(s, MON_7).map((e) => e.pid)).toEqual(['eggs', 'milk', 'bread']);
  });
  it('tells the player to lower the price when a lot of stock is about to expire', () => {
    const s = s0();
    s.lots.push(lot('bread', 12, MON_7 + 2 * DAY_MS));
    const h = nextHint(s, MON_7);
    expect(h.id).toBe('expiring');
    expect(h.text).toBe('Lower the price on bread: 12 expire tomorrow.');
    expect(h.cta!.act).toBe('fixprice:bread');
  });
  it('stays quiet about small amounts', () => {
    const s = s0();
    s.lots.push(lot('bread', 2, MON_7 + 2 * DAY_MS));
    expect(nextHint(s, MON_7).id).not.toBe('expiring');
  });
});

describe('thrown-away cost in the report', () => {
  it('lists product, amount and the money lost', () => {
    const s = newGame(5, MON_7);
    s.shelves = s.shelves.map(() => null); s.plan = [...s.shelves];
    s.lots = [lot('bread', 10, MON_7 + 1 * DAY_MS, { unitCost: 1.4 }), lot('milk', 20, MON_7 + 2 * DAY_MS, { unitCost: 1.3 })];
    advance(s, at(2027, 1, 7, 7), 'away');
    const e = s.report!.expired;
    expect(e).toEqual([{ pid: 'bread', qty: 10, cost: 14 }, { pid: 'milk', qty: 20, cost: 26 }]);
    expect(s.life.waste).toBeCloseTo(40);
    expect(s.today.waste + s.days.reduce((a, d) => a + d.waste, 0)).toBeCloseTo(40);
  });
  it('delivery arriving boxed also expires if never unpacked', () => {
    const s = newGame(6, at(2027, 1, 4, 14)); s.cash = 5000;
    placeOrder(s, at(2027, 1, 4, 14), [{ pid: 'chicken', qty: 10 }]);
    advance(s, at(2027, 1, 12, 7), 'away');
    expect(s.report!.expired.some((x) => x.pid === 'chicken' && x.qty === 10)).toBe(true);
    expect(unpackOrder).toBeDefined();
  });
});

describe('old saves keep their batches', () => {
  it('a save made before this change still has its expiry times and sells oldest first', () => {
    const old = JSON.parse(JSON.stringify(newGame(7, MON_7)));
    old.lots = [lot('bread', 10, MON_7 + 3 * DAY_MS), lot('bread', 10, MON_7 + 1 * DAY_MS)];
    const s = migrateSave(old)!;
    expect(s.lots.map((l) => l.exp)).toEqual([MON_7 + 3 * DAY_MS, MON_7 + DAY_MS]);
    expect(batchesOf(s, 'bread', MON_7).map((b) => b.qty)).toEqual([10, 10]);
    expect(batchesOf(s, 'bread', MON_7)[0].exp).toBe(MON_7 + DAY_MS);
  });
});
