// The money side of the suppliers and the rival, played out by scripted players for 40 days with 6 seeds (tests/players.ts).
// Worth = cash + stock + goods on the way (paid) + shelf spots bought.
import { describe, expect, it } from 'vitest';
import { PRODUCT_BY_ID } from '../src/sim/data';
import { demand } from '../src/sim/engine';
import { cranePrice } from '../src/sim/rival';
import { listPrice } from '../src/sim/suppliers';
import type { GameState, SupplierId } from '../src/sim/types';
import { CASUAL, SENSIBLE, mean, play, type Style } from './players';

const SEEDS = [1, 2, 3, 4, 5, 6];
const FARM = ['bread', 'milk', 'eggs', 'bananas', 'apples', 'lactosefree', 'tomatoes', 'cheese', 'oj', 'chicken']; // all Noor sells
const fresh = (pid: string) => PRODUCT_BY_ID[pid].fresh, usual = (pid: string) => PRODUCT_BY_ID[pid].usual;
const marta = (): SupplierId => 'hillside', dex = (): SupplierId => 'dockside';
const noorAndDex = (pid: string): SupplierId => (fresh(pid) ? 'greenway' : 'dockside'), martaAndDex = (pid: string): SupplierId => (fresh(pid) ? 'hillside' : 'dockside');
/** The usual price, 12% more for Noor's food. */
const steady = (_s: GameState, pid: string, sup: SupplierId) => usual(pid) * (sup === 'greenway' ? 1.12 : 1);
/** Looks at both prices, product by product, and picks what earns the most: goes along with Crane here, stays or goes higher there. */
const choosing = (s: GameState, pid: string, sup: SupplierId) => {
  const u = steady(s, pid, sup), earns = (p: number) => (p - listPrice(sup, pid)) * demand(s, pid, sup, p).want;
  return [cranePrice(s, pid), u * 0.9, u * 0.95, u, u * 1.05].reduce((a, b) => (earns(b) > earns(a) ? b : a));
};

const log: string[] = [];
function table(title: string, st: Style) {
  const seen: Record<string, number> = {};
  const go = (name: string, x: Partial<Style>, against?: string, risky = false) => {
    const runs = SEEDS.map((k) => play(k, { ...st, from: marta, pricing: steady, ...x }));
    for (const r of runs) { expect(r.bankruptDay, name).toBeNull(); if (!risky) expect(r.firstOverdraft, name).toBeNull(); }
    seen[name] = mean(runs.map((r) => r.rows[39].worth + r.rows[39].onTheWay));
    log.push(`${title.padEnd(32)} ${name.padEnd(40)} $${Math.round(seen[name])}${against ? `  ${pct(seen[name], seen[against])} against ${against}` : ''}`);
    return seen[name];
  };
  return go;
}
const pct = (a: number, b: number) => `${a >= b ? '+' : ''}${((a / b - 1) * 100).toFixed(1)}%`;

describe('suppliers and Crane over 40 days', () => {
  for (const [name, st] of [['four visits', SENSIBLE], ['two visits', CASUAL]] as const) {
    it(`${name}: every supplier is a real choice, none is best for everything, and a sensible mix with bargaining wins by 5 to 15%`, { timeout: 180_000 }, () => {
      const hand = table(`${name}, ordering by hand`, { ...st, hand: true });
      const base = hand('only Marta, never bargains', {});
      const onlyDex = hand('only Dex, never bargains', { from: dex }, 'only Marta, never bargains');
      const dexAsks = hand('only Dex, bargains', { from: dex, ask: { dockside: 12 } }, 'only Marta, never bargains');
      const farm = { sells: FARM, grow: false };
      const farmMarta = hand('ten farm products from Marta', farm), farmNoor = hand('the same ten from Noor', { ...farm, from: () => 'greenway' }, 'ten farm products from Marta');
      const farmAsks = hand('the same ten from Noor, bargains', { ...farm, from: () => 'greenway', ask: { greenway: 8 } }, 'ten farm products from Marta');
      const split = hand('Marta fresh, Dex the rest', { from: martaAndDex }, 'only Marta, never bargains');
      const askMarta = hand('only Marta, bargains', { ask: { hillside: 8 } }, 'only Marta, never bargains');
      const mix = hand('Noor fresh, Dex the rest, bargains', { from: noorAndDex, ask: { greenway: 8, dockside: 12 } }, 'only Marta, never bargains');
      const best = hand('the same, and chooses its prices', { from: noorAndDex, ask: { greenway: 8, dockside: 12 }, pricing: choosing }, 'only Marta, never bargains');
      const rude = hand('the same mix, always asks Noor for 12%', { from: noorAndDex, ask: { greenway: 12, dockside: 12 } }, 'only Marta, never bargains');
      for (const x of [onlyDex, dexAsks]) { expect(x / base).toBeGreaterThan(0.85); expect(x).toBeLessThan(mix); }
      expect(split).toBeGreaterThan(onlyDex); // fresh food is better bought from Marta than from Dex
      expect(farmNoor / farmMarta).toBeGreaterThan(0.92); expect(farmAsks).toBeGreaterThan(farmMarta);
      expect(askMarta / base).toBeGreaterThan(1.005); expect(askMarta / base).toBeLessThan(1.05);
      expect(mix / base).toBeGreaterThan(1.05); expect(best / base).toBeLessThan(1.15); expect(best).toBeGreaterThan(mix);
      expect(rude).toBeLessThan(mix * 0.96);
    });
    it(`${name}: by repeat order alone (no discounts) no supplier is best for everything either`, { timeout: 180_000 }, () => {
      const go = table(`${name}, repeat orders`, st), base = go('only Marta', {});
      const allDex = go('only Dex', { from: dex }, 'only Marta'), both = go('Noor fresh, Dex the rest', { from: noorAndDex }, 'only Marta'), noor = go('Noor fresh, Marta the rest', { from: (p) => (fresh(p) ? 'greenway' : 'hillside') }, 'only Marta');
      expect(both).toBeGreaterThan(allDex); expect(noor / base).toBeGreaterThan(0.98); expect(both / base).toBeLessThan(1.1);
    });
    it(`${name}: matching or undercutting Crane on everything earns less than choosing where to compete`, { timeout: 180_000 }, () => {
      for (const [how, x] of [['by hand', { hand: true }], ['repeat orders', {}]] as const) {
        const go = table(`${name}, ${how}`, { ...st, ...x });
        const stay = go('usual prices', {}), choose = go('chooses product by product', { pricing: choosing }, 'usual prices');
        const match = go('matches Crane on everything', { pricing: (s, p) => cranePrice(s, p) }, 'usual prices');
        const under = go('5% under Crane on everything', { pricing: (s, p) => cranePrice(s, p) * 0.95 }, 'usual prices', how === 'repeat orders'); // (can dip below $0 for some hours on the day of the bills)
        const war = go('15% under Crane on everything', { pricing: (s, p) => cranePrice(s, p) * 0.85 }, 'usual prices', true); // (this one can end in the red)
        expect(choose).toBeGreaterThan(stay);
        for (const v of [match, under, war]) expect(choose / v).toBeGreaterThan(1.015);
        expect(war).toBeLessThan(stay * 0.97);
      }
    });
  }
  it('prints the table', () => { console.log(log.join('\n')); });
});
