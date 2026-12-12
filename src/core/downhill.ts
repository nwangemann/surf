/**
 * The downhill ride (ADR 29, ADR 30): a built level ride turned into a wild downhill one, on load. The path is
 * pitched down all the way (steeper where the song is louder, with long rollers), swings in banked
 * S-curves, and its lifts are replaced by a launch each phrase with kickers and jumps between.
 * Pure and deterministic: the same ride always gives the same downhill ride.
 */
import { distanceAt, speedAt, timeAtDistance } from './clock.ts';
import { launchGravity, loudestStanding } from './compile/lifts.ts';
import { base64ToBytes } from './course.ts';
import { withRideTuning, type RideTuning } from './rideTuning.ts';
import { SPINE_STEP, type Lift, type RideCourse, type UpperStretch } from './types.ts';

/** The downhill ride's numbers (ADR 29, 30): taller, steeper, more bank, a camera that sees it. */
const DOWNHILL_OVERRIDES: Partial<RideTuning> = {
  slopeMax: 0.7,
  curveMax: 0.8,
  heightScale: [1.8, 2, 2.3],
  peakSwell: 1.7,
  bankGain: 28,
  bankMax: 0.34,
  launchHeight: 5,
  launchAir: [2.6, 3, 3.4],
  kickerHeight: 2,
  jumpHeight: 2.6,
  floorRampAfter: 0.4,
  floorRampHeight: 2.4,
  floorRampSpacing: 14,
  cameraBack: 13,
  cameraUp: 7.5,
  cameraRoll: 0.75,
  cameraFov: 76,
  cameraLevel: 0.4,
  launchCameraBack: 4,
  launchCameraUp: 2.5,
  launchCameraWiden: 0.12,
  launchCameraFollow: 0.95,
};

/** The downhill ride's numbers (ADR 29, 30): taller, steeper, more bank, a camera that sees it. */
export const DOWNHILL_TUNING: RideTuning = withRideTuning(DOWNHILL_OVERRIDES);

/**
 * What there is to ride (ADR 32, 38): `enhanced`, the default, the downhill ride of ADR 29–31 with
 * a ledge under each upper rail and bigger air; `calm`, the downhill ride alone.
 */
export type Terrain = 'enhanced' | 'calm';

/** The Enhanced ride's numbers (ADR 32): taller jumps and launches, taller ledges. */
export const ENHANCED_TUNING: RideTuning = withRideTuning({
  ...DOWNHILL_OVERRIDES,
  launchHeight: 5.5,
  jumpHeight: 3.2,
  ledgeHeight: 1.5,
});

/** The ride's numbers for `terrain`. */
export function terrainTuning(terrain: Terrain): RideTuning {
  return terrain === 'enhanced' ? ENHANCED_TUNING : DOWNHILL_TUNING;
}

/** The shape of the descent and the turns. */
export const DOWNHILL = {
  /** The path's pitch below level, in radians, at section tier 0 and the extra at each tier up. */
  pitch: 0.17,
  pitchPerTier: 0.06,
  /** Long rollers on top: their depth in radians and their length in bars. */
  roller: 0.07,
  rollerBars: 8,
  /** Pitch eases between tiers over this many metres. */
  pitchEase: 40,
  /** The S-curves: the widest swing of heading either way in radians, a full swing in bars. */
  swing: 0.4,
  swingBars: 8,
  /** Bars kept bare at the start and at the end. */
  startBars: 2,
  endBars: 2,
  /** Bars in a phrase: a launch opens each. */
  phraseBars: 4,
  /** A launch's height and air grow by this share at each tier above 1. */
  launchPerTier: 0.25,
  /** Kickers and jumps stand this share of a bar clear of the last landing. */
  landingClear: 0.5,
  /**
   * Upper rails (ADR 31) follow every launch in a section of this tier or more, and every
   * `upperEvery`th launch below it. A rail climbs the next launch's run-up with it and ends
   * `upperClear` of a bar before that launch's lip, and a stretch shorter than `upperShortest` bars
   * gets none.
   */
  upperTier: 1,
  upperEvery: 2,
  upperClear: 0.25,
  upperShortest: 1,
  /**
   * Enhanced ledges (ADR 32): the least metres a ledge under an upper rail holds level, between
   * its rise and its fall.
   */
  ledgeHoldLeast: 8,
  /**
   * Enhanced rail heights (ADR 33), as multiples of `upperGap`: by the launch's section tier (the
   * last row for every tier above), the pair that rails alternate between in ride order.
   */
  upperHeights: [
    [1, 2],
    [2, 3],
    [3, 5],
  ],
} as const;

const round = (v: number, places: number) => Number(v.toFixed(places));

