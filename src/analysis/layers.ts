import { ENV_RATE, type Layer, type LayerOnset, type Role } from '../core/layers.ts';
import type { Audio } from './analysis.ts';
import { onsetEnvelope } from './onset.ts';

/** Tuning of how frame energies become a layer. */
export const LAYER_DEFAULTS = {
  /** A frame counts as playing above this fraction of the layer's own loud level. */
  activeLevel: 0.2,
  /** …and above this fraction of the loudest layer's loud level, so a trace of leakage is not a part. */
  activeFloor: 0.03,
  /** Silences shorter than this, in seconds, do not end a span: the gaps between notes are not rests. */
  bridgeSeconds: 1.5,
  /** Spans shorter than this, in seconds, are dropped. */
  minSpanSeconds: 1,
  /** Layers with less than this share of the song's energy are dropped. */
  minShare: 0.01,
  /** An onset is a peak this many standard deviations above the local level. */
  onsetThreshold: 0.5,
  /** Onsets closer than this, in seconds, are one onset. */
  onsetGapSeconds: 0.06,
} as const;

/** One layer before it is finished: its energy in each envelope frame and its onset-strength curve. */
export interface RawLayer {
  readonly role: Role;
  /** Mean squared amplitude in each 1/`ENV_RATE` s frame. */
  readonly energy: Float64Array;
  /** How much new energy arrives at each moment (any scale), and the seconds between values. */
  readonly flux: { readonly values: Float64Array; readonly hop: number };
}

/** A stem: one instrument's audio on its own, the same length as the song. */
export interface Stem extends Audio {
  readonly role: Role;
}

/**
 * Layers from stems, real or separated: each stem's own loudness, onsets and playing spans.
 * Stems that share a role are added together first.
 */
export function layersFromStems(stems: readonly Stem[]): Layer[] {
  const byRole = new Map<Role, Stem>();
  for (const stem of stems) {
    const first = byRole.get(stem.role);
    if (!first) {
      byRole.set(stem.role, stem);
      continue;
    }
    if (first.sampleRate !== stem.sampleRate) {
      throw new RangeError(`Stems for ${stem.role} have different sample rates`);
    }
    const sum = new Float32Array(Math.max(first.samples.length, stem.samples.length));
    for (let i = 0; i < sum.length; i++) sum[i] = (first.samples[i] ?? 0) + (stem.samples[i] ?? 0);
    byRole.set(stem.role, { role: stem.role, samples: sum, sampleRate: stem.sampleRate });
  }
  return finishLayers(
    [...byRole.values()].map((stem) => ({
      role: stem.role,
      energy: frameEnergy(stem),
      flux: onsetEnvelope(stem),
    })),
  );
}

/** Mean squared amplitude of each envelope frame. */
export function frameEnergy(audio: Audio): Float64Array {
  const per = audio.sampleRate / ENV_RATE;
  const count = Math.ceil(audio.samples.length / per);
  const energy = new Float64Array(count);
  for (let f = 0; f < count; f++) {
    const from = Math.floor(f * per);
    const to = Math.min(audio.samples.length, Math.floor((f + 1) * per));
    let sum = 0;
    for (let i = from; i < to; i++) sum += (audio.samples[i] ?? 0) ** 2;
    energy[f] = to > from ? sum / (to - from) : 0;
  }
  return energy;
}

/**
 * Turn raw layers into finished ones: envelopes scaled to each layer's own loud level, playing
 * spans, onsets inside those spans, and each layer's share of the energy. Layers too faint to be a
 * part of the song are dropped.
 */
