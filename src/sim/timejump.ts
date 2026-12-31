// Skip-ahead helpers: jump to a chosen clock time, never backwards. Pure functions, no DOM.
import { HOUR_MS } from './data';

export interface JumpChoice { dayOffset: number; hour: number }
export const MAX_JUMP_DAYS = 7;

const pad2 = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local time `hour`:00 on the calendar day `dayOffset` days after the day of `nowTs`. */
export function jumpTs(nowTs: number, dayOffset: number, hour: number): number {
  const d = new Date(nowTs);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

/** Earliest whole hour we can jump to today: the next full hour. Null if today has none left. */
export function firstHourToday(nowTs: number): number | null {
  const next = new Date(nowTs).getHours() + 1; // exactly on the hour still moves to the next one: never a zero jump
  return next <= 23 ? next : null;
}

/** Hours that may be picked on a day offset. Today starts at the next full hour. */
export function hourRange(nowTs: number, dayOffset: number): { min: number; max: number } | null {
  if (dayOffset < 0 || dayOffset > MAX_JUMP_DAYS) return null;
  if (dayOffset === 0) { const m = firstHourToday(nowTs); return m === null ? null : { min: m, max: 23 }; }
  return { min: 0, max: 23 };
}

/** The first choice offered when the picker opens: the next 07:00 morning (or the next full hour if it is that early). */
export function defaultChoice(nowTs: number): JumpChoice {
  const h = new Date(nowTs).getHours();
  return h < 6 ? { dayOffset: 0, hour: 7 } : { dayOffset: 1, hour: 7 };
}

/** Force a choice into the allowed range so it can never point at the past. */
export function clampChoice(nowTs: number, c: JumpChoice): JumpChoice {
  let dayOffset = Math.max(0, Math.min(MAX_JUMP_DAYS, Math.round(c.dayOffset)));
  let r = hourRange(nowTs, dayOffset);
  if (!r) { dayOffset = 1; r = hourRange(nowTs, 1)!; }
  return { dayOffset, hour: Math.max(r.min, Math.min(r.max, Math.round(c.hour))) };
}

/** Milliseconds to move the clock forward, or null when the choice is not strictly in the future. */
export function jumpDelta(nowTs: number, c: JumpChoice): number | null {
  const r = hourRange(nowTs, c.dayOffset);
  if (!r || c.hour < r.min || c.hour > r.max) return null;
  const delta = jumpTs(nowTs, c.dayOffset, c.hour) - nowTs;
  return delta > 0 ? delta : null;
}

export function dayLabel(nowTs: number, dayOffset: number): string {
  if (dayOffset === 0) return 'today';
  if (dayOffset === 1) return 'tomorrow';
  return WEEKDAYS[new Date(jumpTs(nowTs, dayOffset, 12)).getDay()];
}

export function durationLabel(ms: number): string {
  const hours = Math.round(ms / HOUR_MS);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} days`;
}

/** What the player reads before confirming, e.g. "Jump to tomorrow 07:00". */
export function describeJump(nowTs: number, c: JumpChoice): { title: string; detail: string } | null {
  const delta = jumpDelta(nowTs, c);
  if (delta === null) return null;
  return {
    title: `Jump to ${dayLabel(nowTs, c.dayOffset)} ${pad2(c.hour)}:00`,
    detail: `${durationLabel(delta)} will pass while you are away. You get a report of what happened.`,
  };
}

/** Whole calendar days from the day of `nowTs` to the day of `ts`. */
export function calendarDaysBetween(nowTs: number, ts: number): number {
  const a = new Date(nowTs); a.setHours(12, 0, 0, 0);
  const b = new Date(ts); b.setHours(12, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / (24 * HOUR_MS));
}

/** "today 07:00", "tomorrow 07:00", "in 2 days (Fri 07:00)" for a delivery. */
export function arrivalPhrase(nowTs: number, ts: number): string {
  const d = new Date(ts);
  const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const n = calendarDaysBetween(nowTs, ts);
  if (n <= 0) return `today ${hhmm}`;
  if (n === 1) return `tomorrow ${hhmm}`;
  return `in ${n} days (${WEEKDAYS[d.getDay()]} ${hhmm})`;
}

/** The same on a small chip: "Today 07:00", "Fri 07:00". (No delivery is a week away, so the day's name is enough.) */
export function arrivalShort(nowTs: number, ts: number): string {
  const d = new Date(ts);
  return `${calendarDaysBetween(nowTs, ts) <= 0 ? 'Today' : WEEKDAYS[d.getDay()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
