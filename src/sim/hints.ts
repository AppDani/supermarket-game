// "What to do now": one obvious next step for the main screen. Pure, no DOM.
import { CHORE_COST, CLOSE_HOUR, OPEN_HOUR, PRODUCT_BY_ID, RUSH_COST } from './data';
import { boxedStock, canServe, incomingStock, isOpenHour, okStock } from './engine';
import { expiringSoon } from './expiry';
import type { GameState } from './types';

export interface Hint {
  id: string;
  text: string;
  /** Optional button: data-act string. */
  cta?: { label: string; act: string };
}

export function nextHint(s: GameState, now: number): Hint {
  const open = isOpenHour(now);
  if (!s.opened) return { id: 'open', text: 'Name your shop and open the doors.' };
  if (open && s.questions.length) return { id: 'question', text: 'A customer is waiting. Pick an answer below.' };
  const boxes = [...new Set(s.lots.filter((l) => l.boxed).map((l) => l.orderId))];
  if (boxes.length) {
    const names = s.lots.filter((l) => l.orderId === boxes[0] && l.boxed).map((l) => PRODUCT_BY_ID[l.pid].name).join(', ');
    return { id: 'unpack', text: `A delivery is sitting in boxes (${names}). Unpack it so it can be sold.`, cta: { label: 'Unpack it', act: `unpack:${boxes[0]}` } };
  }
  const skipped = s.standingLog?.[0];
  if (skipped && !skipped.ok && now - skipped.ts < 30 * 3600_000) {
    return { id: 'skipped', text: `${PRODUCT_BY_ID[skipped.pid].name} repeat order skipped: not enough cash for $${skipped.cost.toFixed(2)}.`, cta: { label: 'See money', act: 'tab:money' } };
  }
  const soon = expiringSoon(s, now).find((e) => e.badge.qty >= Math.max(3, PRODUCT_BY_ID[e.pid].goodDay * 0.1));
  if (soon) {
    const name = PRODUCT_BY_ID[soon.pid].name;
    const onShelf = s.shelves.includes(soon.pid);
    return onShelf
      ? { id: 'expiring', text: `Lower the price on ${name.toLowerCase()}: ${soon.badge.text}.`, cta: { label: `Lower ${name.toLowerCase()} price`, act: `fixprice:${soon.pid}` } }
      : { id: 'expiring', text: `${name} is not on a shelf and ${soon.badge.text}. Put it on a shelf.`, cta: { label: 'Set shelves', act: 'tab:shelves' } };
  }
  if (open && canServe(s, now) && s.energy >= RUSH_COST) return { id: 'serve', text: 'A queue is forming. Serve it yourself to sell more.', cta: { label: 'Serve the queue', act: 'serve' } };
  const onShelf = s.shelves.filter((p): p is string => !!p);
  const low = onShelf.find((pid) => okStock(s, pid) < PRODUCT_BY_ID[pid].goodDay * 0.3 && incomingStock(s, pid) + boxedStock(s, pid) === 0);
  if (low) return { id: 'order', text: `${PRODUCT_BY_ID[low].name} is running low and nothing is on the way.`, cta: { label: 'Order more', act: 'tab:orders' } };
  const emptyPlan = s.plan.filter((p) => !p).length;
  if (!open && emptyPlan > 0 && true) return { id: 'plan', text: `${emptyPlan === s.plan.length ? 'All shelves are' : emptyPlan + ' shelf spot' + (emptyPlan === 1 ? ' is' : 's are')} empty for tomorrow.`, cta: { label: 'Set shelves', act: 'tab:shelves' } };
  if (s.energy >= CHORE_COST && s.dirt >= 30) return { id: 'clean', text: 'The floor is getting dirty. Customers like a clean shop.', cta: { label: 'Clean the floors', act: 'clean' } };
  if (s.energy >= CHORE_COST && s.garbage >= 30) return { id: 'garbage', text: 'The garbage is piling up.', cta: { label: 'Take it out', act: 'garbage' } };
  if (!open) return { id: 'closed', text: `The shop is closed until ${String(OPEN_HOUR).padStart(2, '0')}:00. Good time to check your orders.`, cta: { label: 'Look at orders', act: 'tab:orders' } };
  return { id: 'wait', text: `All good. Customers are coming. The shop is open until ${CLOSE_HOUR}:00.` };
}
