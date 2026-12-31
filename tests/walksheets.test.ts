import { describe, it, expect } from 'vitest';
import { CUSTOMERS } from '../src/scene/layout';
import { WALKS } from '../src/scene/walksheets';

const STAFF = ['tomas', 'priya', 'gus'];
const EVERYBODY = [...CUSTOMERS, ...STAFF];

// The files come in as data URLs (Vite ?inline) so the test needs no Node types.
const files = import.meta.glob('../src/art/people/*-walk.webp', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
function bytesOf(n: string): Uint8Array | null {
  const url = files[`../src/art/people/${n}-walk.webp`]; if (!url) return null;
  const bin = atob(url.slice(url.indexOf(',') + 1)); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
const ascii = (u: Uint8Array, a: number, b: number) => String.fromCharCode(...u.slice(a, b));
const le = (u: Uint8Array, at: number, n: number) => { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + u[at + i]; return v; };
/** Pixel size of a webp (VP8X, VP8L or plain VP8). */
function webpSize(u: Uint8Array): [number, number] {
  expect(ascii(u, 0, 4)).toBe('RIFF'); expect(ascii(u, 8, 12)).toBe('WEBP');
  const kind = ascii(u, 12, 16);
  if (kind === 'VP8X') return [1 + le(u, 24, 3), 1 + le(u, 27, 3)];
  if (kind === 'VP8L') { const b = le(u, 21, 4); return [1 + (b & 0x3fff), 1 + ((b >>> 14) & 0x3fff)]; }
  return [le(u, 26, 2) & 0x3fff, le(u, 28, 2) & 0x3fff];
}

describe('walk sheets of customers and employees', () => {
  it('every customer look and every employee has a sheet entry and a webp file of exactly 12 frames', () => {
    for (const n of EVERYBODY) {
      const sh = WALKS[n]; expect(sh, n).toBeDefined();
      expect(sh.frames, n).toBe(12);
      const u = bytesOf(n); expect(u, `${n} file`).not.toBeNull();
      const [w, h] = webpSize(u!);
      expect([w, h], n).toEqual([sh.w * sh.frames, sh.h]);
    }
  });
  it('the ground anchor lies inside the frame, near its bottom, and the numbers are sane', () => {
    for (const n of EVERYBODY) {
      const sh = WALKS[n];
      expect(sh.anchorX, n).toBeGreaterThan(sh.w * 0.25); expect(sh.anchorX, n).toBeLessThan(sh.w * 0.75);
      expect(sh.anchorY, n).toBeGreaterThan(sh.h * 0.85); expect(sh.anchorY, n).toBeLessThanOrEqual(sh.h);
      expect(sh.calm).toBeGreaterThanOrEqual(0); expect(sh.calm).toBeLessThan(sh.frames);
      expect(sh.cycleDist).toBeGreaterThanOrEqual(30); expect(sh.cycleDist).toBeLessThanOrEqual(90);
      expect(sh.cycleSec).toBeGreaterThan(0.8); expect(sh.cycleSec).toBeLessThan(3);
    }
  });
  it('haddad and okafor take shorter steps than the others', () => {
    const others = ['commuter', 'jules', 'lena', 'petrov'].map((n) => WALKS[n].cycleDist);
    for (const n of ['haddad', 'okafor']) expect(WALKS[n].cycleDist).toBeLessThan(Math.min(...others));
  });
  it('the employees: Priya is drawn looking left, everybody else right; each sheet stays under 120 KB', () => {
    for (const n of EVERYBODY) expect(WALKS[n].face, n).toBe(n === 'priya' ? -1 : undefined);
    for (const n of STAFF) expect(bytesOf(n)!.length / 1024, n).toBeLessThan(120);
  });
  it('the six customer sheets together stay under 900 KB', () => {
    const kb = CUSTOMERS.reduce((s, n) => s + bytesOf(n)!.length, 0) / 1024;
    expect(kb).toBeLessThan(900);
  });
});
