// Geometry of the painted shop. Every number is in "art units": the shop picture is 675 x 900 units
// (the 1170 x 1560 webp files scaled down). Spots are drawn against the picture with ?debug=spots.

export type Pt = [number, number];
export type Quad = [Pt, Pt, Pt, Pt]; // top-left, top-right, bottom-right, bottom-left

export const ART_W = 675;
export const ART_H = 900;
/** The part of the picture that must stay visible above the bottom panel (the shop, its front and the planters). */
/** Width of the picture that is always shown (the outer 5% of each side is street and may be cropped). */
export const COVER_W = 615;
export const SHOP_TOP = 143;
export const SHOP_BOTTOM = 765;
/** When the panel is tall the shop front slides under it: at least this much of the picture (down to the top of the door) stays visible. */
export const INTERIOR_BOTTOM = 640;

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** The part of quad `q` between u0..u1 across and v0..v1 down (bilinear, so slanted shelves stay slanted). */
export function sub(q: Quad, u0: number, u1: number, v0: number, v1: number): Quad {
  const at = (u: number, v: number): Pt => lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), v);
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}

export interface Spot {
  name: string;
  /** Pieces of the picture that change with stock (the full picture shows through them). */
  quads: Quad[];
  /** Where the glowing ring and product chip sit. */
  chip: Pt;
  /** Where a customer stands to browse it (feet). */
  stand: Pt;
}

// Whole shelf units, drawn a little generously (the full and empty pictures match everywhere stock does not change).
const UA: Quad = [[40, 320], [158, 278], [168, 384], [44, 402]]; // left wall shelf, 3 rows
const UB: Quad = [[226, 210], [334, 186], [334, 336], [226, 350]]; // back wall shelf with the plants, 3 rows
const UC: Quad = [[353, 222], [476, 276], [476, 356], [353, 305]]; // four fridge doors
const UD: Quad = [[248, 352], [416, 296], [419, 398], [254, 456]]; // long central shelf, 3 parts
const UE: Quad = [[342, 408], [436, 406], [438, 508], [338, 520]]; // island, 2 halves
const UF: Quad = [[577, 324], [641, 338], [641, 398], [577, 388]]; // checkout side shelf, 2 rows
const DOOR = [0, 0.21, 0.46, 0.71, 1]; // fridge door edges across the bank

const doorQ = (k: number) => sub(UC, DOOR[k], DOOR[k + 1], 0, 1);

/** The 18 shelf spots in buying order: the first ten are spread around the shop, the rest fill in the gaps. */
export const SPOTS: Spot[] = [
  { name: 'Left wall, top', quads: [sub(UA, 0, 1, 0, 0.36)], chip: [62, 328], stand: [140, 424] },
  { name: 'Fridge 1', quads: [doorQ(0)], chip: [366, 236], stand: [424, 376] },
  { name: 'Long shelf, left', quads: [sub(UD, 0, 0.34, 0, 1)], chip: [290, 408], stand: [268, 476] },
  { name: 'Back wall, top', quads: [sub(UB, 0, 1, 0, 0.36)], chip: [244, 238], stand: [300, 330] },
  { name: 'Fridge 2', quads: [doorQ(1)], chip: [394, 300], stand: [432, 380] },
  { name: 'Island, top', quads: [sub(UE, 0, 1, 0, 0.5)], chip: [376, 446], stand: [388, 538] },
  { name: 'Long shelf, middle', quads: [sub(UD, 0.34, 0.67, 0, 1)], chip: [338, 392], stand: [302, 464] },
  { name: 'Checkout shelf, top', quads: [sub(UF, 0, 1, 0, 0.5)], chip: [596, 348], stand: [445, 470] },
  { name: 'Left wall, middle', quads: [sub(UA, 0, 1, 0.36, 0.68)], chip: [104, 342], stand: [146, 428] },
  { name: 'Fridge 3', quads: [doorQ(2)], chip: [425, 262], stand: [440, 386] },
  { name: 'Back wall, middle', quads: [sub(UB, 0, 1, 0.36, 0.68)], chip: [286, 264], stand: [306, 334] },
  { name: 'Long shelf, right', quads: [sub(UD, 0.67, 1, 0, 1)], chip: [388, 364], stand: [334, 452] },
  { name: 'Island, bottom', quads: [sub(UE, 0, 1, 0.5, 1)], chip: [410, 490], stand: [322, 512] },
  { name: 'Fridge 4', quads: [doorQ(3)], chip: [458, 326], stand: [426, 366] },
  { name: 'Counter display', quads: [[[446, 346], [496, 346], [496, 398], [446, 398]], [[449, 394], [476, 394], [476, 442], [449, 442]], [[506, 300], [534, 300], [534, 352], [506, 352]]], chip: [470, 372], stand: [478, 468] },
  { name: 'Left wall, bottom', quads: [sub(UA, 0, 1, 0.68, 1)], chip: [146, 358], stand: [150, 432] },
  { name: 'Back wall, bottom', quads: [sub(UB, 0, 1, 0.68, 1)], chip: [326, 290], stand: [304, 328] },
  { name: 'Checkout shelf, bottom', quads: [sub(UF, 0, 1, 0.5, 1)], chip: [626, 388], stand: [446, 514] },
];

