// The three suppliers: Marta (Hillside Wholesale), Dex (Dockside Discount), Noor (Greenway Farms). Plain functions, no DOM, no wall clock.
// Prices, arrival times, how it goes with each of them, bargaining, and what came short. Everything random is seeded.
import {
  ASKS, BARGAIN_MIN, DAY_MS, HOME_SUPPLIER, NOW_MIN, NOW_PCT, OPEN_HOUR, PRODUCT_BY_ID, QUALITY_DRAW, QUALITY_PRICE, REL_START, SHORT_CHANCE, SHORT_FREE_PCT, SHORT_MAX, SHORT_MIN, SHORT_PER_PCT,
  SUPPLIERS, SUPPLIER_BY_ID,
} from './data';
import { hash, mulberry32 } from './rng';
import type { Deal, GameState, Order, Short, SupplierId, SupplierTie } from './types';

const cents = (n: number) => Math.round(n * 100) / 100;
export type Line = { pid: string; qty: number };

/** Which supplier a batch, an order or a repeat order is from: nothing noted (older saves) or an unknown name means Hillside. */
export const supplierOf = (x: { supplier?: string } | undefined): SupplierId => (x?.supplier && x.supplier in SUPPLIER_BY_ID ? (x.supplier as SupplierId) : HOME_SUPPLIER);
export const sells = (sup: SupplierId, pid: string) => { const c = SUPPLIER_BY_ID[sup].cats; return !c || c.includes(PRODUCT_BY_ID[pid].cat); };
/** Price on the list, for one. */
export const listPrice = (sup: SupplierId, pid: string) => (sup === HOME_SUPPLIER ? PRODUCT_BY_ID[pid].cost : cents(PRODUCT_BY_ID[pid].cost * SUPPLIER_BY_ID[sup].factor[PRODUCT_BY_ID[pid].fresh ? 'fresh' : 'other']));

/** When something ordered now arrives, always at 07:00. */
export function arrivesAt(now: number, sup: SupplierId, pid: string): number {
  const x = SUPPLIER_BY_ID[sup], fresh = PRODUCT_BY_ID[pid].fresh, d = new Date(now);
  d.setHours(OPEN_HOUR, 0, 0, 0);
  if (fresh) { // on the first, or the second, morning from now
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    d.setDate(d.getDate() + x.freshMorning - 1);
  } else d.setDate(d.getDate() + x.otherDays);
  return d.getTime();
}

// ---------- quality ----------

/** What a price feels like to customers: for better food they accept more without minding. */
export function feltPrice(sup: SupplierId, price: number, fair: number): number {
  return sup === 'greenway' && price > fair ? Math.max(fair, price / QUALITY_PRICE) : price;
}
export const qualityDraw = (sup: SupplierId) => (sup === 'greenway' ? QUALITY_DRAW : 1);

// ---------- deliveries that come short ----------

/** Chance that a delivery comes incomplete; a hard-won discount raises it. */
export const shortRisk = (sup: SupplierId, pct = 0) => (sup === 'dockside' ? cents(SHORT_CHANCE + Math.max(0, pct - SHORT_FREE_PCT) * SHORT_PER_PCT) : 0);
/** What is missing when this order arrives, or null. Decided by the seed and the order number, so nothing changes it. */
export function shortOf(s: GameState, o: Order): Short | null {
  const rng = mulberry32(hash(s.seed, 951, o.id));
  if (!o.shortRisk || rng() >= o.shortRisk) return null;
  const part = SHORT_MIN + (SHORT_MAX - SHORT_MIN) * rng();
  let lines = o.lines.map((l) => ({ pid: l.pid, qty: Math.round(l.qty * part) })).filter((l) => l.qty > 0);
  if (!lines.length) lines = [{ pid: o.lines[0].pid, qty: 1 }];
  const refund = cents(lines.reduce((a, m) => a + m.qty * o.lines.find((l) => l.pid === m.pid)!.unitCost, 0));
  return { lines, refund };
}

// ---------- how it goes with them ----------

const NEW: SupplierTie = { rel: REL_START, why: [], orders: 0 };
export const tie = (s: GameState, sup: SupplierId): SupplierTie => s.ties?.[sup] ?? NEW;
const ownTie = (s: GameState, sup: SupplierId): SupplierTie => ((s.ties ??= {})[sup] ??= { ...NEW, why: [] });

function feel(t: SupplierTie, id: string, d: number, ts: number) {
  const was = t.rel;
  t.rel = cents(Math.max(0, Math.min(100, t.rel + d)));
  if (t.rel === was) return;
  if (t.why[0]?.id === id) { t.why[0].d = cents(t.why[0].d + t.rel - was); t.why[0].ts = ts; return; }
  t.why.unshift({ id, d: cents(t.rel - was), ts });
  if (t.why.length > 6) t.why.length = 6;
}
/** Each shop day with an order brings you a little closer, less the closer you already are. */
const PER_ORDER: Record<SupplierId, number> = { hillside: 2, dockside: 2, greenway: 3 };
const AWAY_AFTER = 5; // days without an order before it cools down