export function finishLayers(raw: readonly RawLayer[], options = LAYER_DEFAULTS): Layer[] {
  const total = raw.reduce((sum, layer) => sum + sumOf(layer.energy), 0);
  if (total <= 0) return [];
  const kept = raw.filter((layer) => sumOf(layer.energy) / total >= options.minShare);
  const keptTotal = kept.reduce((sum, layer) => sum + sumOf(layer.energy), 0);
  const levels = kept.map((layer) => loudLevel(layer.energy));
  const loudest = Math.max(...levels);

  const layers: Layer[] = [];
  kept.forEach((layer, index) => {
    const level = levels[index] ?? 0;
    if (level <= 0) return;
    const env = new Uint8Array(layer.energy.length);
    const playing = new Uint8Array(layer.energy.length);
    const gate = Math.max(options.activeLevel * level, options.activeFloor * loudest);
    for (let f = 0; f < env.length; f++) {
      const amplitude = Math.sqrt(layer.energy[f] ?? 0);
      env[f] = Math.round(255 * Math.min(1, amplitude / level));
      playing[f] = amplitude > gate ? 1 : 0;
    }
    const active = spans(playing, options.bridgeSeconds, options.minSpanSeconds);
    if (active.length === 0) return;
    layers.push({
      role: layer.role,
      env,
      onsets: pickOnsets(layer.flux, active, options),
      active,
      share: sumOf(layer.energy) / keptTotal,
    });
  });
  return layers;
}

function sumOf(values: Float64Array): number {
  let sum = 0;
  for (const v of values) sum += v;
  return sum;
}

/** The amplitude a layer reaches when it is playing loudly: the 95th percentile of its sounding frames. */
function loudLevel(energy: Float64Array): number {
  let peak = 0;
  for (const e of energy) peak = Math.max(peak, e);
  if (peak <= 0) return 0;
  const sounding = Array.from(energy)
    .filter((e) => e > peak * 1e-4)
    .map(Math.sqrt)
    .toSorted((a, b) => a - b);
  return sounding[Math.floor(0.95 * (sounding.length - 1))] ?? Math.sqrt(peak);
}

/** Runs of playing frames as spans in seconds, short silences bridged and short spans dropped. */
function spans(playing: Uint8Array, bridgeSeconds: number, minSeconds: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let f = 0; f <= playing.length; f++) {
    const on = f < playing.length && playing[f] === 1;
    if (on && start < 0) start = f;
    if (!on && start >= 0) {
      const span: [number, number] = [start / ENV_RATE, f / ENV_RATE];
      const last = out.at(-1);
      if (last && span[0] - last[1] < bridgeSeconds) last[1] = span[1];
      else out.push(span);
      start = -1;
    }
  }
  return out.filter(([a, b]) => b - a >= minSeconds);
}

/**
 * Onsets from an onset-strength curve: local peaks that stand clear of the level around them,
 * inside the layer's playing spans. Strength is against the layer's strongest onsets.
 */
export function pickOnsets(
  flux: RawLayer['flux'],
  active: readonly (readonly [number, number])[],
  options: Pick<typeof LAYER_DEFAULTS, 'onsetThreshold' | 'onsetGapSeconds'> = LAYER_DEFAULTS,
): LayerOnset[] {
  const { values, hop } = flux;
  const count = values.length;
  // Measure peaks against the playing part only: a layer that rests for half the song must not
  // have its hits judged against silence.
  let sum = 0;
  let squares = 0;
  let frames = 0;
  for (const [start, end] of active) {
    const to = Math.min(count, Math.ceil(end / hop));
    for (let i = Math.max(0, Math.floor(start / hop)); i < to; i++) {
      const v = values[i] ?? 0;
      sum += v;
      squares += v * v;
      frames++;
    }
  }
  if (frames === 0) return [];
  const mean = sum / frames;
  const deviation = Math.sqrt(Math.max(0, squares / frames - mean * mean));
  if (deviation <= 1e-12) return [];

  const reach = Math.max(1, Math.round(options.onsetGapSeconds / hop));
  const found: { t: number; z: number }[] = [];
  for (const [start, end] of active) {
    const to = Math.min(count, Math.ceil(end / hop));
    for (let i = Math.max(0, Math.floor(start / hop)); i < to; i++) {
      const v = values[i] ?? 0;
      const z = (v - mean) / deviation;
      if (z < options.onsetThreshold) continue;
      let peak = true;
      for (let j = Math.max(0, i - reach); j <= Math.min(count - 1, i + reach) && peak; j++) {
        const other = values[j] ?? 0;
        if (other > v || (other === v && j < i)) peak = false;
      }
      if (peak) found.push({ t: i * hop, z });
    }
  }
  const strong = found.map((o) => o.z).toSorted((a, b) => a - b)[
    Math.floor(0.9 * (found.length - 1))
  ];
  return found.map(({ t, z }) => ({ t, strength: Math.min(1, z / (strong ?? z)) }));
}