/** The section tier at song time `t`, 0 outside every section. */
function tierAt(course: RideCourse, t: number): number {
  for (const section of course.sections) if (t >= section.t0 && t < section.t1) return section.tier;
  return 0;
}

/**
 * The height in metres of the `order`th upper rail (ADR 33, Enhanced), from `s0` to `s1` metres
 * along in a section of `tier`: the tier's pair alternating by order, or, where the rise and sink
 * would take more than `upperEaseShare` of the rail, the tallest of the heights that fits.
 */
export function upperGapOf(
  tuning: RideTuning,
  tier: number,
  order: number,
  s0: number,
  s1: number,
): number {
  const rows = DOWNHILL.upperHeights;
  const pair = rows[Math.min(Math.max(0, tier), rows.length - 1)] ?? [1, 1];
  const want = pair[order % 2] ?? 1;
  const room = (tuning.upperEaseShare * (s1 - s0)) / (2 * tuning.upperEase);
  let times = 1;
  for (const row of rows) for (const k of row) if (k <= want && k <= room && k > times) times = k;
  return round(tuning.upperGap * times, 3);
}

/** The bar lines in seconds and the mean bar length. */
function barsOf(course: RideCourse): { times: number[]; barSec: number } {
  const times = course.bars.map((beat) => course.beats[beat] ?? 0);
  const first = times[0] ?? 0;
  const last = times.at(-1) ?? first;
  const barSec = times.length > 1 && last > first ? (last - first) / (times.length - 1) : 2;
  return { times, barSec };
}

/** The path pitched down and swinging (ADR 29): new [yaw, pitch, …] turns for `course.spine`. */
export function downhillSpine(course: RideCourse, barSec: number): number[] {
  const steps = Math.floor(course.spine.length / 2);
  const out: number[] = Array.from({ length: steps * 2 }, () => 0);
  const ease = Math.max(1, Math.round(DOWNHILL.pitchEase / SPINE_STEP));
  // The wanted pitch at each step: the tier's, eased by a running mean, then the rollers.
  const raw = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    const t = timeAtDistance(course.dist, i * SPINE_STEP);
    raw[i] = DOWNHILL.pitch + DOWNHILL.pitchPerTier * tierAt(course, t);
  }
  let previousPitch = 0;
  let previousSwing = 0;
  for (let i = 0; i < steps; i++) {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - ease); k <= Math.min(steps - 1, i + ease); k++) {
      sum += raw[k] ?? 0;
      n++;
    }
    const s = i * SPINE_STEP;
    const t = timeAtDistance(course.dist, s);
    const rollerPhase = (2 * Math.PI * t) / (DOWNHILL.rollerBars * barSec);
    const pitch = -(sum / n) + DOWNHILL.roller * Math.sin(rollerPhase);
    const swingPhase = (2 * Math.PI * t) / (DOWNHILL.swingBars * barSec);
    // The swing grows in over the first bars, so the ride starts straight.
    const grow = Math.min(1, t / (DOWNHILL.startBars * barSec + 1e-9));
    const swing = DOWNHILL.swing * grow * Math.sin(swingPhase);
    out[2 * i] = round((course.spine[2 * i] ?? 0) + swing - previousSwing, 5);
    out[2 * i + 1] = round(pitch - previousPitch, 5);
    previousPitch = pitch;
    previousSwing = swing;
  }
  return out;
}

/** The lifts of a downhill ride (ADR 29) and the stretches its upper rails take (ADR 31). */
export interface DownhillLifts {
  readonly lifts: Lift[];
  readonly uppers: UpperStretch[];
}

/**
 * The lifts of a downhill ride (ADR 29): a launch each phrase, kickers and jumps between. After a
 * launch that gets an upper rail (ADR 31) the phrase keeps no kicker or jump: the rail runs from
 * where the launch's landing side ends, up the next launch's run-up, to `upperClear` of a bar
 * before its lip.
 */
