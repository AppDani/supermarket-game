// Scripted players for the balance simulation: they open the game a few times a day, like a person with a phone would, and set repeat orders.
// Between visits the shop runs in "away" mode, hour by hour, exactly as in the game.
import { CHORE_COST, DAY_MS, ELECTRICITY, GOOD_DAY_CUSTOMERS, HOUR_MS, HOUR_WEIGHT, PRODUCTS, PRODUCT_BY_ID, RENT, RUSH_COST, SPOT_COSTS, START_SLOTS, dayWage } from '../src/sim/data';
import { advance, boxedStock, boxGroups, type BoxGroup, buyCoffee, buySpot, canServe, cleanShop, coffeesLeft, demand, incomingStock, newGame, nextBills, nextSpotCost, okStock, openingCrowd, placeOrder, regenEnergy, serveRush, setPlanSlot, setPrice, setStanding, stockValue, takeOutGarbage, traffic, unpackFrom } from '../src/sim/engine';
import { hire, member } from '../src/sim/staff';
import { bargain, dealToday, grossOf, settle } from '../src/sim/suppliers';
import type { GameState, StaffId, SupplierId } from '../src/sim/types';

export interface Style {
  visits: number[]; // hours of the day the player opens the game (the last one is for orders and shelves)
  fresh: number; // how much fresh food they order for a day of expected sales (1.2 = a fifth extra)
  long: number; // the same for goods that keep
  review: number; // changes the repeat orders every so many evenings (in between the same amounts come every morning)
  serve: boolean; clean: boolean; coffee: boolean;
  grow: boolean; // fills the empty spots and buys more when the cash allows it
  sells?: string[]; // only these products (default: what a shop starts with, plus the best earners when growing)
  spots?: number; // shelf spots bought in the first evenings, whether they are needed or not
  price?: number; // times the usual price
  // --- suppliers and the rival (tests/market-balance.test.ts) ---
  from?: (pid: string) => SupplierId; // who they buy each product from (default: Hillside)
  hand?: boolean; // orders by hand every evening instead of by repeat order: volume discounts and bargaining are possible
  atOnce?: 'always' | 'daily' | 'rescue'; // never plans: at every visit buys what will sell until the next one and has it at once; the same once a day at the first visit, for the whole day; or plans, and has a best seller that ran out at once
  ask?: Partial<Record<SupplierId, number>>; // the discount they ask for, once a day; a counter-offer is taken
  pricing?: (s: GameState, pid: string, sup: SupplierId) => number; // sets every price, every evening
  /** Who to hire, asked at every evening visit. `earns`: a day's profit after all bills, over the last three full days. */
  hire?: (s: GameState, now: number, day: number, earns: number) => StaffId[];
}
/** Looks in four times a day, orders a little extra, keeps the shop clean, serves when there is energy left, grows when it can pay. */
export const SENSIBLE: Style = { visits: [8, 13, 18, 21], fresh: 1.3, long: 1.2, review: 3, serve: true, clean: true, coffee: true, grow: true };
/** A busy person: noon and evening. */
export const CASUAL: Style = { ...SENSIBLE, visits: [12, 21] };
/** Sells five slow products, spends on two shelf spots that stay empty. The chores are done: the shop is weak because of the decisions. */
export const WEAK: Style = { ...SENSIBLE, visits: [12, 21], serve: false, grow: false, spots: 2, sells: ['eggs', 'pasta', 'bananas', 'rice', 'catfood'] };

export interface DayRow { day: number; sales: number; profit: number; cash: number; rep: number; worth: number; onTheWay: number; earns: number; waste: number; lost: number }
export interface Run { rows: DayRow[]; s: GameState; firstOverdraft: number | null; hiredDay: Partial<Record<StaffId, number>>; bankruptDay: number | null; affordable: number | null }

const START = new Date(2027, 0, 4, 9, 30).getTime(); // a Monday morning
const RANK = [...PRODUCTS].sort((a, b) => b.goodDay * (b.usual - b.cost) - a.goodDay * (a.usual - a.cost)).map((p) => p.id);
const FIXED = (RENT + ELECTRICITY) / 7;

/** What the shop earns a day after its share of rent, electricity and wages, over the last `n` full days. */
export function earning(s: GameState, n = 3): number {
  const d = s.days.slice(1).slice(-n); // (the opening day is not a full day)
  return d.length >= n ? d.reduce((a, x) => a + x.sales - x.cogs - x.waste - x.interest - (x.extra ?? 0) - (x.fees ?? 0) - (x.wages ?? 0), 0) / d.length - FIXED : 0;
}

