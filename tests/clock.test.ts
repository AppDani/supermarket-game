// Every calendar date has one midnight, one 06:00, one 07:00 and one closing, whatever the phone's clock does.
import { afterAll, describe, expect, it } from 'vitest';
import { DAY_MS, ELECTRICITY, HOUR_MS, PRODUCT_BY_ID, RENT } from '../src/sim/data';
import { advance, migrateSave, newGame, nextBills, nextRunAfter, placeOrder, setStanding, shelfChanges, stepHour, tonight } from '../src/sim/engine';
import { atHour, dateNo, doneDates, openingAfter } from '../src/sim/clock';
import { lastSellingDay, lastsUntil } from '../src/sim/expiry';
import { hire, member } from '../src/sim/staff';
import type { GameState } from '../src/sim/types';

declare const process: { env: Record<string, string | undefined> };
const HOME = process.env.TZ;
const zone = (z: string | undefined) => { if (z === undefined) delete process.env.TZ; else process.env.TZ = z; };
afterAll(() => zone(HOME));
const local = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();

/** Plays hour by hour and writes down on which date each thing happened, from what it changes in the shop. */
function watch(s: GameState) {
  const log = { nights: 0, bills: [] as number[], wages: 0, runs: [] as number[], closings: [] as number[] };
  const step = () => {
    const b = s.life.bills, w = member(s, 'priya')?.days ?? 0, id = s.nextOrderId, n = s.dayNo, c = s.repLast?.ts;
    stepHour(s, 'away'); const r = s.standingLog ?? [];
    for (let k = 0; k < s.nextOrderId - id; k++) log.runs.push(dateNo(r[k].ts));
    for (let k = Math.round((s.life.bills - b) / (RENT + ELECTRICITY)); k > 0; k--) log.bills.push(dateNo(s.nextHour - 1));
    log.wages += (member(s, 'priya')?.days ?? 0) - w; log.nights += s.dayNo - n;
    if (s.repLast && s.repLast.ts !== c) log.closings.push(s.repLast.ts);
  };
  return { log, until: (t: number) => { while (s.nextHour < t) step(); } };
}
const ready = (t: number) => {
  const s = newGame(3, t); s.cash = 1e6; s.opened = true; hire(s, t, 'priya');
  setStanding(s, t, 'milk', { qty: 10, days: [0, 1, 2, 3, 4, 5, 6], paused: false }); return s;
};
/** From a start at 09:30 until the evening of the last date: everything once for every date. */
function check(s: GameState, log: ReturnType<typeof watch>['log'], first: number, last: number, name: string) {
  const dates = last - first;
  expect(s.dayNo, name).toBe(dates); expect(log.nights, name).toBe(dates);
  expect(log.wages, name).toBe(dates); // Priya from the second day on
  expect(log.runs, name).toHaveLength(dates); expect(log.bills, name).toHaveLength(Math.floor(dates / 7));
  const seen = log.closings.map(String); expect(new Set(seen).size, name).toBe(seen.length); expect(log.closings.length, name).toBeGreaterThanOrEqual(dates - 1); expect(log.closings.length, name).toBeLessThanOrEqual(dates + 1);
}

