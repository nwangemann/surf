/**
 * Where the rider has just been (ADR 13): a short record of their place every few steps, for
 * drawing the streamer behind them and their wake on the water. It is taken at fixed steps of the
 * ride, so it is the same at any frame rate and a frame stays a function of course, song time and
 * the ride up to then. For drawing only: the simulation knows nothing of it.
 */
import { RIDE_MODE, type RideState } from './ride.ts';

export const TRAIL = {
  /** Steps of the ride between one record and the next (30 a second). */
  every: 4,
  /** Records kept: 3 s of travel (ADR 28). */
  samples: 90,
} as const;

export interface Trail {
  /** The step each record was taken at, the rider's place across and height, and the surface's. */
  readonly tick: Int32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly floor: Float32Array;
  /** 1 where the rider was on the surface, 0 in the air. */
  readonly ground: Uint8Array;
  /**
   * The edge slide (ADR 17, drawn by ADR 25): the side of the ribbon the rider was held on (−1
   * left, 1 right, 0 not sliding), the ribbon, and how hard the thumb leaned against the edge, 0–1
   * of the carve that would end the slide.
   */
  readonly slide: Int8Array;
  readonly slideRibbon: Int8Array;
  readonly lean: Float32Array;
  /** 1 where the slide was on an upper rail (ADR 31), 0 on a ribbon's edge or not sliding. */
  readonly upper: Uint8Array;
  /** Records ever written; record `i` is in slot `i % TRAIL.samples`. */
  n: number;
  /** The oldest record still held, when records were forgotten: none before it is read. */
  from: number;
}

export function createTrail(): Trail {
  return {
    tick: new Int32Array(TRAIL.samples),
    x: new Float32Array(TRAIL.samples),
    y: new Float32Array(TRAIL.samples),
    floor: new Float32Array(TRAIL.samples),
    ground: new Uint8Array(TRAIL.samples),
    slide: new Int8Array(TRAIL.samples),
    slideRibbon: new Int8Array(TRAIL.samples),
    lean: new Float32Array(TRAIL.samples),
    upper: new Uint8Array(TRAIL.samples),
    n: 0,
    from: 0,
  };
}

/** The next step at which a record is due after `state`. */
export function nextTrailTick(state: RideState): number {
  return (Math.floor(state.tick / TRAIL.every) + 1) * TRAIL.every;
}

/**
 * How hard the thumb leans against the edge `state` slides on, 0–1: the carve turned since the
 * catch, either way, as a share of `slideLet`, the turn that ends the slide. 0 when not sliding.
 */
export function slideLean(state: RideState, slideLet: number): number {
  if (state.slide === 0 || slideLet <= 0) return 0;
  const turn = Math.abs((state.carving ? state.carve : 0) - state.slideCarve) / slideLet;
  return turn > 1 ? 1 : turn;
}

/**
 * Records where `state` is; `slideLet` is the ride's tuning of it. Records taken at or after its
 * step are forgotten first, so a ride put back to an earlier time (a resume from the bar) trails
 * only what it has ridden since.
 */
export function recordTrail(trail: Trail, state: RideState, slideLet: number): void {
  const oldest = Math.max(trail.from, trail.n - TRAIL.samples);
  while (trail.n > oldest && (trail.tick[(trail.n - 1) % TRAIL.samples] ?? 0) >= state.tick) {
    trail.n--;
  }
  // The slots of older records than those were written over long ago.
  trail.from = oldest;
  const at = trail.n % TRAIL.samples;
  trail.tick[at] = state.tick;
  trail.x[at] = state.x;
  trail.y[at] = state.y;
  trail.floor[at] = state.floor;
  trail.ground[at] = state.mode === RIDE_MODE.surf ? 1 : 0;
  trail.slide[at] = state.slide;
  trail.slideRibbon[at] = state.slide === 0 ? -1 : state.slideRibbon;
  trail.lean[at] = slideLean(state, slideLet);
  trail.upper[at] = state.slide !== 0 && state.upper >= 0 ? 1 : 0;
  trail.n++;
}

/**
 * The slot of the record `back` records before the newest (0 is the newest), or −1 when there is
 * none or it was taken after step `tick`.
 */
export function trailSlot(trail: Trail, back: number, tick: number): number {
  const record = trail.n - 1 - back;
  if (record < trail.from || back >= TRAIL.samples) return -1;
  const at = record % TRAIL.samples;
  return (trail.tick[at] ?? 0) > tick ? -1 : at;
}
