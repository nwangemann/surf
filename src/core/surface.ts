/**
 * The surfaces of a ride (ADR 13, ADR 14): a ribbon of water for each instrument, over a flat sea.
 * `buildSurface` turns a course's layers and ribbon tracks into height profiles once, on load;
 * `sampleSurface` then gives the height, the slopes and the ribbon at any place and song time.
 * The simulation and the renderer both read these, so what is drawn is what is ridden.
 *
 * A place is `s` metres along the path and `x` metres across it (right is positive). Heights are
 * metres above the sea, measured along the path's own up.
 *
 * - A ribbon's shape along the path is its instrument's sound: a swell that follows loudness and
 *   a crest at each note, placed where the rider is when the note sounds.
 *   It is kept inside two limits, how steep and how sharply bent, so crowded notes make a ripple.
 * - Near the rider a shape also breathes with the loudness of the moment (ADR 15: smoothly).
 * - Beyond its edge a ribbon's side falls steeply to the floor: a shelf in a gap between two risen
 *   ribbons, stairs down outside the outermost ones, and the sea below all of it (ADR 18). So the
 *   whole world is one height everywhere and nothing needs a special case.
 * - A launch or a section's kicker (ADR 21) lifts the whole world, the sea included, by one height
 *   along the path; a drum kicker takes the place of its hit's crest on the drums' ribbon. In a
 *   peak section every swell is deeper.
 *
 * Only arithmetic that is the same in every JavaScript engine is used, and sampling allocates
 * nothing.
 */
import { distanceAt, timeAtDistance } from './clock.ts';
import { base64ToBytes } from './course.ts';
import { runningMean } from './layerSignal.ts';
import { ENV_RATE, type Role } from './layers.ts';
import {
  CHARACTERS,
  CROSS,
  RIDE,
  type Character,
  type Cross,
  type RideTuning,
} from './rideTuning.ts';
import { RIBBON_STEP, SPINE_STEP, type Lift, type RideCourse } from './types.ts';

/** Metres between the samples of a height profile. */
export const SURFACE_STEP = 0.5;

export interface SurfaceRibbon {
  readonly role: Role;
  readonly cross: Cross;
  /** Each sampled every `SURFACE_STEP` metres along the path. */
  readonly centre: Float32Array;
  readonly half: Float32Array;
  readonly base: Float32Array;
  readonly rise: Float32Array;
  /** The height its sound adds above its base, already inside the slope limit. */
  readonly shape: Float32Array;
  /** The layer's loudness as a running mean, `ENV_RATE` values a second, 0–1. */
  readonly calm: Float32Array;
  /**
   * How far the shape breathes at each moment, `ENV_RATE` values a second, −1 to 1: the loudness
   * about its middle, stilled round the lifts.
   */
  readonly breath: Float32Array;
}

export interface Surface {
  readonly ribbons: readonly SurfaceRibbon[];
  /** How hard the path turns at each sample, signed (right is positive), already limited. */
  readonly bank: Float32Array;
  /** The height the launches and section kickers add to the whole world at each sample (ADR 21). */
  readonly lift: Float32Array;
  readonly dist: Float32Array;
  readonly count: number;
  /** Metres from start to finish. */
  readonly length: number;
  readonly tuning: RideTuning;
  /** The floor's ramps (ADR 27): set from the ride state before each step and each drawn frame. */
  readonly ramps: FloorRamps;
}

/**
 * Where the floor's ramps stand, a function of the ride state's floor time (ADR 27): `grow` 0–1,
 * the distance `s` and place `x` they were set at, and `dir` (−1 or 1) the way the nearest ribbons
 * lie from there. `half` is how far either side of `x` they reach, held to the open floor.
 */
export interface FloorRamps {
  grow: number;
  s: number;
  x: number;
  dir: number;
  half: number;
}

/** The height the floor's ramps add at `s`, `x`, with the rider `s0` metres along (ADR 27). */
function rampHeight(surface: Surface, s: number, x: number, s0: number): number {
  const { ramps, tuning } = surface;
  if (ramps.grow <= 0) return 0;
  const along = s - ramps.s - tuning.floorRampLead;
  if (along < 0) return 0;
  const reach = tuning.floorRampSpacing;
  const p = along - Math.floor(along / reach) * reach;
  const len = tuning.floorRampLength;
  // A straight rise, then a short smooth fall.
  const profile = p < len ? p / len : Math.max(0, 1 - (p - len) / 1.5);
  if (profile <= 0) return 0;
  const across = (x - ramps.x) / ramps.half;
  if (across <= -1 || across >= 1) return 0;
  // Higher on the side away from the ribbons, so the ride off it goes towards them.
  const tilt = 0.65 - 0.35 * ramps.dir * across;
  const fadeIn = 1 - smoothstep((s - s0 - 25) / 10);
  const fadeOut = smoothstep((s - s0 + 8) / 6);
  return (
    tuning.floorRampHeight *
    profile *
    tilt *
    smoothstep(1 - Math.abs(across)) *
    smoothstep(ramps.grow) *
    fadeIn *
    fadeOut
  );
}

/** What `sampleSurface` writes. */
export interface SurfacePoint {
  /** Height above the sea. */
  y: number;
  /** Rise over run along the path and across it. */
  slopeS: number;
  slopeX: number;
  /** Index into `Surface.ribbons` of the ribbon here, or −1 on the sea or a shelf. */
  ribbon: number;
}

export const createPoint = (): SurfacePoint => ({ y: 0, slopeS: 0, slopeX: 0, ribbon: -1 });

const smoothstep = (x: number) => {
  const k = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return k * k * (3 - 2 * k);
};

/** `values` read at a fractional index, clamped at both ends. */
function at(values: Float32Array, u: number): number {
  const last = values.length - 1;
  if (u <= 0) return values[0] ?? 0;
  if (u >= last) return values[last] ?? 0;
  const i = Math.floor(u);
  const a = values[i] ?? 0;
  return a + ((values[i + 1] ?? a) - a) * (u - i);
}

