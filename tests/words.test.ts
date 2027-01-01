// Product names in sentences: names that are plural by themselves, and lists.
import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../src/sim/data';
import { newGame, okStock } from '../src/sim/engine';
import { nextHint } from '../src/sim/hints';
import { fit, named } from '../src/sim/words';

describe('product names in sentences', () => {
  it('Tomatoes go, Bread goes, Bread and Milk go', () => {
    expect(PRODUCTS.filter((p) => fit(p.id, 'goes', 'go') === 'go').map((p) => p.name)).toEqual(['Eggs', 'Bananas', 'Apples', 'Tomatoes', 'Snacks']);
    expect(fit(['tomatoes'], 'goes', 'go')).toBe('go'); expect(fit(['bread'], 'goes', 'go')).toBe('goes'); expect(fit(['bread', 'milk'], 'goes', 'go')).toBe('go');
  });
  it('lists', () => {
    expect(named([])).toBe(''); expect(named(['cheese'])).toBe('Cheese'); expect(named(['cheese', 'rice'])).toBe('Cheese and Rice');
    expect(named(['cheese', 'rice', 'eggs', 'milk'])).toBe('Cheese, Rice, Eggs and Milk'); expect(named(['cheese', 'rice', 'eggs', 'milk', 'bread'])).toBe('Cheese, Rice, Eggs and 2 more');
  });
  it('the hint about a sold-out shelf uses them', () => {
    const t = new Date(2027, 0, 4, 10).getTime(), s = newGame(1, t); s.opened = true; s.energy = 0; s.lots = s.lots.filter((l) => l.pid !== 'bananas'); for (const l of s.lots) if (l.exp) l.exp += 9e8;
    expect(okStock(s, 'bananas')).toBe(0); expect(nextHint(s, t).text).toBe('Bananas are sold out and nothing is on the way.');
  });
});
