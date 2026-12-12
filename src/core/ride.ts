/**
 * The ride (ADR 13). Song time is the only clock: the rider's place along the path is looked up
 * from it, and only the sideways position, the height and the spin are simulated here, in fixed
 * steps of 1/120 s numbered from the start of the song. A step's result depends only on the state,
 * the surfaces and the intents whose time has come, never on how often `stepRide` is called, so a
 * recorded intent log replays exactly at any frame rate.
 *
 * There is no score and nothing to hit: the rider carves across the surfaces of `surface.ts`, is
 * pushed by their slopes, leaves them where they fall away and lands on whatever is below. The
 * world is one height everywhere (a ribbon, its side, or the sea), so "whatever is below" is no
 * special case.
 *
 * Nothing here allocates while stepping, and it uses only arithmetic that is identical in every
 * JavaScript engine (no `Math.exp`, `sin` and the like), so a state hash made on one device holds
 * on another.
 */
import { beatLengthAt, distanceAt } from './clock.ts';
import type { RideTuning } from './rideTuning.ts';
import {
  bowlWall,
  createPoint,
  heightAt,
  ribbonSpanAt,
  liftAt,
  loudnessAt,
  riseAt,
  sampleSurface,
  type Surface,
  type SurfacePoint,
} from './surface.ts';
import type { RideCourse } from './types.ts';
import { upperAt, upperIndexAt, upperRiseAt, uppersOf, type UpperRail } from './upper.ts';

/** Steps per second of song time. */
export const RIDE_RATE = 120;
const DT = 1 / RIDE_RATE;
/**
 * Metres before and after a lift's lip (ADR 21) in which the world falls away from the rider under
 * a launch's gravity, and after which no air counts as the lift's: a hop on the fall behind it is
 * any other hop.
 */
const LIP_BEFORE = 2;
const LIP_AFTER = 4;

// ---------------------------------------------------------------------------------------------
// Intents

/** What the player can ask for. The input layer (and the autopilot) speak only these. */
export const RIDE_INTENT = {
  /** Carve: a sideways speed to reach, −1 (full left) to 1 (full right). */
  carve: 0,
  /** The thumb lifted: the rider glides on. */
  release: 1,
  /**
   * The pop pressed, its value how far it was charged, 0 to 1: a tap is 0, a thumb held still for
   * the charge's full time is 1 (ADR 13, the charged pop). Taken on the surface; in the air every
   * pop is the same.
   */
  popDown: 2,
  popUp: 3,
  dive: 4,
  /** The thumb's sideways travel since it came down, in turns of spin. */
  spin: 5,
  /** The thumb's upward travel since it came down, in turns of flip (up is a backflip). */
  flip: 6,
  /** Which grab the pop held in the air is (ADR 17): a `GRAB` way. */
  grab: 7,
  /**
   * A flick on the surface (ADR 13, the flick): a pop thrown the flick's way with a trick picked
   * by its shape. Its value is the flick's direction in turns clockwise from straight up (up the
   * screen), −0.5 to 0.5: a flick to the right is 0.25. In the air it does nothing.
   */
  flick: 8,
  /**
   * The speed of the flick that follows, in pixels a millisecond (ADR 20): how fast free rotation
   * turns. A flick with none before it is taken at the slowest a flick can be.
   */
  flickPace: 9,
  /**
   * A thumb came down still on the surface (value 1), or moved and is no longer charging (0)
   * (ADR 13, the crouch and the powered window). Only the picture reads it: the figure crouches
   * as the pop charges.
   */
  charge: 10,
  /**
   * A thumb put down in the air and held still (value 1), or moved or lifted (0) (ADR 20,
   * amendment): free rotation steadies the rider towards the forward pose ahead while it lasts.
   * A carve, a drag or a release ends it too.
   */
  steady: 11,
} as const;

/**
 * The charged pop's times, in seconds held (ADR 13): a hold under `tap` is a tap, a charge is full
 * at `full`, and a hold past `limit` is a resting thumb that pops nothing.
 */
export const CHARGE_TIME = { tap: 0.22, full: 0.6, limit: 1.2 } as const;
/** Seconds the crouch takes to rise again once a hold has gone past `CHARGE_TIME.limit`. */
const CHARGE_LETGO = 0.15;

/** How the air turns the rider (ADR 20): free rotation from rates, or today's set tricks. */
export type RideRotation = 'free' | 'tricks';
/** The speed of the slowest flick, pixels a millisecond: what a flick with no pace is taken at. */
export const FLICK_PACE_MIN = 0.4;
export type RideIntentKind = (typeof RIDE_INTENT)[keyof typeof RIDE_INTENT];

/**
 * The ways of a grab (ADR 17): the middle grab of a pop held still, and the four the holding
 * finger picks by moving up (the nose), down (the tail), left or right.
 */
export const GRAB = { middle: 0, nose: 1, tail: 2, left: 3, right: 4 } as const;
export type GrabWay = (typeof GRAB)[keyof typeof GRAB];

/**
 * A ride's intents in the order they were given, each with its song time. It is the replay of the
 * ride: the same log, the same course and the same tuning give the same state at every step.
 */
export interface RideLog {
  n: number;
  t: Float64Array;
  k: Uint8Array;
  x: Float64Array;
}

export function createRideLog(capacity = 4096): RideLog {
  return {
    n: 0,
    t: new Float64Array(capacity),
    k: new Uint8Array(capacity),
    x: new Float64Array(capacity),
  };
}

/** Adds an intent at song time `t`. Times must not go backwards. */
export function pushRideIntent(log: RideLog, kind: RideIntentKind, t: number, x = 0): void {
  if (log.n === log.t.length) {
    const size = Math.max(16, log.n * 2);
    const times = new Float64Array(size);
    const kinds = new Uint8Array(size);
    const values = new Float64Array(size);
    times.set(log.t);
    kinds.set(log.k);
    values.set(log.x);
    log.t = times;
    log.k = kinds;
    log.x = values;
  }
  const last = log.n > 0 ? (log.t[log.n - 1] ?? 0) : -Infinity;
  log.t[log.n] = Math.max(t, last);
  log.k[log.n] = kind;
  log.x[log.n] = x;
  log.n++;
}

/**
 * Adds an intent as it arrives during play. One whose time has already been simulated is moved to
 * the next step, which is where it takes effect anyway, so the log replays exactly. Live input,
 * and the autopilot, write through this.
 */
export function recordRideIntent(
  log: RideLog,
  state: RideState,
  kind: RideIntentKind,
  t: number,
  x = 0,
): void {
  pushRideIntent(log, kind, t > state.tick / RIDE_RATE ? t : (state.tick + 1) / RIDE_RATE, x);
}

// ---------------------------------------------------------------------------------------------
// The ride, prepared

/** The parts of a course the ride needs beside its surfaces. */
export type RideSource = Pick<
  RideCourse,
  'beats' | 'jumpBeats' | 'durationSec' | 'lifts' | 'uppers'
>;

/** A course, its surfaces and a tuning, prepared once for stepping. */
export interface Ride {
  readonly course: RideSource;
  readonly surface: Surface;
  readonly tuning: RideTuning;
  /** The upper rails (ADR 31), in order along: each stretch the course marks, on its ribbon. */
  readonly uppers: readonly UpperRail[];
  /** What one step leaves of the gap to the carve's speed, and of a glide's speed. */
  readonly gripKeep: number;
  readonly glideKeep: number;
  /** What one step leaves of the gap to the air's wanted sideways speed (ADR 22). */
  readonly airGripKeep: number;
  /** What one step leaves of the gap to the spin asked for, in the air and on a surface. */
  readonly followKeep: number;
  readonly settleKeep: number;
  /** Free rotation (ADR 20): the air turns the rider at a rate the flick and drags set. */
  readonly free: boolean;
}

/**
 * Gravity at song time `t`, m/s²: that of a hop `weight` metres high lasting `jumpBeats` beats, so
 * the time in the air keeps step with the song.
 */
export function rideGravity(ride: Ride, t: number): number {
  const time = popTime(ride, t);
  return (8 * ride.tuning.weight) / (time * time);
}

/**
 * Gravity on a rider in a pop's air: `airGravity` of the ride's, so an air hangs longer than the
 * beat while the surface keeps its grip and a crest left without a pop falls as before (ADR 16).
 */
export function airGravityAt(ride: Ride, t: number): number {
  return rideGravity(ride, t) * ride.tuning.airGravity;
}

/** e^(−x) for x ≥ 0 from additions, multiplications and one division only. */
function expNeg(x: number): number {
  let halvings = 0;
  let y = x;
  while (y > 0.5) {
    y /= 2;
    halvings++;
  }
  let term = 1;
  let sum = 1;
  for (let k = 1; k <= 18; k++) {
    term *= y / k;
    sum += term;
  }
  for (let i = 0; i < halvings; i++) sum *= sum;
  return 1 / sum;
}

export function createRide(
  course: RideSource,
  surface: Surface,
  tuning: RideTuning = surface.tuning,
  rotation: RideRotation = 'tricks',
): Ride {
  return {
    course,
    surface,
    tuning,
    uppers: uppersOf(surface, course.uppers),
    gripKeep: expNeg(tuning.grip * DT),
    airGripKeep: expNeg(tuning.airGrip * DT),
    glideKeep: expNeg((Math.LN2 * DT) / tuning.glideHalf),
    followKeep: expNeg(tuning.spinFollow * DT),
    settleKeep: expNeg(tuning.spinSettle * DT),
    free: rotation === 'free',
  };
}

// ---------------------------------------------------------------------------------------------
// State

export const RIDE_MODE = { surf: 0, air: 1 } as const;

/** Things that happened, for sound, haptics and effects to react to. */
export const RIDE_FX = {
  /** A pop left the surface: `strength` is how far it was charged, 0 to 1. */
  pop: 1,
  /** The rider came down after a real air: on `ribbon`, with `strength` the speed of meeting it. */
  land: 2,
  /** That landing was crooked: `strength` is how far off straight, in turns (at most a half). */
  crooked: 3,
  /** A pop in the air: `strength` is which jump of this air it is, 2 for a double, 3 a triple. */
  airPop: 4,
  /**
   * The air just landed, cleanly, held a trick: `strength` is how many moves it held (each half
   * turn of spin, each whole flip, each pop in the air), so the world can answer in kind.
   */
  trick: 5,
  /** A grab was held long enough to count (ADR 17): `strength` is its `GRAB` way. */
  grab: 6,
  /**
   * The rider was caught on a ribbon's edge from the air (ADR 17): `strength` is the side, ±1; ±2
   * when the catch is on an upper rail (ADR 31), so its sound can be told apart.
   */
  slide: 7,
  /**
   * The bowl's lip sent the rider straight up (ADR 19): `strength` is the speed it sent them at,
   * m/s. The air that follows counts as a pop's.
   */
  lip: 9,
  /**
   * A move made in a launch's air (ADR 21), told as it is made: a half turn of spin, a whole flip,
   * a grab that counts or a pop in the air. `ribbon` is the voice it sounds in, the instrument
   * loudest at the drop; `strength` how many moves the air has held so far, counting this one.
   */
  move: 10,
  /**
   * A launch's air came down (ADR 21), straight after its `land`: `ribbon` is where, `strength`
   * how many moves the air held. Its moves were told as made, so no `trick` follows.
   */
  resolve: 11,
} as const;