/** A track sampled every `from` metres, re-sampled every `SURFACE_STEP`. */
function resample(values: readonly number[], from: number, count: number): Float32Array {
  const source = Float32Array.from(values);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = at(source, (i * SURFACE_STEP) / from);
  return out;
}

/** Lowers whatever rises faster than `step` a sample, in both directions, then rounds corners. */
function limit(shape: Float32Array, step: number): void {
  for (let i = 1; i < shape.length; i++) {
    const most = (shape[i - 1] ?? 0) + step;
    if ((shape[i] ?? 0) > most) shape[i] = most;
  }
  for (let i = shape.length - 2; i >= 0; i--) {
    const most = (shape[i + 1] ?? 0) + step;
    if ((shape[i] ?? 0) > most) shape[i] = most;
  }
  for (let pass = 0; pass < 2; pass++) {
    let before = shape[0] ?? 0;
    for (let i = 1; i < shape.length - 1; i++) {
      const here = shape[i] ?? 0;
      shape[i] = (before + 2 * here + (shape[i + 1] ?? 0)) / 4;
      before = here;
    }
  }
}

/** How many times `soften` goes over a shape at most. */
const SOFTEN_PASSES = 24;

/**
 * Eases every bend sharper than `most` (the change of height's change from one sample to the
 * next). Each sample that bends too much moves part of the way to the middle of its neighbours,
 * so nothing gets steeper; a few passes settle it.
 */
function soften(shape: Float32Array, most: number): void {
  for (let pass = 0; pass < SOFTEN_PASSES; pass++) {
    let sharp = false;
    for (let i = 1; i < shape.length - 1; i++) {
      const bend = (shape[i - 1] ?? 0) - 2 * (shape[i] ?? 0) + (shape[i + 1] ?? 0);
      if (bend > most) shape[i] = (shape[i] ?? 0) + (bend - most) / 2;
      else if (bend < -most) shape[i] = (shape[i] ?? 0) + (bend + most) / 2;
      else continue;
      sharp = true;
    }
    if (!sharp) return;
  }
}

type SurfaceSource = Pick<
  RideCourse,
  'dist' | 'spine' | 'layers' | 'ribbons' | 'intensity' | 'durationSec'
> &
  Partial<Pick<RideCourse, 'lifts' | 'sections' | 'beats' | 'bars'>>;

/**
 * Over a ramp's lip the slope turns from rising to falling at this share of `curveMax`: well
 * inside the bend limit, and far sharper than any air curves, so a rider leaves at the lip.
 */
const LIP_BEND = 0.5;

/**
 * Adds one ramp's height (ADR 21) into `out`, sampled every `SURFACE_STEP` metres, keeping the
 * higher where it meets anything already there. From `s0` it rises as a power of the way along,
 * flat at first and curving up, to `height` at the lip, where its slope is `lipSlope`. Over the lip
 * the slope turns down at `LIP_BEND` of the bend limit until it is level, then the ramp eases back
 * to nothing at `s1`. Every part keeps the slope and bend limits while the lift's own run allows.
 */
export function addRamp(
  out: Float32Array,
  lift: Pick<Lift, 's0' | 'lip' | 's1' | 'height'>,
  lipSlope: number,
  tuning: RideTuning,
): void {
  const { s0, lip, s1, height } = lift;
  const run = lip - s0;
  if (run <= 0 || height <= 0) return;
  // The power whose slope at the lip is lipSlope; at least 2, so it starts with no bend.
  const power = Math.max(2, (lipSlope * run) / height);
  const bend = LIP_BEND * tuning.curveMax;
  const over = lipSlope / bend;
  const top = height + (lipSlope * over) / 2;
  const fall = s1 - lip - over;
  const first = Math.max(0, Math.ceil(s0 / SURFACE_STEP));
  const last = Math.min(out.length - 1, Math.floor(s1 / SURFACE_STEP));
  for (let i = first; i <= last; i++) {
    const s = i * SURFACE_STEP;
    let y: number;
    if (s <= lip) y = height * Math.pow((s - s0) / run, power);
    else if (s <= lip + over || fall <= 0) {
      const d = s - lip;
      y = height + lipSlope * d - (bend * d * d) / 2;
    } else y = top * (1 - smoothstep((s - lip - over) / fall));
    if (y > (out[i] ?? 0)) out[i] = y;
  }
}

/**
 * How much deeper the swell is at song time `t` (ADR 21): `peakSwell` inside a peak section (tier
 * 3), eased in and out over two bars centred on its edges, 1 elsewhere.
 */
function swellAt(
  sections: SurfaceSource['sections'],
  barSec: number,
  t: number,
  tuning: RideTuning,
): number {
  if (!sections) return 1;
  let most = 0;
  for (const { t0, t1, tier } of sections) {
    if (tier < 3) continue;
    const w =
      smoothstep((t - (t0 - barSec)) / (2 * barSec)) *
      (1 - smoothstep((t - (t1 - barSec)) / (2 * barSec)));
    if (w > most) most = w;
  }
  return 1 + (tuning.peakSwell - 1) * most;
}

/** The mean length of a bar in seconds, from the course's beats and bars; 2 s without them. */
function barSecondsOf(course: SurfaceSource): number {
  const { beats, bars } = course;
  if (!beats || !bars || bars.length < 2) return 2;
  const first = beats[bars[0] ?? 0] ?? 0;
  const last = beats[bars.at(-1) ?? 0] ?? first;
  return last > first ? (last - first) / (bars.length - 1) : 2;
}

/** Adds a ledge's trapezoid to `out`: eased up over `lip − s0`, level, eased down over the same. */
function addLedge(out: Float32Array, ledge: Pick<Lift, 's0' | 'lip' | 's1' | 'height'>): void {
  const run = ledge.lip - ledge.s0;
  if (run <= 0) return;
  const first = Math.max(0, Math.ceil(ledge.s0 / SURFACE_STEP));
  const last = Math.min(out.length - 1, Math.floor(ledge.s1 / SURFACE_STEP));
  for (let i = first; i <= last; i++) {
    const s = i * SURFACE_STEP;
    const w = smoothstep((s - ledge.s0) / run) * (1 - smoothstep((s - (ledge.s1 - run)) / run));
    out[i] = (out[i] ?? 0) + ledge.height * w;
  }
}

