import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, REHIRE_DAYS, STAFF, dayWage } from '../src/sim/data';
import { advance, boxedStock, cleanShop, migrateSave, newGame, nextBills, dayTotals, openingCrowd, placeOrder, repLine, serveRush, setStanding, traffic } from '../src/sim/engine';
import { answerAsk, describeAsk, doneLine, hire, hireBlock, letGo, member, moodWhy, moodWord, pace, salesToCover, wagesPerDay } from '../src/sim/staff';
import { nextHint, priyaWarning } from '../src/sim/hints';
import { answer } from '../src/sim/questions';
import type { GameState, StaffId } from '../src/sim/types';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const MON10 = at(2027, 1, 4, 10); // a Monday
const ALL: StaffId[] = ['tomas', 'priya', 'gus'];
/** A shop with plenty of everything, so only the staff make the difference. */
const stocked = (seed = 1, now = MON10, cash = 9000): GameState => {
  const s = newGame(seed, now); s.cash = cash; s.opened = true;
  for (const l of s.lots) { l.qty = 100_000; l.exp = null; }
  return s;
};

describe('hiring', () => {
  it('the three people and their weekly wages', () => {
    expect(STAFF.map((r) => [r.name, r.job, r.week, dayWage(r.id)])).toEqual([['Tomás', 'Cashier', 420, 60], ['Priya', 'Stock clerk', 385, 55], ['Gus', 'Cleaner', 245, 35]]);
  });
  it('is possible from day 1, costs nothing and no energy, and starts at the next 07:00', () => {
    const s = newGame(1, MON10);
    const cash = s.cash, energy = s.energy;
    expect(hire(s, MON10, 'tomas').ok).toBe(true);
    expect(s.cash).toBe(cash); expect(s.energy).toBe(energy);
    expect(member(s, 'tomas')!.from).toBe(at(2027, 1, 5, 7));
    expect(hire(s, MON10, 'tomas').ok).toBe(false); // not twice
    const early = newGame(1, at(2027, 1, 4, 5));
    hire(early, at(2027, 1, 4, 5), 'gus');
    expect(member(early, 'gus')!.from).toBe(at(2027, 1, 4, 7)); // before opening: the same morning
  });
  it('needs the first week\'s wage in cash', () => {
    const s = newGame(1, MON10); s.cash = 419.99;
    expect(hireBlock(s, MON10, 'tomas')).toMatch(/\$420/);
    expect(hire(s, MON10, 'tomas').ok).toBe(false);
    expect(hire(s, MON10, 'priya').ok).toBe(true);
  });
  it('nobody works or is paid before the first morning, and calling it off before that is free', () => {
    const s = stocked(); hire(s, MON10, 'gus'); s.dirt = 50;
    advance(s, at(2027, 1, 5, 7), 'away');
    expect(member(s, 'gus')!.days).toBe(0); expect(s.dirt).toBeGreaterThanOrEqual(50);
    const cash = s.cash;
    expect(letGo(s, at(2027, 1, 5, 6), 'gus').msg).toMatch(/Nothing to pay/);
    expect(s.cash).toBe(cash); expect(s.staffLeft).toBeUndefined(); expect(hireBlock(s, MON10, 'gus')).toBeNull();
  });
});

