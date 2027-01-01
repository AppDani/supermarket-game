// What the "Your reputation" panel says. Pure, no DOM. The points always come from judgeDay (through tonight) or from what the closing saved.
import { CHORE_COST, GOOD_DAY_CUSTOMERS, PRODUCT_BY_ID, REQUEST_ITEMS, STAFF_BY_ID, SUPPLIER_BY_ID } from './data';
import { boxGroups, CLEAN_BELOW, demand, FILTHY, incomingStock, okStock, repDraw, tonight } from './engine';
import { member, onShift } from './staff';
import { requestState } from './requests';
import { fit } from './words';
import type { GameState, RepAnswer, RepCause, RepClosing, StaffId } from './types';

export interface RepRow { id: string; pts: number; title: string; text?: string; action?: { label: string; act: string; energy?: number } }

const NAMES: Record<RepCause, string> = {
  empty: 'Empty shelves', full: 'Full shelves', pricey: 'High prices', fair: 'Fair prices', dirty: 'Dirty floor', clean: 'Clean floor', garbage: 'Full garbage',
  boxes: 'Deliveries left in boxes', asked: 'People found what they had asked for', cashier: 'Regulars like Tomás at the till',
};
const ORDER: RepCause[] = ['empty', 'full', 'pricey', 'fair', 'dirty', 'clean', 'garbage', 'boxes', 'asked', 'cashier'];
const tenth = (v: number) => Math.round(v * 10) / 10;
/** "+1", "−0.5", "0" */
export const points = (v: number) => { const x = tenth(v); return x > 0 ? `+${x}` : x < 0 ? `−${Math.abs(x)}` : '0'; };

/** What the value does to the number of customers: the same rule the shop runs on. */
export function repEffect(s: GameState): { pct: number; people: number; text: string } {
  const pct = Math.round((repDraw(s.rep) - 1) * 100), people = Math.round(GOOD_DAY_CUSTOMERS * repDraw(s.rep));
  const text = (pct === 0 ? `As many customers as a shop with 50 points: about ${people} on a normal day.`
    : `About ${Math.abs(pct)}% ${pct > 0 ? 'more' : 'fewer'} customers than a shop with 50 points: about ${people} on a normal day instead of ${GOOD_DAY_CUSTOMERS}.`)
    + (s.dirt > FILTHY ? ' The dirty floor keeps some of them away as well.' : '');
  return { pct, people, text };
}

/** Why the sum of the lines and the change can differ. */
function capNote(why: Partial<Record<RepCause, number>>, from: number, to: number): string {
  const { cashier = 0, ...rest } = why, sum = Object.values(rest).reduce((a, b) => a + b, 0);
  if (sum < -4) return 'One day never costs more than 4 points.';
  if (sum > 3) return `One day never brings more than 3 points${cashier ? ', and Tomás on top' : ''}.`;
  return Math.abs(to - from - sum - cashier) > 0.01 ? (to >= 100 ? '100 is the most you can have.' : '0 is the least you can have.') : '';
}

export interface ClosingView { ts: number; from: number; to: number; rows: RepRow[]; note: string }
export function closingView(c: RepClosing): ClosingView {
  return { ts: c.ts, from: c.from, to: c.to, note: capNote(c.why, c.from, c.to), rows: ORDER.filter((k) => c.why[k]).map((k) => ({ id: k, pts: c.why[k]!, title: NAMES[k] })) };
}

/** One answer that moved the reputation, in words. */
export function answerLine(a: RepAnswer): string {
  const item = PRODUCT_BY_ID[a.item ?? '']?.name ?? REQUEST_ITEMS.find((x) => x.id === a.item)?.name ?? 'something';
  const say: Record<RepAnswer['k'], string> = {
    fresh: 'You said the bread is from today, and it was', stale: 'You said the bread is from today, and it was not', honest: 'You were honest about yesterday\'s bread',
    fairprice: `You stood by your price for ${item.toLowerCase()}`, highprice: `Your price for ${item.toLowerCase()} was too high for a customer`, discount: `You took 10% off ${item.toLowerCase()}`,
    request: `You helped a customer who asked for ${item}`, sentaway: `You sent a customer who asked for ${item} to Crane's Market`, staff: `Your answer to ${STAFF_BY_ID[a.item as StaffId]?.name ?? 'an employee'}`,
  };
  return say[a.k];
}

