/**
 * The shape of a course, before anything is put on it (ADR 6, steps 1 to 4): how intense the
 * music is from moment to moment, each section's tier, the four-bar phrases, how fast the wave
 * runs and so how far it has gone at each moment, and the path it takes through the world.
 *
 * Everything here is a pure function of the analysis, the difficulty and the seed, and uses only
 * arithmetic that gives the same answer in every JavaScript engine (no `Math.sin` and the like),
 * so a course compiles identically in the build and on a device.
 */
import { speedAt, timeAtDistance } from '../clock.ts';
import { ENV_RATE } from '../layers.ts';
import { createRng } from '../rng.ts';
import { TUNING, type Tuning } from '../tuning.ts';
import {
  DIST_RATE,
  SPINE_STEP,
  type Analysis,
  type CourseSection,
  type Intensity,
  type Tier,
} from '../types.ts';

/** The numbers that decide a course's shape. Lengths are metres, times seconds, angles radians. */
export const SHAPE = {
  /** Intensity is the mix's loudness averaged over this long. */
  smoothSec: 2,
  /** A section whose mean intensity reaches these is tier 1, 2, 3. */
  tierAt: [0.35, 0.6, 0.85],
  /** A drop: a peak section that starts this much more intense than what led into it. */
  dropJump: 0.1,
  dropWindowSec: 3,
  /** Bars in a phrase. */
  phraseBars: 4,
  /** How fast the wave's speed may change, in m/s². */
  speedSlew: 1.5,
  /** The fastest the wave turns, in radians a second, and the distance over which a turn eases in. */
  turnRate: 0.22,
  turnEase: 24,
  /** The most the wave turns through one phrase. */
  phraseTurn: 0.6,
  /** Past this heading, left or right of where the wave set out, the next phrase turns back. */
  headingLimit: 0.9,
  /** How likely a phrase is to turn the other way from the one before. */
  turnFlip: 0.6,
  /** The steepest climb or fall, reached when intensity changes by `slopeFull` a second. */
  climb: 0.1,
  slopeFull: 0.08,
  slopeWindowSec: 4,
  /** After a drop the wave falls away at this angle for this long. */
  plunge: 0.14,
  plungeSec: 2.5,
  /** The distance over which a change of slope eases in. */
  pitchEase: 36,
} as const;

/** Seconds within which a downbeat counts as on a section boundary: section times are kept to the millisecond. */
const EDGE = 2e-3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places: number) => Number(v.toFixed(places));

/**
 * How intense the music is, 0–1, `ENV_RATE` values a second: the mix's loudness smoothed, against
 * the song's own loud level (the level only a twentieth of the song exceeds).
 */
