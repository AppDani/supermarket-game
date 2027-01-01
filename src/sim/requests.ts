// What customers asked for, and where each request stands. Pure, no DOM.
// A request clears itself once its product has been on your shelves, in stock, for a full day.
import { PRODUCT_BY_ID, REQUEST_ITEMS } from './data';
import { boxedStock, incomingStock, okStock } from './engine';
import { supplierOf } from './suppliers';
import type { GameState } from './types';
import { arrivalPhrase } from './timejump';

export type ReqState = 'unavailable' | 'open' | 'empty' | 'inback' | 'boxed' | 'ordered' | 'planned' | 'onshelf';

export interface ReqRow {
  id: string;
  name: string;
  asked: number;
  lastTs?: number;
  state: ReqState;
  /** Short status the player reads, e.g. "Not stocked yet". */
  label: string;
  /** True when there is still something for the player to do. */
  open: boolean;
  action?: { label: string; act: string };
}
export interface HandledRow { id: string; name: string; asked: number; sold: number; ts: number; label: string }

export const REQUEST_RULE = 'A request clears itself once the product has been on your shelves, in stock, for a full day.';

export function requestState(s: GameState, id: string, now: number): { state: ReqState; label: string; action?: { label: string; act: string } } {
  const it = REQUEST_ITEMS.find((r) => r.id === id)!;
  if (!it.pid) return { state: 'unavailable', label: 'We do not sell this', action: { label: 'Dismiss', act: `dismissReq:${id}` } };
  const pid = it.pid;
  if (s.shelves.includes(pid) && okStock(s, pid) > 0) return { state: 'onshelf', label: 'On your shelves now' };
  const orders = s.orders.filter((o) => !o.arrived && o.lines.some((l) => l.pid === pid)).sort((a, b) => a.arriveTs - b.arriveTs);
  if (s.shelves.includes(pid)) {
    if (orders.length) return { state: 'ordered', label: `Ordered, arrives ${arrivalPhrase(now, orders[0].arriveTs)}` };
    return { state: 'empty', label: 'On the shelf but sold out', action: { label: 'Order it', act: 'tab:orders' } };
  }
  if (s.plan.includes(pid)) return { state: 'planned', label: 'Going on the shelf at 07:00' };
  if (boxedStock(s, pid) > 0) {
    const lot = s.lots.find((l) => l.pid === pid && l.boxed)!;
    return { state: 'boxed', label: 'Delivered, still in boxes', action: { label: 'Unpack it', act: `unpack:${supplierOf(lot)}` } };
  }
  if (orders.length && incomingStock(s, pid) > 0) return { state: 'ordered', label: `Ordered, arrives ${arrivalPhrase(now, orders[0].arriveTs)}` };
  if (okStock(s, pid) > 0) return { state: 'inback', label: 'In your back room, no shelf yet', action: { label: 'Stock it', act: `shelf:${pid}` } };
  return { state: 'open', label: 'Not stocked yet', action: { label: 'Order it', act: 'tab:orders' } };
}

/** Open requests first (most asked first), then the ones that are on their way or handled. */
export function requestList(s: GameState, now: number): { open: ReqRow[]; waiting: ReqRow[]; handled: HandledRow[] } {
  const rows: ReqRow[] = [];
  for (const it of REQUEST_ITEMS) {
    const asked = (s.requests[it.id] ?? 0) - (s.reqBase?.[it.id] ?? 0);
    if (asked <= 0) continue;
    const st = requestState(s, it.id, now);
    rows.push({ id: it.id, name: it.name, asked, lastTs: s.reqLast?.[it.id], ...st, open: !!st.action });
  }
  rows.sort((a, b) => b.asked - a.asked);
  const handled: HandledRow[] = (s.handled ?? []).map((h) => {
    const name = REQUEST_ITEMS.find((r) => r.id === h.id)?.name ?? h.id;
    const pname = PRODUCT_BY_ID[REQUEST_ITEMS.find((r) => r.id === h.id)?.pid ?? '']?.name.toLowerCase() ?? name;
    return { ...h, name, label: `Requests for ${pname}: handled, ${h.sold} sold since` };
  });
  return { open: rows.filter((r) => r.open), waiting: rows.filter((r) => !r.open), handled };
}
