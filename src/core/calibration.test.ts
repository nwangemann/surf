import { describe, expect, it } from 'vitest';
import { CALIBRATION, clickPhase, nudged, tapOffset } from './calibration';
import { createRng } from './rng';

const P = CALIBRATION.periodSec;

/** Taps `delayMs` after each click from the `from`th on, each off by what `jitter` gives (ms). */
const tapsAt = (delayMs: number, count = 12, jitter: (i: number) => number = () => 0, from = 3) =>
  Array.from({ length: count }, (_, i) => 5 + (from + i) * P + (delayMs + jitter(i)) / 1000);

describe('the sound-delay calibration', () => {
  it('reads the delay from taps that follow the clicks', () => {
    for (const delay of [-299, -120, 0, 85, 240, 499]) {
      const result = tapOffset(tapsAt(delay), 5);
      expect(result?.offsetMs).toBe(delay);
      expect(result?.spreadMs).toBe(0);
      expect(result?.steady).toBe(true);
    }
  });

  it('cannot tell a delay from the same delay one click on', () => {
    expect(tapOffset(tapsAt(85 + 800), 5)?.offsetMs).toBe(85);
    expect(tapOffset(tapsAt(-340), 5)?.offsetMs).toBe(460);
  });

  it('holds its answer through a human hand, also at the edge of the range', () => {
    for (const delay of [-290, 120, 490]) {
      const rng = createRng(7);
      const result = tapOffset(
        tapsAt(delay, 12, () => (rng.next() - 0.5) * 50),
        5,
      );
      expect(Math.abs((result?.offsetMs ?? 999) - delay)).toBeLessThan(15);
      expect(result?.steady).toBe(true);
    }
  });

  it('leaves out the first taps and is not moved by one stray tap', () => {
    const taps = tapsAt(100);
    taps[0] = (taps[0] ?? 0) + 0.3;
    taps[1] = (taps[1] ?? 0) - 0.25;
    taps[7] = (taps[7] ?? 0) + 0.2;
    expect(tapOffset(taps, 5)?.offsetMs).toBe(100);
  });

  it('says so when the taps are too uneven to measure', () => {
    const rng = createRng(3);
    const result = tapOffset(
      tapsAt(100, 12, () => (rng.next() - 0.5) * 700),
      5,
    );
    expect(result?.steady).toBe(false);
  });

  it('wants at least three taps after those left out', () => {
    expect(tapOffset(tapsAt(100, 4), 5)).toBeNull();
    expect(tapOffset(tapsAt(100, 5), 5)?.offsetMs).toBe(100);
  });

  it('puts the click where the player hears it', () => {
    expect(clickPhase(5 + 3 * P + 0.12, 5, 120)).toBeCloseTo(0, 9);
    expect(clickPhase(5 + 3 * P + 0.12 + P / 4, 5, 120)).toBeCloseTo(0.25, 9);
    expect(clickPhase(5, 5, 120)).toBeCloseTo(1 - 0.12 / P, 9);
  });

  it('keeps a nudged delay inside the range', () => {
    expect(nudged(100, 10)).toBe(110);
    expect(nudged(495, 10)).toBe(500);
    expect(nudged(-295, -10)).toBe(-300);
  });
});
