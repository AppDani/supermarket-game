// "Where are my goods": boxes, shelves and what the game says about them. The players' story first.
import { describe, expect, it } from 'vitest';
import { SHELVES_NOW } from '../src/sim/data';
import { advance, boxGroups, changeShelvesNow, newGame, okStock, placeOrder, unpackFrom } from '../src/sim/engine';
import { goodsList, goodsNeeding, putOnShelves, unshelved, whereNow } from '../src/sim/goods';
import { nextHint } from '../src/sim/hints';
import { hire } from '../src/sim/staff';
import type { GameState, Lot } from '../src/sim/types';

const at = (d: number, h: number, m = 0) => new Date(2027, 0, d, h, m).getTime(); // (Mon 4 January)
const row = (s: GameState, now: number, pid: string) => goodsList(s, now).find((r) => r.pid === pid)!;
const lot = (pid: string, qty: number, boxed = false, supplier?: 'dockside'): Lot => ({ pid, qty, arrive: at(4, 7), exp: null, boxed, unitCost: 1, orderId: 90, ...(supplier ? { supplier } : {}) });
const shop = (now = at(4, 10)) => { const s = newGame(5, now); s.opened = true; s.cash = 5000; for (const l of s.lots) l.exp = null; return s; };

describe('the players\' story', () => {
  const s = shop();
  it('ordering three products without a shelf works, and says which ones', () => {
    expect(unshelved(s, ['cheese', 'rice', 'snacks', 'coffee'])).toEqual(['cheese', 'rice', 'snacks']);
    expect(placeOrder(s, at(4, 10), [{ pid: 'cheese', qty: 20 }, { pid: 'rice', qty: 20 }, { pid: 'snacks', qty: 20 }, { pid: 'coffee', qty: 20 }]).ok).toBe(true);
  });
  it('three days later they are in boxes, and two of the needs are on one card', () => {
    advance(s, at(7, 10), 'away');
    expect(boxGroups(s)[0].orders).toHaveLength(2);
    expect(row(s, at(7, 10), 'cheese')).toMatchObject({ title: 'In boxes, and no shelf yet', shelf: true, needs: true, ok: 0, boxed: 20 });
    expect(row(s, at(7, 10), 'coffee')).toMatchObject({ shelf: false, needs: true }); expect(row(s, at(7, 10), 'coffee').text).toMatch(/20 more still in boxes|The shelf stays empty until you unpack/);
  });
  it('unpacking tells the truth', () => {
    const r = unpackFrom(s, at(7, 10), 'hillside');
    expect(r.msg).toBe('Unpacked 2 deliveries. Coffee is on sale. Cheese, Rice and Snacks have no shelf yet.'); expect(r.noShelf).toEqual(['cheese', 'rice', 'snacks']);
    expect(row(s, at(7, 10), 'cheese')).toMatchObject({ title: 'No shelf yet', text: 'Nobody can buy it without a shelf.', needs: true }); expect(row(s, at(7, 10), 'snacks').text).toBe('Nobody can buy them without a shelf.');
  });
  it('the hint names them while a spot is empty, and its button fills the spots', () => {
    expect(nextHint(s, at(7, 10))).toMatchObject({ id: 'noshelf', text: 'Cheese, Rice and Snacks have no shelf yet, so nobody can buy them. 2 shelf spots are empty.', cta: { label: 'Put on a shelf', act: 'shelf:cheese,rice,snacks' } });
    const before = s.plan.slice(0, 8), r = putOnShelves(s, at(7, 10), ['cheese', 'rice', 'snacks']);
    expect(r.msg).toBe('Cheese and Rice go on shelves 9 and 10 tomorrow at 07:00. No empty spot for Snacks.'); expect(r.left).toEqual(['snacks']); expect(s.plan).toEqual([...before, 'cheese', 'rice']);
    expect(nextHint(s, at(7, 10)).id).not.toBe('noshelf');
    expect(row(s, at(7, 10), 'cheese')).toMatchObject({ place: 'soon', title: 'Starts tomorrow 07:00', needs: false });
  });
  it('the next day it sells', () => {
    expect(okStock(s, 'cheese')).toBe(20); advance(s, at(7, 23), 'away'); expect(okStock(s, 'cheese')).toBe(20); // the 07:00 rule stays
    advance(s, at(8, 13), 'away'); expect(okStock(s, 'cheese')).toBeLessThan(20); expect(row(s, at(8, 13), 'cheese').title).toBe('On sale now'); expect(okStock(s, 'snacks')).toBe(20);
  });
});

