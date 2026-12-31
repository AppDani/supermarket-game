// Pan and zoom of the painted shop picture. Pure maths, no DOM, so it can be tested.
// The view shows the picture (ART_W x ART_H art units) through a window; at zoom 1 the picture sits at its "home"
// fit (set by the caller) and cannot be panned; above 1 the picture always covers the window (no empty border).

export const ZOOM_MAX = 2;

export interface CamView {
  W: number;      // width of the view (px)
  H: number;      // height of the view (px)
  top: number;    // first free row below the pills (px)
  bottom: number; // last free row above the panel or tab bar (px)
  s: number;      // fit scale at zoom 1 (px per art unit)
  tx0: number;    // fit translation at zoom 1
  ty0: number;
  artW: number;
  artH: number;
}
export interface Cam { z: number; cx: number; cy: number } // zoom and the art point shown at the centre of the free window
export interface Geo { tx: number; ty: number; s: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The window centre in px (x, y) of the free area. */
export const centre = (v: CamView): [number, number] => [v.W / 2, (v.top + v.bottom) / 2];

export function homeCam(v: CamView): Cam {
  const [mx, my] = centre(v);
  return { z: 1, cx: (mx - v.tx0) / v.s, cy: (my - v.ty0) / v.s };
}

export function camToGeo(c: Cam, v: CamView): Geo {
  if (c.z <= 1) return { tx: v.tx0, ty: v.ty0, s: v.s };
  const S = v.s * c.z, [mx, my] = centre(v);
  return { tx: mx - c.cx * S, ty: my - c.cy * S, s: S };
}

/** Keep the zoom in range and the picture covering the window. Near zoom 1 the window grows from the free area to the whole view. */
export function clampCam(c: Cam, v: CamView): Cam {
  const z = clamp(c.z, 1, ZOOM_MAX);
  if (z <= 1.0001) return homeCam(v);
  const S = v.s * z, [mx, my] = centre(v);
  const t = clamp((z - 1) / 0.2, 0, 1);
  const wx0 = 0, wx1 = v.W;
  const wy0 = v.top * (1 - t), wy1 = v.bottom + (v.H - v.bottom) * t;
  const axis = (value: number, mid: number, w0: number, w1: number, size: number) => {
    // translation = mid - value*S; need translation <= w0 and translation + size >= w1
    const lo = (mid - w0) / S;           // value >= lo
    const hi = (mid + size - w1) / S;    // value <= hi
    if (lo > hi) return (mid - ((w0 + w1 - size) / 2)) / S; // picture smaller than the window: centre it
    return clamp(value, lo, hi);
  };
  return { z, cx: axis(c.cx, mx, wx0, wx1, v.artW * S), cy: axis(c.cy, my, wy0, wy1, v.artH * S) };
}

/** Screen point -> art point. */
export const toArt = (g: Geo, x: number, y: number): [number, number] => [(x - g.tx) / g.s, (y - g.ty) / g.s];

/** Zoom by `factor` keeping the art point under the screen point (fx, fy) where it is. */
export function zoomAt(c: Cam, v: CamView, factor: number, fx: number, fy: number): Cam {
  const g = camToGeo(c, v);
  const [ax, ay] = toArt(g, fx, fy);
  const z = clamp(c.z * factor, 1, ZOOM_MAX);
  if (z <= 1.0001) return homeCam(v);
  const S = v.s * z, [mx, my] = centre(v);
  // want fx = tx + ax*S with tx = mx - cx*S  =>  cx = ax - (fx - mx)/S
  return clampCam({ z, cx: ax - (fx - mx) / S, cy: ay - (fy - my) / S }, v);
}

/** Move the picture by (dx, dy) screen px. */
export function panBy(c: Cam, v: CamView, dx: number, dy: number): Cam {
  if (c.z <= 1.0001) return c;
  const S = v.s * c.z;
  return clampCam({ z: c.z, cx: c.cx - dx / S, cy: c.cy - dy / S }, v);
}
