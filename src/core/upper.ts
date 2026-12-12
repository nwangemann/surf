/**
 * Upper rails (ADR 31): after a launch, one instrument's ribbon carries a single round grind
 * surface down its middle, `upperGap` metres above its top. The downhill ride says where
 * (`UpperStretch`, `src/core/downhill.ts`); this picks each stretch's ribbon from the surfaces and
 * gives the rail's line and height. Pure and deterministic: derived on load, never stored.
 */
import { timeAtDistance } from './clock.ts';
import {
  SURFACE_STEP,
  breathAt,
  loudnessAt,
  ribbonHeightAt,
  ribbonHeldAt,
  ribbonSpanAt,
  riseAt,
  type Surface,
} from './surface.ts';
import type { UpperStretch } from './types.ts';

/**
 * An upper rail: its ribbon, where it runs in metres along and song time, and the breath its
 * ribbon is held at under it (−1 to 1): the middle of how the ribbon breathes while the rail can
 * be seen.
 */
export interface UpperRail {
  readonly ribbon: number;
  readonly s0: number;
  readonly s1: number;
  readonly t0: number;
  readonly t1: number;
  readonly breath: number;
  /** Metres it stands above its ribbon, and the metres it rises over at its start and sinks at its end. */
  readonly gap: number;
  readonly ease: number;
}

/** A ribbon counts as risen along a stretch where it has risen at least this share. */
const RISEN = 0.99;
/** Metres between the places a stretch is checked at, and seconds between its loudness samples. */
const CHECK_STEP = 4 * SURFACE_STEP;
const LOUD_STEP = 0.25;

const smoothstep = (x: number) => {
  const u = x < 0 ? 0 : x > 1 ? 1 : x;
  return u * u * (3 - 2 * u);
};

/** Whether `ribbon` stands risen all along `s0` to `s1`. */
function risenAlong(surface: Surface, ribbon: number, s0: number, s1: number): boolean {
  for (let s = s0; s < s1 + CHECK_STEP; s += CHECK_STEP) {
    if (riseAt(surface, ribbon, Math.min(s, s1)) < RISEN) return false;
  }
  return true;
}

/** A ribbon's mean loudness from song time `t0` to `t1`. */
function loudnessOver(surface: Surface, ribbon: number, t0: number, t1: number): number {
  let sum = 0;
  let n = 0;
  for (let t = t0; t <= t1; t += LOUD_STEP) {
    sum += loudnessAt(surface, ribbon, t);
    n++;
  }
  return n > 0 ? sum / n : 0;
}

/**
 * The middle of how `ribbon` breathes under a rail from `s0` to `s1` metres along, while the rider
 * is near enough any of it to make it breathe (from `breatheReach` before it to its end at `t1`):
 * no breath at all counts too, for its places far from the rider.
 */
function breathUnder(surface: Surface, ribbon: number, s0: number, t1: number): number {
  let low = 0;
  let high = 0;
  const from = timeAtDistance(surface.dist, s0 - surface.tuning.breatheReach);
  for (let t = from; t <= t1; t += LOUD_STEP) {
    const breath = breathAt(surface, ribbon, t);
    if (breath < low) low = breath;
    if (breath > high) high = breath;
  }
  return (low + high) / 2;
}

/**
 * The upper rails on `stretches` (ADR 31): each on the loudest ribbon risen all along it, giving
 * way to the next loudest when it carried the last rail, so the rails move between instruments. A
 * stretch with no ribbon risen all along it gets no rail.
 */
export function uppersOf(
  surface: Surface,
  stretches: readonly UpperStretch[] | undefined,
): UpperRail[] {
  const rails: UpperRail[] = [];
  let last = -1;
  const { upperGap, upperEase } = surface.tuning;
  for (const { s0, s1, t0, t1, skip, gap = upperGap } of stretches ?? []) {
    let best = -1;
    let bestLoud = -1;
    let second = -1;
    let secondLoud = -1;
    for (let r = 0; r < surface.ribbons.length; r++) {
      if (r === skip || !risenAlong(surface, r, s0, s1)) continue;
      const loud = loudnessOver(surface, r, t0, t1);
      if (loud > bestLoud) {
        second = best;
        secondLoud = bestLoud;
        best = r;
        bestLoud = loud;
      } else if (loud > secondLoud) {
        second = r;
        secondLoud = loud;
      }
    }
    const ribbon = best === last && second >= 0 ? second : best;
    if (ribbon < 0) continue;
    const breath = breathUnder(surface, ribbon, s0, t1);
    const ease = (upperEase * gap) / upperGap;
    rails.push({ ribbon, s0, s1, t0, t1, breath, gap, ease });
    last = ribbon;
  }
  return rails;
}

/** The rail running `along` metres, or −1. `from` is where to start looking: the last answer. */
export function upperIndexAt(rails: readonly UpperRail[], along: number, from = 0): number {
  const start = from > 0 && (rails[from]?.s0 ?? Infinity) <= along ? from : 0;
  for (let i = start; i < rails.length; i++) {
    const rail = rails[i];
    if (!rail || rail.s0 > along) return -1;
    if (along <= rail.s1) return i;
  }
  return -1;
}

/**
 * How far the rail stands up from its ribbon `along` metres, 0–1: rising out of it over its first
 * `ease` metres and sinking back over its last. 0 off the rail.
 */
export function upperRiseAt(rail: UpperRail, along: number): number {
  const ease = rail.ease;
  return smoothstep((along - rail.s0) / ease) * smoothstep((rail.s1 - along) / ease);
}

/**
 * The rail's line `along` metres, with the rider `near` metres along at song time `t`: writes its
 * metres across into `out[0]` and its height into `out[1]` (ADR 31). Where it stands fully up it is
 * `gap` above its ribbon's middle with the ribbon's breath held at the rail's `breath`, the
 * middle of its breathing: it follows the ribbon's swells and turns but holds still as the ribbon
 * breathes, which moves the ribbon a little nearer and further under it. Over its ends it eases from that height down to the
 * ribbon's top as it is now, so a grind that reaches the end sets the rider on the ribbon.
 */
export function upperAt(
  surface: Surface,
  rail: UpperRail,
  along: number,
  near: number,
  t: number,
  out: Float32Array,
): void {
  ribbonSpanAt(surface, rail.ribbon, along, out);
  const centre = out[0] ?? 0;
  const rise = upperRiseAt(rail, along);
  const steady = ribbonHeldAt(surface, rail.ribbon, along, centre, rail.breath) + rail.gap;
  if (rise >= 1) {
    out[1] = steady;
    return;
  }
  const top = ribbonHeightAt(surface, rail.ribbon, along, centre, near, t);
  out[1] = top + (steady - top) * rise;
}
