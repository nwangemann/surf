import { describe, expect, it } from 'vitest';
import { paintedShare, reportPace, startPace, strokeShare } from './painting';

/** A job whose steps end at these shares, at an even pace of `totalMs` for the whole. */
function paint(shares: readonly number[], totalMs: number) {
  const pace = startPace(0);
  reportPace(pace, 0, shares[0] ?? 1, 0);
  const seen: number[] = [];
  let step = 0;
  for (let now = 0; now <= totalMs + 3000; now += 16) {
    while (step < shares.length && now >= (shares[step] ?? 1) * totalMs) {
      reportPace(pace, shares[step] ?? 1, shares[step + 1] ?? 1, now);
      step++;
    }
    seen.push(paintedShare(pace, now));
  }
  return seen;
}

describe('the painting of the wave', () => {
  const shares = [0.05, 0.22, 0.32, 0.53, 0.56, 0.9, 0.95, 1];

  it.each([2000, 20_000, 60_000])('never falls and never jumps, over %i ms', (totalMs) => {
    const seen = paint(shares, totalMs);
    for (let i = 1; i < seen.length; i++) {
      const moved = (seen[i] ?? 0) - (seen[i - 1] ?? 0);
      expect(moved).toBeGreaterThanOrEqual(-1e-9);
      // A sixtieth of a second never paints more than a fiftieth of the wave.
      expect(moved).toBeLessThan(0.02);
    }
    expect(seen.at(-1)).toBeGreaterThan(0.99);
    expect(seen.at(-1)).toBeLessThanOrEqual(1);
  });

  it('keeps moving through a long step, and waits for its end', () => {
    const pace = startPace(0);
    reportPace(pace, 0.1, 0.2, 1000);
    reportPace(pace, 0.2, 0.6, 2000);
    const early = paintedShare(pace, 3000);
    const late = paintedShare(pace, 60_000);
    expect(early).toBeGreaterThan(0.25);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeLessThanOrEqual(0.6);
  });

  it('paints its strokes one at a time', () => {
    expect(strokeShare(0.25, 0, 6)).toBe(1);
    expect(strokeShare(0.25, 1, 6)).toBeCloseTo(0.5, 10);
    expect(strokeShare(0.25, 2, 6)).toBe(0);
  });
});