describe('a player who travels', () => {
  const TRIPS = [['Asia/Jerusalem', 'America/New_York'], ['Asia/Jerusalem', 'Europe/London'], ['Europe/London', 'Asia/Tokyo'], ['America/Los_Angeles', 'Australia/Sydney'], ['Asia/Kolkata', 'Asia/Jerusalem'], ['Pacific/Kiritimati', 'Pacific/Honolulu']];
  for (const [a, b] of TRIPS.flatMap(([x, y]) => [[x, y], [y, x]])) it(`${a} to ${b}: nothing twice and nothing lost, at any hour of the week`, () => {
    for (let k = 0; k < 168; k += 1) {
      zone(a); const t0 = local(2027, 1, 4, 9) + HOUR_MS / 2, first = dateNo(t0), s = ready(t0), w = watch(s);
      w.until(local(2027, 1, 11) + k * HOUR_MS); zone(b); const last = dateNo(s.nextHour) + 9; w.until(atHour(last, 23));
      check(s, w.log, first, last, `${a} to ${b}, hour ${k}`);
    }
  }, 60000);
  it('there and back within a day, and the bills never before or after their date', () => {
    zone('Asia/Jerusalem'); const t0 = local(2027, 1, 4, 9), first = dateNo(t0), s = ready(t0), w = watch(s);
    for (let d = 5; d < 40; d++) { zone(d % 2 ? 'America/New_York' : 'Asia/Jerusalem'); w.until(Date.UTC(2027, 0, d, (d * 7) % 24)); }
    zone('Asia/Jerusalem'); const last = dateNo(s.nextHour) + 2; w.until(atHour(last, 23)); check(s, w.log, first, last, 'back and forth');
    for (const d of w.log.bills) expect(d - first).toSatisfy((n: number) => n % 7 <= 1); // (by the clock there: on the day, or made up just after it)
  });
  it('what the panels say about the next morning holds after a flight west', () => {
    zone('Asia/Tokyo'); const t0 = local(2027, 1, 4, 9), s = ready(t0), w = watch(s); w.until(local(2027, 1, 11, 6)); // Monday 06:00, bills in an hour
    expect(nextBills(s, s.nextHour).inDays).toBe(1); w.until(local(2027, 1, 11, 8)); expect(w.log.bills).toHaveLength(1);
    zone('America/Los_Angeles'); const now = s.nextHour; expect(new Date(now).getDate()).toBe(10); // Sunday afternoon there: Monday has been opened already
    s.plan[0] = null; expect(shelfChanges(s, now).soon).toBe(false);
    expect(new Date(atHour(openingAfter(s, now), 7)).getDate()).toBe(12); expect(new Date(nextRunAfter(now, s)).getDate()).toBe(12); expect(nextBills(s, now).inDays).toBe(8);
    w.until(local(2027, 1, 12, 7)); expect(s.shelves[0]).not.toBeNull(); w.until(local(2027, 1, 12, 8)); expect(s.shelves[0]).toBeNull(); expect(w.log.bills).toHaveLength(1);
    w.until(local(2027, 1, 18, 8)); expect(w.log.bills).toHaveLength(2);
  });
  it('a closing the clock jumped over is made up before midnight, with the customers who came', () => {
    zone('Europe/London'); const s = ready(local(2027, 1, 4, 9)); advance(s, local(2027, 1, 5, 18), 'away'); const n = s.today.customers, rep = s.repLast!.ts; expect(n).toBeGreaterThan(0);
    const j = tonight(s); expect(j.state).toBe('open');
    zone('Asia/Tokyo'); expect(new Date(s.nextHour).getHours()).toBe(3); stepHour(s, 'away'); // 18:00 in London is 03:00 the next day in Tokyo
    expect(s.repLast!.ts).toBeGreaterThan(rep); expect(dateNo(s.repLast!.ts)).toBe(dateNo(s.nextHour) - 1); expect(s.days[s.days.length - 1].customers).toBe(n); expect(s.today.customers).toBe(0); expect(tonight(s).state).toBe('nobody');
  });
});

describe('summer time', () => {
  const ZONES: [string, number, number][] = [['Asia/Jerusalem', 3, 10], ['America/New_York', 3, 11], ['Africa/Cairo', 4, 10], ['Asia/Beirut', 3, 10], ['America/Santiago', 9, 4], ['America/Havana', 3, 11], ['Australia/Lord_Howe', 10, 4]];
  for (const [z, spring, autumn] of ZONES) it(`${z}: every date once, also where the clock changes at midnight`, () => {
    zone(z); for (const month of [spring, autumn]) {
      const t0 = local(2027, month, 1, 9), first = dateNo(t0), s = ready(t0), w = watch(s), last = first + 42; w.until(atHour(last, 23)); check(s, w.log, first, last, `${z} ${month}`);
      expect(w.log.bills.every((d) => (d - first) % 7 === 0)).toBe(true); expect(new Set(w.log.runs).size).toBe(w.log.runs.length);
    }
  });
});

