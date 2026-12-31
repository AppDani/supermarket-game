// The rival: Vic Crane, Crane's Market, the bigger shop across the street. Plain functions, no DOM, no wall clock.
//
// His prices are not stored. They follow from the shop's seed and the day number, so a reload, an old save or a jump of a week
// always gives the same prices, and nothing can get out of step. Everything reads them through cranePrice().
// The way in for a price war (a surprise, the next step): keep "from day, to day, products, factor" in the save and apply it in cranePrice().
import { CRANE, HIDDEN_MARGIN, PRODUCTS, PRODUCT_BY_ID } from './data';
import { hash, mulberry32 } from './rng';
import type { GameState } from './types';

const index: Record<string, number> = Object.fromEntries(PRODUCTS.map((p, i) => [p.id, i]));
const nickel = (n: number) => Math.round(n * 20) / 20;

/** He goes over his prices every CRANE.every days; this is how often he has done that by `day`. */
const round = (s: GameState, day: number) => Math.floor((day + (hash(s.seed, 901) % CRANE.every)) / CRANE.every);
const changesIn = (s: GameState, i: number, r: number) => r === 0 || mulberry32(hash(s.seed, 902, i, r))() < CRANE.share;

/** What Crane's Market asks for a product on a shop day (today when left out). */
export function cranePrice(s: GameState, pid: string, day = s.dayNo): number {
  const i = index[pid];
  let r = round(s, day);
  while (!changesIn(s, i, r)) r--; // the last time he changed this one
  const f = CRANE.low + (CRANE.high - CRANE.low) * mulberry32(hash(s.seed, 903, i, r))();
  return nickel(PRODUCT_BY_ID[pid].usual * f);
}
/** The products whose price he changed today. */
export const craneChanged = (s: GameState): string[] => (s.dayNo === 0 ? [] : PRODUCTS.map((p) => p.id).filter((id) => cranePrice(s, id) !== cranePrice(s, id, s.dayNo - 1)));

export interface Pull { lost: number; won: number }
/**
 * What the comparison with Crane does to the demand for one product: the share of the sales that goes to him (`lost`),
 * or the extra share you win from him (`won`). A few percent of difference nobody notices. Being closer is in the numbers already;
 * a clean shop and a good reputation keep more people with you.
 */
export function cranePull(s: GameState, pid: string, price: number): Pull {
  const gap = price / cranePrice(s, pid) - 1;
  if (gap > HIDDEN_MARGIN) {
    const loyal = CRANE.repHolds * (s.rep / 100) + (s.dirt < 25 && s.garbage < 45 ? CRANE.cleanHolds : 0);
    return { lost: Math.min(CRANE.mostLost, CRANE.pull * (gap - HIDDEN_MARGIN)) * (1 - loyal), won: 0 };
  }
  return { lost: 0, won: gap < -HIDDEN_MARGIN ? Math.min(CRANE.mostWon, CRANE.win * (-gap - HIDDEN_MARGIN)) : 0 };
}

export type Stand = 'dearer' | 'same' | 'cheaper';
/** Your price next to his: in money and in words. Within a few percent it counts as about the same. */
export function compare(s: GameState, pid: string): { crane: number; diff: number; pct: number; stand: Stand } {
  const crane = cranePrice(s, pid), diff = Math.round((s.prices[pid] - crane) * 100) / 100, gap = s.prices[pid] / crane - 1;
  return { crane, diff, pct: Math.round(gap * 100), stand: gap > HIDDEN_MARGIN ? 'dearer' : gap < -HIDDEN_MARGIN ? 'cheaper' : 'same' };
}

// ---------- what he says ----------
const REMARKS: Record<'over' | 'under' | 'close' | 'none', string[]> = {
  over: ['Your customers ask me for directions to the bread. I tell them.', 'Keep those prices. My car park is filling up nicely.', 'I would send you a thank-you card, but you would frame it.'],
  under: ['Cheap today. I give it a month.', 'You are giving it away. I can wait longer than you can.', 'My accountant drove past your window and laughed. Then he bought milk.'],
  close: ['Small shop. Sensible prices. I had hoped for worse.', 'We could both do this for years.', 'You did your homework. Annoying.'],
  none: ['Empty shelves, I hear. Mine are not.'],
};
/** A dry remark that fits today's prices; it stays the same all day. */
export function craneRemark(s: GameState): string {
  const mine = s.shelves.filter((p): p is string => !!p).map((p) => compare(s, p).stand);
  const n = (x: Stand) => mine.filter((y) => y === x).length;
  const kind = !mine.length ? 'none' : n('dearer') > mine.length * 0.4 ? 'over' : n('cheaper') > mine.length * 0.4 ? 'under' : 'close';
  return REMARKS[kind][hash(s.seed, s.dayNo, 904) % REMARKS[kind].length];
}
