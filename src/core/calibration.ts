/**
 * The arithmetic of the sound-delay calibration (ADR 3): a click sounds at a steady pace, the
 * player taps along, and how far their taps fall after the clicks is how much later they hear the
 * sound than the device reports. All times here are seconds on one clock: the time the device says
 * is being heard.
 */
import { LATENCY_RANGE } from './settings.ts';

export const CALIBRATION = {
  /**
   * Seconds between clicks. A tap is one whole period away from the same tap against the next
   * click, so the period is the width of the range of delays that can be told apart: 0.8 s covers
   * −300 to 500 ms exactly.
   */
  periodSec: 0.8,
  /** Taps wanted, and how many of the first are left out while the player finds the pace. */
  taps: 12,
  skip: 2,
  /** Taps scattered more than this (median distance from their middle, ms) measure nothing. */
  maxSpreadMs: 60,
  /** One press of "sooner" or "later", in milliseconds. */
  nudgeMs: 10,
} as const;

export interface TapResult {
  /** How much later than the device reports the player hears the click, in whole milliseconds. */
  readonly offsetMs: number;
  /** How scattered the taps were: the median distance from their middle, in milliseconds. */
  readonly spreadMs: number;
  /** Whether the taps were even enough to trust. */
  readonly steady: boolean;
}

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/** `value` moved by whole periods into `[min, min + period)`. */
const fold = (value: number, min: number, period: number): number =>
  value - Math.floor((value - min) / period) * period;

/**
 * The delay a run of taps shows. `taps` are tap times and clicks are reported heard at
 * `firstClick + k × period`. The first `skip` taps are left out. Null with fewer than three taps
 * left. The answer lies in `[minMs, minMs + period)`: a tap cannot say which click it answered.
 */
export function tapOffset(
  taps: readonly number[],
  firstClick: number,
  period: number = CALIBRATION.periodSec,
  skip: number = CALIBRATION.skip,
  minMs: number = LATENCY_RANGE.min,
): TapResult | null {
  const used = taps.slice(skip);
  if (used.length < 3 || !(period > 0)) return null;
  // Each tap is a point on a circle one period round; their middle is the mean direction, which
  // does not care where the circle is cut.
  let x = 0;
  let y = 0;
  const turn = (2 * Math.PI) / period;
  for (const tap of used) {
    x += Math.cos((tap - firstClick) * turn);
    y += Math.sin((tap - firstClick) * turn);
  }
  const middle = Math.atan2(y, x) / turn;
  // Then the median of the taps round that middle, which one stray tap does not move.
  const around = used.map((tap) => fold(tap - firstClick - middle, -period / 2, period));
  const centre = median(around);
  const spread = median(around.map((value) => Math.abs(value - centre)));
  const offset = fold(middle + centre, minMs / 1000, period);
  return {
    offsetMs: Math.round(offset * 1000),
    spreadMs: Math.round(spread * 1000),
    steady: spread * 1000 <= CALIBRATION.maxSpreadMs,
  };
}

/**
 * Where between two clicks the player is at time `t`, as they hear it with a delay of `offsetMs`:
 * 0 at the moment a click is heard, rising to 1 at the next.
 */
export function clickPhase(
  t: number,
  firstClick: number,
  offsetMs: number,
  period: number = CALIBRATION.periodSec,
): number {
  return fold(t - firstClick - offsetMs / 1000, 0, period) / period;
}

/** A delay moved by `byMs` and kept inside the range the settings allow. */
export function nudged(offsetMs: number, byMs: number): number {
  return Math.min(LATENCY_RANGE.max, Math.max(LATENCY_RANGE.min, offsetMs + byMs));
}