describe('food is thrown out at 07:00 of its last day', () => {
  const goneAt = (s: GameState, pid: string) => { while (s.lots.some((l) => l.pid === pid) && s.nextHour < local(2030, 1, 1)) stepHour(s, 'away'); return new Date(s.nextHour - HOUR_MS); };
  it('across summer time, both ways, and the label says the same day', () => {
    for (const [z, y, m, d] of [['Asia/Jerusalem', 2027, 3, 24], ['Asia/Jerusalem', 2027, 10, 29], ['America/New_York', 2027, 3, 12], ['America/New_York', 2027, 11, 5], ['UTC', 2027, 1, 5]] as [string, number, number, number][]) {
      zone(z); const t = local(y, m, d, 9), s = newGame(4, t), n = PRODUCT_BY_ID.chicken.lasts!; s.cash = 1e5;
      placeOrder(s, t, [{ pid: 'chicken', qty: 300 }]); const arrive = s.orders[0].arriveTs; while (!s.orders[0].arrived) stepHour(s, 'away');
      const lot = s.lots.find((l) => l.pid === 'chicken')!; expect(lastsUntil('chicken', arrive)).toContain(new Date(lastSellingDay(lot.exp!)).toLocaleDateString('en-US', { weekday: 'long' }).slice(0, 3));
      const gone = goneAt(s, 'chicken'); expect(gone.getHours(), z).toBe(7); expect(dateNo(gone.getTime())).toBe(dateNo(arrive) + n);
    }
  });
  it('in the zone the player is in', () => {
    zone('Asia/Jerusalem'); const t = local(2027, 1, 5, 9), s = newGame(4, t); s.cash = 1e5; placeOrder(s, t, [{ pid: 'chicken', qty: 300 }]); const day = dateNo(s.orders[0].arriveTs) + PRODUCT_BY_ID.chicken.lasts!;
    advance(s, s.orders[0].arriveTs + 20 * HOUR_MS, 'away'); zone('America/New_York'); const gone = goneAt(s, 'chicken'); expect(gone.getHours()).toBe(7); expect(dateNo(gone.getTime())).toBe(day);
  });
});

describe('a save from before this', () => {
  const FILES = import.meta.glob('../e2e/fixtures/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
  const names = Object.keys(FILES);
  it('opens unchanged', () => { zone('Asia/Jerusalem'); expect(names.length).toBeGreaterThanOrEqual(6); for (const f of names) { const was = JSON.parse(FILES[f]), s = migrateSave(JSON.parse(FILES[f]))!; for (const k of Object.keys(was) as (keyof GameState)[]) if (!(k === 'staff' && f.includes('ca7ad0e'))) expect(s[k], `${f} ${k}`).toEqual(was[k]); /* (there Priya's old wage is noted, see oldsaves.test.ts) */ expect(s.clock).toBeUndefined(); } });
  const old = (s: GameState) => { const x = JSON.parse(JSON.stringify(s)) as GameState; delete x.clock; for (const l of x.lots) delete l.expDay; for (const m of x.staff ?? []) { delete m.fromDay; delete m.noticeDay; } for (const so of x.standing ?? []) { delete so.fromDay; if (so.pending) delete so.pending.fromDay; } return x; };
  it('goes on exactly as if it had always known its dates, at every hour of a week', () => {
    for (const z of ['Asia/Jerusalem', 'America/New_York', 'UTC']) { zone(z); const s = ready(local(2027, 1, 4, 9));
      for (let k = 0; k < 168; k++) { stepHour(s, 'away'); const o = old(s); expect(doneDates(o), `${z} ${k}`).toEqual(s.clock); if (k % 5) continue; const a = JSON.parse(JSON.stringify(s)) as GameState; advance(a, a.nextHour + 9 * DAY_MS, 'away'); advance(o, o.nextHour + 9 * DAY_MS, 'away'); expect(o).toEqual(a); } }
  });
  it('the update comes while the player is abroad: nothing twice and nothing lost', () => {
    for (const [a, b] of [['Asia/Jerusalem', 'America/New_York'], ['America/New_York', 'Asia/Jerusalem'], ['Europe/London', 'Asia/Tokyo'], ['Asia/Tokyo', 'Europe/London']]) for (let k = 0; k < 168; k++) {
      zone(a); const t0 = local(2027, 1, 4, 9), first = dateNo(t0), s = ready(t0), w = watch(s); w.until(local(2027, 1, 11) + k * HOUR_MS);
      zone(b); const o = old(s), v = watch(o); Object.assign(v.log, w.log); const last = dateNo(o.nextHour) + 9; v.until(atHour(last, 23)); check(o, v.log, first, last, `${a} to ${b}, hour ${k}`);
    }
  }, 60000);
  it('an older tab went on with a newer save: its last hour counts, not the dates noted before', () => {
    zone('UTC'); const s = ready(local(2027, 1, 4, 9)); advance(s, local(2027, 1, 6, 12), 'away'); const noted = s.clock!; advance(s, local(2027, 1, 8, 12), 'away'); const right = s.clock; s.clock = noted; expect(doneDates(s)).toEqual(right);
  });
  it('a broken note is dropped', () => { zone('UTC'); const s = ready(local(2027, 1, 4, 9)); advance(s, local(2027, 1, 6, 12), 'away'); const x = JSON.parse(JSON.stringify(s)); x.clock.night = null; expect(migrateSave(x)!.clock).toBeUndefined(); });
});
