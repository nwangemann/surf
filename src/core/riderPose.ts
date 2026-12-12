/**
 * How the rider holds themself (ADR 13): lean, heading, pitch, and squash and stretch, read from
 * the ride's state alone, so a frame stays a function of course, song time and state. For
 * drawing only: the simulation knows nothing of it.
 */
import {
  chargeShareAt,
  GRAB,
  poweredShareAt,
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_FX_SLOTS,
  RIDE_MODE,
  RIDE_RATE,
  type RideState,
} from './ride.ts';

export const POSE = {
  /** Radians of lean for each metre a second across, and for a full carve asked for; the most. */
  leanPerSpeed: 0.035,
  leanPerCarve: 0.16,
  leanMax: 0.6,
  /** The share of the direction of travel the board turns to, and the most, in radians. */
  heading: 0.8,
  headingMax: 0.5,
  /** The share of the slope of travel the board pitches to, and the most, in radians. */
  pitch: 0.7,
  pitchMax: 0.45,
  /** Stretch in the air for each metre a second up or down, and the most. */
  stretchPerSpeed: 0.02,
  stretchMax: 0.16,
  /** A landing's squash: the meeting speed that gives the most, the most, and its decay a second. */
  squashSpeed: 8,
  squashMax: 0.32,
  squashDecay: 9,
  /**
   * Tricks (ADR 16). A rotation still to be made tucks the figure: fully for this many turns
   * outstanding, by `tuckSquash` of its height. Holding the pop in the air grabs the board, which
   * tweaks it by up to `tweakRoll` radians, reached this many metres clear of the surface.
   */
  tuckTurns: 0.3,
  tuckSquash: 0.22,
  tweakRoll: 0.55,
  tweakClear: 0.8,
  /**
   * Named grabs (ADR 17): a nose or tail grab tips that end of the board up towards the hand by
   * `tweakPitch` radians; a side grab rolls the board that way by `tweakSide`.
   */
  tweakPitch: 0.6,
  tweakSide: 0.8,
  /**
   * The grind pose (ADR 25), on an edge slide (ADR 17): the board tips down over the drop by
   * `slideDip` radians about the line of travel, the figure leans in towards the ribbon by
   * `slideLeanIn` (the whole rider, so the board's tip over the drop is the difference) and
   * crouches by `slideCrouch` of its height, all eased in over `slideEase` seconds from the catch
   * and out over `slideEaseOut` seconds from the slide's end.
   */
  slideDip: 0.55,
  slideLeanIn: 0.25,
  slideCrouch: 0.15,
  slideEase: 0.08,
  /** When the slide ends the grind pose eases back out over this many seconds. */
  slideEaseOut: 0.1,
  /**
   * The crouch (ADR 13, the crouch and the powered window): a pop charging sinks the figure by up
   * to this share of its height, deepest at a full charge. The glow follows the charge raised to
   * `glowRise`, so it comes in only as the charge nears full.
   */
  chargeCrouch: 0.26,
  glowRise: 4,
  /**
   * The board's flag streams back (ADR 13, the quaver board) by the rider's speed through the
   * air: not at all at `streamSlow` metres a second or under, fully from `streamFast`.
   */
  streamSlow: 8,
  streamFast: 24,
} as const;

export interface RiderPose {
  /** Lean into the carve, radians: positive leans to the rider's left (three's rotation about z). */
  roll: number;
  /** The board's turn towards where it is going across, radians, positive to the right. */
  yaw: number;
  /** Nose up, radians. */
  pitch: number;
  /** The figure's height as a share of its own: under 1 squashed, over 1 stretched. */
  tall: number;
  /** How far into a grab, 0–1: the board tweaked under the figure. */
  grab: number;
  /**
   * The board's tweak under the figure, radians: roll about its length (positive to the rider's
   * left, as `roll`) and pitch about its width (positive nose up).
   */
  tweakRoll: number;
  tweakPitch: number;
  /**
   * How strongly the rider glows (ADR 13), 0–1: a full charge held, or the powered window. Drawn
   * breathing on song time.
   */
  glow: number;
  /** How far the board's flag streams back with the rider's speed, 0–1. */
  stream: number;
}

export const createRiderPose = (): RiderPose => ({
  roll: 0,
  yaw: 0,
  pitch: 0,
  tall: 1,
  grab: 0,
  tweakRoll: 0,
  tweakPitch: 0,
  glow: 0,
  stream: 0,
});

const clamp = (v: number, most: number): number => (v < -most ? -most : v > most ? most : v);

/**
 * The pose for `state`, the song carrying the rider forward at `speed` metres a second, drawn
 * `blend` of the way from the last step to this one.
 */
