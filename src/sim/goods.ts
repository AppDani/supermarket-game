// "Where are my goods": what stands between a product in stock and the customers, and the next step. Pure, no DOM.
// A product can be sold when it is unpacked AND has a shelf. Everything the screens say about that comes from here.
import { OPEN_HOUR, PRODUCTS } from './data';
import { boxedStock, boxGroups, type BoxGroup, isOpenHour, okStock, shelfChanges } from './engine';
import { expiryBadge, type ExpiryBadge } from './expiry';
import { member } from './staff';
import { calendarDaysBetween } from './timejump';
import { fit, named } from './words';
import type { GameState } from './types';

/** `on`: on a shelf that sells now (or, when closed, in the morning). `soon`: on a shelf from the next 07:00. `none`: nobody can buy it. */
export type Place = 'on' | 'soon' | 'none';
export function placeOf(s: GameState, pid: string, now: number): Place {
  const planned = s.plan.includes(pid);
  return s.shelves.includes(pid) && (planned || isOpenHour(now)) ? 'on' : planned ? 'soon' : 'none';
}
/** The ones that will have no shelf when the next changes are up: for goods that are still to come, and for filling empty spots. */
export const unshelved = (s: GameState, pids: string[]) => [...new Set(pids)].filter((p) => !s.plan.includes(p));

/** When a change to the shelves starts: "tomorrow at 07:00", "today at 07:00", or "right away" in the hour they are going up. */
export function startWord(s: GameState, now: number): string {
  if (shelfChanges(s, now).soon) return 'right away';
  const d = new Date(now); d.setHours(OPEN_HOUR, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return `${calendarDaysBetween(now, d.getTime()) <= 0 ? 'today' : 'tomorrow'} at 07:00`;
}

/** Priya opens the boxes herself: nothing for the player to do. */
export const priyaHere = (s: GameState, now: number) => { const m = member(s, 'priya'); return !!m && m.from <= now; };
/** Deliveries the player has to unpack. */
export const boxesWaiting = (s: GameState, now: number): BoxGroup[] => (priyaHere(s, now) ? [] : boxGroups(s));

export interface GoodsRow {
  pid: string; ok: number; boxed: number; place: Place;
  title: string; text: string; // the state in plain words
  boxes: BoxGroup[]; // what "Unpack" opens: everything from that supplier
  shelf: boolean; // needs "Put on a shelf"
  badge: ExpiryBadge | null;
  needs: boolean; // counted on the tab, and at the top of the list
}
/** Everything in stock with its state. What needs a step comes first, then what expires soon, then the rest. */
export function goodsList(s: GameState, now: number): GoodsRow[] {
  const groups = boxGroups(s), priya = priyaHere(s, now), open = isOpenHour(now), when = startWord(s, now);
  const rows = PRODUCTS.map((p) => ({ pid: p.id, ok: okStock(s, p.id), boxed: boxedStock(s, p.id) })).filter((r) => r.ok + r.boxed > 0).map((r): GoodsRow => {
    const place = placeOf(s, r.pid, now), leaves = place === 'on' && !s.plan.includes(r.pid), more = r.ok > 0 && r.boxed > 0, all = r.ok === 0;
    const title = place === 'none' ? (all ? 'In boxes, and no shelf yet' : 'No shelf yet') : all ? 'In boxes' : place === 'on' ? (open ? 'On sale now' : 'On the shelf, sells from 07:00') : when === 'right away' ? 'Going on a shelf now' : `Starts ${when.replace(' at', '')}`;
    const say = [
      place === 'none' ? `Nobody can buy ${fit(r.pid, 'it', 'them')} without a shelf.` : all && place === 'on' ? 'The shelf stays empty until you unpack.' : all ? `The shelf starts ${when}.` : leaves ? 'Comes off the shelf at 07:00.' : '',
      more ? `${r.boxed} ${place === 'on' ? 'more ' : ''}still in boxes.` : '',
      r.boxed && priya ? (open ? 'Priya is on it.' : 'Priya unpacks in the morning.') : '',
    ];
    const badge = expiryBadge(s, r.pid, now), shelf = place === 'none';
    return { ...r, place, title, text: say.filter(Boolean).join(' '), boxes: r.boxed ? groups.filter((g) => g.goods.some((l) => l.pid === r.pid)) : [], shelf, badge, needs: shelf || (r.boxed > 0 && !priya) || !!badge };
  });
  const step = (r: GoodsRow) => (r.shelf || (r.boxed > 0 && !priya) ? 0 : r.badge ? 1 : r.place === 'soon' ? 2 : 3);
  const name = (r: GoodsRow) => PRODUCTS.findIndex((p) => p.id === r.pid);
  return rows.sort((a, b) => step(a) - step(b) || (a.badge?.days ?? 9) - (b.badge?.days ?? 9) || (b.badge?.qty ?? 0) - (a.badge?.qty ?? 0) || name(a) - name(b));
}
export const goodsNeeding = (s: GameState, now: number) => goodsList(s, now).filter((r) => r.needs).length;

export const noShelfLine = (pids: string[]) => (pids.length ? `${named(pids)} ${fit(pids, 'has', 'have')} no shelf yet.` : '');
/** After unpacking: what of these products is on sale now, what starts at 07:00, and what has no shelf. */
export function whereNow(s: GameState, now: number, pids: string[]): { text: string; noShelf: string[] } {
  const at = (x: Place) => pids.filter((p) => placeOf(s, p, now) === x), on = at('on'), soon = at('soon'), noShelf = at('none'), open = isOpenHour(now), out: string[] = [];
  const sells = open ? on : pids.filter((p) => !noShelf.includes(p));
  if (sells.length) out.push(open ? `${named(sells)} ${fit(sells, 'is', 'are')} on sale.` : `${named(sells)} ${fit(sells, 'sells', 'sell')} from 07:00.`);
  if (open && soon.length) out.push(`${named(soon)} ${fit(soon, 'starts', 'start')} ${startWord(s, now)}.`);
  if (noShelf.length) out.push(noShelfLine(noShelf));
  return { text: out.join(' '), noShelf };
}

export interface Placed { placed: { pid: string; slot: number }[]; left: string[]; msg: string }
/** Put products on empty shelf spots, from the next 07:00. It never takes another product off: without an empty spot they come back in `left`. */
export function putOnShelves(s: GameState, now: number, pids: string[]): Placed {
  const placed: Placed['placed'] = [], left: string[] = [];
  for (const pid of unshelved(s, pids)) {
    const before = s.shelves.indexOf(pid), slot = before >= 0 && s.plan[before] === null ? before : s.plan.indexOf(null);
    if (slot < 0) { left.push(pid); continue; }
    s.plan[slot] = pid;
    placed.push({ pid, slot });
  }
  const ids = placed.map((x) => x.pid), nums = placed.map((x) => x.slot + 1), boxed = ids.filter((p) => okStock(s, p) === 0 && boxedStock(s, p) > 0), out: string[] = [];
  if (ids.length) out.push(ids.length === 1 ? `${named(ids)} ${fit(ids, 'goes', 'go')} on shelf ${nums[0]} ${startWord(s, now)}.` : `${named(ids, 9)} go on shelves ${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]} ${startWord(s, now)}.`);
  if (boxed.length) out.push(`${named(boxed)} ${fit(boxed, 'is', 'are')} still in boxes: unpack ${fit(boxed, 'it', 'them')} before then.`);
  if (ids.length && left.length) out.push(`No empty spot for ${named(left)}.`);
  return { placed, left, msg: out.join(' ') };
}
