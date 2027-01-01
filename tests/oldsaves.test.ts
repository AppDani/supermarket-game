// Saves made by the real live versions (ca7ad0e and dd3f819, played in the browser), and Priya's lower wage in them.
import { describe, expect, it } from 'vitest';
import { HOUR_MS, OPEN_HOUR, dayWage } from '../src/sim/data';
import { advance, boxGroups, getOrderNow, migrateSave, nextBills, orderNowFee, unpackFrom } from '../src/sim/engine';
import { openingAfter, atHour } from '../src/sim/clock';
import { member, newWages, owedTo, wagesPerDay } from '../src/sim/staff';
import { tonightView } from '../src/sim/repview';
import type { GameState } from '../src/sim/types';

const FILES = import.meta.glob('../e2e/fixtures/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const read = (f: string): GameState => JSON.parse(FILES[`../e2e/fixtures/${f}.json`]);

describe('saves from the live versions', () => {
  for (const f of ['save-ca7ad0e', 'save-ca7ad0e-boxes', 'save-dd3f819-boxes']) it(`${f} opens unchanged, and the new actions work in it`, () => {
    const was = read(f), s = migrateSave(read(f))!, now = s.nextHour - HOUR_MS / 2;
    for (const k of Object.keys(was) as (keyof GameState)[]) expect(s[k], String(k)).toEqual(was[k]);
    const way = s.orders.find((o) => !o.arrived); if (way && way.arriveTs > now) { s.cash = 3000; expect(getOrderNow(s, now, way.id).ok).toBe(true); expect(s.life.fees).toBeLessThanOrEqual(orderNowFee(way)); }
    const n = new Set(was.lots.filter((l) => l.boxed).map((l) => l.orderId)).size; if (f.endsWith('boxes')) expect(n).toBe(4);
    for (const g of boxGroups(s)) { s.energy = 100; s.energyTs = now; expect(unpackFrom(s, now, g.supplier).ok).toBe(true); expect(100 - s.energy).toBe(g.cost); } expect(boxGroups(s)).toEqual([]);
    expect(s.repLast).toBeUndefined(); tonightView(s, now); advance(s, now + 72 * HOUR_MS, 'away'); expect(s.repLast).toBeDefined(); expect(s.orders.every((o) => !was.orders.some((x) => x.id === o.id) || o.arrived)).toBe(true);
  });
});

describe('Priya\'s wage goes from $55 to $40 a day', () => {
  it('days worked until the new version is opened stay owed at $55, also those while the shop was away; new days cost $40', () => {
    const s = migrateSave(read('save-ca7ad0e-priya'))!, m = member(s, 'priya')!; expect(m.owed).toBe(2); expect(owedTo(m)).toBe(110);
    const mood = m.mood, calm = migrateSave(read('save-ca7ad0e-priya'))!; // (the same save with nothing ever changed)
    // (until the next opening is played: how far away it is depends on the zone the save is opened in)
    const nextDay = (x: GameState) => atHour(openingAfter(x, x.nextHour - 1), OPEN_HOUR) + HOUR_MS;
    advance(s, nextDay(s), 'away'); expect(m.owed).toBe(3); expect(owedTo(m)).toBe(165); expect(wagesPerDay(s, s.nextHour)).toBe(55);
    newWages(s); expect(owedTo(m)).toBe(165); expect(wagesPerDay(s, s.nextHour)).toBe(dayWage('priya')); expect(dayWage('priya')).toBe(40);
    advance(calm, nextDay(calm), 'away'); expect(m.mood).toBe(member(calm, 'priya')!.mood); expect(m.why).toEqual(member(calm, 'priya')!.why); expect(mood).toBe(73); // the mood does not know about it
    advance(s, nextDay(s), 'present'); expect(owedTo(m)).toBe(205); expect(s.today.wages).toBe(40);
    const bill = nextBills(s, s.nextHour - 1).wages[0]; expect(bill.amount).toBe(205 + (bill.days - 4) * 40);
  });
  it('a round trip and a second start do not change it again', () => {
    const s = migrateSave(read('save-ca7ad0e-priya'))!; newWages(s); const again = migrateSave(JSON.parse(JSON.stringify(s)))!; newWages(again); expect(again).toEqual(s); expect(owedTo(member(again, 'priya')!)).toBe(110); expect(wagesPerDay(again, again.nextHour)).toBe(40);
  });
});