export function riderPoseAt(
  state: RideState,
  speed: number,
  blend: number,
  out: RiderPose,
): RiderPose {
  const forward = speed > 1 ? speed : 1;
  out.roll = clamp(-(state.vx * POSE.leanPerSpeed + state.carve * POSE.leanPerCarve), POSE.leanMax);
  out.yaw = clamp(Math.atan(state.vx / forward) * POSE.heading, POSE.headingMax);
  const air = state.mode === RIDE_MODE.air;
  const rising = air ? state.vy : state.lift;
  out.pitch = clamp(Math.atan(rising / forward) * POSE.pitch, POSE.pitchMax);

  let tall = 1;
  out.grab = 0;
  out.tweakRoll = 0;
  out.tweakPitch = 0;
  if (air) {
    const fast = state.vy < 0 ? -state.vy : state.vy;
    // Tucked through a rotation, stretched otherwise.
    const owed = Math.abs(state.spinTo - state.spin) + Math.abs(state.flipTo - state.flip);
    const tuck = Math.min(1, owed / POSE.tuckTurns);
    tall += (1 - tuck) * Math.min(POSE.stretchMax, fast * POSE.stretchPerSpeed);
    tall -= tuck * POSE.tuckSquash;
    if (state.held) out.grab = Math.min(1, (state.y - state.floor) / POSE.tweakClear);
    const way = state.grabWay;
    out.tweakRoll =
      out.grab *
      (way === GRAB.left
        ? POSE.tweakSide
        : way === GRAB.right
          ? -POSE.tweakSide
          : way === GRAB.middle
            ? POSE.tweakRoll
            : 0);
    out.tweakPitch =
      out.grab * (way === GRAB.nose ? POSE.tweakPitch : way === GRAB.tail ? -POSE.tweakPitch : 0);
    tall -= out.grab * POSE.tuckSquash * 0.6;
  }
  // The last landing still squashes the rider for a moment.
  const oldest = Math.max(0, state.fxCount - RIDE_FX_SLOTS);
  for (let i = state.fxCount - 1; i >= oldest && i >= state.fxCount - 8; i--) {
    const at = (i % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    if (state.fx[at + 1] !== RIDE_FX.land) continue;
    const since = (state.tick - 1 + blend - (state.fx[at] ?? 0)) / RIDE_RATE;
    if (since >= 0) {
      const hard = Math.min(1, (state.fx[at + 3] ?? 0) / 1000 / POSE.squashSpeed);
      tall -= POSE.squashMax * hard * Math.exp(-since * POSE.squashDecay);
    }
    break;
  }
  if (state.slide !== 0) {
    const since = (state.tick - 1 + blend) / RIDE_RATE - state.slideAt;
    const ease = since <= 0 ? 0 : since >= POSE.slideEase ? 1 : since / POSE.slideEase;
    tall -= grindPose(state, blend, state.slide, ease, out) * POSE.slideCrouch;
  } else {
    const left = slideLeaving(state, blend);
    if (left !== 0) {
      tall -= grindPose(state, blend, left < 0 ? -1 : 1, Math.abs(left), out) * POSE.slideCrouch;
    }
  }
  // Charging a pop on the surface, the figure gathers itself (ADR 13).
  const now = (state.tick - 1 + blend) / RIDE_RATE;
  const charge = chargeShareAt(state, now);
  tall -= charge * POSE.chargeCrouch;
  const powered = poweredShareAt(state, now);
  const gathered = charge ** POSE.glowRise;
  out.glow = powered > gathered ? powered : gathered;
  // The speed through the air: the song's forward, across, and up or down in the air.
  const up = air ? state.vy : 0;
  const through = Math.sqrt(forward * forward + state.vx * state.vx + up * up);
  const stream = (through - POSE.streamSlow) / (POSE.streamFast - POSE.streamSlow);
  out.stream = stream < 0 ? 0 : stream > 1 ? 1 : stream;
  out.tall = tall;
  return out;
}

/**
 * How much of the grind pose is left just after a slide ended, 1 at its end falling to 0 over
 * `slideEaseOut` seconds, read from the ride's happenings: the slide's catch (its side) and the
 * trick told when it ended. Signed by the slide's side; 0 when no slide has just ended.
 */
function slideLeaving(state: RideState, blend: number): number {
  const now = state.tick - 1 + blend;
  const oldest = Math.max(0, state.fxCount - RIDE_FX_SLOTS);
  let endStep = -1;
  let endRibbon = -2;
  for (let i = state.fxCount - 1; i >= oldest && i >= state.fxCount - 8; i--) {
    const at = (i % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    const step = state.fx[at] ?? 0;
    const code = state.fx[at + 1];
    if (code === RIDE_FX.trick) {
      if ((now - step) / RIDE_RATE >= POSE.slideEaseOut) return 0;
      endStep = step;
      endRibbon = state.fx[at + 2] ?? -2;
    } else if (code === RIDE_FX.slide) {
      if (endStep < 0 || state.fx[at + 2] !== endRibbon) return 0;
      const since = (now - endStep) / RIDE_RATE;
      if (since < 0) return 0;
      const side = (state.fx[at + 3] ?? 0) < 0 ? -1 : 1;
      return side * (1 - since / POSE.slideEaseOut);
    }
  }
  return 0;
}

/**
 * Sets the grind pose's lean and board tip in `out` for a rider sliding on an edge to `side`, eased
 * `ease` of the way in (0–1), and returns `ease`.
 */
function grindPose(
  state: RideState,
  blend: number,
  side: number,
  ease: number,
  out: RiderPose,
): number {
  out.roll += (side * POSE.slideLeanIn - out.roll) * ease;
  // The dip is about the line of travel, but the board is turned inside the spin: split it into
  // the board's own roll and pitch by the angle it is turned to (`hold` in src/render/rider.ts).
  const dip = -side * POSE.slideDip * ease;
  const turn = -(state.pspin + (state.spin - state.pspin) * blend) * 2 * Math.PI;
  out.tweakRoll += dip * Math.cos(turn) - out.tweakRoll * ease;
  out.tweakPitch += -dip * Math.sin(turn) - out.tweakPitch * ease;
  return ease;
}
