import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, PRODUCTS, PRODUCT_BY_ID, STARTER_PRODUCTS } from '../src/sim/data';
import {
  advance, newGame, okStock, openingCrowd, orderQuote, placeOrder, serveRush, unpackOrder, setPlanSlot, hourStart,
} from '../src/sim/engine';

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
const T0 = at(2027, 1, 4, 6); // a Monday, 06:00

describe('good day numbers', () => {
  it('about $816 of sales and about $150 left a day after goods, waste, rent and electricity', () => {
    let totalSales = 0, totalProfit = 0, days = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = newGame(seed, T0);
      let ts = T0;
      for (let hour = 0; hour < 24 * 28; hour++) {
        ts += HOUR_MS;
        advance(s, ts, 'present');
        s.rep = 50; s.dirt = 0; s.garbage = 0; s.energy = 100; // hold the shop at a "good day" level
        const h = new Date(ts).getHours();
        if (h === 7) {
          for (const o of s.orders) if (o.arrived) unpackOrder(s, ts, o.id);
          s.energy = 100;
        }
        if (h === 21) {
          // Order 30% above a good day for each product: a careful but not perfect owner, so some goods expire.
          placeOrder(s, ts, STARTER_PRODUCTS.map((p) => ({ pid: p.id, qty: Math.ceil(p.goodDay * 1.3) })));
        }
        if (hour >= 24 * 7 && h === 0) {
          const d = s.days[s.days.length - 1];
          totalSales += d.sales;
          totalProfit += d.sales - d.cogs - d.waste - 875 / 7;
          days++;
        }
      }
    }
    const sales = totalSales / days, profit = totalProfit / days;
    console.log('avg daily sales', sales.toFixed(0), 'avg daily profit after bills', profit.toFixed(0));
    expect(sales).toBeGreaterThan(740);
    expect(sales).toBeLessThan(880);
    expect(profit).toBeGreaterThan(95);
    expect(profit).toBeLessThan(215);
  });
});

describe('stock', () => {
  it('sold-out is recorded with lost sales', () => {
    const s = newGame(3, at(2027, 1, 4, 7));
    s.lots = s.lots.filter((l) => l.pid !== 'bread');
    s.lots.push({ pid: 'bread', qty: 4, arrive: 0, exp: null, boxed: false, unitCost: 1.4, orderId: 0 });
    advance(s, at(2027, 1, 4, 12), 'away');
    expect(s.report!.soldOut.some((x) => x.pid === 'bread')).toBe(true);
    expect(s.report!.lostByPid.bread).toBeGreaterThan(20);
    expect(okStock(s, 'bread')).toBe(0);
  });
  it('expired goods are thrown away and the money is lost', () => {
    const s = newGame(4, at(2027, 1, 4, 7));
    s.lots = [{ pid: 'bread', qty: 10, arrive: 0, exp: at(2027, 1, 4, 10), boxed: false, unitCost: 1.4, orderId: 0 }];
    s.shelves = s.shelves.map(() => null); s.plan = [...s.shelves];
    advance(s, at(2027, 1, 4, 12), 'away');
    expect(okStock(s, 'bread')).toBe(0);
    expect(s.report!.expired).toEqual([{ pid: 'bread', qty: 10, cost: 14 }]);
    expect(s.life.waste).toBeCloseTo(14);
  });
  it('fresh goods arrive next morning 07:00, others in 2 days, boxed until unpacked', () => {
    const now = at(2027, 1, 4, 14);
    const s = newGame(5, now);
    placeOrder(s, now, [{ pid: 'bread', qty: 50 }, { pid: 'water', qty: 100 }]);
    expect(s.orders.map((o) => o.arriveTs)).toEqual([at(2027, 1, 5, 7), at(2027, 1, 6, 7)]);
    const before = okStock(s, 'bread');
    advance(s, at(2027, 1, 5, 8), 'away');
    expect(okStock(s, 'bread')).toBeLessThan(before + 50); // boxed, not sellable yet
    expect(s.lots.some((l) => l.boxed && l.pid === 'bread')).toBe(true);
    expect(unpackOrder(s, at(2027, 1, 5, 8), s.orders[0].id).ok).toBe(true);
    expect(s.lots.some((l) => l.boxed && l.pid === 'bread')).toBe(false);
  });
  it('prices customers see change what they buy', () => {
    const run = (mult: number) => {
      const s = newGame(9, at(2027, 1, 4, 7));
      for (const p of PRODUCTS) s.prices[p.id] = p.usual * mult;
      advance(s, at(2027, 1, 4, 21), 'present');
      return s.today.units;
    };
    expect(run(1.5)).toBeLessThan(run(1) * 0.6);
  });
});