describe('wages', () => {
  it('are paid with the weekly bills, by days worked, and the preview is what is really charged', () => {
    const s = stocked(3);
    hire(s, MON10, 'tomas'); // starts Tuesday
    advance(s, at(2027, 1, 7, 12), 'away');
    hire(s, at(2027, 1, 7, 12), 'gus'); // starts Friday
    const b = nextBills(s, at(2027, 1, 7, 12));
    expect(b.wages.map((w) => [w.id, w.days, w.amount])).toEqual([['tomas', 6, 360], ['gus', 3, 105]]);
    expect(b.total).toBe(875 + 360 + 105);
    s.report = null;
    advance(s, at(2027, 1, 11, 8), 'away'); // Monday 07:00: payday
    const paid = s.report!.bills;
    expect(paid.map((x) => [x.name, x.amount])).toEqual([['Rent', 700], ['Electricity', 175], ['Wages Tomás, 6 days', 360], ['Wages Gus, 3 days', 105]]);
    expect(nextBills(s, at(2027, 1, 11, 8)).wages.map((w) => w.days)).toEqual([7, 7]); // the new week, today included
    advance(s, at(2027, 1, 18, 8), 'away');
    expect(s.report!.bills.filter((x) => x.wage).slice(-2).map((x) => x.amount)).toEqual([420, 245]);
  });
  it('the preview also holds when read between 06:00 and 08:00 and on payday itself', () => {
    for (const h of [6, 7, 8, 20]) {
      const s = stocked(4); hire(s, MON10, 'priya');
      advance(s, at(2027, 1, 10, h, 30), 'away');
      const want = nextBills(s, at(2027, 1, 10, h, 30)).wages[0].amount;
      s.report = null; advance(s, at(2027, 1, 11, 9), 'away');
      expect(s.report!.bills.find((x) => x.wage)!.amount, `read at ${h}`).toBe(want);
    }
  });
  it('count as a cost on the day worked: daily profit and report', () => {
    const run = (staff: boolean) => { const s = stocked(5); if (staff) hire(s, MON10, 'gus'); advance(s, at(2027, 1, 6, 7), 'away'); return s; };
    const a = run(true), d = a.days[a.days.length - 1];
    expect(d.wages).toBe(35); expect(run(false).days[1].wages).toBeUndefined();
    expect(a.report!.wages).toBe(35);
    advance(a, at(2027, 1, 6, 8), 'present');
    const T = a.today; expect(dayTotals(a).profit).toBeCloseTo(T.sales - T.cogs - T.waste - 35, 6);
    expect(wagesPerDay(a, at(2027, 1, 6, 9))).toBe(35);
  });
  it('follow the overdraft rules of other bills, and everybody paid from the overdraft minds it', () => {
    const s = newGame(6, MON10); s.lots = []; s.plan = s.plan.map(() => null); s.shelves = [...s.plan]; s.cash = 1100;
    for (const id of ALL) hire(s, MON10, id);
    advance(s, at(2027, 1, 11, 8), 'away');
    expect(s.cash).toBeLessThan(0); expect(s.overdraftSince).not.toBeNull(); expect(s.bankrupt).toBeNull();
    for (const id of ALL) { expect(member(s, id)!.why.some((c) => c.id === 'overdraft')).toBe(true); }
    advance(s, at(2027, 1, 19, 0), 'away');
    expect(s.bankrupt).not.toBeNull();
    expect(s.bankrupt!.reasons.join(' ')).toMatch(/Wages took/);
  });
});