/** Builds a course's surfaces. Done once, on load. */
export function buildSurface(
  course: SurfaceSource,
  tuning: RideTuning = RIDE,
  characters: Readonly<Record<Role, Character>> = CHARACTERS,
): Surface {
  const dist = Float32Array.from(course.dist);
  const length = dist.at(-1) ?? 0;
  const count = Math.floor(length / SURFACE_STEP) + 1;
  const scale = tuning.heightScale[course.intensity] ?? 1;

  const times = new Float32Array(count);
  for (let i = 0; i < count; i++) times[i] = timeAtDistance(dist, i * SURFACE_STEP);

  const bank = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const turn = (course.spine[2 * Math.floor((i * SURFACE_STEP) / SPINE_STEP)] ?? 0) / SPINE_STEP;
    bank[i] = Math.max(-tuning.bankMax, Math.min(tuning.bankMax, turn * tuning.bankGain));
  }
  // The path's turns come in steps of one stretch: ease between them.
  limit(bank, 0.01);

  // Launches and section kickers lift the whole world (ADR 21).
  const lifts = course.lifts ?? [];
  const lift = new Float32Array(count);
  for (const one of lifts) {
    if (one.kind !== 'drum' && one.kind !== 'ledge') addRamp(lift, one, tuning.slopeMax, tuning);
  }
  const air = tuning.launchAir[course.intensity] ?? 0;
  const still = stillnessOf(lifts, dist, tuning, air, Math.ceil(course.durationSec * ENV_RATE) + 1);
  const barSec = barSecondsOf(course);
  const deeper = new Float32Array(count);
  for (let i = 0; i < count; i++)
    deeper[i] = swellAt(course.sections, barSec, times[i] ?? 0, tuning);

  const ribbons = course.ribbons.map((track, index): SurfaceRibbon => {
    const layer = course.layers[index];
    if (!layer || layer.role !== track.role) {
      throw new RangeError(`Ribbon ${index} (${track.role}) has no layer of its own`);
    }
    const character = characters[track.role];
    const env = base64ToBytes(layer.env);
    const loud = runningMean(env, character.smooth);
    const calm = runningMean(env, tuning.calmWindow);
    const breath = new Float32Array(calm.length);
    for (let i = 0; i < calm.length; i++) {
      breath[i] = (2 * (calm[i] ?? 0) - 1) * (1 - (still[i] ?? 0));
    }
    const base = resample(track.base, RIBBON_STEP, count);
    const rise = resample(track.rise, RIBBON_STEP, count);
    const home = homeLoudness(loud, rise, times);
    const quiet = tuning.lowAt * home;
    // The deepest a low may go here, so that the middle keeps `lowKeep` over the sea even when the
    // breathing takes it deeper (ADR 14, lower lows).
    const keep = 1 + tuning.breathe;
    const shape = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const level = at(loud, (times[i] ?? 0) * ENV_RATE);
      let low = 0;
      if (quiet > 0 && level < quiet) {
        const most = Math.max(0, ((base[i] ?? 0) - tuning.lowKeep) / keep);
        // Stilled round the lifts, as the breathing is, so a lip stands where it was planned.
        const calmed = 1 - at(still, (times[i] ?? 0) * ENV_RATE);
        const deep =
          scale * character.swell * tuning.lowDepth * smoothstep(1 - level / quiet) * calmed;
        low = deep < most ? deep : most;
      }
      shape[i] = scale * character.swell * (deeper[i] ?? 1) * level - low;
    }
    // A crest for each note, its top where the rider is as the note sounds. Where notes crowd,
    // the tallest stands: they do not pile up. On the drums a kicker takes the place of its hit's
    // crest (ADR 21).
    const crests = new Float32Array(count);
    const kicks = track.role === 'drums' ? lifts.filter((one) => one.kind === 'drum') : [];
    for (const kick of kicks) addRamp(crests, kick, tuning.drumLip, tuning);
    const reach = character.crestHalf;
    for (let k = 0; k + 1 < layer.onsets.length; k += 2) {
      const onset = layer.onsets[k] ?? 0;
      if (kicks.some((kick) => kick.t === onset)) continue;
      const middle = distanceAt(dist, onset);
      const tall = scale * character.crest * Math.sqrt(layer.onsets[k + 1] ?? 0);
      const first = Math.max(0, Math.ceil((middle - reach) / SURFACE_STEP));
      const last = Math.min(count - 1, Math.floor((middle + reach) / SURFACE_STEP));
      for (let i = first; i <= last; i++) {
        const q = (i * SURFACE_STEP - middle) / reach;
        const bump = tall * (1 - q * q) * (1 - q * q);
        if (bump > (crests[i] ?? 0)) crests[i] = bump;
      }
    }
    for (let i = 0; i < count; i++) shape[i] = (shape[i] ?? 0) + (crests[i] ?? 0);
    // A ledge raises this one ribbon, its sides the edges a rider is caught on (ADR 26).
    for (const one of lifts) {
      if (one.kind === 'ledge' && one.ribbon === index) addLedge(shape, one);
    }
    limit(shape, tuning.slopeMax * SURFACE_STEP);
    soften(shape, tuning.curveMax * SURFACE_STEP * SURFACE_STEP);
    // Up a launch's ramp the shapes run straight from its foot to its lip, so the ramp alone
    // shapes the throw: a crest or a dip on top of it would cut the rise short (ADR 21).
    // Past the lip the shape climbs no faster than the run-in until the lift has turned over, or a
    // part entering at the drop would catch the rider in two steps (ADR 24).
    for (const one of lifts) {
      if (one.kind !== 'launch') continue;
      evenOut(shape, one.s0, one.lip);
      holdPast(shape, one.lip, tuning);
    }
    soften(shape, tuning.curveMax * SURFACE_STEP * SURFACE_STEP);
    return {
      role: track.role,
      cross: character.cross,
      centre: resample(track.centre, RIBBON_STEP, count),
      half: resample(track.half, RIBBON_STEP, count),
      base,
      rise,
      shape,
      calm,
      breath,
    };
  });

  return {
    ribbons,
    bank,
    lift,
    dist,
    count,
    length,
    tuning,
    ramps: { grow: 0, s: 0, x: 0, dir: 1, half: tuning.floorRampHalf },
  };
}

