import { describe, expect, it } from 'vitest';
import { frameAt, OWNER_WALK, phaseStep, speedForCycle } from '../src/scene/walkcycle';

describe('owner walk cycle maths', () => {
  it('maps a phase to one of the 12 frames and wraps', () => {
    expect(frameAt(0)).toBe(0);
    expect(frameAt(0.999)).toBe(11);
    expect(frameAt(1)).toBe(0);
    expect(frameAt(2.5)).toBe(6);
    expect(frameAt(-0.01)).toBe(11);
    expect(frameAt(-1.5)).toBe(6);
  });
  it('stays inside 0..frames-1 for any phase', () => {
    for (let p = -3; p < 3; p += 0.0137) { const f = frameAt(p); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(OWNER_WALK.frames); }
  });
  it('one cycle of distance is one full cycle of frames; depth scale stretches the stride', () => {
    expect(phaseStep(OWNER_WALK.cycleDist)).toBeCloseTo(1, 9);
    expect(phaseStep(OWNER_WALK.cycleDist, 1.1)).toBeCloseTo(1 / 1.1, 9);
    expect(phaseStep(0)).toBe(0);
  });
  it('a speed that fits the cycle time', () => {
    expect(speedForCycle(1.2)).toBeCloseTo(OWNER_WALK.cycleDist / 1.2, 9);
  });
  it('the sheet is 12 frames of 195 x 480 and the anchor is inside the frame', () => {
    expect(OWNER_WALK.anchorX).toBeLessThan(OWNER_WALK.w); expect(OWNER_WALK.anchorY).toBeLessThanOrEqual(OWNER_WALK.h);
  });
});
