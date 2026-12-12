import { describe, expect, it } from 'vitest';
import { interactionCount, interactionsPerMinute, longestBareSeconds } from './interactions.ts';
import type { Lift } from './types.ts';

const lift = (t: number, kind: Lift['kind'] = 'kicker'): Lift => ({
  kind,
  t,
  s0: 0,
  lip: 0,
  s1: 0,
  height: 1,
});

describe('interaction points', () => {
  it('counts every lift', () => {
    expect(interactionCount(undefined)).toBe(0);
    expect(interactionCount([lift(5), lift(20, 'launch'), lift(30, 'drum')])).toBe(3);
  });

  it('counts a minute', () => {
    expect(interactionsPerMinute([lift(5), lift(20)], 120)).toBeCloseTo(1);
    expect(interactionsPerMinute([lift(5)], 0)).toBe(0);
  });

  it('finds the longest bare stretch, ends included', () => {
    expect(longestBareSeconds([], 90)).toBe(90);
    expect(longestBareSeconds([lift(40), lift(10)], 100)).toBe(60);
    expect(longestBareSeconds([lift(10), lift(20)], 25)).toBe(10);
  });
});