describe('what they do', () => {
  const week = (ids: StaffId[], seed: number) => { const s = stocked(seed); for (const id of ids) hire(s, MON10, id); advance(s, at(2027, 1, 10, 22), 'away'); return s; };
  const customers = (s: GameState) => s.days.slice(1).reduce((a, d) => a + d.customers, 0);
  it('Tomás keeps the busy-hour customers you lose while away, and regulars like it', () => {
    let more = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const a = week(['tomas'], seed), b = week([], seed);
      expect(customers(a)).toBeGreaterThan(customers(b) * 1.1);
      expect(a.rep).toBeGreaterThan(b.rep);
      more += customers(a) - customers(b);
      const d = a.report!.staff!.tomas!;
      expect(d.days).toBe(6); expect(d.customers).toBeGreaterThan(40); expect(d.sales).toBeGreaterThan(300);
    }
    expect(more / 6).toBeLessThan(6 * 90 * 0.4);
  });
  it('the player can still serve a rush for extra', () => {
    const now = at(2027, 1, 6, 12, 10), s = stocked(2); hire(s, MON10, 'tomas'); advance(s, now, 'away');
    const cash = s.cash; const r = serveRush(s, now);
    expect(r.ok).toBe(true); expect(s.cash).toBeGreaterThan(cash); expect(s.energy).toBeCloseTo(80, 0);
  });
  it('Priya unpacks deliveries as they arrive, repeat orders too; without her they stay in boxes', () => {
    const run = (withHer: boolean) => { const s = newGame(7, MON10); s.cash = 6000; if (withHer) hire(s, MON10, 'priya'); setStanding(s, MON10, 'bread', { qty: 60 }); placeOrder(s, MON10, [{ pid: 'milk', qty: 40 }]); const e = s.energy; advance(s, at(2027, 1, 5, 8), 'away'); expect(s.energy).toBe(e); return s; };
    expect(boxedStock(run(false), 'bread')).toBe(60); expect(boxedStock(run(false), 'milk')).toBe(40);
    const s = run(true);
    expect(s.lots.some((l) => l.boxed)).toBe(false); expect(s.report!.staff!.priya!.unpacked).toBe(2); expect(s.report!.boxedHours).toBe(0);
  });
  it('Priya sells more of the food that is on its last day, so less is thrown away', () => {
    const waste = (withHer: boolean) => { let w = 0; for (let seed = 1; seed <= 6; seed++) { const s = newGame(seed, MON10); s.cash = 9000; if (withHer) hire(s, MON10, 'priya'); setStanding(s, MON10, 'bread', { qty: 85 }); for (let t = MON10; t < MON10 + 12 * DAY_MS; t += HOUR_MS) { advance(s, t, 'away'); if (!withHer) for (const l of s.lots) l.boxed = false; } w += s.life.waste; } return w; };
    expect(waste(true)).toBeLessThan(waste(false) * 0.85);
  });
  it('Gus keeps dirt and garbage low without the player\'s energy, and the clean shop draws a few more people', () => {
    const a = week(['gus'], 3), b = week([], 3);
    expect(b.dirt).toBe(100); expect(b.garbage).toBe(100);
    expect(a.dirt).toBeLessThan(10); expect(a.garbage).toBeLessThan(10); expect(a.energy).toBe(100);
    expect(customers(a)).toBeGreaterThan(customers(b));
    expect(a.report!.staff!.gus!.cleaned).toBeGreaterThan(100);
  });
  it('nobody orders, changes prices or plans shelves: the shop still never restocks by itself', () => {
    const s = newGame(8, MON10); s.cash = 9000; for (const id of ALL) hire(s, MON10, id);
    const prices = JSON.stringify(s.prices), plan = JSON.stringify(s.plan);
    advance(s, at(2027, 1, 20, 12), 'away');
    expect(s.orders).toEqual([]); expect(s.life.ordered).toBe(0); expect(JSON.stringify(s.prices)).toBe(prices); expect(JSON.stringify(s.plan)).toBe(plan);
    expect(s.lots.every((l) => l.orderId === 0)).toBe(true);
  });
  it('a low mood means slower work', () => {
    expect([pace(100), pace(50), pace(25), pace(0)]).toEqual([1, 1, 0.75, 0.5]);
    const run = (mood: number) => { const s = stocked(9); hire(s, MON10, 'gus'); advance(s, at(2027, 1, 5, 8), 'away'); s.dirt = 90; member(s, 'gus')!.mood = mood; advance(s, at(2027, 1, 5, 12), 'away'); return s.dirt; };
    expect(run(10)).toBeGreaterThan(run(70) + 10);
    const box = (mood: number) => { const s = newGame(9, MON10); hire(s, MON10, 'priya'); advance(s, at(2027, 1, 5, 6, 30), 'away'); member(s, 'priya')!.mood = mood; placeOrder(s, at(2027, 1, 5, 6, 30), [{ pid: 'bread', qty: 10 }]); let h = 7; while (advance(s, at(2027, 1, 5, ++h), 'away') && boxedStock(s, 'bread')); return h - 8; };
    expect(box(70)).toBe(0); expect(box(0)).toBe(4);
  });
  it('one line each for the report', () => {
    const s = newGame(10, MON10); s.cash = 9000; for (const id of ALL) hire(s, MON10, id); setStanding(s, MON10, 'bread', { qty: 80 });
    advance(s, at(2027, 1, 9, 12), 'away');
    for (const id of ALL) { const l = doneLine(id, s.report!.staff![id]!); expect(l).toMatch(/\d/); expect(l).not.toMatch(/NaN|undefined/); expect(l.length).toBeLessThan(110); }
  });
});

