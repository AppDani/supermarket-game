import { describe, it, expect } from 'vitest';
import { OCCLUDERS, behindCounter, type Pt } from '../src/scene/layout';

const inside = (p: Pt, poly: Pt[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const poly = (id: string) => OCCLUDERS.find((o) => o.id === id)!.poly;
const covered = (p: Pt) => OCCLUDERS.some((o) => o.id !== 'facade' && inside(p, o.poly));

// Hand-labelled from the painted pictures (art units): bare floor / wall that a person can stand in front of,
// and points that are certainly painted object. A cover shape that swallows floor cuts people's legs off.
const FLOOR: Pt[] = [[436, 446], [440, 420], [444, 470], [440, 500], [445, 430], [436, 480], [300, 480], [330, 470], [500, 500], [540, 500], [460, 470], [445, 520], [425, 380], [425, 330]];
const OBJECT: Pt[] = [[395, 470], [385, 500], [360, 480], [400, 430], [330, 400], [300, 410], [350, 380], [400, 350], [520, 410], [600, 440], [500, 440], [470, 395], [540, 420]];
// wall behind the counter: the cashier's body must not be painted over there
const WALL_ABOVE_COUNTER: Pt[] = [[514, 376], [480, 373], [560, 384], [600, 392]];

describe('occluder shapes follow the painted objects', () => {
  it('bare floor is never covered', () => { for (const p of FLOOR) expect(covered(p), `floor ${p}`).toBe(false); });
  it('painted objects are covered', () => { for (const p of OBJECT) expect(covered(p), `object ${p}`).toBe(true); });
  it('the wall above the counter is not painted over the cashier', () => { for (const p of WALL_ABOVE_COUNTER) expect(inside(p, poly('counter')), `wall ${p}`).toBe(false); });
  it('the owner is behind the counter only behind it', () => {
    expect(behindCounter(514, 410)).toBe(true);
    expect(behindCounter(480, 394)).toBe(true);
    expect(behindCounter(428, 446)).toBe(false);
    expect(behindCounter(445, 460)).toBe(false);
    expect(behindCounter(505, 490)).toBe(false);
  });
});
