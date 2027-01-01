// "Your reputation": tonight's list and the closing come from one rule, the last closing is kept, and old saves without it open as they are.
import { describe, expect, it } from 'vitest';
import { PRODUCTS, PRODUCT_BY_ID, REQUEST_ITEMS } from '../src/sim/data';
import { advance, expectedCustomers, judgeDay, migrateSave, newGame, openingCrowd, placeOrder, setPrice, tonight } from '../src/sim/engine';
import { answer } from '../src/sim/questions';
import { answerLine, closingView, EARLY, points, repEffect, tonightView } from '../src/sim/repview';
import { hire } from '../src/sim/staff';
import type { GameState } from '../src/sim/types';

const at = (d: number, h = 0, m = 0) => new Date(2027, 0, d, h, m).getTime();
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
/** A shop in some state at 20:55, when nothing more is sold before the closing. */
function played(k: number): GameState {
  const s = newGame(k, at(4, 9)); openingCrowd(s, at(4, 9)); s.cash = 4000;
  const r = (n: number) => ((k * 7919 + n * 104729) % 1000) / 1000;
  for (const p of PRODUCTS) setPrice(s, p.id, p.usual * (0.9 + r(1) * 0.6));
  if (k % 3 === 0) hire(s, at(4, 9), 'tomas');
  if (k % 4 === 0) hire(s, at(4, 9), 'gus');
  if (k % 2) for (const p of PRODUCTS) if (s.shelves.includes(p.id)) s.lots.push({ pid: p.id, qty: 400, arrive: at(4, 7), exp: at(20), boxed: false, unitCost: p.cost, orderId: 1 });
  if (k % 5 === 1) placeOrder(s, at(4, 12), [{ pid: 'bread', qty: 20 }]);
  advance(s, at(5, 21, 55), k % 2 ? 'present' : 'away'); // (all hours with customers are played)
  s.dirt = Math.round(r(2) * 100); s.garbage = Math.round(r(3) * 100); s.rep = k % 10 === 9 ? 99 : k % 10 === 8 ? 1 : Math.round(r(4) * 1000) / 10;
  if (k % 7 === 0) { s.requests.rice = 4; if (k % 2) { s.shelves[0] = 'rice'; s.lots.push({ pid: 'rice', qty: 9, arrive: 1, exp: null, boxed: false, unitCost: 1, orderId: 1 }); } }
  return s;
}

describe('tonight and the closing', () => {
  it('what the panel shows for tonight is what the closing does in that state, line by line', () => {
    const seen = new Set<string>();
    for (let k = 1; k <= 120; k++) {
      const s = played(k), v = tonightView(s, at(5, 21, 55)), before = s.rep; expect(v.state).toBe('open'); if (v.state !== 'open') return;
      // the closing itself (the hour of 21:00 runs first: nothing is sold in it, dirt and garbage do not change)
      const after = copy(s); advance(after, at(5, 22, 1), 'present');
      const last = after.repLast!; expect(last.from).toBe(before); expect(last.to).toBe(v.to); expect(after.rep).toBe(v.to);
      const shown = v.rows.filter((r) => r.pts).map((r) => r.pts).sort(), done = closingView(last).rows.map((r) => r.pts).sort();
      expect(shown).toEqual(done); for (const x of Object.keys(last.why)) seen.add(x);
      // the lines add up to the change, or a note says why not
      const sum = v.rows.reduce((a, r) => a + r.pts, 0); if (Math.abs(sum - (v.to - v.from)) > 0.011) expect(v.note).not.toBe(''); else expect(v.note).toBe('');
      // where a point is lost or missed, it says what to do, or that time does it
      for (const r of v.rows) if (r.pts <= 0) expect(r.action || /makes it better|too little to buy|07:00|arrives/.test(r.text ?? ''), `${k} ${JSON.stringify(r)}`).toBeTruthy();
    }
    expect([...seen].sort()).toEqual(['asked', 'boxes', 'cashier', 'clean', 'dirty', 'empty', 'fair', 'full', 'garbage', 'pricey']);
  });
  it('a day without customers, a new night and the time after the closing', () => {
    const s = newGame(3, at(4, 9)); s.opened = true; expect(tonight(s, at(4, 9)).state).toBe('nobody'); expect(judgeDay(s, at(4, 21))).toBeNull();
    advance(s, at(4, 20, 30), 'present'); expect(tonight(s, at(4, 20, 30)).state).toBe('open');
    advance(s, at(4, 22, 30), 'present'); expect(tonight(s, at(4, 22, 30)).state).toBe('done');
    advance(s, at(5, 0, 30), 'present'); expect(tonight(s, at(5, 0, 30)).state).not.toBe('open');
    advance(s, at(5, 2), 'present'); expect(tonight(s, at(5, 2)).state).toBe('nobody');
  });
  it('a young day says so', () => {
    const s = played(1); s.today.customers = EARLY - 1; const v = tonightView(s, at(5, 9)); expect(v).toMatchObject({ early: true }); s.today.customers = EARLY; expect(tonightView(s, at(5, 9))).toMatchObject({ early: false });
  });
});

describe('value, answers and old saves', () => {
  it('the number of customers in words is the rule in traffic', () => {
    for (const rep of [0, 20, 50, 73, 100]) {
      const s = newGame(1, at(4, 9)), half = copy(s); s.rep = rep; half.rep = 50; s.dirt = half.dirt = 0;
      const real = expectedCustomers(s, at(5, 12), 'present', true) / expectedCustomers(half, at(5, 12), 'present', true);
      expect(repEffect(s).pct).toBe(Math.round((real - 1) * 100));
    }
    const s = newGame(1, at(4, 9)); s.rep = 100; expect(repEffect(s).text).toBe('About 40% more customers than a shop with 50 points: about 126 on a normal day instead of 90.');
    s.rep = 50; expect(repEffect(s).text).toBe('As many customers as a shop with 50 points: about 90 on a normal day.'); s.dirt = 81; expect(repEffect(s).text).toMatch(/dirty floor/);
  });
  it('answers since the last closing are kept with their points, and cleared by the next one', () => {
    const s = newGame(1, at(4, 9)); openingCrowd(s, at(4, 9)); s.questions = [{ id: 91, kind: 'req', item: 'oat', ts: 1 }, { id: 92, kind: 'price', pid: 'milk', ts: 1 }]; const rep = s.rep;
    answer(s, 91, 2, at(4, 10)); answer(s, 92, 1, at(4, 11));
    expect(s.repSince!.map((a) => [a.d, answerLine(a)])).toEqual([[1, 'You took 10% off milk'], [-1, 'You sent a customer who asked for oat milk to Crane\'s Market']]); expect(s.rep).toBe(rep);
    advance(s, at(4, 22, 5), 'present'); expect(s.repSince).toEqual([]);
  });
  it('points are written with a sign', () => { expect([1, -2, 0, 0.5, -0.25, 0.04].map(points)).toEqual(['+1', '−2', '0', '+0.5', '−0.2', '0']); });
  it('a save without the last closing opens as it is; the list comes after the next closing', () => {
    const s = played(3); delete s.repLast; delete s.repSince; const m = migrateSave(copy(s))!; expect(m.repLast).toBeUndefined(); expect(m.rep).toBe(s.rep);
    advance(m, at(5, 22, 5), 'present'); expect(m.repLast).toBeDefined(); expect(migrateSave(copy(m))!.repLast).toEqual(m.repLast);
  });
  it('every request that can be fulfilled and every product has a name to show', () => { for (const r of REQUEST_ITEMS) if (r.pid) expect(PRODUCT_BY_ID[r.pid]).toBeDefined(); });
});
