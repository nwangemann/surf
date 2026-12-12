import { ENV_RATE, isActive, type Layer, type LayerOnset, type Role } from '../core/layers.ts';
import { layersFromStems, type Stem } from '../analysis/layers.ts';
import { layersFromSpectrum } from '../analysis/spectral.ts';
import type { RenderedSong, StemRole } from './song.ts';

/** How one detected layer compares with the truth. All values are 0–1 except `envelope` (−1 to 1). */
export interface LayerScore {
  readonly role: Role;
  /** Correlation of the layer's envelope with the true part's. */
  readonly envelope: number;
  /** Share of the song in which "playing or not" agrees with the truth. */
  readonly activity: number;
  /** Onsets within 50 ms of a true one: precision, recall and their F-measure. */
  readonly precision: number;
  readonly recall: number;
  readonly f: number;
}

export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < n; i++) {
    sa += a[i] ?? 0;
    sb += b[i] ?? 0;
  }
  const ma = sa / n;
  const mb = sb / n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const da = (a[i] ?? 0) - ma;
    const db = (b[i] ?? 0) - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : 0;
}

/** Match each true onset to at most one detected onset within `tolerance` seconds. */
export function onsetMatch(
  detected: readonly LayerOnset[],
  truth: readonly number[],
  tolerance = 0.05,
): { precision: number; recall: number; f: number } {
  const times = detected.map((o) => o.t);
  let hits = 0;
  let j = 0;
  for (const t of truth) {
    while (j < times.length && (times[j] ?? 0) < t - tolerance) j++;
    if (j < times.length && Math.abs((times[j] ?? 0) - t) <= tolerance) {
      hits++;
      j++;
    }
  }
  const precision = times.length > 0 ? hits / times.length : 0;
  const recall = truth.length > 0 ? hits / truth.length : 0;
  return { precision, recall, f: hits > 0 ? (2 * precision * recall) / (precision + recall) : 0 };
}

function scoreLayer(
  layer: Layer | undefined,
  reference: Layer | undefined,
  role: Role,
  truthOnsets: readonly number[],
  truthActive: readonly (readonly [number, number])[],
  duration: number,
): LayerScore {
  if (!layer || !reference) {
    return { role, envelope: 0, activity: 0, precision: 0, recall: 0, f: 0 };
  }
  let agree = 0;
  const frames = Math.floor(duration * ENV_RATE);
  for (let f = 0; f < frames; f++) {
    const t = (f + 0.5) / ENV_RATE;
    const truly = truthActive.some(([a, b]) => t >= a && t < b);
    if (isActive(layer, t) === truly) agree++;
  }
  return {
    role,
    envelope: correlation(layer.env, reference.env),
    activity: agree / frames,
    ...onsetMatch(layer.onsets, truthOnsets),
  };
}

/** Which true parts make up each role a method reports. */
export type RoleMap = Readonly<Partial<Record<Role, readonly StemRole[]>>>;

/** With stems every part is its own role. */
export const STEM_ROLE_MAP: RoleMap = {
  drums: ['drums'],
  bass: ['bass'],
  keys: ['keys'],
  vocals: ['vocals'],
};
/** The spectral method on stereo audio: the keys are its "everything else". */
export const STEREO_ROLE_MAP: RoleMap = {
  drums: ['drums'],
  bass: ['bass'],
  vocals: ['vocals'],
  synth: ['keys'],
};
/** The spectral method on mono audio cannot find the voice: it and the keys are one layer. */
export const MONO_ROLE_MAP: RoleMap = {
  drums: ['drums'],
  bass: ['bass'],
  synth: ['keys', 'vocals'],
};

function merge(spans: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of spans.toSorted((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Score detected layers against a rendered song's true parts, grouped by `map`. */
export function scoreLayers(layers: readonly Layer[], song: RenderedSong, map: RoleMap): LayerScore[] {
  const stems: Stem[] = [];
  for (const [role, parts] of Object.entries(map) as [Role, readonly StemRole[]][]) {
    for (const part of parts) {
      stems.push({ role, samples: song.stems[part], sampleRate: song.sampleRate });
    }
  }
  const reference = layersFromStems(stems);
  return (Object.entries(map) as [Role, readonly StemRole[]][]).map(([role, parts]) =>
    scoreLayer(
      layers.find((l) => l.role === role),
      reference.find((l) => l.role === role),
      role,
      parts.flatMap((p) => song.truth.stems[p].onsets).toSorted((a, b) => a - b),
      merge(parts.flatMap((p) => song.truth.stems[p].active)),
      song.truth.duration,
    ),
  );
}

/**
 * A stereo mix of a rendered song. `pan` is −1 (left) to 1 (right) for each part; parts not named
 * sit in the centre. A panned part keeps full level on its own side and loses level on the other.
 */
export function stereoMix(
  song: RenderedSong,
  pan: Readonly<Partial<Record<StemRole, number>>>,
): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const left = new Float32Array(song.mix.length);
  const right = new Float32Array(song.mix.length);
  for (const role of song.roles) {
    const p = pan[role] ?? 0;
    const gl = Math.min(1, 1 - p);
    const gr = Math.min(1, 1 + p);
    const stem = song.stems[role];
    for (let i = 0; i < stem.length; i++) {
      left[i] = (left[i] ?? 0) + (stem[i] ?? 0) * gl;
      right[i] = (right[i] ?? 0) + (stem[i] ?? 0) * gr;
    }
  }
  return { left, right, sampleRate: song.sampleRate };
}

/** The pan the scores are measured with: voice, bass and drums in the centre, keys wide to one side. */
export const SCORE_PAN = { keys: 0.8 } as const;

export interface MethodScore {
  readonly method: 'stems' | 'spectral-stereo' | 'spectral-mono';
  readonly seconds: number;
  readonly layers: readonly LayerScore[];
}

/** Score all three ways of getting layers on one rendered song. */
export function scoreSong(song: RenderedSong): MethodScore[] {
  const timed = <T>(run: () => T): [T, number] => {
    const start = performance.now();
    const value = run();
    return [value, (performance.now() - start) / 1000];
  };
  const [fromStems, t1] = timed(() =>
    layersFromStems(
      song.roles.map((role) => ({ role, samples: song.stems[role], sampleRate: song.sampleRate })),
    ),
  );
  const [stereo, t2] = timed(() => layersFromSpectrum(stereoMix(song, SCORE_PAN)));
  const [mono, t3] = timed(() =>
    layersFromSpectrum({ left: song.mix, sampleRate: song.sampleRate }),
  );
  return [
    { method: 'stems', seconds: t1, layers: scoreLayers(fromStems, song, STEM_ROLE_MAP) },
    { method: 'spectral-stereo', seconds: t2, layers: scoreLayers(stereo, song, STEREO_ROLE_MAP) },
    { method: 'spectral-mono', seconds: t3, layers: scoreLayers(mono, song, MONO_ROLE_MAP) },
  ];
}
