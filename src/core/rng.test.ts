import { describe, expect, it } from 'vitest';
import { createRng, hashString } from './rng';

describe('createRng', () => {
  it('gives the same stream for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(
      Array.from({ length: 5 }, () => b.next()),
    );
  });

  it('gives the stream every engine must give', () => {
    // Pinned values: a change here would silently change every generated course.
    const r = createRng(1);
    expect([r.next(), r.next(), r.next()].map((v) => Math.round(v * 1e6))).toEqual([
      627074, 2736, 527447,
    ]);
  });

  it('stays in [0, 1) and spreads evenly', () => {
    const r = createRng(7);
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 10_000).toBeCloseTo(0.5, 1);
  });

  it('picks by weight and never picks a zero weight', () => {
    const r = createRng(3);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) counts[r.pick(['a', 'b', 'c'] as const, [1, 0, 3])]++;
    expect(counts.b).toBe(0);
    expect(counts.c).toBeGreaterThan(counts.a * 2);
  });

  it('falls back to the first item when no weight is positive', () => {
    expect(createRng(3).pick(['a', 'b'], [0, 0])).toBe('a');
  });

  it('forks a stream that does not depend on how far the parent has run', () => {
    const parent = createRng(9);
    const early = parent.fork('chorus').next();
    parent.next();
    parent.next();
    expect(parent.fork('chorus').next()).toBe(early);
    expect(parent.fork('verse').next()).not.toBe(early);
  });
});

describe('hashString', () => {
  it('is stable', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
  });
});