export function noteOrder(s: GameState, sup: SupplierId, gross: number, now: number) {
  const t = ownTie(s, sup);
  if (t.lastDay === s.dayNo) return;
  t.lastDay = s.dayNo; t.orders++;
  const room = Math.min(1, (100 - t.rel) / 50);
  feel(t, 'orders', PER_ORDER[sup] * room, now);
  if (sup === 'hillside' && gross >= 400) feel(t, 'big', room, now);
}
/** Closing time: without orders a good relationship cools down, and annoyance passes. */
export function suppliersEvening(s: GameState, t: number) {
  for (const x of SUPPLIERS) {
    const k = s.ties?.[x.id];
    if (!k) continue;
    if (k.rel < REL_START) feel(k, 'time', Math.min(3, REL_START - k.rel), t);
    else if (k.rel > REL_START && s.dayNo - (k.lastDay ?? 0) >= AWAY_AFTER) feel(k, 'away', -Math.min(1, k.rel - REL_START), t);
  }
}

// ---------- bargaining ----------

const sizeOf = (gross: number) => Math.max(0, Math.min(1, (gross - BARGAIN_MIN) / 850));
/** The volume discount from the price list for an order of this size. */
export const sizePct = (sup: SupplierId, gross: number) => SUPPLIER_BY_ID[sup].tiers.find((d) => gross >= d.min)?.pct ?? 0;
export const grossOf = (sup: SupplierId, lines: Line[]) => cents(lines.reduce((a, l) => a + l.qty * listPrice(sup, l.pid), 0));

/** What it costs to have these goods at once: a part of their list price, whatever the discount, and at least NOW_MIN. */
export const nowFee = (sup: SupplierId, lines: Line[]) => { const g = grossOf(sup, lines); return g > 0 ? Math.max(NOW_MIN, cents((g * NOW_PCT) / 100)) : 0; };

/** Why you cannot ask now, or null. */
export function askBlock(s: GameState, sup: SupplierId, gross: number): 'small' | 'spent' | null {
  return tie(s, sup).deal?.day === s.dayNo ? 'spent' : gross + 1e-9 < BARGAIN_MIN ? 'small' : null;
}
/** Today's deal with a supplier while it can still be used, whatever the size of the order. */
export function dealToday(s: GameState, sup: SupplierId): Deal | null {
  const d = tie(s, sup).deal;
  return d && d.day === s.dayNo && !d.used ? d : null;
}
/** The bargained discount an order of this size gets now. */
export function dealPct(s: GameState, sup: SupplierId, gross: number): number {
  const d = dealToday(s, sup);
  return d && !d.open && gross + 1e-9 >= d.min ? d.pct : 0;
}

/** Ask for a discount. This spends today's try with this supplier, whatever the answer. */
export function bargain(s: GameState, now: number, sup: SupplierId, ask: number, lines: Line[]): Deal | null {
  const gross = grossOf(sup, lines);
  if (askBlock(s, sup, gross) || !(ASKS as readonly number[]).includes(ask)) return null;
  const t = ownTie(s, sup), rng = mulberry32(hash(s.seed, 952, s.dayNo, SUPPLIERS.findIndex((x) => x.id === sup)));
  const size = sizeOf(gross), close = (t.rel - REL_START) / 50, luck = rng() * 2 - 1, bold = ask >= 12, list = sizePct(sup, gross);
  // How far they would go today, and what they say when you ask for more than that.
  let limit: number, counter: number;
  if (sup === 'hillside') { limit = 4 + 5 * size + 4 * close + luck; counter = Math.floor(limit) - (bold ? 2 : 0); }
  else if (sup === 'dockside') { limit = 10 + 2 * size + 3 * close + 5 * luck; counter = Math.max(5, Math.floor(limit)); }
  else { limit = 3 + 3 * size + 6 * close + luck; counter = bold ? 0 : Math.floor(limit); }
  let answer: Deal['answer'] = ask <= limit ? 'yes' : 'counter', pct = ask <= limit ? ask : Math.min(ask - 1, counter), key: string = answer;
  if (answer === 'counter' && pct < 3) { answer = 'no'; key = 'no'; }
  if (answer !== 'no' && pct <= list) { answer = 'no'; key = 'size'; } // the price list already gives as much
  if (answer === 'no') pct = 0;
  if (sup === 'greenway' && bold && answer === 'no') feel(t, 'bold', -18, now);
  if (sup === 'dockside') feel(t, 'haggle', 1, now);
  const say = LINES[sup][key as keyof Lines] ?? LINES[sup].no;
  t.deal = {
    day: s.dayNo, ask, pct, answer, ...(answer === 'counter' ? { open: true } : {}), min: Math.max(BARGAIN_MIN, Math.floor((gross * 0.9) / 10) * 10),
    line: say[Math.floor(rng() * say.length)].replace(/\{pct\}/g, String(pct)).replace(/\{ask\}/g, String(ask)).replace(/\{list\}/g, String(list)),
    basket: Object.fromEntries(lines.filter((l) => l.qty > 0).map((l) => [l.pid, l.qty])),
  };
  return t.deal;
}
/** Take or leave a counter-offer. */
export function settle(s: GameState, sup: SupplierId, take: boolean): Deal | null {
  const d = dealToday(s, sup);
  if (!d?.open) return null;
  delete d.open;
  if (!take) d.pct = 0;
  return d;
}