/**
 * A layer's usual loudness (ADR 14, lower lows): the middle of `loud` over the samples where its
 * ribbon stands fully risen; 0 when it never does.
 */
function homeLoudness(loud: Float32Array, rise: Float32Array, times: Float32Array): number {
  const values: number[] = [];
  for (let i = 0; i < rise.length; i++) {
    if ((rise[i] ?? 0) >= 0.99) values.push(at(loud, (times[i] ?? 0) * ENV_RATE));
  }
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor((values.length - 1) / 2)] ?? 0;
}

/**
 * Past a launch's lip a shape climbs no faster than its run-in for as long as the lift takes to
 * turn over, then eases back to itself.
 */
function holdPast(values: Float32Array, lip: number, tuning: RideTuning): void {
  const from = Math.min(values.length - 1, Math.ceil(lip / SURFACE_STEP));
  const until = (lip + tuning.slopeMax / (LIP_BEND * tuning.curveMax)) / SURFACE_STEP;
  const grow = 0.25 * tuning.curveMax * SURFACE_STEP * SURFACE_STEP;
  let step = Math.max(0, (values[from] ?? 0) - (values[from - 1] ?? 0));
  for (let i = from + 1; i < values.length; i++) {
    if (i > until) step = Math.min(0.999 * tuning.slopeMax * SURFACE_STEP, step + grow);
    const most = (values[i - 1] ?? 0) + step;
    if ((values[i] ?? 0) > most) values[i] = most;
    else if (i > until) break;
  }
}

/** Runs `values` straight from `s0` metres along to `s1`, the ends kept. */
function evenOut(values: Float32Array, s0: number, s1: number): void {
  const first = Math.max(0, Math.floor(s0 / SURFACE_STEP));
  const last = Math.min(values.length - 1, Math.ceil(s1 / SURFACE_STEP));
  const a = values[first] ?? 0;
  const b = values[last] ?? 0;
  for (let i = first + 1; i < last; i++) values[i] = a + ((b - a) * (i - first)) / (last - first);
}

/**
 * How much of a ribbon stands `across` metres from its middle, `half` being its half-width: all of
 * it on its top, falling over the skirt beyond its edge; or, with tapered edges (ADR 34), easing
 * to nothing over the outer `edgeTaper` of its half-width and none beyond its edge.
 */
function edgeShare(tuning: RideTuning, across: number, half: number): number {
  const outside = (across < 0 ? -across : across) - half;
  const taper = tuning.edgeTaper > 0.9 ? 0.9 : tuning.edgeTaper;
  if (taper > 0) {
    if (outside >= 0) return 0;
    const w = taper * half;
    return -outside >= w ? 1 : smoothstep(-outside / w);
  }
  if (outside >= tuning.skirt) return 0;
  return outside <= 0 ? 1 : 1 - smoothstep(outside / tuning.skirt);
}

/** How much of a shape stands at `q` across a ribbon (−1 at one edge, 1 at the other). */
function crossWeight(cross: Cross, q: number): number {
  return cross === CROSS.flat
    ? 1
    : cross === CROSS.dome
      ? 0.4 + 0.6 * (1 - q * q)
      : 0.25 + 0.75 * (1 - q * q) * (1 - q * q);
}

/** How much a ribbon's shape is swollen by its loudness now, `near` being how near the rider. */
function breathOf(ribbon: SurfaceRibbon, tuning: RideTuning, near: number, t: number): number {
  return near > 0 ? 1 + tuning.breathe * near * at(ribbon.breath, t * ENV_RATE) : 1;
}

/**
 * A shape as it breathes and lies across its ribbon, `weight` being `crossWeight` there: above the
 * base a quieter moment lowers it; below the base (a low, ADR 14) the same quieter moment takes it
 * deeper, and a low lies level across, the whole ribbon sinking.
 */
function shaped(shape: number, breath: number, weight: number): number {
  return shape >= 0 ? shape * breath * weight : shape * (2 - breath);
}

/**
 * How still the breathing is at each moment, `ENV_RATE` values a second, 0–1: 1 from a lift's rise
 * to its fall, or for a launch to the end of its planned air of `air` seconds, easing in and out
 * over `breatheEase` seconds either side.
 */
function stillnessOf(
  lifts: readonly Lift[],
  dist: Float32Array,
  tuning: RideTuning,
  air: number,
  count: number,
): Float32Array {
  const out = new Float32Array(count);
  const ease = tuning.breatheEase;
  for (const one of lifts) {
    if (one.kind === 'ledge') continue;
    const t0 = timeAtDistance(dist, one.s0);
    const fall = timeAtDistance(dist, one.s1);
    const t1 = one.kind === 'launch' ? Math.max(fall, one.t + air) : fall;
    const first = Math.max(0, Math.floor((t0 - ease) * ENV_RATE));
    const last = Math.min(count - 1, Math.ceil((t1 + ease) * ENV_RATE));
    for (let i = first; i <= last; i++) {
      const t = i / ENV_RATE;
      const w = smoothstep((t - (t0 - ease)) / ease) * (1 - smoothstep((t - t1) / ease));
      if (w > (out[i] ?? 0)) out[i] = w;
    }
  }
  return out;
}

/**
 * One ribbon's own height at `u` samples along and `x` metres across: 0 where it is not. `near` is
 * how much it breathes here (0–1) and `lean` the path's bank. A `held` breath (above 0) is used in
 * place of its breathing at `t`.
 */
