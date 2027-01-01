// Static game data. Numbers come from docs/spec.md section 7 and section 5.
import type { StaffId, SupplierId } from './types';

export interface Product {
  id: string;
  name: string;
  cost: number; // what you pay
  usual: number; // usual price
  goodDay: number; // units sold on a good day
  lasts: number | null; // days of shelf life, null = long
  fresh: boolean; // arrives next morning (else 2 days)
  color: number; // placeholder art colour
  cat: 'fresh' | 'dairy' | 'pantry' | 'home'; // filter chip on the shelves and orders screens
}

export const CATEGORIES: { id: Product['cat']; name: string }[] = [
  { id: 'fresh', name: 'Fresh' }, { id: 'dairy', name: 'Dairy' }, { id: 'pantry', name: 'Pantry' }, { id: 'home', name: 'Home' },
];

export const PRODUCTS: Product[] = [
  { id: 'bread', name: 'Bread', cost: 1.4, usual: 2.5, goodDay: 70, lasts: 2, fresh: true, color: 0xd9a05b, cat: 'fresh' },
  { id: 'milk', name: 'Milk', cost: 1.3, usual: 2.0, goodDay: 60, lasts: 7, fresh: true, color: 0xe8f1ff, cat: 'dairy' },
  { id: 'eggs', name: 'Eggs', cost: 2.6, usual: 3.8, goodDay: 30, lasts: 14, fresh: true, color: 0xf4e3b5, cat: 'dairy' },
  { id: 'bananas', name: 'Bananas', cost: 0.9, usual: 1.6, goodDay: 40, lasts: 4, fresh: true, color: 0xf2d13c, cat: 'fresh' },
  { id: 'water', name: 'Water', cost: 0.35, usual: 1.0, goodDay: 60, lasts: null, fresh: false, color: 0x4aa8e0, cat: 'pantry' },
  { id: 'pasta', name: 'Pasta', cost: 0.8, usual: 1.6, goodDay: 25, lasts: null, fresh: false, color: 0xe8863a, cat: 'pantry' },
  { id: 'coffee', name: 'Coffee', cost: 4.8, usual: 7.5, goodDay: 18, lasts: null, fresh: false, color: 0x6b4332, cat: 'pantry' },
  { id: 'toilet', name: 'Toilet paper', cost: 3.6, usual: 5.4, goodDay: 20, lasts: null, fresh: false, color: 0xf3c7d6, cat: 'home' },
  // Four more to choose from (spec section 7, added 2026-12-29): 12 products, 8 shelf spots.
  { id: 'apples', name: 'Apples', cost: 0.45, usual: 0.8, goodDay: 35, lasts: 10, fresh: true, color: 0xc9372c, cat: 'fresh' },
  { id: 'rice', name: 'Rice', cost: 1.1, usual: 2.2, goodDay: 15, lasts: null, fresh: false, color: 0xf0ead6, cat: 'pantry' },
  { id: 'lactosefree', name: 'Lactose-free milk', cost: 1.9, usual: 2.9, goodDay: 15, lasts: 10, fresh: true, color: 0xbfe6d4, cat: 'dairy' },
  { id: 'catfood', name: 'Cat food', cost: 0.7, usual: 1.3, goodDay: 25, lasts: null, fresh: false, color: 0x8a6fb0, cat: 'home' },
  // Six more (spec section 7, added 2026-12-30): 18 products.
  { id: 'tomatoes', name: 'Tomatoes', cost: 1.2, usual: 2.1, goodDay: 30, lasts: 5, fresh: true, color: 0xe0452f, cat: 'fresh' },
  { id: 'cheese', name: 'Cheese', cost: 3.4, usual: 5.2, goodDay: 18, lasts: 14, fresh: true, color: 0xf2c14e, cat: 'dairy' },
  { id: 'oj', name: 'Orange juice', cost: 1.6, usual: 2.6, goodDay: 25, lasts: 7, fresh: true, color: 0xf5a623, cat: 'dairy' },
  { id: 'chicken', name: 'Chicken', cost: 4.2, usual: 6.3, goodDay: 15, lasts: 3, fresh: true, color: 0xe9b79a, cat: 'fresh' },
  { id: 'snacks', name: 'Snacks', cost: 0.9, usual: 1.8, goodDay: 40, lasts: null, fresh: false, color: 0xd94f8c, cat: 'pantry' },
  { id: 'dishsoap', name: 'Dish soap', cost: 1.3, usual: 2.4, goodDay: 12, lasts: null, fresh: false, color: 0x62d2c8, cat: 'home' },
];
/** The original 8 products: the starter stock and the first 8 shelf spots (spots 9 and 10 start empty). */
export const STARTER_PRODUCTS = PRODUCTS.slice(0, 8);

