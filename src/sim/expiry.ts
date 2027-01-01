// Shelf life made visible. Stock is kept in batches (lots) with an expiry time; the oldest batch is always sold first.
// A batch that arrives at 07:00 and lasts N days is thrown out at 07:00 on day N, so its last selling day is the day before.
import { atHour, dateNo } from './clock';
import { OPEN_HOUR, PRODUCT_BY_ID } from './data';
import type { GameState, Lot } from './types';
import { calendarDaysBetween } from './timejump';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Lasts 4 days", "Lasts 1 day" or "Long life". */
export function lifeLabel(pid: string): string {
  const n = PRODUCT_BY_ID[pid].lasts;
  return n === null ? 'Long life' : `Lasts ${n} day${n === 1 ? '' : 's'}`;
}

/** The last day the shop can still sell a batch with this expiry time (the shop opens at 07:00). */
export function lastSellingDay(exp: number): number {
  const d = new Date(exp - 1);
  if (d.getHours() < OPEN_HOUR) d.setDate(d.getDate() - 1);
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

export type ExpiryWhen = { days: number; text: string };
/** "today", "tomorrow" or a weekday name: the last day this batch can be sold. */
export function expiryWhen(now: number, exp: number): ExpiryWhen {
  const days = Math.max(0, calendarDaysBetween(now, lastSellingDay(exp)));
  return { days, text: days === 0 ? 'today' : days === 1 ? 'tomorrow' : WEEKDAYS[new Date(lastSellingDay(exp)).getDay()] };
}

/** For a delivery: "Will last until Fri". Null for long-life goods. */
export function lastsUntil(pid: string, arriveTs: number): string | null {
  const n = PRODUCT_BY_ID[pid].lasts;
  if (n === null) return null;
  return `Will last until ${WEEKDAYS[new Date(atHour(dateNo(arriveTs) + n - 1, 12)).getDay()]}`;
}

export interface Batch { qty: number; exp: number | null; boxed: boolean; when?: ExpiryWhen }

/** Batches of one product, grouped by expiry day, soonest first. Long-life stock goes last. */
export function batchesOf(s: GameState, pid: string, now: number): Batch[] {
  const groups = new Map<string, Batch>();
  for (const l of s.lots as Lot[]) {
    if (l.pid !== pid || l.qty <= 0) continue;
    const day = l.exp === null ? 'none' : String(lastSellingDay(l.exp));
    const key = `${day}:${l.boxed ? 'b' : 'o'}`;
    const g = groups.get(key);
    if (g) { g.qty += l.qty; g.exp = l.exp === null ? null : Math.min(g.exp ?? l.exp, l.exp); } else groups.set(key, { qty: l.qty, exp: l.exp, boxed: l.boxed });
  }
  const out = [...groups.values()];
  for (const b of out) if (b.exp !== null) b.when = expiryWhen(now, b.exp);
  return out.sort((a, b) => (a.exp ?? Infinity) - (b.exp ?? Infinity));
}

export interface ExpiryBadge { qty: number; days: 0 | 1; text: string }
/** What is closest to expiring for this product, only if it is today or tomorrow. */
export function expiryBadge(s: GameState, pid: string, now: number): ExpiryBadge | null {
  let today = 0, tomorrow = 0;
  for (const b of batchesOf(s, pid, now)) {
    if (!b.when) continue;
    if (b.when.days === 0) today += b.qty; else if (b.when.days === 1) tomorrow += b.qty;
  }
  if (today > 0) return { qty: today, days: 0, text: `${today} expire today` };
  if (tomorrow > 0) return { qty: tomorrow, days: 1, text: `${tomorrow} expire tomorrow` };
  return null;
}

/** Products with stock that expires today or tomorrow, most urgent first. */
export function expiringSoon(s: GameState, now: number): { pid: string; badge: ExpiryBadge }[] {
  const out: { pid: string; badge: ExpiryBadge }[] = [];
  for (const pid of new Set(s.lots.map((l) => l.pid))) {
    const badge = expiryBadge(s, pid, now);
    if (badge) out.push({ pid, badge });
  }
  return out.sort((a, b) => a.badge.days - b.badge.days || b.badge.qty - a.badge.qty);
}
