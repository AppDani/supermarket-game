// Small seeded random number generator so the same seed always gives the same shop history.

export function hash(...nums: number[]): number {
  let h = 2166136261 >>> 0;
  for (const n of nums) {
    let x = Math.floor(n) >>> 0;
    // mix both halves of large numbers
    const hi = Math.floor(n / 4294967296) >>> 0;
    for (const v of [x, hi]) {
      h ^= v;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= h >>> 13;
      h = Math.imul(h, 0x5bd1e995) >>> 0;
    }
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normal(rng: () => number): number {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
