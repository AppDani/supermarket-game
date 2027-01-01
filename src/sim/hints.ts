// "What to do now": one obvious next step for the main screen. Pure, no DOM.
import { CHORE_COST, CLOSE_HOUR, OPEN_HOUR, PRODUCTS, PRODUCT_BY_ID, RUSH_COST, STAFF_BY_ID, SUPPLIER_BY_ID } from './data';
import { boxedStock, canServe, incomingStock, isOpenHour, okStock, traffic } from './engine';
import { batchesOf, expiringSoon } from './expiry';
import { lastDay, member } from './staff';
import { boxesWaiting, unshelved } from './goods';
import { fit, named } from './words';
import type { GameState } from './types';

export interface Hint {
  id: string;
  text: string;
  /** Optional button: data-act string. */
  cta?: { label: string; act: string };
}

/**
 * Priya looks further ahead than the "expires today or tomorrow" badges: food with two or three selling days left that will not
 * sell in time at the shop's present speed. The biggest problem first, or null.
 */
export function priyaWarning(s: GameState, now: number): { pid: string; qty: number; day: string; text: string } | null {
  const m = member(s, 'priya');
  if (!m || m.from > now) return null;
  let best: { pid: string; qty: number; day: string; text: string; cost: number } | null = null;
  for (const pid of new Set(s.lots.map((l) => l.pid))) {
    const p = PRODUCT_BY_ID[pid];
    const perDay = s.shelves.includes(pid) ? p.goodDay * Math.max(0.3, traffic(s)) : 0;
    let have = 0;
    for (const b of batchesOf(s, pid, now)) {
      if (!b.when || b.when.days > 2) break;
      have += b.qty;
      const over = Math.round(have - perDay * (b.when.days + 0.5));
      if (b.when.days === 2 && over >= Math.max(5, p.goodDay * 0.2) && (!best || over * p.cost > best.cost)) {
        best = { pid, qty: over, day: b.when.text, cost: over * p.cost, text: `Priya says: about ${over} ${p.name.toLowerCase()} will not sell by ${b.when.text}. Lower the price, or order less.` };
      }
    }
  }
  return best;
}

