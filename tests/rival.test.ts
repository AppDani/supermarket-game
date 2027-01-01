// Vic Crane, Crane's Market: his prices, what the comparison does to the sales, and what the report says about it.
import { describe, expect, it } from 'vitest';
import { DAY_MS, PRODUCTS, PRODUCT_BY_ID } from '../src/sim/data';
import { advance, demand, migrateSave, newGame, placeOrder, setPrice, unpackFrom } from '../src/sim/engine';
import { compare, craneChanged, cranePrice, cranePull, craneRemark } from '../src/sim/rival';
import type { GameState } from '../src/sim/types';

const at = (d: number, h = 0) => new Date(2027, 0, d, h).getTime();
const game = (seed = 21): GameState => { const s = newGame(seed, at(4, 10)); s.opened = true; return s; };
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));

describe('his prices', () => {
  it('are 88 to 108% of the usual price for all products, to the nearest 5 cents', () => {
    const f: number[] = [];
    for (let k = 1; k <= 20; k++) for (const p of PRODUCTS) for (const day of [0, 7, 30]) {
      const c = cranePrice(game(k), p.id, day); f.push(c / p.usual);
      expect(Math.abs(c * 20 - Math.round(c * 20))).toBeLessThan(1e-6);
      expect(c).toBeGreaterThanOrEqual(p.usual * 0.88 - 0.026); expect(c).toBeLessThanOrEqual(p.usual * 1.08 + 0.026);
    }
    expect(f.reduce((a, b) => a + b) / f.length).toBeCloseTo(0.98, 1);
  });
  it('change for some products every few days, never for all at once', () => {
    for (let k = 1; k <= 10; k++) {
      const s = game(k); let days = 0;
      for (let d = 1; d <= 30; d++) { s.dayNo = d; const n = craneChanged(s).length; if (n) days++; expect(n).toBeLessThan(14); }
      expect(days).toBeGreaterThanOrEqual(8); expect(days).toBeLessThanOrEqual(10);
    }
  });
  it('need nothing in the save: a reload, an old save and a long jump see the same prices', () => {
    const s = game(), b = copy(s);
    advance(s, at(20, 9), 'away'); for (let t = at(4, 10); t <= at(20, 9); t += 3600_000) advance(b, t, 'present');
    const m = migrateSave(copy(s))!;
    for (const p of PRODUCTS) { expect(cranePrice(b, p.id)).toBe(cranePrice(s, p.id)); expect(cranePrice(m, p.id)).toBe(cranePrice(s, p.id)); }
    expect(JSON.stringify(s).toLowerCase()).not.toContain('craneprice');
  });
});

describe('customers compare', () => {
  it('clearly dearer sends some of the sales to him, cheaper wins a few, a small difference changes nothing', () => {
    const s = game(), c = cranePrice(s, 'milk');
    expect(cranePull(s, 'milk', c * 1.03)).toEqual({ lost: 0, won: 0 });
    expect(cranePull(s, 'milk', c * 0.97)).toEqual({ lost: 0, won: 0 });
    const a = cranePull(s, 'milk', c * 1.1).lost, b = cranePull(s, 'milk', c * 1.25).lost;
    expect(a).toBeGreaterThan(0.03); expect(b).toBeGreaterThan(a * 2); expect(cranePull(s, 'milk', c * 3).lost).toBeLessThanOrEqual(0.4);
    const w = cranePull(s, 'milk', c * 0.8).won; expect(w).toBeGreaterThan(0.02); expect(w).toBeLessThan(a);
  });
  it('a good reputation and a clean shop keep more people', () => {
    const lost = (rep: number, dirt: number) => { const s = game(); s.rep = rep; s.dirt = dirt; return cranePull(s, 'milk', cranePrice(s, 'milk') * 1.15).lost; };
    expect(lost(90, 0)).toBeLessThan(lost(40, 0)); expect(lost(40, 0)).toBeLessThan(lost(40, 60));
  });
  it('better quality counts here too: 12% above him for Noor\'s food is not dearer', () => {
    const s = game(), crane = cranePrice(s, 'eggs'), usual = PRODUCT_BY_ID.eggs.usual, p = Math.max(crane, usual) * 1.1;
    expect(demand(s, 'eggs', 'greenway', p).toCrane).toBeLessThan(demand(s, 'eggs', 'hillside', p).toCrane);
  });
  it('the report counts about how much went to him, by product, and a lower price makes it less', () => {
    const run = (price: number) => {
      const s = game(8); s.plan = s.plan.map((_, i) => (i === 0 ? 'milk' : null)); s.shelves = [...s.plan]; s.lots = [];
      placeOrder(s, at(4, 10), [{ pid: 'milk', qty: 800 }]); advance(s, at(5, 8), 'away'); unpackFrom(s, at(5, 8), 'hillside'); s.report = null;
      setPrice(s, 'milk', price); advance(s, at(5, 8) + DAY_MS, 'away'); return s.report!;
    };
    const s0 = game(8), c = cranePrice(s0, 'milk', 1);
    const dear = run(c * 1.25), same = run(c);
    expect(Object.keys(dear.crane!)).toEqual(['milk']); expect(dear.crane!.milk).toBeGreaterThan(3); expect(dear.crane!.milk).toBeLessThan(dear.sales);
    expect(same.crane).toBeUndefined(); expect(same.units).toBeGreaterThan(dear.units);
  });
});

it('the comparison in words, and a remark that stays the same all day', () => {
  const s = game(), c = cranePrice(s, 'coffee');
  setPrice(s, 'coffee', c + 1); expect(compare(s, 'coffee')).toMatchObject({ crane: c, diff: 1, stand: 'dearer' });
  setPrice(s, 'coffee', c); expect(compare(s, 'coffee').stand).toBe('same');
  setPrice(s, 'coffee', c - 1); expect(compare(s, 'coffee')).toMatchObject({ diff: -1, stand: 'cheaper' });
  expect(craneRemark(s)).toBe(craneRemark(copy(s)));
  s.shelves = s.shelves.map(() => null); expect(craneRemark(s)).toContain('Empty shelves');
});
