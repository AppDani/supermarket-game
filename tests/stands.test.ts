import { describe, it, expect } from 'vitest';
import { ASK, CASHIER, CORNER, ISLAND_OUTLINE, LINE, LONG_SHELF_OUTLINE, COUNTER_OUTLINE, OCCLUDERS, PAY, QUEUE_MAX, SPOTS, standGroup, type Pt } from '../src/scene/layout';

const inside = (p: Pt, poly: Pt[]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const railing = (x: number) => 580 - 0.544 * (x - 425); // top edge of the glass rail in front of the shop floor (x > 425)
const FACADE = OCCLUDERS.find((o) => o.id === 'facade')!.poly;

describe('where people stand', () => {
  it('stands of different shelf groups are at least 30 units apart', () => {
    for (const [i, a] of SPOTS.entries()) for (const [j, b] of SPOTS.entries()) {
      if (j <= i || standGroup(a.name) === standGroup(b.name)) continue;
      expect(d(a.stand, b.stand), `${a.name} / ${b.name}`).toBeGreaterThanOrEqual(30);
    }
  });
  it('the queue places and the waiting spot are at least 28 apart and clear of every stand', () => {
    const q: Pt[] = Array.from({ length: QUEUE_MAX }, (_, r) => LINE(r));
    const all: Pt[] = [...q, ASK];
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(d(a, b)).toBeGreaterThanOrEqual(28);
    for (const s of SPOTS) for (const p of all) expect(d(s.stand, p), s.name).toBeGreaterThanOrEqual(28);
    expect(LINE(0)).toEqual(PAY);
  });
  it('the owner\'s place in the coffee corner is clear of every stand, the line and the front wall', () => {
    for (const s of SPOTS) expect(d(s.stand, CORNER), s.name).toBeGreaterThanOrEqual(40);
    for (let r = 0; r < QUEUE_MAX; r++) expect(d(LINE(r), CORNER)).toBeGreaterThan(100);
    expect(d(CASHIER, CORNER)).toBeGreaterThan(100);
    expect(inside(CORNER, FACADE) || inside(CORNER, LONG_SHELF_OUTLINE)).toBe(false);
  });
  it('everyone stands on real floor: not in a shelf, not in the front wall, not past the glass rail', () => {
    const pts: [string, Pt][] = [...SPOTS.map((s): [string, Pt] => [s.name, s.stand]), ...Array.from({ length: QUEUE_MAX }, (_, r): [string, Pt] => ['line ' + r, LINE(r)]), ['ask', ASK]];
    for (const [n, p] of pts) {
      expect(inside(p, ISLAND_OUTLINE) || inside(p, LONG_SHELF_OUTLINE) || inside(p, COUNTER_OUTLINE), n + ' in an object').toBe(false);
      expect(inside(p, FACADE), n + ' in the front wall').toBe(false);
      if (p[0] > 425) expect(p[1], n + ' past the rail').toBeLessThan(railing(p[0]) - 3);
    }
  });
});