export function nextHint(s: GameState, now: number): Hint {
  const open = isOpenHour(now);
  if (!s.opened) return { id: 'open', text: 'Name your shop and open the doors.' };
  if (open && s.questions.length) return { id: 'question', text: 'A customer is waiting. Pick an answer below.' };
  const here = (id: 'priya' | 'gus') => { const m = member(s, id); return !!m && m.from <= now; }; // they do these jobs themselves: no need to send the player
  const box = boxesWaiting(s, now)[0];
  if (box) {
    const names = box.goods.map((l) => PRODUCT_BY_ID[l.pid].name).join(', '), n = box.orders.length, who = SUPPLIER_BY_ID[box.supplier].person;
    return n === 1 ? { id: 'unpack', text: `A delivery is sitting in boxes (${names}). Unpack it so it can be sold.`, cta: { label: 'Unpack it', act: `unpack:${box.supplier}` } }
      : { id: 'unpack', text: `${n} deliveries from ${who} are sitting in boxes (${names}). Unpack them together.`, cta: { label: 'Unpack them', act: `unpack:${box.supplier}` } };
  }
  // Unpacked, but nobody can buy it, while a spot is empty. (Not for a few left-over pieces.)
  const idle = unshelved(s, PRODUCTS.map((p) => p.id)).filter((p) => okStock(s, p) >= Math.max(3, PRODUCT_BY_ID[p].goodDay * 0.1) && !(open && s.shelves.includes(p)))
    .sort((a, b) => (PRODUCT_BY_ID[a].lasts ?? 999) - (PRODUCT_BY_ID[b].lasts ?? 999)); // (what spoils first gets the first spot)
  const free = s.plan.filter((p) => !p).length;
  if (idle.length && free && free < s.plan.length) return { id: 'noshelf', text: `${named(idle)} ${fit(idle, 'has', 'have')} no shelf yet, so nobody can buy ${fit(idle, 'it', 'them')}. ${free === 1 ? 'One shelf spot is' : `${free} shelf spots are`} empty.`, cta: { label: 'Put on a shelf', act: `shelf:${idle.join(',')}` } };
  const skipped = s.standingLog?.[0];
  if (skipped && !skipped.ok && now - skipped.ts < 30 * 3600_000) {
    return { id: 'skipped', text: `${PRODUCT_BY_ID[skipped.pid].name} repeat order skipped: not enough cash for $${skipped.cost.toFixed(2)}.`, cta: { label: 'See money', act: 'tab:money' } };
  }
  const soon = expiringSoon(s, now).find((e) => e.badge.qty >= Math.max(3, PRODUCT_BY_ID[e.pid].goodDay * 0.1));
  if (soon) {
    const name = PRODUCT_BY_ID[soon.pid].name;
    const onShelf = s.shelves.includes(soon.pid) || s.plan.includes(soon.pid);
    if (open && !s.shelves.includes(soon.pid) && onShelf && soon.badge.days === 0) return { id: 'expiring', text: `${name} ${fit(soon.pid, 'goes', 'go')} on a shelf tomorrow, but ${soon.badge.text}.`, cta: { label: 'See shelves', act: 'tab:shelves' } };
    return onShelf
      ? { id: 'expiring', text: `${here('priya') ? 'Priya says: lower' : 'Lower'} the price on ${name.toLowerCase()}: ${soon.badge.text}.`, cta: { label: `Lower ${name.toLowerCase()} price`, act: `fixprice:${soon.pid}` } }
      : { id: 'expiring', text: `${name} ${fit(soon.pid, 'is', 'are')} not on a shelf and ${soon.badge.text}. Put ${fit(soon.pid, 'it', 'them')} on a shelf.`, cta: { label: 'Put on a shelf', act: `shelf:${soon.pid}` } };
  }
  const warn = priyaWarning(s, now);
  if (warn) return { id: 'expiring', text: warn.text, cta: s.shelves.includes(warn.pid) ? { label: `Lower ${PRODUCT_BY_ID[warn.pid].name.toLowerCase()} price`, act: `fixprice:${warn.pid}` } : s.plan.includes(warn.pid) ? { label: 'Set shelves', act: 'tab:shelves' } : { label: 'Put on a shelf', act: `shelf:${warn.pid}` } };
  if (open && canServe(s, now) && s.energy >= RUSH_COST) return { id: 'serve', text: 'A queue is forming. Serve it yourself to sell more.', cta: { label: 'Serve the queue', act: 'serve' } };
  const onShelf = s.shelves.filter((p): p is string => !!p);
  const low = onShelf.find((pid) => okStock(s, pid) < PRODUCT_BY_ID[pid].goodDay * 0.3 && incomingStock(s, pid) + boxedStock(s, pid) === 0);
  if (low && open && okStock(s, low) === 0) return { id: 'order', text: `${PRODUCT_BY_ID[low].name} ${fit(low, 'is', 'are')} sold out and nothing is on the way.`, cta: { label: 'Get more', act: `getmore:${low}` } };
  if (low) return { id: 'order', text: `${PRODUCT_BY_ID[low].name} ${fit(low, 'is', 'are')} running low and nothing is on the way.`, cta: { label: 'Order more', act: 'tab:orders' } };
  const leaving = s.staff?.find((m) => m.notice !== undefined);
  if (leaving) return { id: 'notice', text: `${STAFF_BY_ID[leaving.id].name} gave notice. Last day: ${lastDay(leaving)}.`, cta: { label: 'See staff', act: 'staff' } };
  const emptyPlan = s.plan.filter((p) => !p).length;
  if (!open && emptyPlan > 0 && true) return { id: 'plan', text: `${emptyPlan === s.plan.length ? 'All shelves are' : emptyPlan + ' shelf spot' + (emptyPlan === 1 ? ' is' : 's are')} empty for tomorrow.`, cta: { label: 'Set shelves', act: 'tab:shelves' } };
  if (s.energy >= CHORE_COST && s.dirt >= 30 && !here('gus')) return { id: 'clean', text: 'The floor is getting dirty. Customers like a clean shop.', cta: { label: 'Clean the floors', act: 'clean' } };
  if (s.energy >= CHORE_COST && s.garbage >= 30 && !here('gus')) return { id: 'garbage', text: 'The garbage is piling up.', cta: { label: 'Take it out', act: 'garbage' } };
  if (!open) return { id: 'closed', text: `The shop is closed until ${String(OPEN_HOUR).padStart(2, '0')}:00. Good time to check your orders.`, cta: { label: 'Look at orders', act: 'tab:orders' } };
  return { id: 'wait', text: `All good. Customers are coming. The shop is open until ${CLOSE_HOUR}:00.` };
}