describe('what the main screen says', () => {
  it('does not send the player to jobs the staff do', () => {
    const now = at(2027, 1, 6, 10), mk = (ids: StaffId[]) => { const s = stocked(3); for (const id of ids) hire(s, MON10, id); advance(s, now, 'away'); s.questions = []; s.staffAsk = undefined; s.servedHours = Object.fromEntries(Array.from({ length: 9999 }, (_, i) => [Math.floor(now / HOUR_MS) - 5000 + i, true])); s.energy = 100; return s; };
    const a = mk([]); a.dirt = 80; a.lots.push({ pid: 'milk', qty: 5, arrive: 0, exp: null, boxed: true, unitCost: 1, orderId: 7 }); expect(nextHint(a, now).id).toBe('unpack'); a.lots.pop(); expect(nextHint(a, now).id).toMatch(/clean|serve/);
    const b = mk(['priya', 'gus']); b.dirt = 80; b.lots.push({ pid: 'milk', qty: 5, arrive: 0, exp: null, boxed: true, unitCost: 1, orderId: 7 }); expect(['unpack', 'clean', 'garbage']).not.toContain(nextHint(b, now).id);
  });
  it('Priya warns two days before the date about food that will not sell in time; nobody warns without her', () => {
    const now = at(2027, 1, 6, 10), s = stocked(3); s.lots = s.lots.filter((l) => l.pid !== 'milk'); s.lots.push({ pid: 'milk', qty: 400, arrive: now, exp: at(2027, 1, 9, 7), boxed: false, unitCost: 1.3, orderId: 3 });
    expect(priyaWarning(s, now)).toBeNull();
    hire(s, MON10, 'priya');
    expect(priyaWarning(s, now)!.text).toMatch(/^Priya says: about \d+ milk will not sell by Fri/);
    s.lots[s.lots.length - 1].qty = 90; expect(priyaWarning(s, now)).toBeNull();
  });
  it('says when somebody gave notice', () => {
    const now = at(2027, 1, 6, 22), s = stocked(3); hire(s, MON10, 'gus'); advance(s, now, 'away'); member(s, 'gus')!.notice = at(2027, 1, 9, 7);
    expect(nextHint(s, now).text).toBe('Gus gave notice. Last day: Friday.');
  });
});