export function downhillPlan(
  course: RideCourse,
  tuning: RideTuning = DOWNHILL_TUNING,
  terrain: Terrain = 'calm',
): DownhillLifts {
  const { times, barSec } = barsOf(course);
  const { dist, durationSec, intensity } = course;
  const at = (t: number) => round(distanceAt(dist, Math.min(durationSec, Math.max(0, t))), 2);
  const baseAir = tuning.launchAir[intensity] ?? tuning.launchAir[1] ?? 3;
  const lifts: Lift[] = [];
  const uppers: UpperStretch[] = [];
  // Song time before which nothing may stand: the last landing, plus some clear ground.
  let free = 0;
  // Launches so far in sections below `upperTier`, for every `upperEvery`th one.
  let quiet = 0;
  const envs =
    terrain === 'enhanced'
      ? course.layers.map((layer) => (layer.env ? base64ToBytes(layer.env) : new Uint8Array(0)))
      : [];
  const ledgeUnder = (landing: number, tEnd: number): Lift | undefined => {
    const tStart = times.find((bar) => bar >= landing - 0.01);
    if (tStart === undefined || tStart >= tEnd) return undefined;
    const s0 = at(tStart);
    const s1 = at(tEnd);
    const lip = round(s0 + tuning.ledgeRun, 2);
    if (s1 - tuning.ledgeRun - lip < DOWNHILL.ledgeHoldLeast) return undefined;
    const loudest = loudestStanding(course.ribbons, envs, s0, s1, tStart, tEnd);
    if (loudest < 0) return undefined;
    const ribbon = loudestStanding(course.ribbons, envs, s0, s1, tStart, tEnd, loudest);
    if (ribbon < 0) return undefined;
    return { kind: 'ledge', t: tStart, s0, lip, s1, height: tuning.ledgeHeight, ribbon };
  };
  for (let b = DOWNHILL.startBars; b < times.length; b++) {
    const t = times[b] ?? 0;
    if (t + DOWNHILL.endBars * barSec > durationSec || t < free) continue;
    const tier = tierAt(course, t);
    const grow = 1 + DOWNHILL.launchPerTier * Math.max(0, tier - 1);
    const phraseStart = (b - DOWNHILL.startBars) % DOWNHILL.phraseBars === 0;
    if (phraseStart) {
      const air = round(Math.min(baseAir * grow, 2.2 * barSec + baseAir * 0.5), 3);
      const height = round(tuning.launchHeight * grow, 2);
      const vy = speedAt(dist, t) * tuning.slopeMax;
      const launch: Lift = {
        kind: 'launch',
        t,
        s0: at(t - barSec),
        lip: at(t),
        s1: at(t + air / 2),
        height,
        gravity: round(launchGravity(vy, air, height), 3),
      };
      lifts.push(launch);
      free = t + air + DOWNHILL.landingClear * barSec;
      const railed = tier >= DOWNHILL.upperTier || quiet++ % DOWNHILL.upperEvery === 0;
      // The next launch opens the next phrase; past the song's last one, no rail.
      const nextLaunch = times[b + DOWNHILL.phraseBars];
      if (!railed || nextLaunch === undefined) continue;
      if (nextLaunch + DOWNHILL.endBars * barSec > durationSec) continue;
      const t0 = t + air / 2;
      const t1 = nextLaunch - DOWNHILL.upperClear * barSec;
      if (t1 - t0 < DOWNHILL.upperShortest * barSec) continue;
      // Enhanced (ADR 32): a ledge under the rail, from the first bar line on or after the
      // landing to the next launch's run-in, on the loudest standing ribbon but one.
      const ledge =
        terrain === 'enhanced' ? ledgeUnder(t + air / 2, nextLaunch - barSec) : undefined;
      if (ledge) lifts.push(ledge);
      const s1 = at(t1);
      uppers.push({
        t0: round(t0, 3),
        t1: round(t1, 3),
        s0: launch.s1,
        s1,
        ...(ledge?.ribbon === undefined ? {} : { skip: ledge.ribbon }),
        ...(terrain === 'enhanced'
          ? { gap: upperGapOf(tuning, tier, uppers.length, launch.s1, s1) }
          : {}),
      });
      // No kicker or jump under the rail: the next lift is the next launch.
      free = nextLaunch;
      continue;
    }
    // Between launches, kickers on odd bars and jumps on even ones.
    const kicker = b % 2 === 1;
    const height = round((kicker ? tuning.kickerHeight : tuning.jumpHeight) * grow, 2);
    lifts.push({
      kind: kicker ? 'kicker' : 'jump',
      t,
      s0: at(t - (kicker ? barSec / 2 : barSec)),
      lip: at(t),
      s1: at(t + barSec / 2),
      height,
    });
    free = t + DOWNHILL.landingClear * barSec;
  }
  return { lifts, uppers };
}

/** The lifts of a downhill ride (ADR 29), with the phrases that have upper rails left room. */
export function downhillLifts(course: RideCourse, tuning: RideTuning = DOWNHILL_TUNING): Lift[] {
  return downhillPlan(course, tuning).lifts;
}

/**
 * A built level ride as the downhill ride (ADR 29, 30), Calm or Enhanced (ADR 32, 38). The tuning
 * is the terrain's unless another is given. Calm unless given: the base ride Enhanced adds to.
 */
export function toDownhill(
  course: RideCourse,
  tuning?: RideTuning,
  terrain: Terrain = 'calm',
): RideCourse {
  const { barSec } = barsOf(course);
  const { lifts, uppers } = downhillPlan(course, tuning ?? terrainTuning(terrain), terrain);
  return {
    ...course,
    title: course.title,
    spine: downhillSpine(course, barSec),
    lifts,
    uppers,
  };
}