export const PRODUCT_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

// ---------- suppliers and the rival (spec section 16) ----------
export interface Supplier {
  id: SupplierId; name: string; person: string;
  factor: { fresh: number; other: number }; // price against the normal cost, for fresh food and for goods that keep
  freshMorning: 1 | 2; otherDays: number; // fresh goods come on the first or second morning, other goods after this many days
  cats: Product['cat'][] | null; // what they sell, null = everything
  tiers: { min: number; pct: number }[]; // volume discounts on the price list, biggest first
  like: string; // one line on what they are like
}
export const SUPPLIERS: Supplier[] = [
  { id: 'hillside', name: 'Hillside Wholesale', person: 'Marta', factor: { fresh: 1, other: 1 }, freshMorning: 1, otherDays: 2, cats: null, tiers: [{ min: 800, pct: 7 }, { min: 400, pct: 4 }], like: 'Exact, complete and never late.' },
  { id: 'dockside', name: 'Dockside Discount', person: 'Dex', factor: { fresh: 0.97, other: 0.82 }, freshMorning: 2, otherDays: 4, cats: null, tiers: [], like: 'Cheap, slow, and loves to haggle.' },
  { id: 'greenway', name: 'Greenway Farms', person: 'Noor', factor: { fresh: 1.2, other: 1.2 }, freshMorning: 1, otherDays: 1, cats: ['fresh', 'dairy'], tiers: [], like: 'Better food, and proud of it.' },
];
export const SUPPLIER_BY_ID = Object.fromEntries(SUPPLIERS.map((x) => [x.id, x])) as Record<SupplierId, Supplier>;
export const HOME_SUPPLIER: SupplierId = 'hillside'; // stock, orders and repeat orders without a supplier (older saves) are Hillside's
// Dex: deliveries that come short
export const SHORT_CHANCE = 0.25;
export const SHORT_MIN = 0.1;
export const SHORT_MAX = 0.3;
export const SHORT_PER_PCT = 0.02; // each percent of discount above SHORT_FREE_PCT raises the chance by this much
export const SHORT_FREE_PCT = 4;
// Noor: better quality
export const QUALITY_PRICE = 1.12; // customers accept a price this much higher without minding
export const QUALITY_DRAW = 1.08; // and buy a little more
// Bargaining
export const BARGAIN_MIN = 150;
export const ASKS = [4, 8, 12] as const; // small, medium, bold
export const REL_START = 50;
/** Vic Crane, Crane's Market. */
export const CRANE = {
  low: 0.88, high: 1.08, // his prices against the usual price
  every: 3, share: 0.35, // every 3 days he changes about a third of them
  pull: 1.2, mostLost: 0.4, // each percent you are dearer (beyond what people notice) sends 1.2% of the sales to him
  win: 0.2, mostWon: 0.04, // being cheaper wins a few
  repHolds: 0.3, cleanHolds: 0.15, // the share of those people a perfect reputation and a clean shop keep
};
export const HIDDEN_MARGIN = 0.04; // a difference this small nobody notices

export const OPEN_HOUR = 7;
export const STANDING_HOUR = 6; // repeat orders are placed
export const CLOSE_HOUR = 21; // shop is open for hours 7..20, closed from 21:00
export const START_CASH = 3000;
export const START_SLOTS = 10; // shelf spots at the start (old 8-spot saves get 10 for free)
export const MAX_SLOTS = 18;
/** Price of the 11th to the 18th spot, in order. A new spot works from the next 07:00. First guess, to tune. */
export const SPOT_COSTS = [450, 700, 1000, 1400, 1900, 2500, 3200, 4000];
export const SHELF_CAP = 20; // units a shelf slot holds; refilled from the back room every hour
export const ENERGY_MAX = 100;
export const ENERGY_EXTRA_MAX = 125; // coffee can lift energy above ENERGY_MAX, up to here
export const ENERGY_PER_HOUR = 60 / 9; // +1 point every 9 minutes of game time (only below ENERGY_MAX)
export const MIN_PER_ENERGY = 9;
export const CHORE_COST = 10; // cleaning, garbage, unpacking one delivery
export const UNPACK_TWO = 20, UNPACK_MORE = 25; // unpacking two deliveries of one supplier together, and three or more
// Getting things at once, for a fee (shop money)
export const NOW_PCT = 30; // percent of the list price of the goods, on top of what they cost
export const NOW_MIN = 15; // and never less than this
export const SHELVES_NOW = 25; // all waiting changes to the shelves at once
export const RUSH_COST = 20; // serving a short rush
export const COFFEE_PRICE = 4;
export const COFFEE_ENERGY = 25;
export const COFFEE_PER_DAY = 4;
export const GOOD_DAY_CUSTOMERS = 90;
export const RENT = 700;
export const ELECTRICITY = 175;
export const OVERDRAFT_RATE = 0.005; // per day
export const OVERDRAFT_DAYS = 7;
export const OPENING_CROWD = 10;