// ---------- words (all of them here, ready to translate) ----------

export type TieWord = 'New customer' | 'Trusts you' | 'Friendly' | 'Polite' | 'Cool' | 'Annoyed';
export function tieWord(t: SupplierTie): TieWord {
  return !t.orders && t.rel === REL_START ? 'New customer' : t.rel >= 80 ? 'Trusts you' : t.rel >= 62 ? 'Friendly' : t.rel >= 45 ? 'Polite' : t.rel >= 33 ? 'Cool' : 'Annoyed';
}
const CAUSE: Record<string, string> = {
  orders: 'you order regularly', big: 'you place big orders', away: 'you have not ordered for a while', time: 'some days have passed', bold: 'you asked for a big discount on good food', haggle: 'you like to haggle too',
};
/** The reason for how things stand, in words. */
export function tieWhy(t: SupplierTie, now: number): string {
  if (!t.why.length) return 'You have not done business yet.';
  const recent = t.why.filter((c) => now - c.ts < 10 * DAY_MS), all = recent.length ? recent : t.why, sign = t.rel >= REL_START ? 1 : -1;
  const best = [...all].sort((a, b) => sign * (Math.sign(b.d) - Math.sign(a.d)) || Math.abs(b.d) - Math.abs(a.d));
  const cool = all.find((c) => c.id === 'bold') ?? all.find((c) => c.id === 'away' && c === t.why[0]);
  const first = best[0], other = cool && cool !== first ? cool : undefined;
  const text = CAUSE[first.id] + (other ? `, but ${CAUSE[other.id]}` : '');
  return text[0].toUpperCase() + text.slice(1) + '.';
}
export const ASK_WORDS: Record<number, string> = { 4: 'A small one', 8: 'A fair one', 12: 'A bold one' };

type Lines = { open: string[]; yes: string[]; counter: string[]; no: string[]; size?: string[] };
export const LINES: Record<SupplierId, Lines> = {
  hillside: {
    open: ['I have the price list here. What did you have in mind?', 'Go on. I have a truck to load.', 'Numbers, please. I am good with numbers.'],
    yes: ['{ask}% is fair for an order like this. Done.', 'I checked. {ask}% works. I will note it on the invoice.', 'You order, you pay, you do not call at midnight. {ask}% it is.'],
    counter: ['{ask}%? I can do {pct}%, and the invoice will be right.', 'Not at this size. {pct}% is what the sheet says.', 'I will write down {pct}%. The rest you can earn with a bigger order.'],
    no: ['No. But it comes on time, and all of it.', 'Not on this one. Order more, or order more often.', 'If I say yes to that, I have to say yes to everybody.'],
    size: ['You already get {list}% for the size. I do not go above that today.', 'The size gives you {list}%. That is my best number today.'],
  },
  dockside: {
    open: ['Ah, you came to talk. Good. Nobody talks any more.', 'Say a number. I will pretend to faint.', 'The price is the price. Until we discuss it.'],
    yes: ['{ask}%! You are robbing me. Shake on it.', 'Fine, {ask}%. Do not count the boxes too loudly.', '{ask}%. My mother would be ashamed. Deal.'],
    counter: ['{ask}%? I have a boat to feed. {pct}%.', 'Meet me in the middle: {pct}%. My middle.', '{pct}%, and I never said it.'],
    no: ['Not today. The boat came in late and so did my mood.', 'At that price I would have to steal it first.'],
  },
  greenway: {
    open: ['The hens do not give discounts. But I am listening.', 'You have tasted it. So what is there to discuss?', 'I picked half of this myself this morning. Go ahead.'],
    yes: ['{ask}%, because you come back every week.', 'All right, {ask}%. Tell your customers where it is from.', 'For you, {ask}%. Do not put it next to the cheap ones.'],
    counter: ['{pct}% I can do. More, and I am working for free.', 'Let us say {pct}%. The farm has to eat too.', '{pct}%. That is me being friendly.'],
    no: ['Then buy it cheaper elsewhere, and taste the difference.', '{ask}%? For this? I will pretend I did not hear that.', 'No. Good food has a price, and this is it.'],
  },
};
/** What they say when you come to bargain; the same all day. */
export const opener = (s: GameState, sup: SupplierId) => LINES[sup].open[hash(s.seed, s.dayNo, 953, SUPPLIERS.findIndex((x) => x.id === sup)) % LINES[sup].open.length];