describe('mood', () => {
  const start = (id: StaffId, dirt = 0) => { const s = stocked(11); hire(s, MON10, id); s.dirt = dirt; return s; };
  it('Tomás: full shelves help, empty shelves and angry customers do not', () => {
    const a = start('tomas'); advance(a, at(2027, 1, 7, 0), 'away');
    expect(member(a, 'tomas')!.mood).toBeGreaterThan(70); expect(moodWhy(member(a, 'tomas')!, at(2027, 1, 7, 0))).toMatch(/shelves were full/);
    const b = start('tomas'); b.lots = b.lots.filter((l) => l.pid === 'bread'); advance(b, at(2027, 1, 7, 0), 'away');
    expect(member(b, 'tomas')!.mood).toBeLessThan(55); expect(moodWhy(member(b, 'tomas')!, at(2027, 1, 7, 0))).toMatch(/empty shelves on Wednesday/);
    const c = start('tomas'); advance(c, at(2027, 1, 5, 10), 'present');
    c.questions = [{ id: 99, kind: 'req', item: 'oat', ts: 0 }]; answer(c, 99, 2, at(2027, 1, 5, 10));
    advance(c, at(2027, 1, 5, 22), 'present');
    expect(member(c, 'tomas')!.why.some((x) => x.id === 'angry')).toBe(true);
  });
  it('Priya: thrown-away food', () => {
    const s = start('priya'); s.lots.push({ pid: 'chicken', qty: 60, arrive: 0, exp: at(2027, 1, 6, 7), boxed: false, unitCost: 4.2, orderId: 0 });
    advance(s, at(2027, 1, 6, 23), 'away');
    expect(moodWhy(member(s, 'priya')!, at(2027, 1, 6, 23))).toMatch(/thrown away on Wednesday/); expect(member(s, 'priya')!.mood).toBeLessThan(70);
  });
  it('Gus: only a very dirty first day', () => {
    const s = start('gus', 90); advance(s, at(2027, 1, 5, 9), 'away');
    expect(member(s, 'gus')!.mood).toBe(50); expect(moodWhy(member(s, 'gus')!, at(2027, 1, 5, 9))).toMatch(/very dirty/);
    const clean = start('gus'); cleanShop(clean, MON10); advance(clean, at(2027, 1, 5, 9), 'away'); expect(member(clean, 'gus')!.mood).toBe(70);
  });
  it('says in words how somebody feels', () => {
    expect([90, 60, 40, 25, 5].map(moodWord)).toEqual(['Very happy', 'Content', 'So-so', 'Unhappy', 'Very unhappy']);
  });
  it('very low for three closings means three days\' notice, then they leave, paid for every day', () => {
    const s = start('tomas'); s.lots = []; advance(s, at(2027, 1, 5, 8), 'away');
    const m = member(s, 'tomas')!; m.mood = 15;
    // nothing to sell: customers find empty shelves every day
    s.lots = [{ pid: 'bread', qty: 3, arrive: 0, exp: null, boxed: false, unitCost: 1, orderId: 0 }];
    advance(s, at(2027, 1, 7, 21), 'away'); expect(m.notice).toBeUndefined();
    advance(s, at(2027, 1, 7, 23), 'away'); expect(m.notice).toBe(at(2027, 1, 11, 7)); // Thursday evening: works Friday to Sunday
    expect(s.report!.staffNews!.join()).toMatch(/gave notice on Thursday. Last day: Sunday/);
    expect(nextBills(s, at(2027, 1, 8, 12)).wages[0].days).toBe(6);
    advance(s, at(2027, 1, 11, 8), 'away');
    expect(member(s, 'tomas')).toBeUndefined(); expect(s.staffLeft!.tomas).toEqual({ ts: at(2027, 1, 11, 7), quit: true });
    expect(s.report!.bills.filter((b) => b.wage).map((b) => b.amount)).toEqual([360]);
  });
});