function ribbonHeight(
  ribbon: SurfaceRibbon,
  tuning: RideTuning,
  u: number,
  x: number,
  near: number,
  lean: number,
  t: number,
  held = 0,
): number {
  const rise = at(ribbon.rise, u);
  if (rise <= 0) return 0;
  const half = at(ribbon.half, u);
  const across = x - at(ribbon.centre, u);
  const edge = edgeShare(tuning, across, half);
  if (edge <= 0) return 0;
  const inside = across < -half ? -half : across > half ? half : across;
  const weight = crossWeight(ribbon.cross, half > 0 ? inside / half : 0);
  // A turn lifts its outside edge and leaves its inside edge where it was.
  const banked = (lean < 0 ? -lean : lean) * half - lean * inside;
  return (
    rise *
    edge *
    (at(ribbon.base, u) +
      shaped(at(ribbon.shape, u), held > 0 ? held : breathOf(ribbon, tuning, near, t), weight) +
      banked)
  );
}

/**
 * A ribbon's height at its edge on `side` (−1 left, 1 right), as if it had fully risen: what a
 * shelf beside it is measured from.
 */
function edgeHeight(
  ribbon: SurfaceRibbon,
  tuning: RideTuning,
  u: number,
  side: number,
  near: number,
  lean: number,
  t: number,
): number {
  const half = at(ribbon.half, u);
  const banked = (lean < 0 ? -lean : lean) * half - lean * side * half;
  return (
    at(ribbon.base, u) +
    shaped(
      at(ribbon.shape, u),
      breathOf(ribbon, tuning, near, t),
      crossWeight(ribbon.cross, side),
    ) +
    banked
  );
}

/**
 * The next risen ribbon outward from `x` on `side` (−1 left, 1 right), after the one whose middle
 * is at `after` with index `afterIndex` (+∞ or −∞ and −1 to start): ordered by middle line, then
 * by index. −1 when there is none.
 */
function nextWall(
  ribbons: readonly SurfaceRibbon[],
  u: number,
  x: number,
  side: number,
  after: number,
  afterIndex: number,
): number {
  let best = -1;
  let bestCentre = 0;
  for (let r = 0; r < ribbons.length; r++) {
    const ribbon = ribbons[r];
    if (!ribbon || at(ribbon.rise, u) <= 0) continue;
    // Measured outward from x: a ribbon's middle on the left counts if it is at or left of x.
    const c = side * at(ribbon.centre, u);
    const from = side * x;
    if (side < 0 ? c < from : c <= from) continue;
    const past = side * after;
    if (c < past || (c === past && r <= afterIndex)) continue;
    if (best < 0 || c < bestCentre || (c === bestCentre && r < best)) {
      best = r;
      bestCentre = c;
    }
  }
  return best;
}

/**
 * How much of a shelf beside a wall ribbon stands at a place `inside` metres within that ribbon's
 * edge (negative outside it): all of it outside, none under a fully risen ribbon, and for one still
 * rising, a ramp down over `(1 − rise)` of its half-width from its edge. So the floor never steps
 * at the edge of a ribbon still rising out of it (ADR 19): the ribbon comes up through a bank that
 * shrinks as it rises, never sits under a cliff, and a fully risen ribbon hides the step as before.
 * With tapered edges (ADR 34) the ramp is at least the taper's `taper` share of the half-width, so
 * the shelf goes down under the taper as the ribbon comes up, and the two meet without a step.
 */
function shelfShare(inside: number, rise: number, half: number, taper: number): number {
  if (inside < 0) return 1;
  const w = (1 - rise > taper ? 1 - rise : taper) * half;
  if (inside >= w) return 0;
  return 1 - smoothstep(inside / w);
}

/**
 * The bowl's wall at `x` (ADR 19), as a height over the outer shelf: nothing inside the wall's
 * foot, then a circle of `wallRadius` up to the lip at `acrossLimit`, then the deck at the lip's
 * height. Worked out with a square root and the tuning's constants alone, never sine or cosine.
 */
export function bowlWall(tuning: RideTuning, x: number): number {
  const radius = tuning.wallRadius;
  const run = radius * tuning.wallLip;
  const past = (x < 0 ? -x : x) - (tuning.acrossLimit - run);
  if (past <= 0) return 0;
  const d = past < run ? past : run;
  return radius - Math.sqrt(radius * radius - d * d);
}

/**
 * How steep the bowl's wall is at `x` (ADR 19), as the sine of its angle, signed by the side: 0
 * inside the wall's foot, rising evenly with distance across to `wallLip` at the lip, negative on
 * the left. Beyond the lip it holds the lip's value. The camera leans and turns by it.
 */
export function wallSine(tuning: RideTuning, x: number): number {
  const run = tuning.wallRadius * tuning.wallLip;
  const past = (x < 0 ? -x : x) - (tuning.acrossLimit - run);
  if (past <= 0) return 0;
  const sine = (past < run ? past : run) / tuning.wallRadius;
  return x < 0 ? -sine : sine;
}

/**
 * The floor under the ribbons at a place (ADR 18): a shelf `shelfBelow` under the lower edge of
 * the two risen ribbons around it, never under the sea; outside the outermost, a shelf as far
 * under its edge out to the bowl's wall (ADR 19), which stands on top of whatever floor is there. Who
 * counts as the wall on each side is shared out by how far each has risen, nearest first, so the
 * floor changes smoothly as a ribbon rises or sinks.
 */
