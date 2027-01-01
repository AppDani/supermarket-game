import { describe, expect, it } from 'vitest';
import { COFFEE_PER_DAY, COFFEE_PRICE, DAY_MS, ENERGY_EXTRA_MAX, ENERGY_MAX } from '../src/sim/data';
import {
  advance, buyCoffee, cleanShop, coffeesLeft, migrateSave, minutesUntilEnergy, newGame, openingCrowd, regenEnergy, serveRush, takeOutGarbage, unpackFrom,
} from '../src/sim/engine';

const MIN = 60000;
const at = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0).getTime();
const NOON = at(2027, 1, 4, 12, 5);

describe('energy pool and regain', () => {
  it('starts at 100 and regains 1 point every 9 minutes', () => {
    const s = newGame(1, NOON);
    expect(s.energy).toBe(100);
    s.energy = 40;
    regenEnergy(s, NOON + 90 * MIN);
    expect(s.energy).toBeCloseTo(50, 6);
    regenEnergy(s, NOON + 99 * MIN);
    expect(s.energy).toBeCloseTo(51, 6);
  });
  it('is smooth: 4 minutes give 4/9 of a point', () => {
    const s = newGame(1, NOON); s.energy = 10;
    regenEnergy(s, NOON + 4 * MIN);
    expect(s.energy).toBeCloseTo(10 + 4 / 9, 6);
  });
  it('caps at 100 after hours or days offline', () => {
    const s = newGame(1, NOON); s.energy = 0;
    regenEnergy(s, NOON + 15 * 60 * MIN - MIN); // 899 minutes: just under full
    expect(s.energy).toBeLessThan(100);
    regenEnergy(s, NOON + 3 * DAY_MS);
    expect(s.energy).toBe(ENERGY_MAX);
  });
  it('catch-up through the hourly steps regains at the same pace', () => {
    const s = newGame(1, NOON); s.energy = 10; s.opened = true;
    advance(s, NOON + 5 * 60 * MIN, 'away');
    expect(s.energy).toBeGreaterThan(10 + 5 * 60 / 9 - 8); // about +33, the hour grid may leave a partial hour
    expect(s.energy).toBeLessThanOrEqual(10 + (5 * 60 + 60) / 9 + 0.01);
    advance(s, NOON + 4 * DAY_MS, 'away');
    expect(s.energy).toBe(100);
  });
  it('does not regain at or above 100 and keeps the coffee extra', () => {
    const s = newGame(1, NOON); s.energy = 110;
    regenEnergy(s, NOON + 10 * 60 * MIN);
    expect(s.energy).toBe(110);
  });
});

describe('what work costs', () => {
  it('chores cost 10, a rush costs 20', () => {
    const s = newGame(1, NOON); s.dirt = 50; s.garbage = 50;
    expect(cleanShop(s, NOON).ok).toBe(true); expect(s.energy).toBeCloseTo(90, 6);
    expect(takeOutGarbage(s, NOON).ok).toBe(true); expect(s.energy).toBeCloseTo(80, 6);
    expect(serveRush(s, NOON).ok).toBe(true); expect(s.energy).toBeCloseTo(60, 6);
  });
  it('the opening crowd costs 20', () => {
    const s = newGame(1, NOON); openingCrowd(s, NOON);
    expect(s.energy).toBeCloseTo(80, 6);
  });
  it('a chore is refused below 10 and the wait is counted in minutes', () => {
    const s = newGame(1, NOON); s.energy = 4; s.dirt = 50;
    expect(cleanShop(s, NOON).ok).toBe(false);
    expect(minutesUntilEnergy(s, NOON, 10)).toBe(54); // 6 points x 9 min
    expect(minutesUntilEnergy(s, NOON, 4)).toBe(0);
    expect(cleanShop(s, NOON + 54 * MIN).ok).toBe(true);
  });
  it('unpacking costs 10 and nothing else costs energy', () => {
    const s = newGame(1, NOON); s.energy = 9;
    expect(unpackFrom(s, NOON, 'hillside').ok).toBe(false); // nothing to unpack, no energy used
    expect(s.energy).toBeCloseTo(9, 6);
  });
});

