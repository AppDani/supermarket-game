// Calendar dates. The shop follows the phone's clock, and that clock can jump: the player flies somewhere, or summer time starts.
// So the save remembers the last DATE whose midnight, 06:00, 07:00 and closing were done. Each happens once for every date: an hour that
// comes again does nothing a second time, and one that was jumped over is made up at the next hour (engine.ts, stepHour).
// Whatever belongs to a morning ("spoils on Thursday", "starts on Tuesday") is kept as a date too, and is 07:00 of that date wherever the phone is.
import { CLOSE_HOUR, DAY_MS, HOUR_MS, OPEN_HOUR, STANDING_HOUR } from './data';
import type { DoneDates, GameState } from './types';

/** A local calendar date as a number: the next day is one more, whatever the clock does. */
export function dateNo(ts: number): number {
  const d = new Date(ts);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}
/** `hour`:00 local time on that date. */
export function atHour(day: number, hour: number): number {
  const u = new Date(day * DAY_MS);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), hour).getTime();
}
const localHour = (ts: number) => new Date(ts).getHours();

/** What is done so far. A save from before this (or one that an older version went on with) says it by its last hour and its last midnight. */
export function doneDates(s: GameState): DoneDates {
  if (s.clock && s.clock.next === s.nextHour) return s.clock;
  const last = s.nextHour - HOUR_MS, day = s.days[s.days.length - 1], midnight = day ? day.ts + DAY_MS : undefined;
  let d = dateNo(last), h = localHour(last);
  // That midnight is not midnight here: the player has travelled since. Then the hours since it count, not the clock here.
  // (The date there: midnight is between 14:00 UTC the day before and 10:00 UTC.)
  if (midnight !== undefined && localHour(midnight) !== 0 && !(s.clock && [1, 23].includes(localHour(midnight)))) {
    const n = Math.floor((last - midnight) / HOUR_MS);
    d = Math.floor((midnight - 10 * HOUR_MS - 1) / DAY_MS) + 1 + Math.floor(n / 24); h = ((n % 24) + 24) % 24;
  }
  return { night: d, run: h >= STANDING_HOUR ? d : d - 1, open: h >= OPEN_HOUR ? d : d - 1, close: h >= CLOSE_HOUR ? d : d - 1, next: s.nextHour };
}

/** The date of the next opening: today until 07:00 has been done. */
export const nextOpenDay = (s: GameState, now: number) => Math.max(doneDates(s).open + 1, dateNo(now));
/** 07:00 has struck, and this hour is not played yet: it is already sold with the new shelves. */
export const openingNow = (s: GameState, now: number) => atHour(nextOpenDay(s, now), OPEN_HOUR) <= now;
/** The first opening strictly after `now`: when somebody who is hired now starts. */
export function openingAfter(s: GameState, now: number): number {
  const d = nextOpenDay(s, now);
  return atHour(d, OPEN_HOUR) <= now ? d + 1 : d;
}

/** The date a morning belongs to. Older saves have only the time; it may be another hour here, so the nearest morning counts. */
export const morningDay = (ts: number, hour = OPEN_HOUR) => dateNo(ts + (12 - hour) * HOUR_MS);
/** Everything that is kept as a date gets its time here: 07:00 (repeat orders 06:00) where the phone is now. */
export function anchor(s: GameState) {
  for (const l of s.lots) if (l.exp !== null) l.exp = atHour((l.expDay ??= morningDay(l.exp)), OPEN_HOUR);
  for (const m of s.staff ?? []) {
    m.from = atHour((m.fromDay ??= morningDay(m.from)), OPEN_HOUR);
    if (m.notice !== undefined) m.notice = atHour((m.noticeDay ??= morningDay(m.notice)), OPEN_HOUR);
  }
  for (const so of s.standing ?? []) for (const x of so.pending ? [so, so.pending] : [so]) x.from = atHour((x.fromDay ??= morningDay(x.from, STANDING_HOUR)), STANDING_HOUR);
}
