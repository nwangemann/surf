/** Loudness for matching the sample pack's songs (ADR 23). */
import { createFilter } from './voices/filter.ts';

/** The loudness every styled song is brought to, in dB. */
export const TARGET_LOUDNESS = -17;
/** The highest a styled mix may peak after its loudness scalar. */
export const PEAK_CEILING = 0.97;
const BLOCK_SECONDS = 0.4;
const GATE_DB = 20;

/**
 * A simple loudness in dB: high-passed at 120 Hz, mean square over 0.4 s blocks, blocks more than
 * 20 dB under the loudest left out.
 */
export function loudnessOf(samples: Float32Array, sampleRate: number): number {
  const hp = createFilter('hp', sampleRate);
  hp.set(120, 0.7);
  const block = Math.max(1, Math.round(BLOCK_SECONDS * sampleRate));
  const powers: number[] = [];
  let sum = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i++) {
    const y = hp.step(samples[i] ?? 0);
    sum += y * y;
    if (++count === block) {
      powers.push(sum / block);
      sum = 0;
      count = 0;
    }
  }
  if (count > 0 && powers.length === 0) powers.push(sum / count);
  const loudest = Math.max(...powers, 0);
  if (loudest === 0) return -Infinity;
  const floor = loudest * 10 ** (-GATE_DB / 10);
  const kept = powers.filter((p) => p >= floor);
  return 10 * Math.log10(kept.reduce((s, p) => s + p, 0) / kept.length);
}

/** The soft limiter on a styled mix (ADR 23): how it looks ahead, recovers and how far it may go. */
export const LIMITER = {
  /** Seconds the gain starts falling before a peak, and how long that fall takes. */
  lookahead: 0.005,
  /** Seconds the gain takes to recover most (1 − 1/e) of the way back after a peak. */
  release: 0.12,
  /** The most the limiter may hold a peak down by, in dB; past that the song stays quieter. */
  mostDb: 6,
  /** Times the scalar is corrected for the loudness the limiter takes away. */
  passes: 4,
} as const;

/**
 * The gain on each sample that keeps `mix × scale` at or under the ceiling: 1 wherever it already
 * is, falling smoothly over the lookahead to just what each peak needs, and easing back after it.
 * Every value is at most what its own sample needs, so nothing passes the ceiling.
 */
export function limiterGain(mix: Float32Array, sampleRate: number, scale: number): Float32Array {
  const n = mix.length;
  const width = Math.max(1, Math.round(LIMITER.lookahead * sampleRate));
  const need = new Float64Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const level = Math.abs((mix[i] ?? 0) * scale);
    need[i] = level > PEAK_CEILING ? PEAK_CEILING / level : 1;
    if (need[i]! < 1) any = true;
  }
  const gain = new Float32Array(n).fill(1);
  if (!any) return gain;
  // hold[j]: the least need over [j, j + width − 1], by a running window of rising values.
  const hold = new Float64Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let k = 0; k < n + width - 1; k++) {
    if (k < n) {
      while (tail > head && need[queue[tail - 1]!]! >= need[k]!) tail--;
      queue[tail++] = k;
    }
    const j = k - width + 1;
    if (j < 0) continue;
    while (queue[head]! < j) head++;
    hold[j] = need[queue[head]!]!;
  }
  // The mean of hold over [i − width + 1, i]: each term covers sample i, so it never exceeds need[i].
  const back = 1 - Math.exp(-1 / (LIMITER.release * sampleRate));
  let sum = hold[0]! * width;
  let last = 1;
  for (let i = 0; i < n; i++) {
    sum += hold[i]! - (i - width >= 0 ? hold[i - width]! : hold[0]!);
    const smooth = Math.min(sum / width, need[i]!);
    last = Math.min(smooth, last + (1 - last) * back);
    gain[i] = last;
  }
  return gain;
}

/**
 * The gain on each sample that brings a styled mix to the target loudness: one scalar, and the
 * soft limiter wherever the scaled mix would pass the ceiling. A mix whose peak allows the target
 * gets the scalar alone; one that would need more than `LIMITER.mostDb` of limiting stays under.
 */
export function loudnessGain(mix: Float32Array, sampleRate: number): Float32Array {
  const peak = mix.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  if (peak === 0) return new Float32Array(mix.length).fill(1);
  const most = (PEAK_CEILING / peak) * 10 ** (LIMITER.mostDb / 20);
  let scale = Math.min(10 ** ((TARGET_LOUDNESS - loudnessOf(mix, sampleRate)) / 20), most);
  let gain = limiterGain(mix, sampleRate, scale);
  for (let pass = 0; pass < LIMITER.passes && scale * peak > PEAK_CEILING; pass++) {
    const out = mix.map((v, i) => v * scale * (gain[i] ?? 1));
    const next = Math.min(scale * 10 ** ((TARGET_LOUDNESS - loudnessOf(out, sampleRate)) / 20), most);
    if (Math.abs(next / scale - 1) < 1e-4) break;
    scale = next;
    gain = limiterGain(mix, sampleRate, scale);
  }
  for (let i = 0; i < gain.length; i++) gain[i] = (gain[i] ?? 1) * scale;
  return gain;
}
