import { ENV_RATE, type Layer, type Role } from '../core/layers.ts';
import { downsample, Fft, hann } from './dsp.ts';
import { finishLayers, type RawLayer } from './layers.ts';

/**
 * Instrument layers without stems (ADR 12): the mix is split by what can be told from its spectrum
 * alone. It is honest about four roles and no more:
 *
 * - `drums`: the percussive part (sounds that are short in time and wide in frequency);
 * - `bass`: the harmonic part (steady in time, narrow in frequency) below `BASS_HZ`;
 * - `vocals`: with stereo audio only, the harmonic part in the voice band that sits in the centre;
 * - `synth`: all the rest of the harmonic part. It cannot tell a guitar from a synth or a piano.
 *
 * The percussive and harmonic parts are told apart by median filtering the spectrogram along
 * frequency and along time (Fitzgerald, 2010).
 */
export interface MixAudio {
  readonly left: Float32Array;
  /** Absent for mono audio. */
  readonly right?: Float32Array;
  readonly sampleRate: number;
}

const FRAME = 1024;
const HOP = 512;
/** The analysis runs at up to this rate: high enough to hear hi-hats. */
const MAX_RATE = 24000;
/** Median lengths: about 0.2 s along time and about 350 Hz along frequency. */
const TIME_MEDIAN = 9;
const FREQ_MEDIAN = 17;
const BASS_HZ = 180;
const VOICE_HZ: readonly [number, number] = [250, 5000];

const SPECTRAL_ROLES = ['drums', 'bass', 'vocals', 'synth'] as const satisfies readonly Role[];

