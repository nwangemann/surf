/**
 * Seeded random numbers. Course generation and prop placement must give the same result for the
 * same seed on every device, so nothing in the game calls `Math.random`.
 */
export interface Rng {
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [0, n). */
  int(n: number): number;
  /** One item, chosen with the given weights (all weights zero or negative: the first item). */
  pick<T>(items: readonly T[], weights?: readonly number[]): T;
  /** A new generator whose stream depends on this seed and `label`, not on how far this one has run. */
  fork(label: string): Rng;
}

/** FNV-1a, 32-bit: a stable hash for turning labels into seeds. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, and identical in every JavaScript engine. */
export function createRng(seed: number): Rng {
  const origin = seed >>> 0;
  let state = origin;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    next,
    int,
    pick<T>(items: readonly T[], weights?: readonly number[]): T {
      if (items.length === 0) throw new RangeError('pick from an empty list');
      let index = 0;
      if (weights) {
        let total = 0;
        for (let i = 0; i < items.length; i++) total += Math.max(0, weights[i] ?? 0);
        let roll = next() * total;
        for (let i = 0; i < items.length; i++) {
          const w = Math.max(0, weights[i] ?? 0);
          if (w > 0 && roll < w) {
            index = i;
            break;
          }
          roll -= w;
        }
      } else {
        index = int(items.length);
      }
      return items[index] as T;
    },
    fork: (label: string) => createRng(origin ^ hashString(label)),
  };
}