/** How many happenings the state remembers. A reader that falls further behind misses some. */
export const RIDE_FX_SLOTS = 64;
/** Numbers in each: the step, a `RIDE_FX`, the ribbon (−1 for the sea), the strength × 1000. */
export const RIDE_FX_SIZE = 4;

const NEVER = -1e9;

/** Everything that changes during a ride. Numbers only: nothing to collect. */
export interface RideState {
  /** Steps taken. The state is that of song time `tick / RIDE_RATE`. */
  tick: number;
  /** The next intent in the log. */
  cursor: number;
  done: boolean;

  /** Across the path, metres from the middle line (right is positive): position and speed. */
  x: number;
  vx: number;
  /** Height above the sea, and vertical speed. */
  y: number;
  vy: number;
  /** Position one step ago, for drawing between steps. */
  px: number;
  py: number;
  /** The height of the surface under the rider, and which ribbon it is (−1 for the sea). */
  floor: number;
  ribbon: number;
  /** The surface's slope across the path under the rider, and how fast it is carrying them up. */
  slope: number;
  lift: number;

  mode: number;
  /** The carve asked for, −1 to 1, and whether the thumb is down. */
  carve: number;
  carving: boolean;
  /**
   * The sideways speed the air steers towards (ADR 22): the speed the rider left the surface with,
   * moved by the thumb's travel in the air and set by a flick there. On the surface it follows
   * the sideways speed.
   */
  airWant: number;

  /** Whether the pop is held down, and when one was last asked for in the air, at what charge. */
  held: boolean;
  bufferedAt: number;
  bufferedCharge: number;
  diving: boolean;
  /** Seconds of float left in this air, and whether it has got clear of the surface. */
  floatLeft: number;
  clear: boolean;

  /**
   * Which way the rider faces, in turns from straight ahead (clockwise from above is positive),
   * the same one step ago, and where it is heading. A whole or a half number is straight:
   * forwards or backwards.
   */
  spin: number;
  pspin: number;
  spinTo: number;
  /** The last spin the thumb asked for, so that the next one is taken as a change from it. */
  spinGrab: number;
  /**
   * The flip: turns about the line across the path (positive is a backflip, nose up and over), one
   * step ago, where it is heading, and the last flip the thumb asked for. A whole number is upright.
   */
  flip: number;
  pflip: number;
  flipTo: number;
  flipGrab: number;
  /**
   * Free rotation (ADR 20): the spin and flip rates asked for, in turns a second (up to
   * `spinCeiling` together; drawn at no more than `spinMax`), and the pace of a flick about to be
   * taken, 0 when none was given.
   */
  spinRate: number;
  flipRate: number;
  /** Seconds the free rates have run since a flick set them or a drag pushed them (ADR 20). */
  turnFor: number;
  flickPace: number;
  /**
   * Free rotation's settle (ADR 20): the song time it began (`NEVER` when none is under way), how
   * long it runs, the spin and flip it began from, the rates they were drawn turning at then, and
   * the landing pose it eases them to. `settleOver` is the overspin share (`overspinShare`) at its
   * start, which the heightened moment fades from over the settle: drawing and sound only, so it
   * is left out of the hash.
   */
  settleAt: number;
  settleFor: number;
  settleSpin: number;
  settleFlip: number;
  settleSpinRate: number;
  settleFlipRate: number;
  settleSpinTo: number;
  settleFlipTo: number;
  settleOver: number;
  /**
   * The steadying (ADR 20, amendment): whether a still thumb is held for it, the song time it last
   * began to act (`NEVER` when it has not since the rates were last set), and the overspin share
   * then, which the heightened moment fades from: drawing and sound only, so it is not hashed.
   */
  steady: boolean;
  steadyAt: number;
  steadyOver: number;
  /** Pops taken in this air, counting the one that left the surface, and the spin and flip it left with. */
  jumps: number;
  /**
   * The lift (ADR 21) this air was thrown from or popped off, as its index in the course's
   * `lifts`, or −1: a launch's air falls under the launch's own gravity, a kicker's under
   * `airGravity`'s share, and a launch's landing costs no speed.
   */
  airFrom: number;
  spinFrom: number;
  flipFrom: number;
  /**
   * A launch's air as it goes (ADR 21): the song time this air began, the moves told so far, the
   * half turns of spin and whole flips among them, and the ribbon whose voice tells them (the
   * instrument loudest at the drop; −1 in any other air).
   */
  airAt: number;
  airMoves: number;
  airHalves: number;
  airFlips: number;
  airVoice: number;
  /**
   * The grab (ADR 17): its `GRAB` way, how long it has been held clear of the surface, in
   * seconds, and the ways that counted in this air, one bit each.
   */
  grabWay: number;
  grabFor: number;
  grabbed: number;
  /**
   * The edge slide (ADR 17): the side of `slideRibbon` the rider is held on (−1 left, 1 right, 0
   * not sliding), the song time it was caught, the carve asked for then (0 once the thumb lifts),
   * and the straight heading to come back to when it ends.
   */
  slide: number;
  slideRibbon: number;
  slideAt: number;
  slideCarve: number;
  slideSpin: number;
  /**
   * The upper rail the slide is on (ADR 31), its index in `Ride.uppers`, or −1: on a ribbon's edge,
   * or not sliding. A grind on a rail sets `slide` and `slideRibbon` too, as an edge's does.
   */
  upper: number;
  /** The highest the rider has been in this air. */
  peak: number;
  /**
   * Seconds the rider has been off every ribbon (ADR 27): the floor's ramps rise for a rider who
   * has been there a while.
   */
  offFor: number;
  /**
   * The floor's ramps (ADR 27): how far grown, 0–1; where they were set (distance and place);
   * and the way the nearest ribbons lie from there (−1 or 1).
   */
  rampGrow: number;
  rampS: number;
  rampX: number;
  rampDir: number;
  rampHalf: number;

  /**
   * The crouch and the powered window (ADR 13): the song time a still thumb began charging a pop
   * on the surface (`NEVER` when none is); the song time a full charge popped (`NEVER` when the
   * rider is not powered), the song time the window starts to fade (`NEVER` until the landing)
   * and how long the fade takes, in seconds.
   */
  chargeAt: number;
  poweredAt: number;
  poweredUntil: number;
  poweredFor: number;

  /** The last `RIDE_FX_SLOTS` happenings, `RIDE_FX_SIZE` numbers each; `fxCount` ever written. */
  fx: Int32Array;
  fxCount: number;
}

/** A rider at the start of the song, standing on the surface `x` metres across. */
export function createRideState(ride: Ride, x = 0): RideState {
  const state: RideState = {
    tick: 0,
    cursor: 0,
    done: false,
    x,
    vx: 0,
    airWant: 0,
    y: 0,
    vy: 0,
    px: x,
    py: 0,
    floor: 0,
    ribbon: -1,
    slope: 0,
    lift: 0,
    mode: RIDE_MODE.surf,
    carve: 0,
    carving: false,
    held: false,
    bufferedAt: NEVER,
    bufferedCharge: 0,
    diving: false,
    floatLeft: 0,
    clear: false,
    spin: 0,
    pspin: 0,
    spinTo: 0,
    spinGrab: 0,
    flip: 0,
    pflip: 0,
    flipTo: 0,
    flipGrab: 0,
    spinRate: 0,
    flipRate: 0,
    turnFor: 0,
    flickPace: 0,
    settleAt: NEVER,
    settleFor: 0,
    settleSpin: 0,
    settleFlip: 0,
    settleSpinRate: 0,
    settleFlipRate: 0,
    settleSpinTo: 0,
    settleFlipTo: 0,
    settleOver: 0,
    steady: false,
    steadyAt: NEVER,
    steadyOver: 0,
    jumps: 0,
    airFrom: -1,
    spinFrom: 0,
    flipFrom: 0,
    airAt: NEVER,
    airMoves: 0,
    airHalves: 0,
    airFlips: 0,
    airVoice: -1,
    grabWay: 0,
    grabFor: 0,
    grabbed: 0,
    slide: 0,
    slideRibbon: -1,
    slideAt: 0,
    slideCarve: 0,
    slideSpin: 0,
    upper: -1,
    peak: 0,
    offFor: 0,
    rampGrow: 0,
    rampS: 0,
    rampX: 0,
    rampDir: 1,
    rampHalf: ride.tuning.floorRampHalf,
    chargeAt: NEVER,
    poweredAt: NEVER,
    poweredUntil: NEVER,
    poweredFor: 0,
    fx: new Int32Array(RIDE_FX_SLOTS * RIDE_FX_SIZE),
    fxCount: 0,
  };
  sampleSurface(ride.surface, distanceAt(ride.surface.dist, 0), x, 0, point);
  state.y = state.py = state.floor = point.y;
  state.ribbon = point.ribbon;
  state.slope = point.slopeX;
  return state;
}

/** Makes `to` equal to `from` without allocating: for look-ahead, and for stepping back a bar. */
export function copyRideState(to: RideState, from: RideState): void {
  const { fx } = to;
  Object.assign(to, from);
  to.fx = fx;
  fx.set(from.fx);
}

const scratch = new Float64Array(50);
const scratchBytes = new Uint8Array(scratch.buffer);
const extra = new Float64Array(12);
const ramped = new Float64Array(5);
const rampedBytes = new Uint8Array(ramped.buffer);
const charged = new Float64Array(4);
const chargedBytes = new Uint8Array(charged.buffer);
const extraBytes = new Uint8Array(extra.buffer);
const steadied = new Float64Array(2);
const steadiedBytes = new Uint8Array(steadied.buffer);