describe('questions from the staff', () => {
  it('about once a week per person at most, one at a time, with 2 or 3 answers', () => {
    const seen: { who: string; ts: number; key: string }[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const s = stocked(seed); s.cash = 1e6; for (const id of ALL) hire(s, MON10, id);
      const last: Record<string, number> = {}; let id = 0;
      for (let t = MON10; t < MON10 + 42 * DAY_MS; t += HOUR_MS) { advance(s, t, 'away'); const a = s.staffAsk; if (a && a.id !== id) { id = a.id; if (last[a.who]) expect(t - last[a.who]).toBeGreaterThan(6.9 * DAY_MS); last[a.who] = t; seen.push(a);
        const d = describeAsk(a)!; expect(d.answers.length).toBeGreaterThanOrEqual(2); expect(d.answers.length).toBeLessThanOrEqual(3); if (seen.length % 2) { const m = member(s, a.who)!.mood; expect(answerAsk(s, a.id, 0, t)).toMatch(/Mood \+/); expect(member(s, a.who)!.mood).toBeGreaterThanOrEqual(m); expect(s.staffAsk).toBeUndefined(); } } }
    }
    const perPersonWeek = seen.length / (6 * 3 * 6);
    expect(perPersonWeek).toBeGreaterThan(0.4); expect(perPersonWeek).toBeLessThanOrEqual(1);
    expect(new Set(seen.map((a) => a.who + a.key)).size).toBeGreaterThanOrEqual(7);
  });
  it('an answer can cost money or energy, and says so; a no costs mood', () => {
    const s = stocked(1); hire(s, MON10, 'gus'); advance(s, at(2027, 1, 6, 12), 'away');
    s.staffAsk = { id: 5, who: 'gus', key: 'mop', ts: 0 };
    expect(describeAsk(s.staffAsk)!.answers[0]).toBe('Get a good one. ($12)');
    const cash = s.cash, p = dayTotals(s).profit; answerAsk(s, 5, 0, at(2027, 1, 6, 12));
    expect(s.cash).toBeCloseTo(cash - 12, 6); expect(dayTotals(s).profit).toBeCloseTo(p - 12, 6);
    hire(s, MON10, 'tomas'); s.staffAsk = { id: 6, who: 'tomas', key: 'early', ts: 0 }; s.energy = 10; s.energyTs = at(2027, 1, 6, 12);
    expect(answerAsk(s, 6, 0, at(2027, 1, 6, 12))).toMatch(/too tired/); expect(s.staffAsk).toBeDefined();
    const m = member(s, 'tomas')!.mood; expect(answerAsk(s, 6, 2, at(2027, 1, 6, 12))).toMatch(/Mood -5/); expect(member(s, 'tomas')!.mood).toBe(m - 5);
  });
  it('unanswered questions go away by the next evening and do not hurt the mood', () => {
    const s = stocked(2); hire(s, MON10, 'priya'); advance(s, at(2027, 1, 6, 15), 'away');
    s.staffAsk = { id: 50, who: 'priya', key: 'labels', ts: at(2027, 1, 6, 14) }; const m = member(s, 'priya')!.mood;
    advance(s, at(2027, 1, 6, 23), 'away'); expect(s.staffAsk).toBeDefined();
    advance(s, at(2027, 1, 7, 23), 'away'); expect(s.staffAsk).toBeUndefined();
    expect(member(s, 'priya')!.mood).toBeGreaterThanOrEqual(m); expect(s.report!.staffNews!.join()).toMatch(/Priya had a question/);
  });
});

describe('letting somebody go', () => {
  it('pays the days owed at once, leaves reputation alone, and the others mind a little', () => {
    const s = stocked(3); for (const id of ALL) hire(s, MON10, id);
    const now = at(2027, 1, 7, 12); advance(s, now, 'away'); // three mornings worked: Tue, Wed, Thu
    const cash = s.cash, rep = s.rep, other = member(s, 'priya')!.mood;
    expect(letGo(s, now, 'tomas').msg).toMatch(/\$180/);
    expect(s.cash).toBeCloseTo(cash - 180, 6); expect(s.rep).toBe(rep); expect(member(s, 'tomas')).toBeUndefined();
    expect(member(s, 'priya')!.mood).toBe(other - 6); expect(moodWhy(member(s, 'priya')!, now)).toMatch(/let a colleague go on Thursday/);
    expect(nextBills(s, now).wages.some((w) => w.id === 'tomas')).toBe(false);
  });
  it('the same person can be hired again after 7 days, not before, and starts afresh', () => {
    const s = stocked(3); hire(s, MON10, 'gus'); const now = at(2027, 1, 7, 12); advance(s, now, 'away'); letGo(s, now, 'gus');
    expect(hireBlock(s, now + DAY_MS, 'gus')).toMatch(/again from Thursday/);
    expect(hire(s, now + REHIRE_DAYS * DAY_MS - HOUR_MS, 'gus').ok).toBe(false);
    expect(hire(s, now + REHIRE_DAYS * DAY_MS, 'gus').ok).toBe(true); expect(member(s, 'gus')!.mood).toBe(70); expect(s.staffLeft!.gus).toBeUndefined();
  });
});

