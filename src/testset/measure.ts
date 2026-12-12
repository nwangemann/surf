/**
 * Measures that stand in for ears (ADR 23): nothing in this repository can listen, so a
 * styled song's mix is checked by numbers, and every song gets a fingerprint of how it sounds and
 * rides, so that two songs of the pack too much alike show up as two fingerprints too close.
 */
import { Fft, hann } from '../analysis/dsp.ts';
import { createBot } from '../core/bot.ts';
import { createRide, createRideLog, createRideState, RIDE_MODE } from '../core/ride.ts';
import { reviewStrip } from '../core/reviewStrip.ts';
import { buildSurface } from '../core/surface.ts';
import type { RideCourse } from '../core/types.ts';
import { loudnessOf, PEAK_CEILING, TARGET_LOUDNESS } from './loudness.ts';
import { STEM_ROLES, type RenderedSong } from './song.ts';
import type { RideBrief } from './styled.ts';

/** How far a styled song's loudness may sit from the target, in dB. */
const LOUDNESS_SLACK = 1.5;
const EDGE_DB = -40;
const LEAD_IN_SECONDS = 0.4;
const TAIL_SECONDS = 0.1;
const SHARE_LEAST = 0.03;
const SHARE_MOST = 0.7;
const FRAME = 2048;
const HOP = 4096;
/** How often the ride is sampled for the ribbons standing, a second. */
const STRIP_SAMPLES = 10;

const SEVENTHS = new Set(['7', 'maj7', 'min7']);
const MINOR_THIRDS = new Set(['min', 'min7', 'dim', 'dim7', 'hdim7']);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function rmsDb(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  const a = Math.max(0, from);
  const b = Math.min(samples.length, to);
  if (b <= a) return -Infinity;
  for (let i = a; i < b; i++) sum += (samples[i] ?? 0) ** 2;
  return 10 * Math.log10(sum / (b - a) || 1e-30);
}

const energy = (samples: Float32Array) => samples.reduce((sum, v) => sum + v * v, 0);

/** What is wrong with a styled song's mix, in plain sentences; empty when it is good. */
export function audioChecks(rendered: RenderedSong): string[] {
  const { mix, sampleRate, stems, roles } = rendered;
  const problems: string[] = [];
  const loudness = loudnessOf(mix, sampleRate);
  if (Math.abs(loudness - TARGET_LOUDNESS) > LOUDNESS_SLACK)
    problems.push(`loudness ${loudness.toFixed(1)} dB, not within 1.5 of ${TARGET_LOUDNESS}`);
  const peak = mix.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  // The limiter scales the peak to the ceiling exactly; allow the float rounding of that.
  if (peak > PEAK_CEILING + 1e-6) problems.push(`peak ${peak.toFixed(3)} over ${PEAK_CEILING}`);
  const mean = mix.reduce((sum, v) => sum + v, 0) / Math.max(1, mix.length);
  if (Math.abs(mean) >= 0.005) problems.push(`mean ${mean.toFixed(4)}: an offset`);
  const leadIn = rmsDb(mix, 0, Math.round(LEAD_IN_SECONDS * sampleRate));
  if (leadIn >= EDGE_DB) problems.push(`the lead-in is ${leadIn.toFixed(1)} dB, not silent`);
  const tail = rmsDb(mix, mix.length - Math.round(TAIL_SECONDS * sampleRate), mix.length);
  if (tail >= EDGE_DB) problems.push(`the last 0.1 s is ${tail.toFixed(1)} dB, not silent`);
  const total = STEM_ROLES.reduce((sum, role) => sum + energy(stems[role]), 0);
  for (const role of roles) {
    const share = total > 0 ? energy(stems[role]) / total : 0;
    if (share < SHARE_LEAST || share > SHARE_MOST)
      problems.push(`${role} is ${(share * 100).toFixed(1)} % of the mix, outside 3–70 %`);
  }
  return problems;
}

