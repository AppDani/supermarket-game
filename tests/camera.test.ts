import { describe, expect, it } from 'vitest';
import { camToGeo, clampCam, homeCam, panBy, toArt, zoomAt, ZOOM_MAX, type CamView } from '../src/scene/camera';

// a phone: 390 x 844, pills end at 70, panel/tab bar starts at 774; the picture is 675 x 900 art units
const s = 390 / 615;
const V: CamView = { W: 390, H: 844, top: 70, bottom: 774, s, tx0: (390 - 675 * s) / 2, ty0: 70 + (704 - 900 * s) / 2, artW: 675, artH: 900 };
const covers = (c: ReturnType<typeof clampCam>) => {
  const g = camToGeo(c, V);
  return g.tx <= 1e-6 && g.tx + 675 * g.s >= V.W - 1e-6 && g.ty <= V.top + 1e-6 && g.ty + 900 * g.s >= V.bottom - 1e-6;
};

describe('camera', () => {
  it('zoom 1 is the fit and cannot be panned', () => {
    const h = homeCam(V);
    expect(camToGeo(h, V)).toEqual({ tx: V.tx0, ty: V.ty0, s: V.s });
    expect(panBy(h, V, 200, 200)).toEqual(h);
  });
  it('zoom is limited to 1..2', () => {
    const h = homeCam(V);
    expect(zoomAt(h, V, 10, 195, 400).z).toBe(ZOOM_MAX);
    expect(zoomAt(h, V, 0.1, 195, 400).z).toBe(1);
    expect(zoomAt(zoomAt(h, V, 2, 195, 400), V, 0.2, 195, 400)).toEqual(h);
  });
  it('zooming keeps the art point under the finger where it is (when no clamp is needed)', () => {
    const h = homeCam(V);
    const g0 = camToGeo(h, V);
    const f: [number, number] = [200, 420];
    const a0 = toArt(g0, f[0], f[1]);
    const c = zoomAt(h, V, 1.6, f[0], f[1]);
    const a1 = toArt(camToGeo(c, V), f[0], f[1]);
    expect(a1[0]).toBeCloseTo(a0[0], 4); expect(a1[1]).toBeCloseTo(a0[1], 4);
  });
  it('never shows an empty border when panning far in any direction', () => {
    let c = zoomAt(homeCam(V), V, 2, 195, 420);
    expect(covers(c)).toBe(true);
    for (const [dx, dy] of [[5000, 0], [-5000, 0], [0, 5000], [0, -5000], [4000, 4000], [-4000, -4000]]) {
      c = panBy(c, V, dx, dy);
      expect(covers(c)).toBe(true);
    }
  });
  it('covers the window at every zoom, also at the corners', () => {
    for (const z of [1.3, 1.7, 2]) for (const [fx, fy] of [[0, 70], [390, 70], [0, 774], [390, 774], [195, 420]]) {
      expect(covers(zoomAt(homeCam(V), V, z, fx, fy))).toBe(true);
    }
  });
  it('near zoom 1 the picture may be smaller than the window and is then centred, never off to a side', () => {
    const g = camToGeo(zoomAt(homeCam(V), V, 1.05, 10, 100), V);
    expect(g.tx).toBeLessThanOrEqual(1e-6); expect(g.tx + 675 * g.s).toBeGreaterThanOrEqual(V.W - 1e-6);
    expect(Math.abs(g.ty - V.ty0)).toBeLessThan(60);
  });
  it('a smaller window (tall panel) still keeps the picture covering it', () => {
    const v2: CamView = { ...V, bottom: 420, ty0: 70 - 143 * s };
    const c = zoomAt(homeCam(v2), v2, 2, 195, 300);
    const g = camToGeo(c, v2);
    expect(g.ty).toBeLessThanOrEqual(v2.top + 1e-6); expect(g.ty + 900 * g.s).toBeGreaterThanOrEqual(v2.bottom - 1e-6);
  });
  it('a zoomed view stays valid when the panel opens (re-clamp keeps the centre)', () => {
    const c = zoomAt(homeCam(V), V, 2, 300, 300);
    const v2: CamView = { ...V, bottom: 420 };
    const c2 = clampCam(c, v2);
    expect(c2.z).toBe(2);
    const g = camToGeo(c2, v2);
    expect(g.ty + 900 * g.s).toBeGreaterThanOrEqual(v2.bottom - 1e-6);
  });
  it('pointer to picture conversion round-trips through the transform', () => {
    const c = zoomAt(homeCam(V), V, 1.7, 100, 500);
    const g = camToGeo(c, V);
    const [ax, ay] = toArt(g, 250, 380);
    expect(g.tx + ax * g.s).toBeCloseTo(250, 6); expect(g.ty + ay * g.s).toBeCloseTo(380, 6);
  });
});