export function layersFromSpectrum(mix: MixAudio): Layer[] {
  const stereo = mix.right !== undefined;
  const length = mix.left.length;
  const midIn = new Float32Array(length);
  const sideIn = new Float32Array(stereo ? length : 0);
  for (let i = 0; i < length; i++) {
    const l = mix.left[i] ?? 0;
    const r = mix.right?.[i] ?? l;
    midIn[i] = (l + r) / 2;
    if (stereo) sideIn[i] = (l - r) / 2;
  }
  const mid = downsample({ samples: midIn, sampleRate: mix.sampleRate }, MAX_RATE);
  const side = stereo
    ? downsample({ samples: sideIn, sampleRate: mix.sampleRate }, MAX_RATE)
    : null;
  const rate = mid.sampleRate;

  const bins = FRAME / 2 + 1;
  const frames = Math.max(1, Math.ceil(mid.samples.length / HOP));
  const fft = new Fft(FRAME);
  const window = hann(FRAME);
  const scratch = new Float64Array(bins);
  const magnitudes = (samples: Float32Array): Float32Array => {
    const out = new Float32Array(frames * bins);
    for (let f = 0; f < frames; f++) {
      fft.magnitudes(samples, f * HOP - FRAME / 2, window, scratch);
      out.set(scratch, f * bins);
    }
    return out;
  };
  const midMag = magnitudes(mid.samples);
  const sideMag = side ? magnitudes(side.samples) : null;

  const bassBin = Math.round((BASS_HZ * FRAME) / rate);
  const voiceFrom = Math.round((VOICE_HZ[0] * FRAME) / rate);
  const voiceTo = Math.round((VOICE_HZ[1] * FRAME) / rate);

  // Per STFT frame: each layer's energy and its onset strength (the rise of its own spectrum).
  const energy = SPECTRAL_ROLES.map(() => new Float64Array(frames));
  const flux = SPECTRAL_ROLES.map(() => new Float64Array(frames));
  const previous = SPECTRAL_ROLES.map(() => new Float64Array(bins));
  const part = SPECTRAL_ROLES.map(() => new Float64Array(bins));
  const [drums, bass, vocals, synth] = [0, 1, 2, 3];
  const timeHalf = (TIME_MEDIAN - 1) / 2;
  const freqHalf = (FREQ_MEDIAN - 1) / 2;
  // Both medians are of a window that moves one place at a time, so each window is kept in order
  // and one value is changed for the next as it moves, which costs far less than sorting anew.
  // Along time there is a window for every bin, set up here for the first frame.
  const timeWindows = new Float32Array(bins * TIME_MEDIAN);
  for (let k = 1; k < bins; k++) {
    const ordered = timeWindows.subarray(k * TIME_MEDIAN, (k + 1) * TIME_MEDIAN);
    for (let j = 0; j < TIME_MEDIAN; j++) {
      const g = Math.min(frames - 1, Math.max(0, j - timeHalf));
      ordered[j] = midMag[g * bins + k] ?? 0;
    }
    ordered.sort();
  }
  const freqWindow = new Float32Array(FREQ_MEDIAN);
  // Where each role's part of the spectrum can be other than nothing.
  const from = [1, 1, Math.max(bassBin, voiceFrom), Math.max(1, bassBin)];
  const to = [bins, Math.min(bins, bassBin), Math.min(bins, voiceTo + 1), bins];

  for (let f = 0; f < frames; f++) {
    for (const p of part) p.fill(0);
    const row = f * bins;
    if (f > 0) {
      const leaving = Math.max(0, f - 1 - timeHalf) * bins;
      const entering = Math.min(frames - 1, f + timeHalf) * bins;
      for (let k = 1; k < bins; k++) {
        exchange(
          timeWindows,
          k * TIME_MEDIAN,
          TIME_MEDIAN,
          midMag[leaving + k] ?? 0,
          midMag[entering + k] ?? 0,
        );
      }
    }
    for (let j = 0; j < FREQ_MEDIAN; j++) {
      const b = Math.min(bins - 1, Math.max(1, 1 + j - freqHalf));
      freqWindow[j] = midMag[row + b] ?? 0;
    }
    freqWindow.sort();
    for (let k = 1; k < bins; k++) {
      const m = midMag[row + k] ?? 0;
      const s = sideMag ? (sideMag[row + k] ?? 0) : 0;
      if (k > 1) {
        exchange(
          freqWindow,
          0,
          FREQ_MEDIAN,
          midMag[row + Math.max(1, k - 1 - freqHalf)] ?? 0,
          midMag[row + Math.min(bins - 1, k + freqHalf)] ?? 0,
        );
      }
      const harmonic = (timeWindows[k * TIME_MEDIAN + timeHalf] ?? 0) ** 2;
      const percussive = (freqWindow[freqHalf] ?? 0) ** 2;
      const both = harmonic + percussive;
      const harmonicShare = both > 0 ? harmonic / both : 0;

      const m2 = m * m;
      const s2 = s * s;
      (part[drums] as Float64Array)[k] = (1 - harmonicShare) * (m2 + s2);
      const steady = harmonicShare * m2;
      if (k < bassBin) {
        (part[bass] as Float64Array)[k] = steady + harmonicShare * s2;
      } else {
        // A centred sound has no side signal; a sound panned hard to one side has as much side as mid.
        const centred =
          stereo && k >= voiceFrom && k <= voiceTo && m2 + s2 > 0
            ? Math.max(0, (m2 - s2) / (m2 + s2)) ** 2
            : 0;
        (part[vocals] as Float64Array)[k] = centred * steady;
        (part[synth] as Float64Array)[k] = (1 - centred) * steady + harmonicShare * s2;
      }
    }
    for (let r = 0; r < SPECTRAL_ROLES.length; r++) {
      const now = part[r] as Float64Array;
      const before = previous[r] as Float64Array;
      let sum = 0;
      let rise = 0;
      const end = to[r] ?? bins;
      for (let k = from[r] ?? 1; k < end; k++) {
        const e = now[k] ?? 0;
        sum += e;
        const level = Math.log1p(1000 * Math.sqrt(e));
        if (f > 0) rise += Math.max(0, level - (before[k] ?? 0));
        before[k] = level;
      }
      (energy[r] as Float64Array)[f] = sum;
      (flux[r] as Float64Array)[f] = rise;
    }
  }

  const hop = HOP / rate;
  const raw: RawLayer[] = SPECTRAL_ROLES.map((role, r) => ({
    role,
    energy: toEnvFrames(energy[r] as Float64Array, hop),
    flux: { values: flux[r] as Float64Array, hop },
  }));
  return finishLayers(stereo ? raw : raw.filter((layer) => layer.role !== 'vocals'));
}

/**
 * In the ordered run of `length` values at `start`, takes `leaving` out and puts `entering` in,
 * keeping the order. `leaving` must be one of the values.
 */
function exchange(
  values: Float32Array,
  start: number,
  length: number,
  leaving: number,
  entering: number,
): void {
  if (leaving === entering) return;
  let i = start;
  const last = start + length - 1;
  while (i < last && (values[i] ?? 0) !== leaving) i++;
  if (entering > leaving) {
    while (i < last && (values[i + 1] ?? 0) < entering) {
      values[i] = values[i + 1] ?? 0;
      i++;
    }
  } else {
    while (i > start && (values[i - 1] ?? 0) > entering) {
      values[i] = values[i - 1] ?? 0;
      i--;
    }
  }
  values[i] = entering;
}

/** Energy per analysis frame, averaged into envelope frames. */
function toEnvFrames(energy: Float64Array, hop: number): Float64Array {
  const count = Math.ceil(energy.length * hop * ENV_RATE);
  const out = new Float64Array(count);
  const hits = new Uint16Array(count);
  for (let f = 0; f < energy.length; f++) {
    const i = Math.min(count - 1, Math.floor(f * hop * ENV_RATE));
    out[i] = (out[i] ?? 0) + (energy[f] ?? 0);
    hits[i] = (hits[i] ?? 0) + 1;
  }
  let last = 0;
  for (let i = 0; i < count; i++) {
    const n = hits[i] ?? 0;
    if (n > 0) last = (out[i] ?? 0) / n;
    out[i] = last;
  }
  return out;
}