export type TonightView = { state: 'done' | 'nobody' } | { state: 'open'; customers: number; early: boolean; from: number; to: number; d: number; rows: RepRow[]; note: string };
/** "If you closed now": every point of the day, what it is about, and what to do where a point is lost or missed. */
export function tonightView(s: GameState, now: number): TonightView {
  const j = tonight(s, now);
  if (j.state !== 'open') return j;
  const { why } = j, T = s.today, rows: RepRow[] = [], early = T.customers < EARLY;
  const on = s.shelves.filter((p): p is string => !!p), people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

  // shelves
  const missed = Math.round((T.lost / Math.max(1, T.sales + T.lost)) * 100), shelf = why.empty ?? why.full ?? 0;
  const gone = on.filter((p) => okStock(s, p) === 0).sort((a, b) => PRODUCT_BY_ID[b].goodDay * s.prices[b] - PRODUCT_BY_ID[a].goodDay * s.prices[a]);
  const r: RepRow = { id: 'shelves', pts: shelf, title: shelf > 0 ? 'Full shelves' : shelf < 0 ? 'Empty shelves' : 'Shelves', text: shelf > 0 ? 'Almost nobody missed anything.' : missed > 0 ? `${missed}% of what people wanted was not there.` : 'People bought very little: too few shelves have goods.' };
  if (shelf <= 0) {
    if (shelf === 0) r.text += ' Under 3% brings a point.';
    const p = gone[0], box = p && boxGroups(s).find((g) => g.goods.some((l) => l.pid === p));
    if (box) { r.text += ` ${PRODUCT_BY_ID[p].name} ${fit(p, 'is', 'are')} still in boxes.`; r.action = { label: 'Unpack', act: `unpack:${box.supplier}`, energy: box.cost }; }
    else if (p) { r.text += ` ${gone.length > 1 ? `${gone.length} shelves are sold out, first of all ${PRODUCT_BY_ID[p].name}` : `${PRODUCT_BY_ID[p].name} ${fit(p, 'is', 'are')} sold out`}${incomingStock(s, p) ? ', more is on the way' : ''}.`; r.action = { label: 'Get more', act: `getmore:${p}` }; }
    else if (s.plan.some((x) => !x)) { r.text += ' Some shelves have no product.'; r.action = { label: 'Set shelves', act: 'tab:shelves' }; }
    else r.text += ' Nothing is sold out now: every sale makes it better.';
  }
  rows.push(r);

  // prices
  const ratio = T.sales > 0 ? T.priceWeighted / T.sales : 1, over = ratio > 1 ? Math.ceil((ratio - 1) * 100 - 1e-9) : Math.round((ratio - 1) * 100), price = why.pricey ?? why.fair ?? 0;
  const pr: RepRow = { id: 'prices', pts: price, title: price > 0 ? 'Fair prices' : price < 0 ? 'High prices' : 'Prices', text: T.sales <= 0 ? 'Nothing is sold yet.' : over > 0 ? `About ${over}% above the usual price.` : over < 0 ? `About ${-over}% below the usual price.` : 'About the usual price.' };
  if (price <= 0 && T.sales > 0) {
    if (ratio <= 1.02) pr.text += ' But people found too little to buy for a point.';
    else {
      if (price === 0) pr.text += ' Up to 2% brings a point.';
      const felt = (p: string) => demand(s, p).felt / PRODUCT_BY_ID[p].usual;
      const top = on.filter((p) => s.plan.includes(p)).sort((a, b) => felt(b) - felt(a))[0];
      if (top && felt(top) > 1.02) { pr.text += ` ${PRODUCT_BY_ID[top].name} ${fit(top, 'is', 'are')} the furthest above.`; pr.action = { label: 'Lower price', act: `fixprice:${top}` }; }
      else pr.text += ' Your prices are fine now: every sale makes it better.';
    }
  }
  rows.push(pr);

  // floor, garbage, boxes
  const gus = member(s, 'gus') && onShift(s, 'gus', now) ? ' Gus is on it.' : '', floor = why.dirty ?? why.clean ?? 0, dirt = Math.round(s.dirt), garbage = Math.round(s.garbage);
  rows.push({ id: 'floor', pts: floor, title: floor > 0 ? 'Clean floor' : floor < 0 ? 'Dirty floor' : 'Floor', text: `Dirt ${dirt}%.${floor > 0 ? '' : ` Under ${CLEAN_BELOW}% brings a point.${gus}`}`, ...(floor > 0 ? {} : { action: { label: 'Clean', act: 'clean', energy: CHORE_COST } }) });
  if (why.garbage || garbage >= 60) rows.push({ id: 'garbage', pts: why.garbage ?? 0, title: why.garbage ? 'Full garbage' : 'Garbage', text: `Garbage ${garbage}%. From 80% it costs a point.${gus}`, action: { label: 'Take out', act: 'garbage', energy: CHORE_COST } });
  const g = boxGroups(s);
  if (why.boxes) { const n = g.reduce((a, x) => a + x.orders.length, 0); rows.push({ id: 'boxes', pts: why.boxes, title: NAMES.boxes, text: g.length === 1 ? `${n === 1 ? 'One delivery' : `${n} deliveries`} from ${SUPPLIER_BY_ID[g[0].supplier].person}.` : `${n} deliveries, from ${g.map((x) => SUPPLIER_BY_ID[x.supplier].person).join(' and ')}.`, action: { label: 'Unpack', act: `unpack:${g[0].supplier}`, energy: g[0].cost } }); }

  // requests: three people or more asked
  const wish = REQUEST_ITEMS.filter((it) => it.pid && (s.requests[it.id] ?? 0) >= 3).sort((a, b) => s.requests[b.id] - s.requests[a.id]);
  const there = wish.find((it) => s.shelves.includes(it.pid!) && okStock(s, it.pid!) > 0)?.pid ?? '';
  if (why.asked) rows.push({ id: 'asked', pts: why.asked, title: NAMES.asked, text: `${PRODUCT_BY_ID[there].name} ${fit(there, 'is', 'are')} on the shelf.` });
  else if (wish[0]) {
    const it = wish[0], st = requestState(s, it.id, now), act = st.action;
    rows.push({ id: 'asked', pts: 0, title: `Wanted: ${it.name}`, text: `${people(s.requests[it.id])} asked. On the shelf it brings a point. ${st.label}.`, ...(act ? { action: act.act === 'tab:orders' ? { label: act.label, act: `getmore:${it.pid}` } : act.act.startsWith('unpack') ? { ...act, label: 'Unpack', energy: g.find((x) => act.act === `unpack:${x.supplier}`)?.cost } : act } : {}) });
  }
  if (why.cashier) rows.push({ id: 'cashier', pts: why.cashier, title: NAMES.cashier });
  return { state: 'open', customers: j.customers, early, from: s.rep, to: j.to, d: j.d, rows, note: capNote(why, s.rep, j.to) };
}
/** Fewer customers than this: one of them more or less can still turn the shelves and the prices. */
export const EARLY = 15;