export function intensityOf(analysis: Pick<Analysis, 'energy'>): Float32Array {
  const { energy } = analysis;
  const n = energy.length;
  const sums = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sums[i + 1] = (sums[i] ?? 0) + (energy[i] ?? 0);
  const half = Math.round((SHAPE.smoothSec * ENV_RATE) / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    out[i] = ((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a);
  }
  const loud = n > 0 ? (out.toSorted()[Math.min(n - 1, Math.floor(n * 0.95))] ?? 0) : 0;
  for (let i = 0; i < n; i++) out[i] = loud > 0 ? Math.min(1, (out[i] ?? 0) / loud) : 0;
  return out;
}

/** Intensity at a song time; the ends carry on past the song. */
export function intensityAt(intensity: Float32Array, t: number): number {
  const i = clamp(Math.floor(t * ENV_RATE), 0, intensity.length - 1);
  return intensity[i] ?? 0;
}

/** Mean intensity over a span of song time. */
function meanOver(intensity: Float32Array, t0: number, t1: number): number {
  const a = clamp(Math.floor(t0 * ENV_RATE), 0, intensity.length);
  const b = clamp(Math.ceil(t1 * ENV_RATE), a, intensity.length);
  if (b === a) return intensityAt(intensity, t0);
  let sum = 0;
  for (let i = a; i < b; i++) sum += intensity[i] ?? 0;
  return sum / (b - a);
}

/** The tier of a mean intensity: 0 calm, 1 groove, 2 build, 3 peak. */
export function tierOf(mean: number): Tier {
  return SHAPE.tierAt.filter((at) => mean >= at).length as Tier;
}

/**
 * The course's sections with their tiers. A song with no sections found is one section. Times are
 * rounded to the millisecond.
 */
export function sectionsOf(
  analysis: Pick<Analysis, 'sections' | 'durationSec'>,
  intensity: Float32Array,
): CourseSection[] {
  const found =
    analysis.sections.length > 0
      ? analysis.sections
      : [{ t0: 0, t1: analysis.durationSec, label: 'song' }];
  return found.map(({ t0, t1, label }) => ({
    t0: round(t0, 3),
    t1: round(t1, 3),
    label,
    tier: tierOf(meanOver(intensity, t0, t1)),
  }));
}

/** The song times of the drops: the starts of peak sections where the intensity leaps. */
export function dropsOf(sections: readonly CourseSection[], intensity: Float32Array): number[] {
  return dropLeapsOf(sections, intensity).map(({ t }) => t);
}

/** The drops with how far the intensity leaps at each, in song order. */
export function dropLeapsOf(
  sections: readonly CourseSection[],
  intensity: Float32Array,
): { t: number; leap: number }[] {
  const w = SHAPE.dropWindowSec;
  return sections
    .slice(1)
    .map(({ t0, tier }) => ({
      t: t0,
      tier,
      leap: meanOver(intensity, t0, t0 + w) - meanOver(intensity, t0 - w, t0),
    }))
    .filter(({ tier, leap }) => tier === 3 && leap >= SHAPE.dropJump)
    .map(({ t, leap }) => ({ t, leap }));
}

/** A run of up to four bars inside one section. */
export interface Phrase {
  /** The first bar, as an index into the analysis's `downbeats`, and how many bars. */
  readonly bar: number;
  readonly bars: number;
  /** The section it lies in, as an index into the course's sections. */
  readonly section: number;
  /** Which phrase of its section it is, from 0. */
  readonly index: number;
  /** The song time of its first downbeat. */
  readonly t0: number;
}

/**
 * The song's bars grouped into phrases of four, starting afresh at each section. A bar belongs to
 * the section its downbeat falls in; one outside every section, to the last that began before it.
 */
export function phrasesOf(
  analysis: Pick<Analysis, 'beats' | 'downbeats'>,
  sections: readonly CourseSection[],
): Phrase[] {
  const phrases: Phrase[] = [];
  let open: { bar: number; bars: number; section: number; index: number; t0: number } | null = null;
  analysis.downbeats.forEach((beat, bar) => {
    const t = analysis.beats[beat] ?? 0;
    let section = sections.findIndex((s) => t >= s.t0 - EDGE && t < s.t1 - EDGE);
    if (section < 0)
      section = Math.max(
        0,
        sections.findLastIndex((s) => s.t0 <= t + EDGE),
      );
    if (open && open.section === section && open.bars < SHAPE.phraseBars) {
      open.bars++;
      return;
    }
    const index = open && open.section === section ? open.index + 1 : 0;
    open = { bar, bars: 1, section, index, t0: t };
    phrases.push(open);
  });
  return phrases;
}

/**
 * Distance along the wave at each `1 / DIST_RATE` s of song time (the course's `dist`). The speed
 * is `v0 · (0.85 + speedSwing · intensity)`, with `v0` the difficulty's base speed, and changes no
 * faster than `speedSlew`.
 */
export function distanceOf(
  durationSec: number,
  intensity: Float32Array,
  difficulty: Intensity,
  tuning: Tuning = TUNING,
): number[] {
  const base = tuning.baseSpeed[difficulty] ?? 17;
  const wanted = (t: number) => base * (0.85 + tuning.speedSwing * intensityAt(intensity, t));
  const count = Math.ceil(durationSec * DIST_RATE) + 1;
  const dist = [0];
  let speed = wanted(0);
  const most = SHAPE.speedSlew / DIST_RATE;
  for (let i = 1; i < count; i++) {
    speed += clamp(wanted(i / DIST_RATE) - speed, -most, most);
    dist.push(round((dist[i - 1] ?? 0) + speed / DIST_RATE, 2));
  }
  return dist;
}

/**
 * The path of the wave (the course's `spine`): the change in heading and in slope over each
 * `SPINE_STEP` metres. It turns one way through each phrase, choosing afresh at phrase starts,
 * never faster than `turnRate` and never more than `phraseTurn` in one phrase; it climbs while the music builds,
 * falls as it fades, and plunges after a drop.
 */
export function spineOf(
  durationSec: number,
  dist: readonly number[],
  intensity: Float32Array,
  phrases: readonly Phrase[],
  drops: readonly number[],
  seed: number,
): number[] {
  const rng = createRng(seed).fork('spine');
  const length = dist.at(-1) ?? 0;
  const steps = Math.ceil(length / SPINE_STEP) + 8;
  const spine: number[] = [];
  const half = SHAPE.slopeWindowSec / 2;

  let phrase = -1;
  let turn = 0; // the phrase's turn, in radians a second
  let side = rng.next() < 0.5 ? -1 : 1;
  let heading = 0;
  let yawStep = 0;
  let slope = 0;

  for (let i = 0; i < steps; i++) {
    const s = i * SPINE_STEP;
    const inSong = s < length;
    const t = inSong ? timeAtDistance(dist, s) : durationSec;

    while (phrase + 1 < phrases.length && (phrases[phrase + 1]?.t0 ?? Infinity) <= t) {
      phrase++;
      if (heading > SHAPE.headingLimit) side = -1;
      else if (heading < -SHAPE.headingLimit) side = 1;
      else if (rng.next() < SHAPE.turnFlip) side = -side;
      // A long phrase turns more slowly, so that it does not come round on itself.
      const lasts = (phrases[phrase + 1]?.t0 ?? durationSec) - (phrases[phrase]?.t0 ?? 0);
      const rate = Math.min(SHAPE.turnRate, SHAPE.phraseTurn / Math.max(1, lasts));
      turn = side * (0.3 + 0.7 * rng.next()) * rate;
    }
    const speed = Math.max(1, speedAt(dist, Math.min(t, durationSec - 1 / DIST_RATE)));
    const yawWanted = inSong ? (turn / speed) * SPINE_STEP : 0;
    yawStep += (yawWanted - yawStep) * (SPINE_STEP / SHAPE.turnEase);
    const yaw = round(yawStep, 4);
    heading += yaw;

    const change =
      (intensityAt(intensity, t + half) - intensityAt(intensity, t - half)) / SHAPE.slopeWindowSec;
    const plunging = drops.some((at) => t >= at && t < at + SHAPE.plungeSec);
    const slopeWanted = !inSong
      ? 0
      : plunging
        ? -SHAPE.plunge
        : clamp(change / SHAPE.slopeFull, -1, 1) * SHAPE.climb;
    const before = slope;
    slope += (slopeWanted - slope) * (SPINE_STEP / SHAPE.pitchEase);
    // The stored turns are rounded, so keep the slope as what they add up to.
    const pitch = round(slope - before, 4);
    slope = before + pitch;

    spine.push(yaw, pitch);
  }
  return spine;
}