describe('first visit and serving', () => {
  it('works at 03:00 with about 10 customers', () => {
    const s = newGame(1, at(2027, 1, 4, 3));
    const r = openingCrowd(s, at(2027, 1, 4, 3));
    expect(r.ok).toBe(true);
    expect(s.today.customers).toBe(10);
    expect(s.cash).toBeGreaterThan(3000 + 50);
  });
  it('serving costs 20 energy and sells extra', () => {
    const now = at(2027, 1, 4, 12) + 5 * 60000;
    const s = newGame(1, now);
    const r = serveRush(s, now);
    expect(r.ok).toBe(true);
    expect(s.energy).toBeCloseTo(80, 1);
    expect(serveRush(s, now).ok).toBe(false);
  });
});

describe('overdraft and bankruptcy', () => {
  const broke = () => {
    const s = newGame(2, at(2027, 1, 4, 22));
    s.lots = []; s.shelves = s.shelves.map(() => null); s.plan = [...s.shelves];
    s.cash = -100;
    return s;
  };
  it('charges 0.5% a day interest', () => {
    const s = broke();
    advance(s, at(2027, 1, 5, 1), 'away'); // crosses one midnight
    expect(s.cash).toBeCloseTo(-100.5, 1);
  });
  it('goes bankrupt exactly 7 days after the overdraft began, not before', () => {
    const s = broke();
    advance(s, at(2027, 1, 4, 23), 'away');
    const since = s.overdraftSince!;
    expect(since).toBe(at(2027, 1, 4, 23));
    advance(s, since + 7 * DAY_MS - HOUR_MS, 'away');
    expect(s.bankrupt).toBeNull();
    advance(s, since + 7 * DAY_MS, 'away');
    expect(s.bankrupt).not.toBeNull();
    expect(s.bankrupt!.ts).toBe(since + 7 * DAY_MS);
  });
  it('recovering above zero stops the clock', () => {
    const s = broke();
    advance(s, at(2027, 1, 8, 12), 'away');
    expect(s.overdraftSince).not.toBeNull();
    s.cash = 5000;
    advance(s, at(2027, 1, 8, 13), 'away');
    expect(s.overdraftSince).toBeNull();
    advance(s, at(2027, 1, 20, 12), 'away');
    expect(s.bankrupt).toBeNull();
  });
  it('weekly rent and electricity are paid even while away', () => {
    const s = newGame(2, at(2027, 1, 4, 22));
    s.lots = []; s.shelves = s.shelves.map(() => null); s.plan = [...s.shelves];
    advance(s, at(2027, 1, 12, 0), 'away');
    expect(s.report!.bills.map((b) => b.amount)).toEqual([700, 175]);
  });
});