export function play(seed: number, st: Style, days = 40): Run {
  const s = newGame(seed, START);
  const out: Run = { rows: [], s, firstOverdraft: null, hiredDay: {}, bankruptDay: null, affordable: null };
  if (st.price) for (const p of PRODUCTS) s.prices[p.id] = Math.round(p.usual * st.price * 100) / 100;
  openingCrowd(s, START);
  if (st.sells) s.plan = s.plan.map((_, i) => st.sells![i] ?? null);
  if (st.grow) for (let i = 0; i < s.plan.length; i++) if (!s.plan[i]) setPlanSlot(s, i, RANK.find((id) => !s.plan.includes(id))!);
  const dayOf = (t: number) => Math.round((new Date(t).setHours(12, 0, 0, 0) - new Date(START).setHours(12, 0, 0, 0)) / DAY_MS) + 1;
  /** The evening: set every repeat order for the 06:00 run (fresh food then comes at 07:00, the rest in two days). */
  const reprice = () => { if (st.pricing) for (const p of PRODUCTS) setPrice(s, p.id, st.pricing(s, p.id, st.from?.(p.id) ?? 'hillside')); };
  reprice();
  /** Share of a day's customers still to come today: who orders in the morning must not count that stock as left over. */
  const restOfDay = (now: number) => Object.entries(HOUR_WEIGHT).reduce((a, [k, v]) => a + (+k >= new Date(now).getHours() ? v : 0), 0);
  const byHand = (now: number) => {
    const last = s.days.slice(1).slice(-3), people = last.length ? (mean(last.map((d) => d.customers)) / GOOD_DAY_CUSTOMERS) * (s.rep < 95 ? 1.06 : 1.01) : traffic(s) * 1.05;
    const basket: Partial<Record<SupplierId, { pid: string; qty: number }[]>> = {};
    for (const p of PRODUCTS) {
      if (!s.plan.includes(p.id)) continue;
      const sup = st.from?.(p.id) ?? 'hillside', day = p.goodDay * people * demand(s, p.id, sup).want, slow = sup === 'dockside';
      const have = okStock(s, p.id) + boxedStock(s, p.id) + incomingStock(s, p.id) - day * restOfDay(now);
      const qty = Math.ceil(p.lasts !== null ? day * ((slow ? 1 : 0) + st.fresh) - have : day * (slow ? 4.4 : 2.4) * st.long - have);
      if (qty > 0) (basket[sup] ??= []).push({ pid: p.id, qty });
    }
    for (const [sup, lines] of Object.entries(basket) as [SupplierId, { pid: string; qty: number }[]][]) {
      if (st.ask?.[sup] && grossOf(sup, lines) >= 150) { bargain(s, now, sup, st.ask[sup]!, lines); if (dealToday(s, sup)?.open) settle(s, sup, true); }
      placeOrder(s, now, lines, { supplier: sup });
    }
  };
  /** Share of a day's customers from now until the next visit (after the last one: until the first visit of the next day). */
  const until = (h: number) => { const next = st.atOnce === 'daily' ? undefined : st.visits.find((v) => v > h); let w = 0; for (const [k, v] of Object.entries(HOUR_WEIGHT)) if (next ? +k >= h && +k < next : +k >= h || +k < st.visits[0]) w += v; return w; };
  const atOnce = (now: number, h: number) => {
    const last = s.days.slice(1).slice(-3), people = last.length ? (mean(last.map((d) => d.customers)) / GOOD_DAY_CUSTOMERS) * 1.03 : traffic(s) * 1.05;
    const basket: Partial<Record<SupplierId, { pid: string; qty: number }[]>> = {};
    for (const p of PRODUCTS) {
      if (!s.shelves.includes(p.id) && !s.plan.includes(p.id)) continue;
      const sup = st.from?.(p.id) ?? 'hillside', have = okStock(s, p.id);
      const qty = Math.ceil(p.goodDay * people * demand(s, p.id, sup).want * until(h) * 1.1 - have);
      if (st.atOnce === 'rescue' && (have > 0 || qty * (s.prices[p.id] - p.cost) < 20)) continue; // (worth more than the smallest fee)
      if (qty > 0) (basket[sup] ??= []).push({ pid: p.id, qty });
    }
    for (const [sup, lines] of Object.entries(basket) as [SupplierId, { pid: string; qty: number }[]][]) {
      if (st.ask?.[sup] && grossOf(sup, lines) >= 150) { bargain(s, now, sup, st.ask[sup]!, lines); if (dealToday(s, sup)?.open) settle(s, sup, true); }
      placeOrder(s, now, lines, { supplier: sup, atOnce: true });
    }
  };
  const orders = (now: number) => {
    // they plan for the customers they have had lately, a little more while the shop is getting a better name
    const last = s.days.slice(1).slice(-3);
    const people = last.length ? (mean(last.map((d) => d.customers)) / GOOD_DAY_CUSTOMERS) * (s.rep < 95 ? 1.06 : 1.01) : traffic(s) * 1.05;
    for (const p of PRODUCTS) {
      if (!s.plan.includes(p.id)) { if (s.standing?.some((o) => o.pid === p.id)) setStanding(s, now, p.id, { paused: true }); continue; }
      const sup = st.from?.(p.id) ?? 'hillside', slow = sup === 'dockside' ? (p.fresh ? 1 : 2) : 0; // (Dex needs more on the way)
      const day = p.goodDay * people * (st.from || st.pricing ? demand(s, p.id, sup).want : Math.min(1.5, Math.pow(p.usual / s.prices[p.id], 2.5)));
      const have = okStock(s, p.id) + boxedStock(s, p.id) + incomingStock(s, p.id) - (slow + restOfDay(now)) * day;
      const spare = p.lasts !== null ? Math.max(0, have - day * (p.lasts > 3 ? 0.2 : 0.35)) : have; // (a small rest on the shelf does not count: it is sold in the morning)
      // fresh food: a day's worth every morning, less what is left over now. Goods that keep: a day's worth, more when the back room is empty.
      const qty = Math.ceil(p.lasts !== null ? day * st.fresh - spare / (2 * Math.min(st.review, p.lasts)) : day * st.long + Math.max(-day * st.long, (day * 2.4 * st.long - spare) / st.review));
      setStanding(s, now, p.id, qty > 0 ? { qty, paused: false, supplier: sup } : { paused: true });
    }
  };
  const can = (now: number, cost: number) => { regenEnergy(s, now); while (st.coffee && s.energy < cost && coffeesLeft(s) > 0 && buyCoffee(s, now).ok); return s.energy >= cost; };
  const end = new Date(START); end.setDate(end.getDate() + days); end.setHours(1, 15, 0, 0);
  for (let t = new Date(START).setMinutes(0, 0, 0) + HOUR_MS; t <= end.getTime() && !s.bankrupt; t += HOUR_MS) {
    const now = t + 10 * 60_000; // ten past the hour
    advance(s, now, 'away');
    if (s.cash < 0 && out.firstOverdraft === null) out.firstOverdraft = dayOf(now);
    if (s.bankrupt) { out.bankruptDay = dayOf(now); break; }
    const h = new Date(now).getHours();
    if (h === 1 && s.days.length) {
      const d = s.days[s.days.length - 1];
      out.rows.push({ day: out.rows.length + 1, sales: d.sales, profit: d.sales - d.cogs - d.waste - d.interest - (d.wages ?? 0) - (d.extra ?? 0) - (d.fees ?? 0) - FIXED, cash: s.cash, rep: s.rep, waste: d.waste, lost: d.lost, earns: earning(s), onTheWay: s.orders.filter((o) => !o.arrived).reduce((a, o) => a + o.total, 0),
        worth: s.cash + stockValue(s) + SPOT_COSTS.slice(0, s.plan.length - START_SLOTS).reduce((a, b) => a + b, 0) - (s.staff ?? []).reduce((a, m) => a + m.owed * dayWage(m.id), 0) });
    }
    if (!st.visits.includes(h)) continue;
    s.report = null; // read and closed
    // first the floor when it is bad, then boxes (the best sellers first), then the line at the till with what energy is left
    if (st.clean && s.dirt >= 45 && can(now, CHORE_COST)) cleanShop(s, now);
    const value = (g: BoxGroup) => g.goods.reduce((a, l) => a + (okStock(s, l.pid) < PRODUCT_BY_ID[l.pid].goodDay * 0.5 ? 1000 : 0) + l.qty * PRODUCT_BY_ID[l.pid].usual, 0);
    for (const g of boxGroups(s).sort((a, b) => value(b) - value(a))) if (can(now, g.cost)) unpackFrom(s, now, g.supplier);
    if (st.clean && s.garbage >= 60 && can(now, CHORE_COST)) takeOutGarbage(s, now);
    if (st.serve && canServe(s, now) && s.energy >= RUSH_COST) serveRush(s, now);
    if (st.atOnce && (st.atOnce !== 'daily' || h === st.visits[0])) atOnce(now, h);
    if (h !== Math.max(...st.visits)) continue;
    reprice();
    if (st.atOnce === 'always' || st.atOnce === 'daily') { /* no order in advance */ } else if (st.hand) byHand(now); else if ((dayOf(now) - 1) % st.review === 0) orders(now);
    const earns = earning(s), week = 420;
    if (out.affordable === null && earns >= week / 7 && s.cash >= week + (RENT + ELECTRICITY)) out.affordable = dayOf(now);
    const cost = nextSpotCost(s);
    if (st.grow && cost !== null && s.cash > cost + 1500 + nextBills(s, now).total && buySpot(s).ok) setPlanSlot(s, s.plan.length - 1, RANK.find((id) => !s.plan.includes(id)) ?? null);
    if (st.spots && s.plan.length < START_SLOTS + st.spots) buySpot(s);
    for (const id of st.hire?.(s, now, dayOf(now), earns) ?? []) if (!member(s, id) && hire(s, now, id).ok) out.hiredDay[id] = dayOf(now);
  }
  return out;
}
export const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
