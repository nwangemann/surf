/**
 * Dynamic resolution (ADR 9): how large the scene is drawn, as a share of the canvas's size each
 * way, chosen from how long frames are taking. The picture keeps its frame rate and gives up
 * sharpness, which the watercolour pass hides well.
 *
 * - Frames running slow for half a second, on average or one in twelve of them late: draw a step
 *   smaller.
 * - Frames steady for a while: try a step larger. If that is slow again at once, wait twice as
 *   long before the next try.
 * - Still as slow at the smallest size: resolution is not what is slow (a display that runs at
 *   30 frames a second, or the processor), so go back to the size it started from and leave it
 *   there for a while.
 *
 * Only the sharpness of a frame depends on this, never what is in it.
 */

/** The smallest scale, and the size of one step. */
export const MIN_SCALE = 0.5;
const STEP = 0.1;
/** The frame time aimed for, in milliseconds, and the averages that count as slow and steady. */
const BUDGET = 1000 / 60;
const SLOW = BUDGET * 1.2;
const STEADY = BUDGET * 1.08;
/** A frame this long missed its turn on the display; this share of them late is a stutter. */
const LATE = BUDGET * 1.4;
const LATE_SHARE = 0.08;
/** Seconds of slow frames before a step down, and of steady ones before the first step up. */
const SLOW_FOR = 0.5;
const FIRST_WAIT = 4;
const LONGEST_WAIT = 60;
/** Seconds to leave the size alone after finding that resolution is not what is slow. */
const FIRST_HOLD = 30;
const LONGEST_HOLD = 300;

export interface Governor {
  /** 0.5–1: the scene's size each way, as a share of the canvas's. */
  scale: number;
  /** The largest scale it may step up to: 1, or less for a picture that need not be sharp. */
  ceiling: number;
  /** The running average frame time in milliseconds. */
  average: number;
  /** The running share of frames that came late, 0–1, over about the last half second. */
  late: number;
  slowFor: number;
  steadyFor: number;
  /** Seconds of steady frames wanted before the next step up. */
  wait: number;
  sinceUp: number;
  /** While stepping down: the scale and the average it started from. 0 when not. */
  from: number;
  before: number;
  /** Seconds left in which the size is left alone, and how long the next such spell is. */
  hold: number;
  nextHold: number;
}

export const createGovernor = (ceiling = 1): Governor => ({
  scale: ceiling,
  ceiling,
  average: BUDGET,
  late: 0,
  slowFor: 0,
  steadyFor: 0,
  wait: FIRST_WAIT,
  sinceUp: 1e3,
  from: 0,
  before: 0,
  hold: 0,
  nextHold: FIRST_HOLD,
});

const stepped = (scale: number, by: number, ceiling: number) =>
  Math.min(ceiling, Math.max(MIN_SCALE, Math.round((scale + by) * 10) / 10));

/**
 * Takes one frame's length in milliseconds and returns the scale to draw at. A frame longer than
 * a tenth of a second is a pause or a hidden page, not a slow frame, and is ignored.
 */
export function governFrame(g: Governor, frameMs: number): number {
  if (!(frameMs > 0) || frameMs > 100) return g.scale;
  const dt = frameMs / 1000;
  g.average += (frameMs - g.average) * 0.1;
  g.late += ((frameMs > LATE ? 1 : 0) - g.late) * 0.03;
  g.sinceUp += dt;
  if (g.hold > 0) {
    g.hold -= dt;
    return g.scale;
  }

  if (g.average > SLOW || g.late > LATE_SHARE) {
    g.slowFor += dt;
    g.steadyFor = 0;
  } else {
    g.slowFor = 0;
    g.from = 0;
    if (g.average < STEADY && g.late < LATE_SHARE / 4) g.steadyFor += dt;
  }

  if (g.slowFor >= SLOW_FOR) {
    g.slowFor = 0;
    if (g.scale > MIN_SCALE) {
      if (g.from === 0) {
        g.from = g.scale;
        g.before = g.average;
      }
      // A step up that was slow at once: wait longer before trying it again.
      if (g.sinceUp < 3) g.wait = Math.min(LONGEST_WAIT, g.wait * 2);
      g.scale = stepped(g.scale, -STEP, g.ceiling);
      g.late = 0;
    } else if (g.from !== 0 && g.average > g.before * 0.92) {
      // As small as it goes and no faster: resolution is not what is slow.
      g.scale = g.from;
      g.from = 0;
      g.hold = g.nextHold;
      g.nextHold = Math.min(LONGEST_HOLD, g.nextHold * 2);
    }
  } else if (g.steadyFor >= g.wait && g.scale < g.ceiling) {
    g.scale = stepped(g.scale, STEP, g.ceiling);
    g.steadyFor = 0;
    g.sinceUp = 0;
  }
  return g.scale;
}