/**
 * The energy-weighted mean frequency of `samples` in hertz, over 2,048-point frames hopped by
 * 4,096; silent frames left out. 0 for silence.
 */
export function centroid(samples: Float32Array, sampleRate: number): number {
  const fft = new Fft(FRAME);
  const window = hann(FRAME);
  const bins = new Float64Array(FRAME / 2 + 1);
  let weighted = 0;
  let sum = 0;
  for (let at = 0; at + FRAME <= samples.length; at += HOP) {
    fft.magnitudes(samples, at, window, bins);
    for (let k = 1; k < bins.length; k++) {
      const e = (bins[k] ?? 0) ** 2;
      weighted += e * ((k * sampleRate) / FRAME);
      sum += e;
    }
  }
  return sum > 0 ? weighted / sum : 0;
}

/** How many ribbons stand at each sampled moment of the ride, `STRIP_SAMPLES` a second. */
export function ribbonsStanding(course: RideCourse): number[] {
  const strip = reviewStrip(course);
  const counts = Array.from(
    { length: Math.max(1, Math.floor(course.durationSec * STRIP_SAMPLES)) },
    () => 0,
  );
  for (const ribbon of strip.ribbons) {
    for (const span of ribbon.spans) {
      const t0 = span.times[0] ?? 0;
      const t1 = span.times.at(-1) ?? 0;
      for (let i = Math.ceil(t0 * STRIP_SAMPLES); i <= t1 * STRIP_SAMPLES; i++) {
        if (i >= 0 && i < counts.length) counts[i] = (counts[i] ?? 0) + 1;
      }
    }
  }
  return counts;
}

/** The share of the song the autopilot spends in the air, riding at 60 frames a second. */
export function airShare(course: RideCourse): number {
  const ride = createRide(course, buildSurface(course));
  const state = createRideState(ride);
  const log = createRideLog();
  const bot = createBot(ride, course.seed);
  let air = 0;
  let frames = 0;
  for (let t = 0; !state.done; t += 1 / 60) {
    bot.run(ride, state, log, t);
    frames++;
    if (state.mode === RIDE_MODE.air) air++;
  }
  return frames > 0 ? air / frames : 0;
}

/**
 * A song's fingerprint, every entry about 0–1: its tempo and swing; each of the six
 * roles' onsets a beat, active share and brightness; its share of seventh and minor-third chords;
 * and from the ride at intensity 1, its ribbons, its lonely stretches, its launches and kickers,
 * and `air`, the autopilot's share of the song in the air.
 */
export function fingerprint(
  rendered: RenderedSong,
  course: RideCourse,
  air: number,
  swing = 0,
): number[] {
  const { truth, sampleRate } = rendered;
  const beatSeconds = 60 / truth.bpm;
  const out = [Math.log2(truth.bpm / 60) / 2, swing * 6];
  for (const role of STEM_ROLES) {
    if (!rendered.roles.includes(role)) {
      out.push(0, 0, 0);
      continue;
    }
    const stem = truth.stems[role];
    const active = stem.active.reduce((sum, [a, b]) => sum + (b - a), 0);
    const perBeat = active > 0 ? stem.onsets.length / (active / beatSeconds) : 0;
    const bright = centroid(rendered.stems[role], sampleRate);
    out.push(
      Math.min(1, perBeat / 4),
      active / truth.duration,
      bright > 0 ? clamp(Math.log2(bright / 250) / 5, 0, 1) : 0,
    );
  }
  const chordTime = truth.chords.reduce((sum, c) => sum + (c.end - c.start), 0);
  const chordShare = (set: Set<string>) =>
    chordTime > 0
      ? truth.chords
          .filter((c) => set.has(c.quality))
          .reduce((sum, c) => sum + (c.end - c.start), 0) / chordTime
      : 0;
  out.push(chordShare(SEVENTHS), chordShare(MINOR_THIRDS));
  const standing = ribbonsStanding(course);
  const mean = standing.reduce((sum, n) => sum + n, 0) / standing.length;
  const sparse = standing.filter((n) => n <= 1).length / standing.length;
  const lifts = course.lifts ?? [];
  const launches = lifts.filter((lift) => lift.kind === 'launch').length;
  const kickers = lifts.filter((lift) => lift.kind === 'kicker').length;
  out.push(
    mean / 6,
    sparse,
    Math.min(1, launches / 3),
    Math.min(1, kickers / (course.durationSec / 60) / 12),
    air,
  );
  return out;
}