function floorHeight(
  surface: Surface,
  u: number,
  x: number,
  s0: number,
  near: number,
  lean: number,
  t: number,
): number {
  const { ribbons, tuning } = surface;
  const below = tuning.shelfBelow;
  const taper = tuning.edgeTaper > 0.9 ? 0.9 : tuning.edgeTaper;
  let y = 0;
  // The share of the left wall not yet given to a ribbon nearer than the next.
  let leftLeft = 1;
  let l = -1;
  let lc = Infinity;
  for (;;) {
    l = nextWall(ribbons, u, x, -1, lc, l);
    const left = l < 0 ? undefined : ribbons[l];
    const lw = left ? leftLeft * at(left.rise, u) : leftLeft;
    let le = 0;
    let lEdge = 0;
    let lHalf = 0;
    let lRise = 1;
    if (left) {
      lc = at(left.centre, u);
      lHalf = at(left.half, u);
      le = lc + lHalf;
      lRise = at(left.rise, u);
      lEdge = edgeHeight(left, tuning, u, 1, near, lean, t);
    }
    let rightLeft = 1;
    let r = -1;
    let rc = -Infinity;
    for (;;) {
      r = nextWall(ribbons, u, x, 1, rc, r);
      const right = r < 0 ? undefined : ribbons[r];
      const rw = right ? rightLeft * at(right.rise, u) : rightLeft;
      let h = 0;
      let share = 1;
      if (left) share = shelfShare(le - x, lRise, lHalf, taper);
      if (right) {
        rc = at(right.centre, u);
        const rHalf = at(right.half, u);
        const re = rc - rHalf;
        if (share > 0) share *= shelfShare(x - re, at(right.rise, u), rHalf, taper);
        if (share > 0) {
          const rEdge = edgeHeight(right, tuning, u, -1, near, lean, t);
          h = (left ? Math.min(lEdge, rEdge) : rEdge) - below;
        }
      } else if (left && share > 0) {
        h = lEdge - below;
      }
      if (h > 0) y += lw * rw * share * h;
      if (!right) break;
      rightLeft -= rw;
      if (rightLeft <= 0) break;
    }
    if (!left) break;
    leftLeft -= lw;
    if (leftLeft <= 0) break;
  }
  return y + bowlWall(tuning, x) + rampHeight(surface, u * SURFACE_STEP, x, s0);
}

/** Which ribbon the last `heightOf` call found on top; −1 for the sea. */
let top = -1;

/** The height at a place, with the rider `s0` metres along at song time `t`. Sets `top`. */
function heightOf(surface: Surface, s: number, x: number, s0: number, t: number): number {
  const { tuning } = surface;
  const u = s / SURFACE_STEP;
  const near = 1 - smoothstep(Math.abs(s - s0) / tuning.breatheReach);
  const lean = at(surface.bank, u);
  let y = floorHeight(surface, u, x, s0, near, lean, t);
  top = -1;
  for (let r = 0; r < surface.ribbons.length; r++) {
    const ribbon = surface.ribbons[r];
    if (!ribbon) continue;
    const height = ribbonHeight(ribbon, tuning, u, x, near, lean, t);
    if (height > y) {
      y = height;
      top = r;
    }
  }
  return y + at(surface.lift, u);
}

/**
 * One ribbon's own height at a place, whatever else is there, with the rider `s0` metres along at
 * song time `t`: for drawing each ribbon as itself. The world's lift (ADR 21) where the ribbon is
 * not.
 */
export function ribbonHeightAt(
  surface: Surface,
  ribbon: number,
  s: number,
  x: number,
  s0: number,
  t: number,
): number {
  const track = surface.ribbons[ribbon];
  if (!track) return liftAt(surface, s);
  const near = 1 - smoothstep(Math.abs(s - s0) / surface.tuning.breatheReach);
  const u = s / SURFACE_STEP;
  return (
    ribbonHeight(track, surface.tuning, u, x, near, at(surface.bank, u), t) + at(surface.lift, u)
  );
}

/**
 * One ribbon's height at a place with its breathing held at `breath` (−1 to 1, as a ribbon's own
 * breathing runs where the rider is), the same at every song time and place of the rider: what an
 * upper rail stands over (ADR 31). The world's lift where the ribbon is not.
 */
export function ribbonHeldAt(
  surface: Surface,
  ribbon: number,
  s: number,
  x: number,
  breath: number,
): number {
  const track = surface.ribbons[ribbon];
  if (!track) return liftAt(surface, s);
  const { tuning } = surface;
  const u = s / SURFACE_STEP;
  return (
    ribbonHeight(track, tuning, u, x, 0, at(surface.bank, u), 0, 1 + tuning.breathe * breath) +
    at(surface.lift, u)
  );
}

/** How a ribbon breathes where the rider is at song time `t`, −1 to 1. */
export function breathAt(surface: Surface, ribbon: number, t: number): number {
  const track = surface.ribbons[ribbon];
  return track ? at(track.breath, t * ENV_RATE) : 0;
}

/**
 * `ribbonHeightAt` for `count` places in one row across the path: reads each place's metres
 * across from `xs` and writes its height into `ys`, both from index `from`. The same arithmetic
 * as `ribbonHeight`, with what belongs to the row worked out once: for drawing a sheet. The world's
 * lift (ADR 21) is in every height, and is all of it where the ribbon is not.
 */
export function ribbonRowAt(
  surface: Surface,
  ribbon: number,
  s: number,
  s0: number,
  t: number,
  xs: Float32Array,
  ys: Float32Array,
  from: number,
  count: number,
): void {
  const track = surface.ribbons[ribbon];
  const { tuning } = surface;
  const u = s / SURFACE_STEP;
  const lifted = at(surface.lift, u);
  const rise = track ? at(track.rise, u) : 0;
  if (!track || rise <= 0) {
    ys.fill(lifted, from, from + count);
    return;
  }
  const near = 1 - smoothstep(Math.abs(s - s0) / tuning.breatheReach);
  const lean = at(surface.bank, u);
  const half = at(track.half, u);
  const centre = at(track.centre, u);
  const base = at(track.base, u);
  const shape = at(track.shape, u);
  const breath = breathOf(track, tuning, near, t);
  const tilt = (lean < 0 ? -lean : lean) * half;
  const { cross } = track;
  for (let j = from; j < from + count; j++) {
    const across = (xs[j] ?? 0) - centre;
    const edge = edgeShare(tuning, across, half);
    if (edge <= 0) {
      ys[j] = lifted;
      continue;
    }
    const inside = across < -half ? -half : across > half ? half : across;
    const weight = crossWeight(cross, half > 0 ? inside / half : 0);
    const banked = tilt - lean * inside;
    ys[j] = lifted + rise * edge * (base + shaped(shape, breath, weight) + banked);
  }
}