describe('catch-up', () => {
  it('several days at once equals stepping hour by hour', () => {
    const mk = () => {
      const s = newGame(77, T0 + 30 * 60000);
      placeOrder(s, T0, [{ pid: 'bread', qty: 80 }, { pid: 'coffee', qty: 30 }]);
      setPlanSlot(s, 3, null);
      return s;
    };
    const a = mk(), b = mk();
    const end = hourStart(T0) + 6 * DAY_MS + 5 * HOUR_MS;
    advance(a, end, 'away');
    for (let t = hourStart(T0); t <= end; t += HOUR_MS) advance(b, t, 'away');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('report and questions', () => {
  it('report carries the cost of goods sold, so profit can be shown', () => {
    const s = newGame(8, at(2027, 1, 4, 7));
    advance(s, at(2027, 1, 4, 21), 'away');
    const r = s.report!;
    expect(r.sales).toBeGreaterThan(300);
    expect(r.cogs).toBeGreaterThan(100);
    expect(r.cogs).toBeLessThan(r.sales);
  });
  it('questions are not queued while away; they are counted in the report', () => {
    const s = newGame(8, at(2027, 1, 4, 7));
    advance(s, at(2027, 1, 7, 7), 'away');
    expect(s.questions.length).toBe(0);
    expect(s.report!.questionsLeft).toBeGreaterThan(0);
  });
  it('live questions are dropped when the shop closes and reported next time', () => {
    const s = newGame(8, at(2027, 1, 4, 7));
    advance(s, at(2027, 1, 4, 20), 'present');
    expect(s.questions.length).toBeGreaterThan(0);
    advance(s, at(2027, 1, 4, 21), 'present');
    expect(s.questions.length).toBe(0);
    expect(s.leftoverQuestions).toBeGreaterThan(0);
    advance(s, at(2027, 1, 4, 23), 'away');
    expect(s.report!.questionsLeft).toBeGreaterThanOrEqual(1);
  });
});

describe('eighteen products, ten spots', () => {
  const dayWithMix = (ids: string[]) => {
    let total = 0, n = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const s = newGame(seed, at(2027, 1, 4, 6));
      s.shelves = [...ids]; s.plan = [...ids];
      const restock = () => { s.lots = ids.map((id) => ({ pid: id, qty: 1000, arrive: 0, exp: null, boxed: false, unitCost: PRODUCT_BY_ID[id].cost, orderId: 0 })); }; // plenty of stock: measure demand only
      for (let d = 0; d < 20; d++) {
        restock();
        advance(s, at(2027, 1, 4, 6) + (d + 1) * DAY_MS, 'present');
        s.rep = 50; s.dirt = 0; s.garbage = 0;
        if (d > 0) { total += s.days[s.days.length - 1].sales; n++; }
      }
    }
    return total / n;
  };
  it('starts with the original 8 on the shelves and two empty spots', () => {
    expect(newGame(1, T0).shelves).toEqual([...STARTER_PRODUCTS.map((p) => p.id), null, null]);
    expect(PRODUCTS.length).toBe(18);
  });
  it('sensible mixes of 8 land near the spec good day ($816)', () => {
    const a = dayWithMix(['bread', 'milk', 'eggs', 'bananas', 'water', 'coffee', 'toilet', 'lactosefree']);
    const b = dayWithMix(['bread', 'milk', 'eggs', 'bananas', 'water', 'pasta', 'coffee', 'apples']);
    console.log('mix A', a.toFixed(0), 'mix B', b.toFixed(0));
    for (const v of [a, b]) { expect(v).toBeGreaterThan(720); expect(v).toBeLessThan(890); }
  });
  it('stocking a requested product cuts those requests', () => {
    const count = (stock: boolean) => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const s = newGame(seed, at(2027, 1, 4, 7));
        if (stock) { const ids = [...s.shelves]; ids[7] = 'catfood'; ids[6] = 'rice'; ids[5] = 'apples'; ids[4] = 'lactosefree'; s.shelves = ids; s.plan = [...ids]; for (const id of ['catfood', 'rice', 'apples', 'lactosefree']) s.lots.push({ pid: id, qty: 9999, arrive: 0, exp: null, boxed: false, unitCost: 1, orderId: 0 }); }
        advance(s, at(2027, 1, 18, 7), 'away');
        const r = s.report!.requests;
        n += (r.catfood ?? 0) + (r.rice ?? 0) + (r.apples ?? 0) + (r.lactosefree ?? 0);
      }
      return n;
    };
    const without = count(false), withIt = count(true);
    console.log('requests without', without, 'with', withIt);
    expect(withIt).toBeLessThan(without * 0.5);
  });
});