describe('putting on a shelf', () => {
  it('without an empty spot nothing changes, whatever is asked for', () => {
    const s = shop(); s.plan = s.plan.map((p, i) => p ?? ['rice', 'apples'][i - 8]); const plan = [...s.plan];
    expect(putOnShelves(s, at(4, 10), ['cheese'])).toEqual({ placed: [], left: ['cheese'], msg: '' }); expect(s.plan).toEqual(plan);
  });
  it('one that is planned already is not moved', () => { const s = shop(); expect(putOnShelves(s, at(4, 10), ['bread'])).toEqual({ placed: [], left: [], msg: '' }); });
  it('what was taken off for tomorrow goes back to its own spot', () => { const s = shop(); s.plan[2] = null; s.plan[0] = null; expect(putOnShelves(s, at(4, 10), ['eggs']).msg).toBe('Eggs go on shelf 3 tomorrow at 07:00.'); expect(s.shelves[2]).toBe('eggs'); });
  it('says today before 07:00, and that boxes must be opened first', () => {
    const s = shop(at(4, 5)); s.lots.push(lot('tomatoes', 10, true));
    expect(putOnShelves(s, at(4, 5, 30), ['tomatoes']).msg).toBe('Tomatoes go on shelf 9 today at 07:00. Tomatoes are still in boxes: unpack them before then.');
  });
  it('between 07:00 and 08:00 on a day whose shelves are just going up it starts right away', () => {
    const s = shop(); advance(s, at(5, 7, 30), 'away'); expect(putOnShelves(s, at(5, 7, 30), ['cheese']).msg).toBe('Cheese goes on shelf 9 right away.'); advance(s, at(5, 8), 'present'); expect(s.shelves[8]).toBe('cheese');
  });
});

describe('the state of each product', () => {
  it('needs come first and are counted; then what expires soon, what starts tomorrow, and the rest', () => {
    const s = shop(), now = at(4, 10); s.lots.push(lot('rice', 5), lot('bread', 9, true, 'dockside'), lot('cheese', 4)); s.plan[8] = 'cheese'; s.lots.find((l) => l.pid === 'milk')!.exp = at(5, 7);
    const l = goodsList(s, now); expect(l.slice(0, 4).map((r) => r.pid)).toEqual(['bread', 'rice', 'milk', 'cheese']); expect(l.filter((r) => r.needs)).toHaveLength(3); expect(goodsNeeding(s, now)).toBe(3);
    expect(l[0]).toMatchObject({ title: 'On sale now', text: '9 more still in boxes.' }); expect(l[0].boxes.map((g) => g.supplier)).toEqual(['dockside']);
  });
  it('taken off for tomorrow: on sale until closing, then without a shelf', () => {
    const s = shop(); s.plan[2] = null; expect(row(s, at(4, 10), 'eggs')).toMatchObject({ title: 'On sale now', text: 'Comes off the shelf at 07:00.', needs: false }); expect(row(s, at(4, 22), 'eggs')).toMatchObject({ title: 'No shelf yet', needs: true });
  });
  it('closed: nothing is "on sale now"', () => { const s = shop(); expect(row(s, at(4, 22), 'bread').title).toBe('On the shelf, sells from 07:00'); expect(whereNow(s, at(4, 22), ['bread', 'cheese']).text).toBe('Bread sells from 07:00. Cheese has no shelf yet.'); });
  it('planned products are named with the time, and the fee puts them on sale', () => {
    const s = shop(), now = at(4, 10); s.lots.push(lot('cheese', 20)); s.plan[8] = 'cheese'; expect(whereNow(s, now, ['bread', 'cheese']).text).toBe('Bread is on sale. Cheese starts tomorrow at 07:00.');
    const cash = s.cash; expect(changeShelvesNow(s, now).ok).toBe(true); expect(cash - s.cash).toBe(SHELVES_NOW); expect(row(s, now, 'cheese').title).toBe('On sale now');
  });
  it('with Priya boxes are her job: not counted, and it says so', () => {
    const s = shop(); hire(s, at(4, 10), 'priya'); advance(s, at(5, 9), 'away'); for (const l of s.lots) l.exp = null; s.lots.push(lot('bread', 9, true)); s.lots = s.lots.filter((l) => l.pid !== 'bananas');
    expect(row(s, at(5, 9), 'bread')).toMatchObject({ needs: false, text: expect.stringContaining('Priya is on it.') }); expect(nextHint(s, at(5, 9)).id).not.toBe('unpack');
  });
  it('a few left-over pieces do not fill the hint, but they show in the list', () => { const s = shop(); s.lots.push(lot('cheese', 2)); expect(nextHint(s, at(4, 10)).id).not.toBe('noshelf'); expect(row(s, at(4, 10), 'cheese').shelf).toBe(true); });
});