/** How far apart two fingerprints are: the root mean square of their differences. */
export function distance(a: readonly number[], b: readonly number[]): number {
  const n = Math.max(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += ((a[i] ?? 0) - (b[i] ?? 0)) ** 2;
  return n > 0 ? Math.sqrt(sum / n) : 0;
}

/** What a ride at intensity 1 has against its song's brief, as sentences; empty when it meets it. */
export function briefChecks(brief: RideBrief, course: RideCourse): string[] {
  const problems: string[] = [];
  const launches = (course.lifts ?? []).filter((lift) => lift.kind === 'launch').length;
  if (launches < brief.launches[0] || launches > brief.launches[1])
    problems.push(`${launches} launches, the brief asks ${brief.launches.join('–')}`);
  const standing = ribbonsStanding(course);
  // The ends of the song, where ribbons come up and sink, are not counted for the fewest.
  const middle = standing.slice(
    Math.floor(standing.length * 0.05),
    Math.ceil(standing.length * 0.95),
  );
  const fewest = Math.min(...middle);
  const most = Math.max(...standing);
  if (fewest < brief.ribbons[0] || most > brief.ribbons[1])
    problems.push(`${fewest}–${most} ribbons standing, the brief asks ${brief.ribbons.join('–')}`);
  const lone = standing.filter((n) => n === 1).length / STRIP_SAMPLES;
  if (lone < brief.loneSeconds)
    problems.push(`${lone.toFixed(1)} s with one ribbon, the brief asks ${brief.loneSeconds} s`);
  return problems;
}

/**
 * A spectrogram as grey levels, `width` columns by `height` rows from the top (high) down: log
 * frequency from 40 Hz to half the sample rate, brightness by dB over a 70 dB range below the
 * loudest bin, from 2,048-point frames.
 */
export function spectrogram(
  samples: Float32Array,
  sampleRate: number,
  width: number,
  height: number,
): Uint8Array {
  const fft = new Fft(FRAME);
  const window = hann(FRAME);
  const bins = new Float64Array(FRAME / 2 + 1);
  const db = new Float32Array(width * height);
  const low = Math.log(40);
  const high = Math.log(sampleRate / 2);
  // Each row's band of bins.
  const edges = Array.from({ length: height + 1 }, (_, r) =>
    Math.min(FRAME / 2, (Math.exp(low + ((high - low) * r) / height) * FRAME) / sampleRate),
  );
  let loudest = -Infinity;
  for (let x = 0; x < width; x++) {
    const at = Math.round(((samples.length - FRAME) * x) / Math.max(1, width - 1));
    fft.magnitudes(samples, Math.max(0, at), window, bins);
    for (let r = 0; r < height; r++) {
      const from = Math.floor(edges[r] ?? 0);
      const to = Math.max(from + 1, Math.ceil(edges[r + 1] ?? 0));
      let peak = 0;
      for (let k = from; k < to && k < bins.length; k++) peak = Math.max(peak, bins[k] ?? 0);
      const value = 20 * Math.log10(peak + 1e-12);
      db[(height - 1 - r) * width + x] = value;
      loudest = Math.max(loudest, value);
    }
  }
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++)
    grey[i] = Math.round(255 * clamp(((db[i] ?? 0) - loudest + 70) / 70, 0, 1));
  return grey;
}