/** What `floorRowAt` works out once for a row: each risen ribbon's place and edges. */
let rowCentre = new Float64Array(8);
let rowLeftEdge = new Float64Array(8);
let rowRightEdge = new Float64Array(8);
let rowRise = new Float64Array(8);
let rowHalf = new Float64Array(8);
/** The wall's height at its edge facing right (a left wall) and facing left (a right wall). */
let rowFacingRight = new Float64Array(8);
let rowFacingLeft = new Float64Array(8);
/** The risen ribbons in `nextWall`'s order outward: leftward, then rightward. */
let rowLeftward = new Int32Array(8);
let rowRightward = new Int32Array(8);

/** Makes the row scratch hold `n` ribbons: grown once, never per frame. */
function rowRoom(n: number): void {
  if (rowCentre.length >= n) return;
  rowCentre = new Float64Array(n);
  rowLeftEdge = new Float64Array(n);
  rowRightEdge = new Float64Array(n);
  rowRise = new Float64Array(n);
  rowHalf = new Float64Array(n);
  rowFacingRight = new Float64Array(n);
  rowFacingLeft = new Float64Array(n);
  rowLeftward = new Int32Array(n);
  rowRightward = new Int32Array(n);
}

/**
 * The floor under the ribbons (ADR 18) for `count` places in one row across the path, as
 * `ribbonRowAt` does for a ribbon: the shelves and the bowl's wall (ADR 19), the world's lift alone
 * (ADR 21) where the sea is the floor. The
 * same arithmetic as `floorHeight`, with each ribbon's place, edges and order worked out once for
 * the row.
 */
export function floorRowAt(
  surface: Surface,
  s: number,
  s0: number,
  t: number,
  xs: Float32Array,
  ys: Float32Array,
  from: number,
  count: number,
): void {
  const { ribbons, tuning } = surface;
  const u = s / SURFACE_STEP;
  const near = 1 - smoothstep(Math.abs(s - s0) / tuning.breatheReach);
  const lean = at(surface.bank, u);
  const lifted = at(surface.lift, u);
  const taper = tuning.edgeTaper > 0.9 ? 0.9 : tuning.edgeTaper;
  const below = tuning.shelfBelow;
  rowRoom(ribbons.length);
  // The risen ribbons, sorted as nextWall walks them: rightward by middle line then index, and
  // leftward by middle line from the right then index.
  let n = 0;
  for (let r = 0; r < ribbons.length; r++) {
    const ribbon = ribbons[r];
    if (!ribbon) continue;
    const rise = at(ribbon.rise, u);
    if (rise <= 0) continue;
    const c = at(ribbon.centre, u);
    const half = at(ribbon.half, u);
    rowCentre[r] = c;
    rowLeftEdge[r] = c - half;
    rowRightEdge[r] = c + half;
    rowRise[r] = rise;
    rowHalf[r] = half;
    rowFacingRight[r] = edgeHeight(ribbon, tuning, u, 1, near, lean, t);
    rowFacingLeft[r] = edgeHeight(ribbon, tuning, u, -1, near, lean, t);
    let i = n;
    while (i > 0) {
      const o = rowRightward[i - 1] ?? 0;
      const oc = rowCentre[o] ?? 0;
      if (oc < c || (oc === c && o < r)) break;
      rowRightward[i] = o;
      i--;
    }
    rowRightward[i] = r;
    i = n;
    while (i > 0) {
      const o = rowLeftward[i - 1] ?? 0;
      const oc = rowCentre[o] ?? 0;
      if (oc > c || (oc === c && o < r)) break;
      rowLeftward[i] = o;
      i--;
    }
    rowLeftward[i] = r;
    n++;
  }
  for (let j = from; j < from + count; j++) {
    const x = xs[j] ?? 0;
    // The first wall each way: leftward, the nearest whose middle is at or left of x; rightward,
    // the nearest whose middle is right of it.
    let li = 0;
    while (li < n && (rowCentre[rowLeftward[li] ?? 0] ?? 0) > x) li++;
    let ri0 = 0;
    while (ri0 < n && (rowCentre[rowRightward[ri0] ?? 0] ?? 0) <= x) ri0++;
    let y = 0;
    let leftLeft = 1;
    for (;;) {
      const l = li < n ? (rowLeftward[li] ?? 0) : -1;
      const lw = l >= 0 ? leftLeft * (rowRise[l] ?? 0) : leftLeft;
      const le = l >= 0 ? (rowRightEdge[l] ?? 0) : 0;
      const lEdge = l >= 0 ? (rowFacingRight[l] ?? 0) : 0;
      let rightLeft = 1;
      let ri = ri0;
      for (;;) {
        const r = ri < n ? (rowRightward[ri] ?? 0) : -1;
        const rw = r >= 0 ? rightLeft * (rowRise[r] ?? 0) : rightLeft;
        let h = 0;
        let share = 1;
        if (l >= 0) share = shelfShare(le - x, rowRise[l] ?? 0, rowHalf[l] ?? 0, taper);
        if (r >= 0) {
          const re = rowLeftEdge[r] ?? 0;
          if (share > 0) share *= shelfShare(x - re, rowRise[r] ?? 0, rowHalf[r] ?? 0, taper);
          if (share > 0) {
            h = (l >= 0 ? Math.min(lEdge, rowFacingLeft[r] ?? 0) : (rowFacingLeft[r] ?? 0)) - below;
          }
        } else if (l >= 0 && share > 0) {
          h = lEdge - below;
        }
        if (h > 0) y += lw * rw * share * h;
        if (r < 0) break;
        rightLeft -= rw;
        if (rightLeft <= 0) break;
        ri++;
      }
      if (l < 0) break;
      leftLeft -= lw;
      if (leftLeft <= 0) break;
      li++;
    }
    ys[j] = lifted + y + bowlWall(tuning, x) + rampHeight(surface, s, x, s0);
  }
}

/**
 * The floor's height at a place and song time (ADR 18, ADR 19): a shelf, the bowl's wall or deck,
 * or the sea, all on the world's lift (ADR 21).
 */
export function floorAt(surface: Surface, s: number, x: number, t: number): number {
  const s0 = distanceAt(surface.dist, t);
  const u = s / SURFACE_STEP;
  const near = 1 - smoothstep(Math.abs(s - s0) / surface.tuning.breatheReach);
  return floorHeight(surface, u, x, s0, near, at(surface.bank, u), t) + at(surface.lift, u);
}

