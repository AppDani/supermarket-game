// The money side of the first employees, played out by scripted players for 40 days with 8 seeds (tests/players.ts).
import { describe, expect, it } from 'vitest';
import { CASUAL, SENSIBLE, WEAK, mean, play, type Run, type Style } from './players';
import type { StaffId } from '../src/sim/types';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const ALL: StaffId[] = ['tomas', 'priya', 'gus'];
const from = (day: number, ids: StaffId[]): Style['hire'] => (_s, _now, d) => (d >= day ? ids : []);
/**
 * What the same players earn on commit 57a1f64: the mean of a run in UTC ($25,756 and $21,917) and one in Israel time ($26,049 and $21,657).
 * Before Dex, Noor and Crane's Market (ca7ad0e) it was $24,997 and $20,764. It moved because unpacking together saves energy for other work.
 */
const BEFORE = { 'four visits a day': 25903, 'two visits a day': 21787 };
const runs = (st: Style) => SEEDS.map((k) => play(k, st));
const worth = (r: Run[], day = 40) => mean(r.map((x) => x.rows[day - 1].worth));
const line = (name: string, r: Run[], base?: Run[]) => {
  const w = worth(r), ahead = base ? r[0].rows.findIndex((_, i) => i >= 5 && Array.from({ length: 40 - i }, (_, j) => worth(r, i + j + 1) > worth(base, i + j + 1)).every(Boolean)) + 1 : 0;
  return `${name.padEnd(28)} worth on day 40: $${Math.round(w)}${base ? ` (${w >= worth(base) ? '+' : '-'}$${Math.abs(Math.round(w - worth(base)))}${ahead ? `, ahead for good from day ${ahead}` : ''})` : ''}  first overdraft: ${r.map((x) => x.firstOverdraft ?? '-').join(' ')}`;
};

describe('do the wages earn themselves back?', () => {
  it('a healthy shop: the first wage is affordable around day 5, every hire pays back, and hiring nobody still works but grows slower', { timeout: 120_000 }, () => {
    const log: string[] = [];
    for (const [name, st] of [['four visits a day', SENSIBLE], ['two visits a day', CASUAL]] as const) {
      const none = runs(st); log.push(line(`${name}, nobody`, none));
      expect(Math.abs(worth(none) / BEFORE[name] - 1), 'only Marta, no bargaining: about what it was on 57a1f64').toBeLessThan(0.05);
      for (const r of none) { expect(r.firstOverdraft).toBeNull(); expect(r.bankruptDay).toBeNull(); expect(r.affordable).toBeGreaterThanOrEqual(4); expect(r.affordable).toBeLessThanOrEqual(7); }
      log.push(`  first wage affordable on day ${none.map((r) => r.affordable).join(' ')}`);
      const gain: Record<string, number> = {};
      for (const ids of [['tomas'], ['priya'], ['gus'], ALL] as StaffId[][]) {
        const r = runs({ ...st, hire: from(5, ids) }); log.push(line(`${name}, ${ids.join('+')}`, r, none));
        expect(r.every((x) => x.firstOverdraft === null)).toBe(true);
        gain[ids.join('+')] = worth(r) - worth(none);
        expect(gain[ids.join('+')], ids.join('+')).toBeGreaterThan(0);
      }
      expect(gain['tomas+priya+gus']).toBeGreaterThan(Math.max(gain.tomas, gain.priya, gain.gus));
    }
    console.log(log.join('\n'));
  });
  it('a weak shop: survives alone, but three wages in the first week lead to overdraft', { timeout: 120_000 }, () => {
    const none = runs(WEAK), all = runs({ ...WEAK, hire: from(3, ALL) }), late = runs({ ...WEAK, hire: from(5, ALL) });
    console.log([line('weak shop, nobody', none), line('weak shop, all on day 3', all, none), line('weak shop, all on day 5', late, none)].join('\n'));
    for (const r of none) { expect(r.firstOverdraft).toBeNull(); expect(r.bankruptDay).toBeNull(); }
    for (const r of [...all, ...late]) { expect(r.firstOverdraft).not.toBeNull(); expect(r.firstOverdraft!).toBeLessThanOrEqual(30); }
  });
});