// Share of the day's customers arriving in each open hour (07..20). Sums to 1.
export const HOUR_WEIGHT: Record<number, number> = {
  7: 0.05, 8: 0.09, 9: 0.06, 10: 0.05, 11: 0.06, 12: 0.1, 13: 0.09,
  14: 0.05, 15: 0.05, 16: 0.07, 17: 0.1, 18: 0.11, 19: 0.08, 20: 0.04,
};
export const PEAK_HOURS = new Set([8, 12, 13, 17, 18]);
export const AWAY_PEAK_FACTOR = 0.88; // when away, some customers give up at busy hours
export const SERVED_FACTOR = 1.1; // serving in person sells more

export const HOUR_MS = 3600_000;
export const DAY_MS = 24 * HOUR_MS;

export interface RequestItem { id: string; name: string; pid?: string } // pid: the product that satisfies it
export const REQUEST_ITEMS: RequestItem[] = [
  { id: 'oat', name: 'oat milk' },
  { id: 'lactosefree', name: 'lactose-free milk', pid: 'lactosefree' },
  { id: 'rice', name: 'rice', pid: 'rice' },
  { id: 'apples', name: 'apples', pid: 'apples' },
  { id: 'catfood', name: 'cat food', pid: 'catfood' },
  { id: 'icecream', name: 'ice cream' },
];

// ---------- employees (spec section 15) ----------
export interface StaffRole {
  id: StaffId; name: string; job: string;
  week: number; // wage for seven days
  nature: string; // temperament, in words
  does: string[]; // what they will do
}
export const STAFF: StaffRole[] = [
  { id: 'tomas', name: 'Tomás', job: 'Cashier', week: 420, nature: 'Friendly, good with regulars, a bit slow.', does: ['Serves the busy hours, also when you are away', 'Regulars like the shop a little more each day'] },
  { id: 'priya', name: 'Priya', job: 'Stock clerk', week: 280, nature: 'Fast, organised, hates waste.', does: ['Unpacks deliveries as they arrive', 'Puts the oldest food in front, so less is thrown away', 'Warns you about food close to its date'] },
  { id: 'gus', name: 'Gus', job: 'Cleaner', week: 245, nature: 'Calm, steady, has seen many shops come and go.', does: ['Keeps the floor clean and takes out the garbage', 'A shop that is clean all day draws a few more people'] },
];
export const STAFF_BY_ID = Object.fromEntries(STAFF.map((r) => [r.id, r])) as Record<StaffId, StaffRole>;
/** What a day of work costs. */
export const dayWage = (id: StaffId) => STAFF_BY_ID[id].week / 7;
export const PRIYA_DAY_BEFORE = 55; // her day until unpacking together made the job smaller
// Closing time: how much lost demand (a share of what customers wanted to buy) makes a day a wasted trip for most of them.
export const MOST_LOST = 0.6; // above this the reputation loses 4 for empty shelves instead of 2, and regulars do not thank the cashier
export const BARE_LOST = 0.8; // above this hardly anything was sold: no point for fair prices either
export const BARE_UNITS = 0.25; // the same when fewer items than this were sold per customer (a normal day: about 2.3), also with nothing planned for the shelves
export const MOOD_START = 70;
export const MOOD_GOOD = 50; // full pace from here up
export const MOOD_VERY_LOW = 20; // below this for NOTICE_AFTER closings in a row: they give notice
export const NOTICE_AFTER = 3;
export const NOTICE_DAYS = 3;
export const REHIRE_DAYS = 7;
export const CASHIER_PEAK = 1.25; // a cashier in good mood at a busy hour serves the line that forms (0.88 with nobody at the till, about 1.5 when you serve it yourself)
export const CASHIER_REP = 0.5; // reputation a day from regulars
export const FRONTING = 0.3; // food on its last day sells this much faster when the oldest is put in front
export const CLEAN_PER_HOUR = 10; // dirt and garbage points taken away in an open hour
export const CLEAN_DRAW = 1.06; // a few more people walk in when the shop is clean all day (Gus at work, dirt and garbage under 25)