describe('reputation at closing time', () => {
  const week = (ids: StaffId[], prep: (s: GameState) => void, seed = 4) => { // the reputation after each closing, and the report of the whole time
    const s = stocked(seed); prep(s); for (const id of ids) hire(s, MON10, id);
    const reps: number[] = []; for (let d = 1; d <= 6; d++) { s.dirt = Math.min(s.dirt, 20); s.garbage = Math.min(s.garbage, 20); advance(s, MON10 + d * DAY_MS, 'away'); reps.push(Math.round(s.rep * 100) / 100); }
    return { s, reps, steps: reps.slice(1).map((x, i) => Math.round((x - reps[i]) * 100) / 100) };
  };
  const empty = (s: GameState) => { s.lots = []; }, noPlan = (s: GameState) => { s.lots = []; s.plan = s.plan.map(() => null); };
  for (const ids of [[], ['gus'], ALL] as StaffId[][]) for (const [how, prep] of [['planned, but nothing ordered', empty], ['nothing planned either', noPlan]] as const)
    it(`an empty shop loses 2 to 4 a day with ${ids.join('+') || 'nobody'} (${how})`, () => {
      const r = week(ids, prep);
      for (const d of r.steps) { expect(d).toBeLessThanOrEqual(-2); expect(d).toBeGreaterThanOrEqual(-4); }
      if (ids.includes('gus')) for (const d of r.steps) expect(d).toBe(-3); // clean and empty
      expect(repLine(r.s.report!)).toMatch(/^−\d+ in 6 days\. Main reason: customers found empty shelves\.$/);
    });
  it('days with stock count exactly as before (measured on commit bb257a2)', () => {
    const run = (ids: StaffId[], prep: (s: GameState) => void) => { const s = stocked(4); prep(s); for (const id of ids) hire(s, MON10, id); const out: number[] = []; for (let d = 1; d <= 6; d++) { advance(s, MON10 + d * DAY_MS, 'away'); out.push(Math.round(s.rep * 100) / 100); } return out; };
    const full = () => {}, half = (s: GameState) => s.lots.forEach((l, i) => { if (i % 2) l.qty = 0; }); // half: every second product is missing, about 40% of the demand is lost
    expect(run([], full)).toEqual([52, 51, 50, 49, 48, 47]); expect(run(['gus'], full)).toEqual([52, 55, 58, 61, 64, 67]); expect(run(ALL, full)).toEqual([52, 55.5, 59, 62.5, 66, 69.5]);
    expect(run([], half)).toEqual([49, 45, 41, 37, 33, 29]); expect(run(['gus'], half)).toEqual([49, 49, 49, 49, 49, 49]); expect(run(ALL, half)).toEqual([49, 49.5, 50, 50.5, 50.97, 51.39]);
  });
  it('the report names the day, or the number of days, and the main reason', () => {
    const s = stocked(2); hire(s, MON10, 'gus'); advance(s, at(2027, 1, 5, 9), 'away');
    expect(repLine(s.report!)).toMatch(/^\+\d on Monday\. Main reason: the shelves were full\.$/); expect(s.report!.notes).toEqual([]);
    s.report = null; advance(s, at(2027, 1, 5, 12), 'away'); expect(repLine(s.report!)).toBeNull(); // no closing yet
    s.rep = 100; s.report = null; advance(s, at(2027, 1, 7, 9), 'away'); expect(repLine(s.report!)).toBe('It cannot get any better.');
  });
  it('Priya without a delivery: the line does not count zero deliveries', () => {
    expect(doneLine('priya', { days: 7, customers: 0, sales: 0, unpacked: 0, saved: 6, cleaned: 0, bags: 0 })).toBe('Sold about 6 items before the date ran out. No deliveries to unpack.');
  });
  it('Tomás is credited only with people who bought something', () => {
    const e = week(ALL, empty).s.report!; expect(e.units).toBe(0); expect(e.staff!.tomas!.customers).toBe(0); expect(e.staff!.tomas!.came).toBeGreaterThan(10);
    expect(doneLine('tomas', e.staff!.tomas!)).toBe('At the till, but hardly anybody found something to buy.');
    const f = week(ALL, () => {}).s.report!; expect(f.staff!.tomas!.customers).toBeGreaterThan(50); expect(f.staff!.tomas!.customers).toBeLessThanOrEqual(f.staff!.tomas!.came!);
    expect(doneLine('tomas', { ...e.staff!.tomas!, came: 0 })).toMatch(/No busy hours yet/);
  });
});

