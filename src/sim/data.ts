// Static game data. Numbers come from docs/spec.md section 7 and section 5.

export interface Product {
  id: string;
  name: string;
  cost: number; // what you pay
  usual: number; // usual price
  goodDay: number; // units sold on a good day
  lasts: number | null; // days of shelf life, null = long
  fresh: boolean; // arrives next morning (else 2 days)
  color: number; // placeholder art colour
}

export const PRODUCTS: Product[] = [
  { id: 'bread', name: 'Bread', cost: 1.4, usual: 2.5, goodDay: 70, lasts: 2, fresh: true, color: 0xd9a05b },
  { id: 'milk', name: 'Milk', cost: 1.3, usual: 2.0, goodDay: 60, lasts: 7, fresh: true, color: 0xe8f1ff },
  { id: 'eggs', name: 'Eggs', cost: 2.6, usual: 3.8, goodDay: 30, lasts: 14, fresh: true, color: 0xf4e3b5 },
  { id: 'bananas', name: 'Bananas', cost: 0.9, usual: 1.6, goodDay: 40, lasts: 4, fresh: true, color: 0xf2d13c },
  { id: 'water', name: 'Water', cost: 0.35, usual: 1.0, goodDay: 60, lasts: null, fresh: false, color: 0x4aa8e0 },
  { id: 'pasta', name: 'Pasta', cost: 0.8, usual: 1.6, goodDay: 25, lasts: null, fresh: false, color: 0xe8863a },
  { id: 'coffee', name: 'Coffee', cost: 4.8, usual: 7.5, goodDay: 18, lasts: null, fresh: false, color: 0x6b4332 },
  { id: 'toilet', name: 'Toilet paper', cost: 3.6, usual: 5.4, goodDay: 20, lasts: null, fresh: false, color: 0xf3c7d6 },
  // Four more to choose from (spec section 7, added 2026-12-29): 12 products, 8 shelf spots.
  { id: 'apples', name: 'Apples', cost: 0.45, usual: 0.8, goodDay: 35, lasts: 10, fresh: true, color: 0xc9372c },
  { id: 'rice', name: 'Rice', cost: 1.1, usual: 2.2, goodDay: 15, lasts: null, fresh: false, color: 0xf0ead6 },
  { id: 'lactosefree', name: 'Lactose-free milk', cost: 1.9, usual: 2.9, goodDay: 15, lasts: 10, fresh: true, color: 0xbfe6d4 },
  { id: 'catfood', name: 'Cat food', cost: 0.7, usual: 1.3, goodDay: 25, lasts: null, fresh: false, color: 0x8a6fb0 },
];
/** The original 8 products: the starting shelf plan and starter stock. */
export const STARTER_PRODUCTS = PRODUCTS.slice(0, 8);

export const PRODUCT_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

export const SUPPLIER = { id: 'hillside', name: 'Hillside Wholesale' };

export const OPEN_HOUR = 7;
export const CLOSE_HOUR = 21; // shop is open for hours 7..20, closed from 21:00
export const START_CASH = 3000;
export const SHELF_SLOTS = 8;
export const SHELF_CAP = 20; // units a shelf slot holds; refilled from the back room every hour
export const ENERGY_MAX = 10;
export const ENERGY_PER_HOUR = 1 / 1.5; // +1 every 90 minutes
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
