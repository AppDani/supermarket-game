import { describe, expect, it } from 'vitest';
import { HOUR_MS, PRODUCT_BY_ID } from '../src/sim/data';
import {
  advance, cancelStanding, EVERY_DAY, findStanding, migrateSave, newGame, nextRunAfter, nextStandingRun, setStanding,
  standingCostPerRun, unpackFrom,
} from '../src/sim/engine';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const MON_10 = at(2027, 1, 4, 10); // a Monday
const game = (cash = 3000) => { const s = newGame(21, MON_10); s.cash = cash; s.opened = true; return s; };
const runsOf = (s: ReturnType<typeof game>) => (s.standingLog ?? []).filter((r) => r.ok).map((r) => r.ts).reverse();

describe('standing orders', () => {
  it('place an order at 06:00 every day, also while away, from the next morning', () => {
    const s = game();
    setStanding(s, MON_10, 'bread', { qty: 10 });
    expect(findStanding(s, 'bread')!.from).toBe(at(2027, 1, 5, 6));
    advance(s, at(2027, 1, 9, 12), 'away'); // Tue..Sat 06:00
    expect(runsOf(s)).toEqual([5, 6, 7, 8, 9].map((d) => at(2027, 1, d, 6)));
    for (const o of s.orders.filter((x) => x.standing && !x.arrived)) expect(o.total).toBeCloseTo(14, 2); // 10 x $1.40, paid
    expect(s.report!.standing!.filter((r) => r.ok)).toHaveLength(5);
    expect(s.report!.standing!.every((r) => r.cost === 14 && r.qty === 10)).toBe(true);
  });
  it('does the same whether you wait hour by hour or come back later', () => {
    const a = game(), b = game();
    for (const s of [a, b]) { setStanding(s, MON_10, 'bread', { qty: 20 }); setStanding(s, MON_10, 'water', { qty: 50 }); }
    advance(a, at(2027, 1, 12, 9), 'away');
    for (let t = MON_10; t <= at(2027, 1, 12, 9); t += HOUR_MS) advance(b, t, 'present');
    expect(b.cash).toBeCloseTo(a.cash, 6);
    expect(b.orders.length).toBe(a.orders.length);
    expect(b.nextHour).toBe(a.nextHour);
  });
  it('only runs on the chosen weekdays', () => {
    const s = game();
    setStanding(s, MON_10, 'milk', { qty: 30, days: [1, 3] }); // Mon and Wed
    advance(s, at(2027, 1, 12, 12), 'away');
    expect(runsOf(s)).toEqual([at(2027, 1, 6, 6), at(2027, 1, 11, 6)]); // Wed 6th, Mon 11th (Tue 5th is skipped)
    expect(nextStandingRun(findStanding(s, 'milk')!, at(2027, 1, 12, 12))).toBe(at(2027, 1, 13, 6));
  });
  it('is skipped whole when cash is short: no partial order, no overdraft, a note in the report', () => {
    const s = newGame(21, at(2027, 1, 4, 22)); s.opened = true; // closed, so no sales change the cash
    setStanding(s, at(2027, 1, 4, 22), 'bread', { qty: 10 }); // x10 costs $14
    s.cash = 10;
    advance(s, at(2027, 1, 5, 7), 'away');
    expect(runsOf(s)).toHaveLength(0);
    expect(s.cash).toBeGreaterThanOrEqual(0);
    const r = s.report!.standing!;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ pid: 'bread', qty: 10, cost: 14, ok: false });
    expect(s.standingLog![0].ok).toBe(false);
    // the next day it can run again once there is money
    s.cash = 14;
    advance(s, at(2027, 1, 6, 7), 'away');
    expect(runsOf(s)).toEqual([at(2027, 1, 6, 6)]);
    expect(s.cash).toBeGreaterThanOrEqual(0);
  });
  it('pause and cancel start from the next run, and can be undone', () => {
    const s = game();
    setStanding(s, MON_10, 'bread', { qty: 10 });
    advance(s, at(2027, 1, 6, 7), 'away'); // Tue and Wed runs done
    expect(runsOf(s)).toHaveLength(2);
    // Wed 06:30 the Wed run has not been worked out yet (it happens when 07:00 passes): a change still starts Thursday
    const wed0630 = at(2027, 1, 6, 6, 30);
    const s2 = game(); setStanding(s2, MON_10, 'bread', { qty: 10 });
    advance(s2, at(2027, 1, 5, 7), 'away');
    setStanding(s2, wed0630, 'bread', { paused: true }); // paused at Wed 06:30
    advance(s2, at(2027, 1, 9, 12), 'away');
    expect(runsOf(s2)).toEqual([at(2027, 1, 5, 6), at(2027, 1, 6, 6)]); // Wed still ran; Thu..Sat paused
    expect(nextStandingRun(findStanding(s2, 'bread')!, at(2027, 1, 9, 12))).toBeNull();
    setStanding(s2, at(2027, 1, 9, 12), 'bread', { paused: false });
    advance(s2, at(2027, 1, 11, 12), 'away');
    expect(runsOf(s2).slice(2)).toEqual([at(2027, 1, 10, 6), at(2027, 1, 11, 6)]);
    cancelStanding(s2, at(2027, 1, 11, 12), 'bread');
    advance(s2, at(2027, 1, 14, 12), 'away');
    expect(runsOf(s2).slice(4)).toEqual([]); // cancelled at 12:00 on the 11th: the next run (12th) does not happen
    expect(findStanding(s2, 'bread')).toBeUndefined();
  });
  it('changing the amount starts at the next run', () => {
    const s = game();
    setStanding(s, MON_10, 'bread', { qty: 10 });
    advance(s, at(2027, 1, 5, 12), 'away');
    setStanding(s, at(2027, 1, 5, 12), 'bread', { qty: 40 });
    advance(s, at(2027, 1, 7, 12), 'away');
    const q = (s.standingLog ?? []).filter((r) => r.ok).map((r) => r.qty).reverse();
    expect(q).toEqual([10, 40, 40]);
  });
  it('uses the normal lead times: fresh next 07:00, others in 2 days, boxed until unpacked', () => {
    const s = game();
    setStanding(s, MON_10, 'bread', { qty: 10 });
    setStanding(s, MON_10, 'snacks', { qty: 30 });
    advance(s, at(2027, 1, 5, 6, 59), 'away'); // before the first run is even simulated
    advance(s, at(2027, 1, 5, 7), 'away');
    const bread = s.orders.find((o) => o.standing && o.lines[0].pid === 'bread')!;
    const snacks = s.orders.find((o) => o.standing && o.lines[0].pid === 'snacks')!;
    expect(bread.arriveTs).toBe(at(2027, 1, 5, 7));
    expect(snacks.arriveTs).toBe(at(2027, 1, 7, 7));
    advance(s, at(2027, 1, 5, 8), 'away');
    expect(s.lots.some((l) => l.boxed && l.pid === 'bread')).toBe(true); // still has to be unpacked
    expect(unpackFrom(s, at(2027, 1, 5, 8), 'hillside').ok).toBe(true);
  });
  it('costs the normal price with no bulk discount, and the report says what it spent', () => {
    const s = game(5000);
    setStanding(s, MON_10, 'coffee', { qty: 100 }); // $480, over the $400 discount line
    advance(s, at(2027, 1, 5, 7), 'away');
    expect(standingCostPerRun('coffee', 100)).toBe(480);
    expect(s.orders.find((o) => o.standing)!.total).toBe(480);
    expect(s.report!.standing![0].cost).toBe(480);
  });
  it('costs no energy', () => {
    const s = game();
    const e = s.energy;
    setStanding(s, MON_10, 'bread', { qty: 10 });
    advance(s, at(2027, 1, 7, 7), 'away');
    expect(s.energy).toBeGreaterThanOrEqual(e - 1e-9);
  });
  it('next run helpers: strictly after now, never in the past', () => {
    expect(nextRunAfter(at(2027, 1, 4, 5))).toBe(at(2027, 1, 4, 6));
    expect(nextRunAfter(at(2027, 1, 4, 6))).toBe(at(2027, 1, 5, 6));
    expect(nextRunAfter(at(2027, 1, 4, 23))).toBe(at(2027, 1, 5, 6));
    expect(EVERY_DAY).toHaveLength(7);
    expect(PRODUCT_BY_ID.bread.cost).toBe(1.4);
  });
  it('old saves have no standing orders and keep working', () => {
    const old = JSON.parse(JSON.stringify(newGame(3, MON_10)));
    delete old.standing; delete old.nextStandingId; delete old.standingLog;
    const s = migrateSave(old)!;
    expect(s.standing).toEqual([]);
    expect(s.nextStandingId).toBe(1);
    advance(s, MON_10 + 72 * HOUR_MS, 'away');
    expect(s.standingLog ?? []).toHaveLength(0);
    expect(setStanding(s, MON_10, 'bread', { qty: 5 }).ok).toBe(true);
  });
});