describe('saves and catching up', () => {
  it('a shop without staff sells, wastes and pays as before there were employees', () => {
    const T = at(2027, 1, 4, 9, 30), s = newGame(5, T); openingCrowd(s, T); setStanding(s, T, 'bread', { qty: 80 }); advance(s, T + 30 * DAY_MS, 'away');
    expect([s.cash, s.rep, s.life.sales, s.life.waste].map((x) => Math.round(x * 100) / 100)).toEqual([-1653.94, 0, 1224.8, 2352]); // measured on commit 891f734
  });
  it('old saves load with no staff and nothing added', () => {
    const old = JSON.parse(JSON.stringify(newGame(2, MON10))); const m = migrateSave(old)!;
    expect(m.staff).toBeUndefined(); expect(m.staffAsk).toBeUndefined(); expect(nextBills(m, MON10).total).toBe(875);
    advance(m, at(2027, 1, 12, 8), 'away'); expect(m.staff).toBeUndefined(); expect(m.life.wages).toBeUndefined(); expect(m.report!.staff).toBeUndefined();
  });
  it('a save with staff survives a round trip', () => {
    const s = stocked(4); for (const id of ALL) hire(s, MON10, id); advance(s, at(2027, 1, 9, 12), 'away');
    const m = migrateSave(JSON.parse(JSON.stringify(s)))!; expect(JSON.stringify(m.staff)).toBe(JSON.stringify(s.staff));
    advance(s, at(2027, 1, 15, 12), 'away'); advance(m, at(2027, 1, 15, 12), 'away'); expect(JSON.stringify(m.staff)).toBe(JSON.stringify(s.staff)); expect(m.cash).toBe(s.cash);
  });
  it('three weeks in one jump equals hour by hour, with all three at work', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const mk = () => { const s = newGame(seed, MON10); s.cash = 4000; s.dirt = 70; for (const id of ALL) hire(s, MON10, id); for (const p of ['bread', 'milk', 'water', 'chicken']) setStanding(s, MON10, p, { qty: 40 }); return s; };
      const a = mk(), b = mk(), end = MON10 + 21 * DAY_MS;
      advance(a, end, 'away'); for (let t = MON10; t <= end; t += HOUR_MS) advance(b, t, 'away');
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(a.staff!.length + Object.keys(a.staffLeft ?? {}).length).toBe(3);
    }
  });
  it('the wage shown as extra sales uses the share of sales the shop keeps', () => {
    const s = newGame(1, MON10); expect(salesToCover(s, 'tomas')).toBe(150);
    s.days = [{ ...s.today, sales: 1000, cogs: 700, dayNo: 1, ts: 0 }]; expect(salesToCover(s, 'tomas')).toBe(200); expect(traffic(s)).toBeCloseTo(1);
  });
});
