/**
 * What a layer's part of the world moves to (ADR 12, ADR 15), as functions of song time alone, so
 * that a frozen frame is exact:
 *
 * - `presence`: whether the instrument is in, as a slow bloom: it rises over about a bar when the
 *   layer starts playing and falls away as slowly when it stops;
 * - `loud`: how loud it is, as a running mean, so that it never follows a single hit.
 *
 * Nothing here steps (ADR 15): each value takes a quarter of a second or more to cross its range.
 *
 * A track also keeps the times of the layer's hard hits. Nothing may jump on one; a hit only
 * starts something that travels (a ripple), which is drawn from the hit's time and its age.
 */
import { ENV_RATE, type Layer } from './layers.ts';

/** The shortest time any music-driven value may take to cross its whole range (ADR 15). */
export const CALM_SECONDS = 0.25;

/** The loudness is a mean over this long unless a caller asks for another window. */
export const LOUD_WINDOW = 0.8;

/** A note this strong or stronger, against its layer's strongest, is a hard hit. */
export const HARD_HIT = 0.6;

/** A rise of this much in one envelope step starts a hit, and one of this much in all is a hit. */
const RISE_STEP = 10;
const RISE_TOTAL = 30;
/** A rise this large is a hit at full strength. */
const RISE_FULL = 128;

export interface LayerTrack {
  readonly layer: Pick<Layer, 'env' | 'active'>;
  /** The layer's loudness as a running mean, `ENV_RATE` values a second, 0–1. */
  readonly calm: Float32Array;
  /** The hard hits: [time, strength 0–1, time, strength, …], in time order. */
  readonly hits: Float32Array;
}

export interface LayerSignal {
  presence: number;
  loud: number;
}

export const createSignal = (): LayerSignal => ({ presence: 0, loud: 0 });

/** The mean of `env` over `window` seconds round each value, 0–1. */
export function runningMean(env: Uint8Array, window: number): Float32Array {
  const reach = Math.max(1, Math.round((window * ENV_RATE) / 2));
  const sums = new Float64Array(env.length + 1);
  for (let i = 0; i < env.length; i++) sums[i + 1] = (sums[i] ?? 0) + (env[i] ?? 0);
  const out = new Float32Array(env.length);
  for (let i = 0; i < env.length; i++) {
    const a = Math.max(0, i - reach);
    const b = Math.min(env.length, i + reach + 1);
    out[i] = ((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a) / 255;
  }
  return out;
}

/** The hard hits found in an envelope as sharp rises: for a layer that carries no onsets. */
function hitsInEnvelope(env: Uint8Array): number[] {
  const hits: number[] = [];
  for (let i = 1; i < env.length; i++) {
    if ((env[i] ?? 0) - (env[i - 1] ?? 0) < RISE_STEP) continue;
    const start = i;
    let total = 0;
    while (i < env.length && (env[i] ?? 0) > (env[i - 1] ?? 0)) {
      total += (env[i] ?? 0) - (env[i - 1] ?? 0);
      i++;
    }
    if (total >= RISE_TOTAL) hits.push(start / ENV_RATE, Math.min(1, total / RISE_FULL));
  }
  return hits;
}

/**
 * Prepares a layer for `signalAt` and `hitsBefore`, once. `onsets` are the layer's notes as a ride
 * carries them ([time, strength, …]): the hard ones are its hits. Without them the hits are found
 * in the envelope, which catches the hard ones and passes over the soft.
 */
export function trackOf(
  layer: Pick<Layer, 'env' | 'active'>,
  onsets?: readonly number[],
  window = LOUD_WINDOW,
): LayerTrack {
  let hits: number[];
  if (onsets) {
    hits = [];
    for (let k = 0; k + 1 < onsets.length; k += 2) {
      if ((onsets[k + 1] ?? 0) >= HARD_HIT) hits.push(onsets[k] ?? 0, onsets[k + 1] ?? 0);
    }
  } else {
    hits = hitsInEnvelope(layer.env);
  }
  return { layer, calm: runningMean(layer.env, window), hits: Float32Array.from(hits) };
}

const smooth = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/**
 * Writes the layer's signal at song time `t` into `out`. `bloom` is how long presence takes to
 * rise and to fall, in seconds (about a bar). Allocates nothing.
 */
export function signalAt(
  track: LayerTrack,
  t: number,
  bloom: number,
  out: LayerSignal,
): LayerSignal {
  let presence = 0;
  for (const [start, end] of track.layer.active) {
    if (t < start) break;
    // How far it had bloomed by the time it stopped, or has by now.
    const risen = smooth((Math.min(t, end) - start) / bloom);
    const level = t <= end ? risen : risen * (1 - smooth((t - end) / bloom));
    if (level > presence) presence = level;
  }
  out.presence = presence;

  const { calm } = track;
  const x = t * ENV_RATE;
  const i = Math.floor(x);
  if (i < 0 || i >= calm.length) {
    out.loud = 0;
  } else {
    const a = calm[i] ?? 0;
    out.loud = a + ((calm[i + 1] ?? a) - a) * (x - i);
  }
  return out;
}

/**
 * How many of the track's hard hits fall at or before song time `t`: hit `n − 1` is the latest of
 * them, at `hits[2 × (n − 1)]` with strength `hits[2 × (n − 1) + 1]`. A traveller's reader walks
 * back from there for as long as the hits are young enough to show.
 */
export function hitsBefore(track: LayerTrack, t: number): number {
  const { hits } = track;
  let lo = 0;
  let hi = hits.length >> 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((hits[mid * 2] ?? 0) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