/** Stands that share one piece of floor (the levels of one wall unit, the fridge bank): only one customer at a time per group. */
export const standGroup = (name: string): string => /^(Left wall)/.test(name) ? 'left' : /^Back wall/.test(name) ? 'back' : /^Fridge/.test(name) ? 'fridge' : name;
/** The queue: LINE(0) is at the till, the rest wait behind, about 29 units apart, at most QUEUE_MAX people. */
export const QUEUE_MAX = 4;
export const LINE = (r: number): Pt => [PAY[0] - r * 19, PAY[1] + r * 24];
/** Where a customer with a question waits: open floor right of the till, out of the queue and the walking routes. */
export const ASK: Pt = [550, 500];
/** Things that can stand in front of a person: when the person's feet are "behind" them they are drawn over the person. */
export interface Occluder { id: string; poly: Pt[]; z: number; behind: (x: number, y: number) => boolean }
const dBase = (x: number) => 454 - 0.345 * (x - 254);
const eBase = (x: number) => 520 - 0.12 * (x - 338);
/**
 * The outlines below follow the painted objects pixel for pixel (traced on the 1752 x 2336 sources at 5 to 6 px per art unit,
 * checked in both the empty and the full picture): a person is covered only by pixels of the object that really stands in
 * front of them. They used to be generous quads that also held floor, wall and the neighbouring cabinet, which painted
 * floor over people's legs. Do not widen them.
 */
export const LONG_SHELF_OUTLINE: Pt[] = [[255, 360], [262, 357], [320, 333], [336, 328], [398, 310], [412, 313], [416, 332], [418, 356], [418, 378], [418, 398], [416, 401], [270, 461], [246, 440], [245, 434], [248, 416], [249, 398], [249, 376], [254, 362]];
export const ISLAND_OUTLINE: Pt[] = [[345, 446], [354, 427], [393, 407], [413, 410], [428, 413], [431, 432], [432, 458], [431, 472], [435, 495], [433, 507], [387, 536], [366, 526], [339, 507], [338, 501], [342, 477], [344, 466]];
export const COUNTER_OUTLINE: Pt[] = [[439, 383], [467, 376], [494, 377], [535, 396], [557, 406], [558, 403], [560, 386], [598, 394], [596, 406], [601, 404], [610, 404], [634, 417], [634, 456], [623, 464], [605, 474], [577, 494], [572, 494], [452, 442], [451, 403], [450, 395]];
/** The counter with the snack box that stands on it when the display is filled: only for the stock layer, so somebody behind the counter is behind the box too. */
export const COUNTER_STOCK_OUTLINE: Pt[] = [COUNTER_OUTLINE[0], [450, 380], [450, 376], [456, 369], [460, 362], [470, 356], [475, 355], [476, 349], [480, 348.5], [491, 353], [491, 365], [493, 370], ...COUNTER_OUTLINE.slice(2)];
export const OCCLUDERS: Occluder[] = [
  { id: 'facade', z: 50_000, poly: [[24, 382], [90, 420], [410, 566], [430, 566], [430, 760], [24, 760]], behind: () => false }, // set per person (inside / outside)
  { id: 'long', z: 40_000, poly: LONG_SHELF_OUTLINE, behind: (x, y) => x > 248 && x < 425 && y < dBase(x) },
  { id: 'island', z: 41_000, poly: ISLAND_OUTLINE, behind: (x, y) => x > 332 && x < 440 && y < eBase(x) },
  { id: 'counter', z: 42_000, poly: COUNTER_OUTLINE, behind: () => false },
];
/** True when feet at (x, y) are behind the counter (on its back side, where the cashier stands). */
export const behindCounter = (x: number, y: number) => x > 438 && y < (x < 452 ? 446 : 442 + (x - 452) * 0.433);
export const FACADE_Z = 50_000;
export const COUNTER_Z = 42_000;

// ---- people ----
export const DOOR_OUT: Pt = [202, 676]; // on the pavement, in front of the door
export const DOOR_IN: Pt = [216, 482]; // just inside, hidden by the shop front until they step out
export const STREET_START: Pt = [-14, 742];
export const STREET_END: Pt = [-14, 742];
export const PAVEMENT: Pt = [120, 696];
/** Walking nodes on the shop floor, along the front wall. */
export const PAY: Pt = [505, 490];
export const CASHIER: Pt = [514, 410];
/** Where the owner stands while an employee has the till: by the coffee machines, out of the walking lanes. */
export const CORNER: Pt = [206, 412];
/** Person height in art units (about 9.5% of the picture height). */
export const PERSON_H = 86;

/** Customer sprites in the order given out; the owner sprite is the cashier. */
export const CUSTOMERS = ['okafor', 'haddad', 'jules', 'petrov', 'lena', 'commuter'] as const;
export type Customer = (typeof CUSTOMERS)[number];
/** Sprite size in px (the files were trimmed, so feet are at the bottom edge). */
export const SPRITE: Record<string, [number, number]> = {
  owner: [152, 415], okafor: [149, 397], haddad: [188, 407], jules: [174, 414], petrov: [178, 416], lena: [162, 414], commuter: [154, 408],
  tomas: [150, 415], priya: [143, 402], gus: [197, 410], // the employees
};

export const centroid = (qs: Quad[]): Pt => {
  let x = 0, y = 0, n = 0;
  for (const q of qs) for (const p of q) { x += p[0]; y += p[1]; n++; }
  return [x / n, y / n];
};

/** The lower part of a quad (v from `from` to 1): the "about half stocked" look. */
export const lowerHalf = (q: Quad, from = 0.5): Quad => sub(q, 0, 1, from, 1);