/**
 * How high the launches and section kickers lift the whole world at `s` metres along (ADR 21): the
 * sea's height there. 0 away from them.
 */
export function liftAt(surface: Surface, s: number): number {
  return at(surface.lift, s / SURFACE_STEP);
}

/** A ribbon's middle line and half-width at `s` metres along, written into `out` as [0] and [1]. */
export function ribbonSpanAt(surface: Surface, ribbon: number, s: number, out: Float32Array): void {
  const track = surface.ribbons[ribbon];
  out[0] = track ? at(track.centre, s / SURFACE_STEP) : 0;
  out[1] = track ? at(track.half, s / SURFACE_STEP) : 0;
}

/** A ribbon's loudness at song time `t` as a running mean, 0–1: what slow things move to. */
export function loudnessAt(surface: Surface, ribbon: number, t: number): number {
  const track = surface.ribbons[ribbon];
  return track ? at(track.calm, t * ENV_RATE) : 0;
}

/** The path's bank at `s` metres along: the rise of a turn's outside edge for each metre across. */
export function bankAt(surface: Surface, s: number): number {
  return at(surface.bank, s / SURFACE_STEP);
}

/** The height of the surface at a place and song time, in metres above the sea. */
export function heightAt(surface: Surface, s: number, x: number, t: number): number {
  return heightOf(surface, s, x, distanceAt(surface.dist, t), t);
}

/** How far a ribbon has risen from the sea at `s` metres along: 0 where it does not exist. */
export function riseAt(surface: Surface, ribbon: number, s: number): number {
  const track = surface.ribbons[ribbon];
  return track ? at(track.rise, s / SURFACE_STEP) : 0;
}

/**
 * How grindable a ribbon's edge is (ADR 17, ADR 25), `s` metres along on `side` (−1 left, 1 right)
 * at song time `t`, 0–1: 1 where a rider coming down could be caught on it, as the ride's catch
 * asks (the ribbon is the top at its edge, and its side falls at least `slideDrop` to what is
 * beyond), fading to 0 as the fall shrinks to `RAIL_FADE` of that. 0 where the ribbon is not risen.
 * For drawing: the ride decides catches itself.
 */
export function railAt(
  surface: Surface,
  ribbon: number,
  s: number,
  side: number,
  t: number,
  s0: number = distanceAt(surface.dist, t),
): number {
  const track = surface.ribbons[ribbon];
  if (!track || at(track.rise, s / SURFACE_STEP) <= 0) return 0;
  const { tuning } = surface;
  const edgeX = at(track.centre, s / SURFACE_STEP) + side * at(track.half, s / SURFACE_STEP);
  const h = heightOf(surface, s, edgeX, s0, t);
  if (top !== ribbon) return 0;
  const drop = h - heightOf(surface, s, edgeX + side * (tuning.skirt + 0.2), s0, t);
  const least = tuning.slideDrop * RAIL_FADE;
  if (drop <= least) return 0;
  return drop >= tuning.slideDrop ? 1 : (drop - least) / (tuning.slideDrop - least);
}

/**
 * Rail lines kept per whole-metre row, for drawing. A rail's value depends on song time only
 * through the ribbons' breathing, which reaches `breatheReach` metres each side of the rider: a
 * row outside it keeps its value until the surface is made again, and only the rows inside it are
 * worked out each frame. Allocates nothing once made.
 */
export class RailCache {
  private readonly keys: Float64Array;
  private readonly values: Float32Array;
  private surface: Surface | null = null;
  private tuning: unknown = null;

  /** `rows` is the number of whole-metre rows drawn at once: the cache holds that many a ribbon. */
  private readonly rows: number;

  constructor(rows: number, ribbons: number) {
    this.rows = rows;
    this.keys = new Float64Array(rows * ribbons).fill(Number.NaN);
    this.values = new Float32Array(rows * ribbons * 2);
  }

  /** Writes the left and right rail of a ribbon's row at whole metre `s` into `out[0]` and `out[1]`. */
  at(
    surface: Surface,
    ribbon: number,
    s: number,
    s0: number,
    t: number,
    out: Float32Array | number[],
  ): void {
    if (surface !== this.surface || surface.tuning !== this.tuning) {
      this.keys.fill(Number.NaN);
      this.surface = surface;
      this.tuning = surface.tuning;
    }
    const slot = ribbon * this.rows + (((s % this.rows) + this.rows) % this.rows);
    const fixed = Math.abs(s - s0) >= surface.tuning.breatheReach;
    if (fixed && this.keys[slot] === s) {
      out[0] = this.values[slot * 2] ?? 0;
      out[1] = this.values[slot * 2 + 1] ?? 0;
      return;
    }
    const left = railAt(surface, ribbon, s, -1, t, s0);
    const right = railAt(surface, ribbon, s, 1, t, s0);
    out[0] = left;
    out[1] = right;
    if (fixed) {
      this.keys[slot] = s;
      this.values[slot * 2] = left;
      this.values[slot * 2 + 1] = right;
    } else this.keys[slot] = Number.NaN;
  }
}

/** The share of `slideDrop` at which an edge's rail line has faded out. */
export const RAIL_FADE = 0.6;

/** Half the distance the slopes are measured over. */
const REACH_S = SURFACE_STEP;
const REACH_X = 0.05;

/** Writes the height, the slopes and the ribbon at a place and song time into `out`. */
export function sampleSurface(
  surface: Surface,
  s: number,
  x: number,
  t: number,
  out: SurfacePoint,
): SurfacePoint {
  const s0 = distanceAt(surface.dist, t);
  out.slopeS =
    (heightOf(surface, s + REACH_S, x, s0, t) - heightOf(surface, s - REACH_S, x, s0, t)) /
    (2 * REACH_S);
  out.slopeX =
    (heightOf(surface, s, x + REACH_X, s0, t) - heightOf(surface, s, x - REACH_X, s0, t)) /
    (2 * REACH_X);
  out.y = heightOf(surface, s, x, s0, t);
  out.ribbon = top;
  return out;
}