/** A 32-bit fingerprint of the whole state. Equal states give equal hashes on every device. */
export function hashRideState(s: RideState): number {
  scratch[0] = s.tick;
  scratch[1] = s.cursor;
  scratch[2] = +s.done;
  scratch[3] = s.x;
  scratch[4] = s.vx;
  scratch[5] = s.y;
  scratch[6] = s.vy;
  scratch[7] = s.px;
  scratch[8] = s.py;
  scratch[9] = s.floor;
  scratch[10] = s.ribbon;
  scratch[11] = s.mode;
  scratch[12] = s.carve;
  scratch[13] = +s.carving;
  scratch[14] = s.slope;
  scratch[15] = s.lift;
  scratch[16] = +s.held;
  scratch[17] = s.bufferedAt;
  scratch[18] = +s.diving;
  scratch[19] = s.floatLeft;
  scratch[20] = +s.clear;
  scratch[21] = s.fxCount;
  scratch[22] = s.spin;
  scratch[23] = s.pspin;
  scratch[24] = s.spinTo;
  scratch[25] = s.spinGrab;
  scratch[26] = s.flip;
  scratch[27] = s.pflip;
  scratch[28] = s.flipTo;
  scratch[29] = s.flipGrab;
  scratch[30] = s.jumps;
  scratch[31] = s.spinFrom;
  scratch[32] = s.flipFrom;
  scratch[33] = s.grabWay;
  scratch[34] = s.grabFor;
  scratch[35] = s.grabbed;
  scratch[36] = s.slide;
  scratch[37] = s.slideRibbon;
  scratch[38] = s.slideAt;
  scratch[39] = s.slideCarve;
  scratch[40] = s.slideSpin;
  scratch[41] = s.peak;
  scratch[42] = s.offFor;
  scratch[48] = s.bufferedCharge;
  scratch[49] = s.airWant;
  let h = 0x811c9dc5;
  for (let i = 0; i < scratchBytes.length; i++) {
    h = Math.imul(h ^ (scratchBytes[i] ?? 0), 0x01000193);
  }
  // Free rotation's numbers (ADR 20) are folded in only when any is set, so a ride of set tricks
  // keeps the hashes it had before they existed.
  // So is the lift an air was thrown from (ADR 21), so a ride without lifts keeps its hashes.
  if (s.airFrom >= 0) h = Math.imul(h ^ (s.airFrom + 1), 0x01000193);
  // And the upper rail a grind is on (ADR 31), so a ride that grinds none keeps its hashes.
  if (s.upper >= 0) h = Math.imul(h ^ (s.upper + 0x10001), 0x01000193);
  if (s.spinRate !== 0 || s.flipRate !== 0 || s.flickPace !== 0 || s.settleAt !== NEVER) {
    extra[0] = s.spinRate;
    extra[1] = s.flipRate;
    extra[2] = s.flickPace;
    extra[3] = s.settleAt;
    extra[4] = s.settleFor;
    extra[5] = s.settleSpin;
    extra[6] = s.settleFlip;
    extra[7] = s.settleSpinRate;
    extra[8] = s.settleFlipRate;
    extra[9] = s.settleSpinTo;
    extra[10] = s.settleFlipTo;
    extra[11] = s.turnFor;
    for (let i = 0; i < extraBytes.length; i++) {
      h = Math.imul(h ^ (extraBytes[i] ?? 0), 0x01000193);
    }
  }
  // So is the steadying (ADR 20, amendment): a ride never steadied keeps its hashes.
  if (s.steady || s.steadyAt !== NEVER) {
    steadied[0] = +s.steady;
    steadied[1] = s.steadyAt;
    for (let i = 0; i < steadiedBytes.length; i++) {
      h = Math.imul(h ^ (steadiedBytes[i] ?? 0), 0x01000193);
    }
  }
  // So are the floor's ramps (ADR 27): a ride that never stayed on the floor keeps its hashes.
  if (s.rampGrow !== 0) {
    ramped[0] = s.rampGrow;
    ramped[1] = s.rampS;
    ramped[2] = s.rampX;
    ramped[3] = s.rampDir;
    ramped[4] = s.rampHalf;
    for (let i = 0; i < rampedBytes.length; i++) {
      h = Math.imul(h ^ (rampedBytes[i] ?? 0), 0x01000193);
    }
  }
  // So are the crouch and the powered window (ADR 13): a ride that never charged keeps its hashes.
  if (s.chargeAt !== NEVER || s.poweredAt !== NEVER) {
    charged[0] = s.chargeAt;
    charged[1] = s.poweredAt;
    charged[2] = s.poweredUntil;
    charged[3] = s.poweredFor;
    for (let i = 0; i < chargedBytes.length; i++) {
      h = Math.imul(h ^ (chargedBytes[i] ?? 0), 0x01000193);
    }
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------------------------
// Stepping

const point = createPoint();
const probe = createPoint();
const span = new Float32Array(2);

function note(s: RideState, code: number, ribbon: number, strength: number): void {
  const at = (s.fxCount % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
  s.fx[at] = s.tick;
  s.fx[at + 1] = code;
  s.fx[at + 2] = ribbon;
  s.fx[at + 3] = Math.round(strength * 1000);
  s.fxCount++;
}

/** Whether the rider is in the air and clear of the surface: beyond the reach of their edge. */
export function airborne(ride: Ride, s: RideState): boolean {
  return s.mode === RIDE_MODE.air && s.y - s.floor >= ride.tuning.skim;
}

/** The length of a pop on the flat at song time `t`, in seconds: `jumpBeats` beats. */
function popTime(ride: Ride, t: number): number {
  return ride.course.jumpBeats * beatLengthAt(ride.course.beats, t);
}

/**
 * The lift (ADR 21) that throws a rider leaving the surface `along` metres along from `ribbon`:
 * its index in the course's `lifts`, or −1. A launch or a section's kicker throws anyone over the
 * part of its run-in standing at least half its height and just past its lip; a
 * drum kicker throws only a rider on the drums' ribbon, up to just past its lip.
 */
function liftLeft(ride: Ride, along: number, ribbon: number): number {
  const lifts = ride.course.lifts;
  if (!lifts) return -1;
  for (let i = 0; i < lifts.length; i++) {
    const one = lifts[i];
    if (!one || one.kind === 'ledge' || along < one.s0 || along > one.lip + LIP_AFTER) continue;
    if (one.kind === 'drum') {
      if (ribbon >= 0 && ride.surface.ribbons[ribbon]?.role === 'drums') return i;
    } else if (liftAt(ride.surface, along) >= one.height / 2) return i;
  }
  return -1;
}

/**
 * How fast a launch's ramp rises at its lip, in metres a second, when song time `t` is within
 * `LIP_BEFORE` metres short of that lip; else 0.
 */
function lipRiseNear(ride: Ride, t: number): number {
  const lifts = ride.course.lifts;
  if (!lifts) return 0;
  const { surface } = ride;
  const along = distanceAt(surface.dist, t);
  for (const one of lifts) {
    if (one.kind !== 'launch' || along < one.lip - LIP_BEFORE || along > one.lip) continue;
    const before = distanceAt(surface.dist, one.t - DT);
    return (liftAt(surface, one.lip) - liftAt(surface, before)) * RIDE_RATE;
  }
  return 0;
}

/** The launch's gravity (ADR 21) on a rider on the surface `along` metres along past its lip, or 0. */
function launchPullAt(ride: Ride, along: number): number {
  const lifts = ride.course.lifts;
  if (!lifts) return 0;
  for (let i = 0; i < lifts.length; i++) {
    const one = lifts[i];
    if (one?.kind === 'launch' && along >= one.lip - LIP_BEFORE && along <= one.lip + LIP_AFTER) {
      return one.gravity ?? 0;
    }
  }
  return 0;
}

/**
 * Gravity on the rider in the air at song time `t`, before a float or a dive: a launch's own
 * (ADR 21); `airGravity`'s share of the ride's off a kicker or after a pop (ADR 16); else the
 * ride's, so that a swell left without a pop falls as before.
 */
export function airPullAt(ride: Ride, s: RideState, t: number): number {
  const g = rideGravity(ride, t);
  const one = s.airFrom >= 0 ? ride.course.lifts?.[s.airFrom] : undefined;
  if (one?.kind === 'launch' && one.gravity !== undefined) return one.gravity;
  if (one || s.jumps > 0) return g * ride.tuning.airGravity;
  return g;
}

/** Whether the rider's air was thrown off, or popped from, a launch (ADR 21). */
function launchedFrom(ride: Ride, s: RideState): boolean {
  return s.airFrom >= 0 && ride.course.lifts?.[s.airFrom]?.kind === 'launch';
}

/** The ribbon loudest at song time `t`: the voice a launch's air is told in (ADR 21). */
function voiceAt(ride: Ride, t: number): number {
  let best = -1;
  let loudest = -1;
  for (let r = 0; r < ride.surface.ribbons.length; r++) {
    const level = loudnessAt(ride.surface, r, t);
    if (level > loudest) {
      loudest = level;
      best = r;
    }
  }
  return best;
}

/** Tells a move made in a launch's air, as it is made (ADR 21). */
function made(s: RideState): void {
  s.airMoves++;
  note(s, RIDE_FX.move, s.airVoice, s.airMoves);
}

/**
 * In a launch's air, tells each half turn of spin and each whole flip as the rider completes it,
 * counted from the pose the air began in (ADR 21).
 */
function tellTurns(s: RideState): void {
  const spun = s.spin - nearest(s.spinFrom, 0.5);
  const flipped = s.flip - nearest(s.flipFrom, 1);
  const halves = Math.floor((spun < 0 ? -spun : spun) * 2 + TURN_SLACK);
  const flips = Math.floor((flipped < 0 ? -flipped : flipped) + TURN_SLACK);
  while (s.airHalves < halves) {
    s.airHalves++;
    made(s);
  }
  while (s.airFlips < flips) {
    s.airFlips++;
    made(s);
  }
}

/** How near a whole half turn or flip counts as made: what rounding leaves of one. */
const TURN_SLACK = 1e-6;

/** Leaves the surface at song time `t`, rising at `vy`. */
function leave(ride: Ride, s: RideState, t: number, vy: number): void {
  if (s.slide !== 0) endSlide(ride, s, t);
  s.airFrom = liftLeft(ride, distanceAt(ride.surface.dist, t), s.ribbon);
  s.airAt = t;
  s.airMoves = 0;
  s.airHalves = 0;
  s.airFlips = 0;
  s.airVoice = launchedFrom(ride, s) ? voiceAt(ride, ride.course.lifts?.[s.airFrom]?.t ?? t) : -1;
  s.mode = RIDE_MODE.air;
  s.peak = s.y;
  s.vy = vy;
  s.diving = false;
  s.clear = false;
  s.chargeAt = NEVER;
  s.floatLeft = ride.tuning.floatBeats * beatLengthAt(ride.course.beats, t);
  s.jumps = 0;
  s.spinFrom = s.spinTo;
  s.flipFrom = s.flipTo;
  s.grabbed = 0;
}

/** The upward speed that rises `height` metres under gravity `g`. */
const riseFor = (height: number, g: number): number => Math.sqrt(2 * g * height);

/**
 * A pop: upward speed on top of what the surface is giving, rising `popHeight` from a tap and up to
 * `chargedPopHeight` from a full charge (0 to 1).
 */
function pop(ride: Ride, s: RideState, t: number, charge: number): void {
  const { popHeight, chargedPopHeight } = ride.tuning;
  const c = charge < 0 ? 0 : charge > 1 ? 1 : charge;
  const rising = s.mode === RIDE_MODE.surf || s.lift > s.vy ? s.lift : s.vy;
  const height = popHeight + (chargedPopHeight - popHeight) * c;
  leave(ride, s, t, 0);
  s.jumps = 1;
  const g = airPullAt(ride, s, t);
  // Off a launch's ramp the pop raises the top of the arc by its own height (ADR 21). A pop just
  // short of the lip is taken at the lip's speed: the ramp is fastest there, and a pop a moment
  // early should not lose the rest of it.
  const launched = launchedFrom(ride, s) && rising > 0;
  const up = launched ? Math.max(rising, lipRiseNear(ride, t)) : rising;
  s.vy = launched ? Math.sqrt(up * up + 2 * g * height) : rising + riseFor(height, g);
  s.settleAt = NEVER;
  s.bufferedAt = NEVER;
  s.bufferedCharge = 0;
  s.chargeAt = NEVER;
  // A full charge powers the rider through this air and a while after (ADR 13).
  if (c >= 1) {
    s.poweredAt = t;
    s.poweredUntil = NEVER;
    s.poweredFor = 0;
  }
  note(s, RIDE_FX.pop, s.ribbon, c);
}

/**
 * A pop in the air, off nothing: a double, then a triple. It rises `airPopHeight` from where it is
 * taken, keeping a part of any rise it is taken in, and gives the float back.
 */
function airPop(ride: Ride, s: RideState, t: number): void {
  const up = s.vy > 0 ? s.vy * ride.tuning.airPopKeep : 0;
  s.vy = up + riseFor(ride.tuning.airPopHeight, airPullAt(ride, s, t));
  s.diving = false;
  s.floatLeft = ride.tuning.floatBeats * beatLengthAt(ride.course.beats, t);
  // A pop in the air lifts the rider out of a settle: the turn runs on (ADR 20).
  s.settleAt = NEVER;
  s.jumps++;
  s.bufferedAt = NEVER;
  note(s, RIDE_FX.airPop, s.ribbon, s.jumps);
  if (launchedFrom(ride, s)) made(s);
}

/** What a flick asks for: the share of the pop's air thrown across, and the trick's turns. */
export interface FlickTrick {
  /** −1 (all to the left) to 1 (all to the right): the share of `flickSpeed` thrown across. */
  across: number;
  /** Turns of spin, in halves, clockwise from above for a flick to the right. */
  spin: number;
  /** Turns of flip: 1 (a backflip) when the flick was mostly upward, else 0. */
  flip: number;
}

/**
 * The trick a flick `direction` turns from straight up picks (ADR 13, the flick): its sideways
 * part spins, in halves of a turn, and throws the rider across; its upward part, from within 60°
 * of straight up, adds a backflip. Straight up is a backflip alone, straight across a whole spin.
 */
export function flickTrick(direction: number): FlickTrick {
  const angle = direction * 2 * Math.PI;
  const across = Math.sin(angle);
  const up = Math.cos(angle);
  const spin = Math.round(across * 2) / 2;
  return { across, spin: spin === 0 ? 0 : spin, flip: up >= 0.5 ? 1 : 0 };
}

/**
 * A flick taken on the surface: a tap's pop, the sideways speed the flick threw, and the trick
 * set going as the rider leaves.
 */
function flick(ride: Ride, s: RideState, t: number, direction: number): void {
  const trick = flickTrick(direction);
  pop(ride, s, t, 0);
  s.vx = s.airWant = trick.across * ride.tuning.flickSpeed;
  if (ride.free) {
    flickRatesOn(ride, s, direction);
    return;
  }
  s.spinTo += trick.spin;
  s.flipTo += trick.flip;
}

/**
 * The thumb's travel in the air (ADR 22): a change of `change` in the carve moves the air's wanted
 * sideways speed by that share of `airSteer` of a full carve, never past a full carve's speed
 * unless the rider was already faster.
 */
function steerAir(ride: Ride, s: RideState, change: number): void {
  const { carveSpeed, airSteer, poweredSteer } = ride.tuning;
  const was = s.airWant;
  const powered = poweredShareAt(s, s.tick / RIDE_RATE);
  const want = was + change * airSteer * (1 + poweredSteer * powered) * carveSpeed;
  const cap = carveSpeed > (was < 0 ? -was : was) ? carveSpeed : was < 0 ? -was : was;
  s.airWant = want > cap ? cap : want < -cap ? -cap : want;
}

/**
 * How much of the way to its throw a flick in the air at `pace` pixels a millisecond moves the
 * rider (ADR 22): `airFlickMin` for the slowest flick, rising with the flick's pace to all of it at
 * `airFlickPace`. A pace of 0 is the slowest flick.
 */
export function airFlickShare(tuning: RideTuning, pace: number): number {
  const p = pace > FLICK_PACE_MIN ? pace : FLICK_PACE_MIN;
  const u = (p - FLICK_PACE_MIN) / (tuning.airFlickPace - FLICK_PACE_MIN);
  return tuning.airFlickMin + (1 - tuning.airFlickMin) * (u > 1 ? 1 : u);
}

/**
 * A flick in the air (ADR 22): the rider's sideways speed moves at once towards `across` (−1 to
 * 1) of `flickSpeed`, a small nudge for a gentle flick and all the way for a hard one, never
 * slowing a rider already going faster that way.
 */
function throwAir(ride: Ride, s: RideState, across: number, pace: number): void {
  const want = across * ride.tuning.flickSpeed;
  if (!(s.vx * want > 0 && (s.vx < 0 ? -s.vx : s.vx) > (want < 0 ? -want : want))) {
    s.vx += (want - s.vx) * airFlickShare(ride.tuning, pace);
  }
  s.airWant = s.vx;
}

/** The spin and flip rates, turns a second, that a flick sets in free rotation (ADR 20). */
export interface FlickRates {
  spin: number;
  flip: number;
}

/**
 * The rates a flick `direction` turns from straight up, at `pace` pixels a millisecond, sets
 * (ADR 20): its sideways share spins (clockwise from above for a flick to the right), its upward
 * share flips backwards, at `flickTurn` turns a second for each pixel a millisecond, the two
 * together no faster than `spinCeiling`. A pace of 0 is the slowest flick.
 */
export function flickRates(
  tuning: RideTuning,
  direction: number,
  pace: number,
  out: FlickRates,
): FlickRates {
  const angle = direction * 2 * Math.PI;
  const speed = (pace > FLICK_PACE_MIN ? pace : FLICK_PACE_MIN) * tuning.flickTurn;
  const rate = speed > tuning.spinCeiling ? tuning.spinCeiling : speed;
  // Straight across or straight up leaves the other share at rounding noise: none, so the settle
  // does not take it for a turn to finish.
  const across = Math.sin(angle);
  const up = Math.cos(angle);
  out.spin = (across < 1e-9 && across > -1e-9 ? 0 : across) * rate;
  out.flip = up > 1e-9 ? up * rate : 0;
  return out;
}

const rates: FlickRates = { spin: 0, flip: 0 };

/** Sets the rider turning at the rates a flick asks for, in place of any before (ADR 20). */
function flickRatesOn(ride: Ride, s: RideState, direction: number): void {
  flickRates(ride.tuning, direction, s.flickPace, rates);
  s.spinRate = rates.spin;
  s.flipRate = rates.flip;
  s.flickPace = 0;
  s.turnFor = 0;
  s.steadyAt = NEVER;
}

/** Adds a drag's push to the rates, keeping the two together under `spinCeiling` (ADR 20). */
function push(ride: Ride, s: RideState, spin: number, flip: number): void {
  s.spinRate += spin * ride.tuning.dragPush;
  s.flipRate += flip * ride.tuning.dragPush;
  s.turnFor = 0;
  const size = Math.sqrt(s.spinRate * s.spinRate + s.flipRate * s.flipRate);
  if (size > ride.tuning.spinCeiling) {
    const k = ride.tuning.spinCeiling / size;
    s.spinRate *= k;
    s.flipRate *= k;
  }
}

/** Stops free rotation: the rider is on a surface, an edge or a swell. */
function stopTurning(s: RideState): void {
  s.spinRate = 0;
  s.flipRate = 0;
  s.turnFor = 0;
  s.steadyAt = NEVER;
}

/**
 * How fast the rider is drawn turning, as a share of the rates asked for: 1 up to `spinMax`
 * together, less beyond it (ADR 20).
 */
function drawnShare(ride: Ride, s: RideState): number {
  const size = Math.sqrt(s.spinRate * s.spinRate + s.flipRate * s.flipRate);
  return size > ride.tuning.spinMax ? ride.tuning.spinMax / size : 1;
}

/**
 * How far rates of `spin` and `flip` turns a second ask past what is drawn (ADR 20): 0 at
 * `spinMax` together or less, rising evenly to 1 at `spinCeiling`.
 */
export function overspinShare(tuning: RideTuning, spin: number, flip: number): number {
  const size = Math.sqrt(spin * spin + flip * flip);
  const share = (size - tuning.spinMax) / (tuning.spinCeiling - tuning.spinMax);
  return share < 0 ? 0 : share > 1 ? 1 : share;
}

/**
 * The heightened moment's strength at song time `t`, 0–1 (ADR 20): the overspin share while the
 * rider turns freely, fading smoothly to nothing over a settle, so it has gone when they are
 * straight on the surface. Always 0 in a ride of set tricks.
 */
export function overspinAt(ride: Ride, s: RideState, t: number): number {
  if (!ride.free) return 0;
  if (s.settleAt === NEVER) {
    const share = overspinShare(ride.tuning, s.spinRate, s.flipRate);
    const fading = steadyFadeAt(ride, s, t);
    return share > fading ? share : fading;
  }
  const u = (t - s.settleAt) / s.settleFor;
  if (u >= 1) return 0;
  const k = u <= 0 ? 0 : u;
  return s.settleOver * (1 - k * k * (3 - 2 * k));
}

/**
 * What is left at song time `t` of the heightened moment a steadying began in (ADR 20, amendment):
 * it fades smoothly to nothing over two time constants of the steadying's spring.
 */
function steadyFadeAt(ride: Ride, s: RideState, t: number): number {
  if (s.steadyAt === NEVER || s.steadyOver === 0) return 0;
  return s.steadyOver * (1 - smoothstep(((t - s.steadyAt) * ride.tuning.steadyRate) / 2));
}

/**
 * How far the camera has gone over to a launch's view at song time `t` (ADR 21), 0–1: rising
 * smoothly over `launchCameraRise` seconds from leaving a launch's lip, and easing back over
 * `launchCameraEase` seconds from its landing, so it never kicks. 0 in any other air.
 */
export function launchViewAt(ride: Ride, s: RideState, t: number): number {
  const { launchCameraRise, launchCameraEase } = ride.tuning;
  if (s.mode === RIDE_MODE.air && launchedFrom(ride, s)) {
    return smoothstep((t - s.airAt) / launchCameraRise);
  }
  // The last landing of a launch's air among the happenings the state remembers.
  const kept = s.fxCount < RIDE_FX_SLOTS ? s.fxCount : RIDE_FX_SLOTS;
  for (let back = 1; back <= kept; back++) {
    const at = ((s.fxCount - back) % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    const age = t - (s.fx[at] ?? 0) / RIDE_RATE;
    if (age >= launchCameraEase) return 0;
    if (s.fx[at + 1] === RIDE_FX.resolve)
      return age <= 0 ? 1 : 1 - smoothstep(age / launchCameraEase);
  }
  return 0;
}

/** 0 below 0, 1 above 1, and a smooth S between. */
function smoothstep(u: number): number {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u;
  return k * k * (3 - 2 * k);
}

/**
 * The landing pose, `step` apart, that a settle of `time` seconds eases `angle`, turning at
 * `rate`, onto (ADR 20): the one nearest half the way the rate would carry it, but never less than
 * a third of that way ahead, so the turn slows into it and never goes back. At no rate, the nearest.
 */
export function poseAhead(angle: number, rate: number, time: number, step: number): number {
  if (rate === 0) return nearest(angle, step);
  const least = angle + (rate * time) / 3;
  const pose = nearest(angle + (rate * time) / 2, step);
  if (rate > 0) return pose < least ? pose + step : pose;
  return pose > least ? pose - step : pose;
}

/**
 * Where a settle is at share `u` (0–1) of its `time`: a cubic from `from`, turning at `rate`, to
 * `to` at rest. With `to` at least a third of `rate × time` ahead it never turns back (ADR 20).
 */
export function settleAngle(
  from: number,
  rate: number,
  to: number,
  time: number,
  u: number,
): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * from + (u3 - 2 * u2 + u) * time * rate + (3 * u2 - 2 * u3) * to;
}

/** Starts a settle of `time` seconds at song time `t` from where the rider is turning now. */
function startSettle(ride: Ride, s: RideState, t: number, time: number): void {
  const share = drawnShare(ride, s);
  const spinRate = s.spinRate * share;
  const flipRate = s.flipRate * share;
  const over = overspinShare(ride.tuning, s.spinRate, s.flipRate);
  const fading = steadyFadeAt(ride, s, t);
  s.settleOver = over > fading ? over : fading;
  s.steadyAt = NEVER;
  s.settleAt = t;
  s.settleFor = time > DT ? time : DT;
  s.settleSpin = s.spin;
  s.settleFlip = s.flip;
  s.settleSpinRate = spinRate;
  s.settleFlipRate = flipRate;
  s.settleSpinTo = poseAhead(s.spin, spinRate, s.settleFor, 0.5);
  s.settleFlipTo = poseAhead(s.flip, flipRate, s.settleFor, 1);
}

/** Seconds until a rider in the air falling under `pull` meets a surface at height `floor`. */
function contactIn(s: RideState, floor: number, pull: number): number {
  const above = s.y - floor;
  if (above <= 0) return 0;
  return (s.vy + Math.sqrt(s.vy * s.vy + 2 * pull * above)) / pull;
}

/**
 * Free rotation's step (ADR 20): a settle under way follows its curve; otherwise the rates turn the
 * rider, slowed by a drag that grows the longer they are left alone, until a settle begins, when contact is `settleTime` away or on touching down
 * crooked. Returns whether it moved the rider; if not, the heading eases as in set tricks.
 */
function turnFreely(ride: Ride, s: RideState, t: number, floor: number, pull: number): boolean {
  if (s.settleAt === NEVER && s.slide === 0) {
    const turning = s.spinRate !== 0 || s.flipRate !== 0;
    const crooked = s.spin !== nearest(s.spin, 0.5) || s.flip !== nearest(s.flip, 1);
    if (s.mode !== RIDE_MODE.air) {
      if (crooked) startSettle(ride, s, t, ride.tuning.settleTime);
    } else if ((turning || crooked) && s.clear) {
      const contact = contactIn(s, floor, pull);
      if (contact <= ride.tuning.settleTime) startSettle(ride, s, t, contact);
    }
  }
  if (s.settleAt !== NEVER) {
    const u = (t - s.settleAt) / s.settleFor;
    if (u >= 1) {
      s.spin = s.settleSpinTo;
      s.flip = s.settleFlipTo;
      s.settleAt = NEVER;
      stopTurning(s);
    } else {
      s.spin = settleAngle(s.settleSpin, s.settleSpinRate, s.settleSpinTo, s.settleFor, u);
      s.flip = settleAngle(s.settleFlip, s.settleFlipRate, s.settleFlipTo, s.settleFor, u);
    }
  } else if (s.steady && s.mode === RIDE_MODE.air && s.slide === 0) {
    if (!steadyStep(ride, s, t)) return false;
  } else if (s.spinRate !== 0 || s.flipRate !== 0) {
    // It is drawn no faster than `spinMax`.
    const share = drawnShare(ride, s);
    s.spin += s.spinRate * share * DT;
    s.flip += s.flipRate * share * DT;
    // A drag, barely there at first, growing the longer the turn is left alone (ADR 20, amendment).
    const drag = (ride.tuning.turnDrag + ride.tuning.turnDragGrow * s.turnFor) * DT;
    const keep = drag < 1 ? 1 - drag : 0;
    s.spinRate *= keep;
    s.flipRate *= keep;
    s.turnFor += DT;
  } else {
    return false;
  }
  s.spinTo = s.spin;
  s.flipTo = s.flip;
  return true;
}

/**
 * The forward pose a steadying aims at (ADR 20, amendment): the nearest multiple of `step` at least
 * `rate` ÷ `k` ahead of `angle` the way it turns, from which a critically damped spring at `k`
 * neither overshoots nor turns back; at no rate, the nearest.
 */
export function steadyPose(angle: number, rate: number, k: number, step: number): number {
  if (rate === 0) return nearest(angle, step);
  const least = angle + rate / k;
  return rate > 0 ? Math.ceil(least / step) * step : Math.floor(least / step) * step;
}

/** Whether `v` is within `d` of 0. */
const within = (v: number, d: number): boolean => (v < 0 ? -v : v) < d;

/** How near a pose, in turns, and how slow, in turns a second, a steadying sets the rider on it. */
const STEADY_NEAR = 1e-3;
const STEADY_SLOW = 1e-2;

/**
 * One step of the steadying (ADR 20, amendment): each axis drawn by a critically damped spring at
 * `steadyRate` towards the forward pose ahead, spin to a whole turn and flip to upright, from the
 * rate drawn now. Set on the pose once near and slow. Returns whether the rider still turns.
 */
function steadyStep(ride: Ride, s: RideState, t: number): boolean {
  const k = ride.tuning.steadyRate;
  if (k <= 0) return false;
  const turning = s.spinRate !== 0 || s.flipRate !== 0;
  if (!turning && s.spin === nearest(s.spin, 1) && s.flip === nearest(s.flip, 1)) return false;
  if (s.steadyAt === NEVER) {
    s.steadyAt = t;
    s.steadyOver = overspinShare(ride.tuning, s.spinRate, s.flipRate);
    s.turnFor = 0;
  }
  // The spring runs on the rate drawn, never faster than `spinMax`.
  const share = drawnShare(ride, s);
  const spinRate = s.spinRate * share;
  const flipRate = s.flipRate * share;
  const spinTo = steadyPose(s.spin, spinRate, k, 1);
  const flipTo = steadyPose(s.flip, flipRate, k, 1);
  // Exact for a critically damped spring over one step: x(t) = (x₀ + (v₀ + k·x₀)·t)·e^(−kt).
  const decay = Math.exp(-k * DT);
  const spinOff = s.spin - spinTo;
  const flipOff = s.flip - flipTo;
  const spinB = spinRate + k * spinOff;
  const flipB = flipRate + k * flipOff;
  const spinNext = (spinOff + spinB * DT) * decay;
  const flipNext = (flipOff + flipB * DT) * decay;
  s.spinRate = (spinB - k * (spinOff + spinB * DT)) * decay;
  s.flipRate = (flipB - k * (flipOff + flipB * DT)) * decay;
  s.spin = spinTo + spinNext;
  s.flip = flipTo + flipNext;
  if (
    within(spinNext, STEADY_NEAR) &&
    within(flipNext, STEADY_NEAR) &&
    within(s.spinRate, STEADY_SLOW) &&
    within(s.flipRate, STEADY_SLOW)
  ) {
    s.spin = spinTo;
    s.flip = flipTo;
    s.spinRate = 0;
    s.flipRate = 0;
  }
  return true;
}

/** The multiple of `step` nearest to `value`. */
function nearest(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/**
 * Comes down on `ribbon`, meeting it at `impact` m/s. Nothing is judged: a hard or a crooked
 * landing costs sideways speed, and a soft straight one costs none.
 */
function land(ride: Ride, s: RideState, ribbon: number, impact: number): void {
  const tuning = ride.tuning;
  note(s, RIDE_FX.land, ribbon, impact);
  if (ride.free) {
    landFreely(ride, s, ribbon);
    return;
  }
  const hard = (impact - tuning.softLanding) / (tuning.hardLanding - tuning.softLanding);
  // A launch's landing costs nothing, however hard (ADR 21); a crooked one still does.
  const launched = launchedFrom(ride, s);
  let keep = launched ? 1 : 1 - tuning.landShed * (hard < 0 ? 0 : hard > 1 ? 1 : hard);
  // The rider straightens to the nearer of forwards and backwards, and comes upright from a flip.
  const straight = nearest(s.spin, 0.5);
  const upright = nearest(s.flip, 1);
  const spinOff = s.spin > straight ? s.spin - straight : straight - s.spin;
  const flipOff = s.flip > upright ? s.flip - upright : upright - s.flip;
  const off = spinOff > flipOff ? spinOff : flipOff;
  if (off > tuning.crooked) {
    const share = (off - tuning.crooked) / (0.25 - tuning.crooked);
    keep *= 1 - tuning.crookedShed * (share > 1 ? 1 : share);
    note(s, RIDE_FX.crooked, ribbon, off);
    if (launched) note(s, RIDE_FX.resolve, ribbon, s.airMoves);
  } else {
    tellMoves(ride, s, ribbon, straight, upright);
  }
  s.vx *= keep;
  stopTurning(s);
  s.spinTo = straight;
  s.flipTo = upright;
  s.jumps = 0;
  s.airFrom = -1;
  s.grabbed = 0;
}

/**
 * A landing in free rotation (ADR 20): nothing is lost, however hard or turned it came down. The
 * settle, begun now if none was under way, brings the rider to the pose ahead, and the moves the
 * air held are told by that pose.
 */
function landFreely(ride: Ride, s: RideState, ribbon: number): void {
  if (s.settleAt === NEVER) startSettle(ride, s, s.tick / RIDE_RATE, ride.tuning.settleTime);
  tellMoves(ride, s, ribbon, s.settleSpinTo, s.settleFlipTo);
  stopTurning(s);
  s.spinTo = s.settleSpinTo;
  s.flipTo = s.settleFlipTo;
  s.jumps = 0;
  s.airFrom = -1;
  s.grabbed = 0;
}

/**
 * Tells what a clean landing at `straight` and `upright` held: a move for each half turn, whole
 * flip, pop taken in the air and different grab. A launch's air told its moves as they were made,
 * so its landing resolves them instead (ADR 21), counting any the landing's pose completes.
 */
function tellMoves(
  ride: Ride,
  s: RideState,
  ribbon: number,
  straight: number,
  upright: number,
): void {
  const spun = straight - nearest(s.spinFrom, 0.5);
  const flipped = upright - nearest(s.flipFrom, 1);
  const moves =
    Math.round((spun < 0 ? -spun : spun) * 2) +
    Math.round(flipped < 0 ? -flipped : flipped) +
    (s.jumps > 1 ? s.jumps - 1 : 0) +
    bits(s.grabbed);
  if (launchedFrom(ride, s)) {
    note(s, RIDE_FX.resolve, ribbon, moves > s.airMoves ? moves : s.airMoves);
  } else if (moves > 0) note(s, RIDE_FX.trick, ribbon, moves);
}

/** How many bits of `n` are set. */
function bits(n: number): number {
  let count = 0;
  for (let v = n; v > 0; v >>= 1) count += v & 1;
  return count;
}

function applyIntent(ride: Ride, s: RideState, kind: number, value: number, t: number): void {
  switch (kind) {
    case RIDE_INTENT.carve: {
      const carve = value < -1 ? -1 : value > 1 ? 1 : value;
      // In the air the thumb's travel steers (ADR 22): only the change of a held thumb counts, so
      // a thumb put down in the air starts from where it lands and never brakes the rider.
      if (s.carving && s.mode === RIDE_MODE.air) steerAir(ride, s, carve - s.carve);
      s.carve = carve;
      s.carving = true;
      s.steady = false;
      s.chargeAt = NEVER;
      break;
    }
    case RIDE_INTENT.charge:
      s.chargeAt = value > 0 && !airborne(ride, s) ? t : NEVER;
      break;
    case RIDE_INTENT.release:
      s.chargeAt = NEVER;
      s.carving = false;
      s.steady = false;
      if (s.slide !== 0) s.slideCarve = 0;
      s.spinGrab = 0;
      s.flipGrab = 0;
      break;
    case RIDE_INTENT.spin:
      s.steady = false;
      // Only a rider clear of the surface turns; the thumb's travel is followed all the same.
      if (airborne(ride, s)) {
        if (ride.free) push(ride, s, value - s.spinGrab, 0);
        else s.spinTo += value - s.spinGrab;
      }
      s.spinGrab = value;
      break;
    case RIDE_INTENT.flip:
      s.steady = false;
      if (airborne(ride, s)) {
        if (ride.free) push(ride, s, 0, value - s.flipGrab);
        else s.flipTo += value - s.flipGrab;
      }
      s.flipGrab = value;
      break;
    case RIDE_INTENT.grab: {
      const way = value >= GRAB.middle && value <= GRAB.right ? Math.round(value) : GRAB.middle;
      if (way !== s.grabWay) {
        s.grabWay = way;
        s.grabFor = 0;
      }
      break;
    }
    case RIDE_INTENT.popDown: {
      s.held = true;
      // A new hold is the middle grab until the finger moves.
      s.grabWay = GRAB.middle;
      s.grabFor = 0;
      if (!airborne(ride, s)) {
        pop(ride, s, t, value);
        break;
      }
      // In the air: a pop off nothing while there are any left, unless the surface is so near
      // that the pop is better kept for it.
      const fall = s.vy < 0 ? -s.vy : 0;
      const landingSoon = s.y - s.floor < fall * ride.tuning.popBuffer;
      if (!landingSoon && s.jumps < 1 + ride.tuning.airPops) airPop(ride, s, t);
      else {
        s.bufferedAt = t;
        s.bufferedCharge = value;
      }
      break;
    }
    case RIDE_INTENT.flickPace:
      // Free rotation turns by a flick's pace, and the air steers by it (ADR 22).
      s.flickPace = value > 0 ? value : 0;
      break;
    case RIDE_INTENT.flick:
      s.chargeAt = NEVER;
      if (!airborne(ride, s)) flick(ride, s, t, value);
      else {
        // In the air a flick throws the rider its way, in either mode (ADR 22).
        throwAir(ride, s, flickTrick(value).across, s.flickPace);
        if (ride.free) {
          // In free rotation it also sets the turn anew, and pops off nothing while a pop is left.
          flickRatesOn(ride, s, value);
          const fall = s.vy < 0 ? -s.vy : 0;
          const landingSoon = s.y - s.floor < fall * ride.tuning.popBuffer;
          if (!landingSoon && s.jumps < 1 + ride.tuning.airPops) airPop(ride, s, t);
        }
      }
      s.flickPace = 0;
      break;
    case RIDE_INTENT.popUp:
      s.held = false;
      break;
    case RIDE_INTENT.dive:
      if (s.mode === RIDE_MODE.air) s.diving = true;
      break;
    case RIDE_INTENT.steady:
      // Only free rotation steadies (ADR 20, amendment); set tricks keep no trace of it.
      s.steady = ride.free && value > 0;
      break;
  }
}

/** The thumb for one step: the carve, or the glide. */
function edge(ride: Ride, s: RideState): void {
  if (s.carving) {
    const { carveSpeed, poweredCarve, poweredGrip } = ride.tuning;
    // Powered (ADR 13), the carve reaches further and grips quicker.
    const powered = poweredShareAt(s, s.tick / RIDE_RATE);
    const want = s.carve * carveSpeed * (1 + poweredCarve * powered);
    const keep = powered > 0 ? Math.pow(ride.gripKeep, 1 + poweredGrip * powered) : ride.gripKeep;
    s.vx = want + (s.vx - want) * keep;
  } else {
    s.vx *= ride.glideKeep;
  }
}

/**
 * The surface for one step, its slope across being `slopeX` here: the slope's pull, then a side's
 * refusal to be climbed.
 */
function lean(ride: Ride, s: RideState, slopeX: number): void {
  const tuning = ride.tuning;
  const pull = -tuning.slopePull * slopeX;
  s.vx +=
    (pull < -tuning.pullMax ? -tuning.pullMax : pull > tuning.pullMax ? tuning.pullMax : pull) * DT;
  // A side: going up it costs sideways speed, the more the steeper it is. It never throws back.
  const steep = (slopeX < 0 ? -slopeX : slopeX) - tuning.sideSlope;
  if (steep > 0 && s.vx * slopeX > 0) {
    const loss = tuning.wall * steep * DT;
    s.vx = s.vx > 0 ? (s.vx > loss ? s.vx - loss : 0) : s.vx < -loss ? s.vx + loss : 0;
  }
}

/**
 * Whether a rider coming down through the air is caught on a ribbon's edge (ADR 17), `along`
 * metres along at song time `t`. If so they are set on it, the catch is told as a landing, and
 * `point` is the surface at the edge.
 */
function catchEdge(ride: Ride, s: RideState, along: number, t: number): boolean {
  const { surface, tuning } = ride;
  if (!s.clear || s.vy >= 0 || (s.vx < 0 ? -s.vx : s.vx) > tuning.slideAcross) return false;
  for (let r = 0; r < surface.ribbons.length; r++) {
    if (riseAt(surface, r, along) <= 0) continue;
    ribbonSpanAt(surface, r, along, span);
    for (let side = -1; side <= 1; side += 2) {
      const edgeX = (span[0] ?? 0) + side * (span[1] ?? 0);
      const off = s.x - edgeX;
      if ((off < 0 ? -off : off) > tuning.slideCatch) continue;
      sampleSurface(surface, along, edgeX, t, probe);
      const h = probe.y;
      if (probe.ribbon !== r || s.peak < h + tuning.slideAbove) continue;
      if (s.y > h || s.y <= h - tuning.slideBelow) continue;
      const beyond = edgeX + side * (tuning.skirt + 0.2);
      if (heightAt(surface, along, beyond, t) > h - tuning.slideDrop) continue;
      land(ride, s, r, -s.vy);
      s.mode = RIDE_MODE.surf;
      s.diving = false;
      s.x = edgeX;
      s.y = h;
      s.vy = 0;
      s.slide = side;
      s.slideRibbon = r;
      s.slideAt = t;
      s.slideCarve = s.carving ? s.carve : 0;
      // The edge takes the heading over from a free settle (ADR 20).
      s.settleAt = NEVER;
      s.slideSpin = s.spinTo;
      s.spinTo += side * 0.25;
      note(s, RIDE_FX.slide, r, side);
      sampleSurface(surface, along, edgeX, t, point);
      return true;
    }
  }
  return false;
}

/**
 * Holds a sliding rider on their edge for one step, `along` metres along at song time `t`, or ends
 * the slide: on a carve away (off the outside) or in (onto the top), when its time is up (onto the
 * top), or when the edge goes (where they are).
 */
function holdEdge(ride: Ride, s: RideState, along: number, t: number): void {
  const { surface, tuning } = ride;
  const r = s.slideRibbon;
  const side = s.slide;
  if (riseAt(surface, r, along) <= 0) {
    endSlide(ride, s, t);
    return;
  }
  ribbonSpanAt(surface, r, along, span);
  const edgeX = (span[0] ?? 0) + side * (span[1] ?? 0);
  s.vx = (edgeX - s.x) * RIDE_RATE;
  s.x = edgeX;
  sampleSurface(surface, along, edgeX, t, probe);
  const beyond = edgeX + side * (tuning.skirt + 0.2);
  if (
    probe.ribbon !== r ||
    heightAt(surface, along, beyond, t) > probe.y - tuning.slideDrop * tuning.slideKeep
  ) {
    endSlide(ride, s, t);
    return;
  }
  const turn = ((s.carving ? s.carve : 0) - s.slideCarve) * side;
  const over = t - s.slideAt >= tuning.slideBeats * beatLengthAt(ride.course.beats, t);
  if (turn >= tuning.slideLet) {
    s.x = edgeX + side * tuning.slideOff;
    s.vx = side * tuning.slideAway;
    endSlide(ride, s, t);
  } else if (turn <= -tuning.slideLet || over) {
    s.x = edgeX - side * tuning.slideOff;
    endSlide(ride, s, t);
  }
}

/** Ends a slide: the board straightens, and the slide is told as a trick. */
function endSlide(ride: Ride, s: RideState, t: number): void {
  const beats = (t - s.slideAt) / beatLengthAt(ride.course.beats, t);
  const moves = 1 + Math.floor(beats / 2);
  note(s, RIDE_FX.trick, s.slideRibbon, moves > 4 ? 4 : moves);
  s.spinTo = s.slideSpin;
  s.slide = 0;
  s.slideCarve = 0;
  s.upper = -1;
}

/**
 * Whether a rider coming down through the air is caught on an upper rail (ADR 31), `along` metres
 * along at song time `t`: as on an edge (ADR 17), with the rail's line for the edge. Rising up
 * through a rail passes through it. If so they are set on it, the catch is told as a landing, and
 * `point` is the rail where they are.
 */
function catchUpper(ride: Ride, s: RideState, along: number, t: number): boolean {
  const { surface, tuning, uppers } = ride;
  if (uppers.length === 0 || !s.clear || s.vy >= 0) return false;
  if ((s.vx < 0 ? -s.vx : s.vx) > tuning.railAcross) return false;
  const i = upperIndexAt(uppers, along);
  const rail = uppers[i];
  if (!rail || upperRiseAt(rail, along) <= 0) return false;
  upperAt(surface, rail, along, along, t, span);
  const lineX = span[0] ?? 0;
  const h = span[1] ?? 0;
  const off = s.x - lineX;
  // Moving away from the line, as a rider who stepped off it is, only the edge's catch holds.
  const reach = off * s.vx > 0 ? tuning.slideCatch : tuning.railCatch;
  if ((off < 0 ? -off : off) > reach || s.peak < h + tuning.slideAbove) return false;
  if (s.y > h || s.y <= h - tuning.railBelow) return false;
  const side = off < 0 ? -1 : 1;
  land(ride, s, rail.ribbon, -s.vy);
  s.mode = RIDE_MODE.surf;
  s.diving = false;
  s.x = lineX;
  s.y = h;
  s.vy = 0;
  s.slide = side;
  s.slideRibbon = rail.ribbon;
  s.slideAt = t;
  s.slideCarve = s.carving ? s.carve : 0;
  s.upper = i;
  // The rail takes the heading over from a free settle (ADR 20).
  s.settleAt = NEVER;
  s.slideSpin = s.spinTo;
  s.spinTo += side * 0.25;
  note(s, RIDE_FX.slide, rail.ribbon, side * 2);
  onUpper(ride, s, along, along, t, point);
  return true;
}

/**
 * Pulls a rider falling near an upper rail across towards its line (ADR 33), `along` metres along
 * at song time `t`: within `railPull` across and `railPullAbove` over it, at up to `railPullRate`,
 * towards a speed that would close the gap in `1 / railPullGain` seconds, unless the thumb asks
 * away from it. The thumb's own wanted speed is left alone, so the air's steering still holds.
 */
function pullToUpper(ride: Ride, s: RideState, along: number, t: number): void {
  const { surface, tuning, uppers } = ride;
  if (uppers.length === 0 || s.vy >= 0) return;
  const rail = uppers[upperIndexAt(uppers, along)];
  if (!rail || upperRiseAt(rail, along) <= 0) return;
  upperAt(surface, rail, along, along, t, span);
  const off = (span[0] ?? 0) - s.x;
  const far = off < 0 ? -off : off;
  const above = s.y - (span[1] ?? 0);
  if (far > tuning.railPull || above < 0 || above > tuning.railPullAbove) return;
  const way = off < 0 ? -1 : 1;
  if (s.airWant * way < -tuning.railPullAway) return;
  // Towards a speed that closes the gap in `1 / railPullGain` seconds, so it never overshoots.
  const aim = off * tuning.railPullGain;
  const most = tuning.railPullRate * DT;
  const change = aim - s.vx;
  s.vx += change > most ? most : change < -most ? -most : change;
}

/**
 * Holds a rider grinding an upper rail on its line for one step (ADR 31), `along` metres along at
 * song time `t`, or ends the grind: a carve either way by `slideLet` steps off that side, to fall to
 * the ribbon below; at the rail's end the rider has sunk with it onto its ribbon.
 */
function holdUpper(ride: Ride, s: RideState, along: number, t: number): void {
  const { surface, tuning } = ride;
  const rail = ride.uppers[s.upper];
  if (!rail || along >= rail.s1 || along < rail.s0) {
    endSlide(ride, s, t);
    return;
  }
  upperAt(surface, rail, along, along, t, span);
  const lineX = span[0] ?? 0;
  s.vx = (lineX - s.x) * RIDE_RATE;
  s.x = lineX;
  const turn = (s.carving ? s.carve : 0) - s.slideCarve;
  if (turn >= tuning.slideLet || turn <= -tuning.slideLet) {
    const way = turn > 0 ? 1 : -1;
    s.x = lineX + way * tuning.slideOff;
    s.vx = way * tuning.slideAway;
    endSlide(ride, s, t);
  }
}

/**
 * Writes into `to` the upper rail the rider grinds, as the surface under them: its height `along`
 * metres along with the rider `near` metres along at song time `t`, level across, its ribbon.
 */
function onUpper(
  ride: Ride,
  s: RideState,
  along: number,
  near: number,
  t: number,
  to: SurfacePoint,
): void {
  const rail = ride.uppers[s.upper];
  if (!rail) return;
  upperAt(ride.surface, rail, along, near, t, span);
  to.y = span[1] ?? to.y;
  to.slopeX = 0;
  to.ribbon = rail.ribbon;
}

/**
 * Whether `x`, `along` metres along, lies beyond every risen ribbon on its side, skirt and all:
 * the outer shelf or the bowl's wall (ADR 19). With the floor there not a ribbon, it is the skin.
 */
function beyondRibbons(ride: Ride, along: number, x: number): boolean {
  const { surface } = ride;
  const side = x < 0 ? -1 : 1;
  for (let r = 0; r < surface.ribbons.length; r++) {
    if (riseAt(surface, r, along) <= 0) continue;
    ribbonSpanAt(surface, r, along, span);
    if (side * x <= side * (span[0] ?? 0) + (span[1] ?? 0) + ride.tuning.skirt) return false;
  }
  return true;
}

/** How much of the thumb's grip and glide is left on the skin at slope `k`: 1 on the flat. */
function skinHold(ride: Ride, k: number): number {
  const steep = (k < 0 ? -k : k) / ride.tuning.skinGrip;
  return steep >= 1 ? 0 : 1 - steep;
}

/**
 * The thumb on the skin for one step, `share` of it left by the slope: the carve and the glide as
 * anywhere, except that a carve never slows a rider already going faster its way.
 */
function skinEdge(ride: Ride, s: RideState, share: number): void {
  if (share <= 0) return;
  if (s.carving) {
    const want = s.carve * ride.tuning.carveSpeed;
    if (s.vx * want > 0 && (s.vx < 0 ? -s.vx : s.vx) > (want < 0 ? -want : want)) return;
    s.vx += (want - s.vx) * (1 - ride.gripKeep) * share;
  } else {
    s.vx -= s.vx * (1 - ride.glideKeep) * share;
  }
}

/**
 * The bowl's skin for one step at song time `t` (ADR 19), its slope across being `k` here: speed
 * kept along the curve less the lighter gravity's share along it, the thumb's grip fading as the
 * wall steepens, and the pump, a carve held downhill adding speed up to `pumpSpeed` at the foot.
 */
function rideSkin(ride: Ride, s: RideState, k: number, t: number): void {
  const { tuning } = ride;
  const hold = skinHold(ride, k);
  if (k === 0) {
    skinEdge(ride, s, hold);
    return;
  }
  const c = 1 / Math.sqrt(1 + k * k);
  const g = airGravityAt(ride, t);
  let v = s.vx / c - g * k * c * DT;
  if (hold > 0) {
    s.vx = v * c;
    skinEdge(ride, s, hold);
    v = s.vx / c;
  }
  // The pump: the energy the rider would have at the wall's foot, held under `pumpSpeed`'s.
  if (s.carving && s.carve * k < 0 && hold < 1) {
    const room = tuning.pumpSpeed * tuning.pumpSpeed - v * v - 2 * g * bowlWall(tuning, s.x);
    if (room > 0) {
      const speed = v < 0 ? -v : v;
      const most = Math.sqrt(v * v + room);
      const more = speed + tuning.pump * (s.carve < 0 ? -s.carve : s.carve) * (1 - hold) * DT;
      const way = v > 0 ? 1 : v < 0 ? -1 : k > 0 ? -1 : 1;
      v = way * (more < most ? more : most);
    }
  }
  s.vx = v * c;
}

/**
 * The lip (ADR 19): a rider riding up past it at song time `t` leaves it with all their speed
 * along the wall turned straight up, rising over the wall they left. The air counts as a pop's.
 */
function launch(ride: Ride, s: RideState, along: number, t: number): void {
  const k = s.slope;
  const speed = (s.vx < 0 ? -s.vx : s.vx) * Math.sqrt(1 + k * k);
  const lip = heightAt(ride.surface, along, s.x, t);
  if (s.y < lip) s.y = lip;
  s.vx = 0;
  leave(ride, s, t, speed);
  s.jumps = 1;
  note(s, RIDE_FX.lip, -1, speed);
}

function stepOnce(ride: Ride, s: RideState, intents: RideLog): void {
  const { surface, tuning } = ride;
  setFloorRamps(ride, s);
  const before = s.tick / RIDE_RATE;
  s.tick++;
  const t = s.tick / RIDE_RATE;
  s.px = s.x;
  s.py = s.y;
  s.pspin = s.spin;
  s.pflip = s.flip;

  while (s.cursor < intents.n && (intents.t[s.cursor] ?? 0) <= t) {
    const c = s.cursor++;
    applyIntent(ride, s, intents.k[c] ?? 0, intents.x[c] ?? 0, t);
  }

  const along = distanceAt(surface.dist, t);
  // Sideways. The slope the rider stood on at the last step pushes them through this one; in the
  // air nothing does, and steering waits for the surface. On an edge, the edge holds them. On the
  // bowl's skin the rider keeps their speed along it (ADR 19).
  const skin = s.ribbon < 0 && s.slide === 0 && beyondRibbons(ride, along, s.x);
  let steered = false;
  if (s.slide !== 0) {
    if (s.upper >= 0) holdUpper(ride, s, along, t);
    else holdEdge(ride, s, along, t);
  } else {
    if (s.mode === RIDE_MODE.surf) {
      if (skin) rideSkin(ride, s, s.slope, t);
      else {
        edge(ride, s);
        lean(ride, s, s.slope);
      }
    } else if (s.y - s.floor < tuning.skim) {
      if (skin) skinEdge(ride, s, skinHold(ride, s.slope));
      else edge(ride, s);
    } else {
      // Clear of the surface the air steers, softly, towards what the thumb asked (ADR 22).
      s.vx = s.airWant + (s.vx - s.airWant) * ride.airGripKeep;
      // Falling near an upper rail, the rider is drawn towards it (ADR 33).
      pullToUpper(ride, s, along, t);
      steered = true;
    }
    s.x += s.vx * DT;
  }
  // Anywhere the air is not steering, its wanted speed is the speed the rider has.
  if (!steered) s.airWant = s.vx;
  // The lip: nothing leaves the world sideways. Riding up past it sends the rider straight up; in
  // the air over it, a rise keeps its speed, turned straight up.
  const lipX = tuning.acrossLimit - tuning.lipIn;
  if (s.x > lipX || s.x < -lipX) {
    const side = s.x > 0 ? 1 : -1;
    s.x = side * lipX;
    if (s.mode === RIDE_MODE.surf && skin && s.vx * side > 0) launch(ride, s, along, t);
    else if (s.mode === RIDE_MODE.air && s.vy > 0) s.vy = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    s.vx = s.airWant = 0;
  }
  if (s.x > tuning.acrossLimit || s.x < -tuning.acrossLimit) {
    s.x = s.x > 0 ? tuning.acrossLimit : -tuning.acrossLimit;
    s.vx = s.airWant = 0;
  }

  const gravity = rideGravity(ride, t);
  let pull = gravity;
  if (s.mode === RIDE_MODE.air) {
    // Only a pop's or a lift's air is lighter: leaving a crest falls as before, so swells never
    // throw. A launch's air (ADR 21) is lighter still, but a dive is no weaker and a float no
    // floatier than after a pop.
    pull = airPullAt(ride, s, t);
    const popped = gravity * tuning.airGravity;
    const launched = pull < popped;
    if (s.diving) {
      pull = (launched ? popped : pull) * tuning.diveGravity;
    } else if (s.held && s.vy < 0 && s.floatLeft > 0) {
      pull *= tuning.floatGravity;
      s.floatLeft -= DT;
    }
    s.vy -= pull * DT;
    s.y += s.vy * DT;
    if (s.y > s.peak) s.peak = s.y;
    // A grab held clear of the surface counts once it has lasted (ADR 17).
    if (s.held && s.clear) {
      s.grabFor += DT;
      const bit = 1 << s.grabWay;
      if (s.grabFor >= tuning.grabHold && (s.grabbed & bit) === 0) {
        s.grabbed |= bit;
        note(s, RIDE_FX.grab, s.ribbon, s.grabWay);
        if (launchedFrom(ride, s)) made(s);
      }
    }
  }

  sampleSurface(surface, along, s.x, t, point);
  // Grinding an upper rail (ADR 31), the rail is the surface under the rider.
  if (s.upper >= 0) onUpper(ride, s, along, along, t, point);
  const onSkin = point.ribbon < 0 && s.slide === 0 && beyondRibbons(ride, along, s.x);
  if (s.mode === RIDE_MODE.surf && skin && onSkin && point.slopeX !== s.slope) {
    // Riding on along the curve, the speed along it is kept as the slope changes under the rider.
    s.vx *= Math.sqrt((1 + s.slope * s.slope) / (1 + point.slopeX * point.slopeX));
  }
  if (s.mode === RIDE_MODE.air && point.y - s.y > tuning.ledge && !onSkin) {
    // Flown into a side, well below its top: it turns the rider back, and they fall.
    s.x = s.px;
    s.vx *= -tuning.sideBounce;
    s.airWant = s.vx;
    sampleSurface(surface, along, s.x, t, point);
  }
  // How fast the surface carries a rider on it upward. Along the path: its rise over this step
  // at the song's speed. Across: its slope at the rider's own speed; in full going down, but going
  // up only a bounded part, fading to none on a side.
  // On an edge the rider moves with it, and the slope beside it carries them nowhere. On the
  // bowl's skin the slope carries them in full: up a wall is up (ADR 19).
  let slopeX = s.slide !== 0 ? 0 : point.slopeX;
  if (slopeX * s.vx > 0 && !onSkin) {
    const steep = (slopeX < 0 ? -slopeX : slopeX) - tuning.sideSlope;
    const fade = steep <= 0 ? 1 : steep >= tuning.sideSlope ? 0 : 1 - steep / tuning.sideSlope;
    slopeX =
      fade *
      (slopeX > tuning.liftSlope
        ? tuning.liftSlope
        : slopeX < -tuning.liftSlope
          ? -tuning.liftSlope
          : slopeX);
  }
  const alongBefore = distanceAt(surface.dist, before);
  let behind = heightAt(surface, alongBefore, s.x, t);
  if (s.upper >= 0) {
    onUpper(ride, s, alongBefore, along, t, probe);
    behind = probe.y;
  }
  const rise = (point.y - behind) * RIDE_RATE;
  let lift = rise + slopeX * s.vx;
  // Coming down by an edge that falls away, the rider may be caught on it: a landing (ADR 17).
  // An upper rail above an edge catches first (ADR 31).
  if (s.mode === RIDE_MODE.air && (catchUpper(ride, s, along, t) || catchEdge(ride, s, along, t))) {
    lift = 0;
  }

  if (s.mode === RIDE_MODE.surf) {
    // Where the rider would be if nothing held them up. Above the surface: it has fallen away
    // faster than they fall, and they are in the air.
    // Over a launch's lip the world falls away under the launch's own gravity (ADR 21).
    const launchPull = launchPullAt(ride, along);
    const vy = s.vy - (launchPull > 0 ? launchPull : gravity) * DT;
    const y = s.y + vy * DT;
    // On an upper rail the rider is held to it (ADR 31): it never falls away from under them.
    if (y > point.y && s.upper < 0) {
      leave(ride, s, t, vy);
      s.y = y;
    } else {
      s.y = point.y;
      s.vy = lift;
    }
  } else if (s.y <= point.y) {
    // A hop that never got clear of the surface is a ripple, not a landing: nothing is told
    // and nothing is lost.
    if (onSkin) {
      // On the skin the speed splits (ADR 19): the part along the surface is kept, the part into
      // it alone is the landing's impact.
      const k = point.slopeX;
      const c = 1 / Math.sqrt(1 + k * k);
      const up = s.vy - rise;
      const impact = (s.vx * k - up) * c;
      s.vx = (s.vx + up * k) * c * c;
      if (s.clear) land(ride, s, point.ribbon, impact);
      lift = rise + k * s.vx;
    } else if (s.clear) land(ride, s, point.ribbon, lift - s.vy);
    s.jumps = 0;
    s.airFrom = -1;
    s.mode = RIDE_MODE.surf;
    s.y = point.y;
    s.vy = lift;
    s.diving = false;
  } else if (s.y - point.y >= tuning.skim) {
    s.clear = true;
  }
  if (s.mode !== RIDE_MODE.air || s.slide !== 0) stopTurning(s);
  if (!ride.free || !turnFreely(ride, s, t, point.y, pull)) {
    const keep = s.mode === RIDE_MODE.air ? ride.followKeep : ride.settleKeep;
    s.spin = s.spinTo + (s.spin - s.spinTo) * keep;
    s.flip = s.flipTo + (s.flip - s.flipTo) * keep;
  }
  s.floor = point.y;
  s.ribbon = point.ribbon;
  s.slope = point.slopeX;
  s.lift = lift;
  if (s.mode === RIDE_MODE.air && launchedFrom(ride, s)) tellTurns(s);

  if (s.mode === RIDE_MODE.surf && t - s.bufferedAt <= tuning.popBuffer) {
    pop(ride, s, t, s.bufferedCharge);
  }

  // Off every ribbon, on the floor or over it: how long, for the floor's ramps (ADR 27).
  // Up the bowl's wall, or over it, the rider is riding, not stuck: the time is held (ADR 19). So
  // it is in a launch's long air (ADR 21): flying over the floor is not being stuck on it.
  if (s.ribbon >= 0 || s.slide !== 0) s.offFor = 0;
  else if (bowlWall(tuning, s.x) <= 0 && !(s.mode === RIDE_MODE.air && launchedFrom(ride, s))) {
    s.offFor += DT;
  }
  growRamps(ride, s, t);
  if (s.poweredAt !== NEVER) power(ride, s, t);

  if (t >= ride.course.durationSec) s.done = true;
}

/**
 * Puts the state's ramps on the ride's surface (ADR 27), for the step or the frame about to read
 * the surface. A frame stays a pure function of the course, song time and state.
 */
export function setFloorRamps(ride: Ride, s: RideState): void {
  const r = ride.surface.ramps;
  r.grow = s.rampGrow;
  r.s = s.rampS;
  r.x = s.rampX;
  r.dir = s.rampDir;
  r.half = s.rampHalf;
}

/**
 * The ramps' growth for one step (ADR 27): they begin once the rider has been off every ribbon
 * for `floorRampAfter`, set where the rider is and facing the nearest ribbon, grow over
 * `floorRampGrow` and fade over `floorRampFade` after the rider is back on a ribbon.
 */
function growRamps(ride: Ride, s: RideState, t: number): void {
  const { tuning, surface } = ride;
  if (s.offFor > tuning.floorRampAfter) {
    if (s.rampGrow === 0) {
      const along = distanceAt(surface.dist, t);
      s.rampS = along;
      // The ramps stand in the middle of the open floor between the nearest risen ribbon edges
      // either side of the rider (where the rider is when only one side has a ribbon), no wider
      // than that gap, so they read in a narrow gap too.
      let left = -Infinity;
      let right = Infinity;
      let best = Infinity;
      s.rampDir = s.x > 0 ? -1 : 1;
      for (let r = 0; r < surface.ribbons.length; r++) {
        if (riseAt(surface, r, along) < 0.5) continue;
        ribbonSpanAt(surface, r, along, span);
        const gap = (span[0] ?? 0) - s.x;
        if (Math.abs(gap) < best) {
          best = Math.abs(gap);
          s.rampDir = gap < 0 ? -1 : 1;
        }
        const lo = (span[0] ?? 0) - (span[1] ?? 0);
        const hi = (span[0] ?? 0) + (span[1] ?? 0);
        if (hi <= s.x && hi > left) left = hi;
        if (lo >= s.x && lo < right) right = lo;
      }
      s.rampX = s.x;
      s.rampHalf = tuning.floorRampHalf;
      if (left > -Infinity && right < Infinity) {
        s.rampX = (left + right) / 2;
        s.rampHalf = Math.min(tuning.floorRampHalf, (right - left) / 2);
      }
    }
    s.rampGrow = Math.min(1, s.rampGrow + DT / tuning.floorRampGrow);
  } else if (s.rampGrow > 0) {
    s.rampGrow = Math.max(0, s.rampGrow - DT / tuning.floorRampFade);
  }
}

/**
 * The powered window for one step (ADR 13): on the landing it is set to last `poweredBars` bars
 * more and fade over `poweredFade`, bars of the song's beats there; once faded it is gone.
 */
function power(ride: Ride, s: RideState, t: number): void {
  if (s.poweredUntil === NEVER) {
    if (s.mode !== RIDE_MODE.surf || t <= s.poweredAt) return;
    const bar = 4 * beatLengthAt(ride.course.beats, t);
    s.poweredUntil = t + ride.tuning.poweredBars * bar;
    s.poweredFor = ride.tuning.poweredFade * bar;
  } else if (t >= s.poweredUntil + s.poweredFor) {
    s.poweredAt = s.poweredUntil = NEVER;
    s.poweredFor = 0;
  }
}

/**
 * How powered the rider is at song time `t` (ADR 13), 0–1: 1 from a full charge's pop through its
 * air and the bars after the landing, then falling along a smoothstep to 0.
 */
export function poweredShareAt(s: RideState, t: number): number {
  if (s.poweredAt === NEVER) return 0;
  if (s.poweredUntil === NEVER || t <= s.poweredUntil) return 1;
  const u = s.poweredFor > 0 ? (t - s.poweredUntil) / s.poweredFor : 1;
  return u >= 1 ? 0 : 1 - smoothstep(u);
}

/**
 * How far the pop is charged at song time `t` for drawing (ADR 13), 0–1: 0 through a tap, rising
 * to 1 at a full charge, held to the cap, then falling over a moment, where lifting pops nothing.
 */
export function chargeShareAt(s: RideState, t: number): number {
  if (s.chargeAt === NEVER) return 0;
  const held = t - s.chargeAt;
  const { tap, full, limit } = CHARGE_TIME;
  if (held <= tap) return 0;
  if (held < full) return (held - tap) / (full - tap);
  if (held <= limit) return 1;
  const left = 1 - (held - limit) / CHARGE_LETGO;
  return left > 0 ? left : 0;
}

/**
 * Advances `state` to song time `t`: every whole step up to it, each taking the intents whose time
 * has come. Calling it often or seldom gives the same state. It never goes back: a `t` behind the
 * state does nothing.
 */
export function stepRide(ride: Ride, state: RideState, intents: RideLog, t: number): void {
  const until = Math.min(t, ride.course.durationSec + DT);
  while (!state.done && (state.tick + 1) / RIDE_RATE <= until) stepOnce(ride, state, intents);
}

/**
 * For drawing between steps: how far to blend from the last step's position (`px`, `py`) to this
 * one's (`x`, `y`) at song time `t`, 0–1. The picture runs one step behind the state.
 */
export function rideBlendAt(state: RideState, t: number): number {
  return Math.min(1, Math.max(0, t * RIDE_RATE - state.tick));
}