describe('coffee', () => {
  it('costs $4, gives +25, and lifts energy above 100 up to 125', () => {
    const s = newGame(1, NOON); s.energy = 90;
    const cash = s.cash;
    expect(buyCoffee(s, NOON).ok).toBe(true);
    expect(s.cash).toBeCloseTo(cash - COFFEE_PRICE, 6);
    expect(s.energy).toBe(115);
    expect(buyCoffee(s, NOON).ok).toBe(true);
    expect(s.energy).toBe(ENERGY_EXTRA_MAX); // 140 would be, capped at 125
  });
  it('refuses at 125', () => {
    const s = newGame(1, NOON); s.energy = 125;
    const r = buyCoffee(s, NOON);
    expect(r.ok).toBe(false); expect(s.cash).toBe(3000); expect(coffeesLeft(s)).toBe(COFFEE_PER_DAY);
  });
  it('allows 4 a day, then says no; a new shop day gives 4 again', () => {
    const s = newGame(1, NOON); s.energy = 0; s.opened = true;
    for (let i = 0; i < 4; i++) expect(buyCoffee(s, NOON).ok).toBe(true);
    expect(coffeesLeft(s)).toBe(0);
    s.energy = 0;
    const r = buyCoffee(s, NOON);
    expect(r.ok).toBe(false); expect(r.msg).toMatch(/4 coffees/);
    advance(s, NOON + DAY_MS, 'away');
    expect(coffeesLeft(s)).toBe(4);
    s.energy = 0;
    expect(buyCoffee(s, NOON + DAY_MS).ok).toBe(true);
    expect(coffeesLeft(s)).toBe(3);
  });
  it('needs the cash: no overdraft for coffee', () => {
    const s = newGame(1, NOON); s.cash = 3.99; s.energy = 10;
    const r = buyCoffee(s, NOON);
    expect(r.ok).toBe(false); expect(r.msg).toMatch(/cash/i);
    expect(s.cash).toBe(3.99); expect(s.energy).toBe(10);
    s.cash = -20;
    expect(buyCoffee(s, NOON).ok).toBe(false);
    s.cash = 4;
    expect(buyCoffee(s, NOON).ok).toBe(true); expect(s.cash).toBe(0);
  });
  it('coffee itself costs no energy and the extra is spent first by work', () => {
    const s = newGame(1, NOON); s.energy = 100; s.dirt = 50;
    buyCoffee(s, NOON);
    expect(s.energy).toBe(125);
    cleanShop(s, NOON);
    expect(s.energy).toBe(115);
    regenEnergy(s, NOON + 600 * MIN);
    expect(s.energy).toBe(115); // still above 100, no regain
  });
});

describe('old saves', () => {
  it('multiplies old values by 10 and marks the save', () => {
    const old = JSON.parse(JSON.stringify(newGame(3, NOON)));
    delete old.energyScale; old.energy = 7.5;
    const s = migrateSave(old)!;
    expect(s.energy).toBeCloseTo(75, 6);
    expect(s.energyScale).toBe(100);
  });
  it('a full old pool of 10 becomes 100, and migrating twice does not multiply again', () => {
    const old = JSON.parse(JSON.stringify(newGame(3, NOON)));
    delete old.energyScale; old.energy = 10;
    const once = migrateSave(old)!;
    expect(once.energy).toBe(100);
    const twice = migrateSave(JSON.parse(JSON.stringify(once)))!;
    expect(twice.energy).toBe(100);
  });
  it('a new save keeps coffee extra through a round trip', () => {
    const s = newGame(3, NOON); s.energy = 120;
    expect(migrateSave(JSON.parse(JSON.stringify(s)))!.energy).toBe(120);
  });
});
