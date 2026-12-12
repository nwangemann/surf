/**
 * The rotation counter of the downhill ride (ADR 29 amendments, ADR 30): the whole turns the figure
 * is drawn making in one run of turning, spins and flips each added up along the way they went,
 * shown from `TURN_COUNT.from` and fading out over `TURN_COUNT.fadeSec` of song time once the run
 * is over. A run begins when the figure starts to turn and is over when it has been still for
 * `TURN_COUNT.stillSec` off the air. Counted from the angles the rider is drawn at, not from the
 * ride's airs, so a skim, a pop in the air or a turn that changes direction never restarts or
 * cancels it. Read from the ride's state, so a replay counts the same; nothing is kept between
 * runs. Allocates nothing: one `TurnCount` is made per game and updated in place.
 */
import { RIDE_MODE, type RideState } from './ride.ts';

/** Whether downhill rides show the rotation counter (ADR 30): false hides it everywhere. */
export const ROTATION_COUNTER = true;

export const TURN_COUNT = {
  /** The fewest whole turns in one run that show. */
  from: 1,
  /** How long the figure must be still, on a surface, for the run to be over, in seconds. */
  stillSec: 0.3,
  /** Turning slower than this, in turns a second of spin and flip together, is still. */
  stillRate: 0.05,
  /** How long the last count lingers, fading, once the run is over, in seconds of song time. */
  fadeSec: 0.7,
} as const;

export interface TurnCount {
  /** Turns of spin made this run, whichever way each went. */
  spin: number;
  /** Turns of flip made this run, whichever way each went. */
  flip: number;
  /** The whole turns made this run. */
  turns: number;
  /** Whether a run is under way (begun and not yet over). */
  running: boolean;
  /** Seconds the figure has been still. */
  stillFor: number;
  /** The song time the last run was over, or NaN while one runs or before any. */
  overAt: number;
  /** The angles last counted, in turns. */
  lastSpin: number;
  lastFlip: number;
  /** The song time last counted, to notice a ride taken back to an earlier point. */
  at: number;
}

export function createTurnCount(): TurnCount {
  return {
    spin: 0,
    flip: 0,
    turns: 0,
    running: false,
    stillFor: 0,
    overAt: Number.NaN,
    lastSpin: 0,
    lastFlip: 0,
    at: Number.NEGATIVE_INFINITY,
  };
}

/** Forgets everything counted. */
export function resetTurnCount(c: TurnCount): void {
  c.spin = 0;
  c.flip = 0;
  c.turns = 0;
  c.running = false;
  c.stillFor = 0;
  c.overAt = Number.NaN;
  c.at = Number.NEGATIVE_INFINITY;
}

/**
 * How near a whole turn counts as made, in turns (about 7°): set tricks ease the figure towards a
 * whole turn without ever quite reaching it.
 */
const SLACK = 0.02;

/** Counts the state `s` at song time `t`. */
export function countTurns(c: TurnCount, s: RideState, t: number): void {
  if (t < c.at) resetTurnCount(c);
  if (c.at === Number.NEGATIVE_INFINITY) {
    // Nothing to measure from yet: the first look only notes where the figure is.
    c.lastSpin = s.spin;
    c.lastFlip = s.flip;
    c.at = t;
    return;
  }
  const dt = t - c.at;
  if (dt <= 0) return;
  const spun = s.spin - c.lastSpin;
  const flipped = s.flip - c.lastFlip;
  const spin = spun < 0 ? -spun : spun;
  const flip = flipped < 0 ? -flipped : flipped;
  c.lastSpin = s.spin;
  c.lastFlip = s.flip;
  c.at = t;
  if (spin + flip > TURN_COUNT.stillRate * dt) {
    if (!c.running) {
      c.running = true;
      c.spin = 0;
      c.flip = 0;
      c.turns = 0;
      c.overAt = Number.NaN;
    }
    c.stillFor = 0;
  } else {
    c.stillFor += dt;
  }
  if (!c.running) return;
  c.spin += spin;
  c.flip += flip;
  c.turns = Math.floor(c.spin + SLACK) + Math.floor(c.flip + SLACK);
  if (c.stillFor >= TURN_COUNT.stillSec && s.mode !== RIDE_MODE.air) {
    c.running = false;
    c.overAt = t;
  }
}

/** The count to show at song time `t`: 0 for none. */
export function turnsShown(c: TurnCount, t: number): number {
  if (c.turns < TURN_COUNT.from) return 0;
  if (!c.running && (Number.isNaN(c.overAt) || t - c.overAt >= TURN_COUNT.fadeSec)) return 0;
  return c.turns;
}

/** Whether the count shown is a finished run's, fading out. */
export function turnsLanded(c: TurnCount): boolean {
  return !c.running && !Number.isNaN(c.overAt);
}
