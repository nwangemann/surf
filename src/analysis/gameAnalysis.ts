/**
 * From sound to what the game is built from: runs the analyser on a recording and puts its result
 * into the game's `Analysis` (`src/core/types.ts`), which the ride generator reads. The analyser's
 * own result (`./analysis.ts`) is a different shape: every part of it is optional and it knows
 * nothing of layers. Here every part is filled in, with a plain fallback where the analyser found
 * nothing, so a ride can be made of any recording.
 */
import type { Analysis as GameAnalysis, SongKey } from '../core/types.ts';
import { analyze, ANALYSIS_STAGES, type Analysis as Heard } from './analysis.ts';
import { frameEnergy, layersFromStems, type Stem } from './layers.ts';
import { layersFromSpectrum, type MixAudio } from './spectral.ts';

export const GAME_ANALYSIS = {
  /** The beat given to a recording in which none was found: beats a minute, four to a bar. */
  fallbackTempo: 120,
  /** A gap between two beats counts as steady within this share of the usual gap. */
  steady: 0.08,
} as const;

/** The steps of `analysisOfAudio`, in the order they run: the analyser's own, then the layers. */
export const GAME_ANALYSIS_STAGES = [...ANALYSIS_STAGES, 'layers'] as const;
export type GameAnalysisStage = (typeof GAME_ANALYSIS_STAGES)[number];

/**
 * The share of the analysis's time each step takes, as measured in a browser on recordings of
 * one to eight minutes (ADR 11, `npm run measure:creator`): the same at every length and
 * processor speed to within a few hundredths. They add up to 1.
 */
export const GAME_ANALYSIS_SHARES: Readonly<Record<GameAnalysisStage, number>> = {
  chroma: 0.2,
  onsets: 0.12,
  beats: 0.25,
  chords: 0.005,
  keys: 0.0025,
  harmony: 0.0025,
  sections: 0.03,
  layers: 0.39,
};

/** The share of the analysis's time gone by when `stage` ends, 0–1. */
export function shareDoneAfter(stage: GameAnalysisStage): number {
  let done = 0;
  for (const step of GAME_ANALYSIS_STAGES) {
    done += GAME_ANALYSIS_SHARES[step];
    if (step === stage) break;
  }
  return stage === 'layers' ? 1 : done;
}

export interface GameAnalysisOptions {
  /** Called as each step ends; `fraction` is the share of the time gone by, 0–1. */
  readonly onProgress?: (progress: { stage: GameAnalysisStage; fraction: number }) => void;
  /**
   * The song's instruments on their own, real or separated, each the length of the song. With
   * them the layers are theirs; without, the layers are heard in the mix's spectrum (ADR 12).
   */
  readonly stems?: readonly Stem[];
}

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

/** The two channels as one. */
function monoOf(mix: MixAudio): Float32Array {
  const { left, right } = mix;
  if (!right) return left;
  const mono = new Float32Array(left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = ((left[i] ?? 0) + (right[i] ?? 0)) / 2;
  return mono;
}

/**
 * The beats carried on at their own pace to both ends of the song: the analyser's first beat is
 * often not the song's first, and a ride needs a beat under every moment. Returns the beats and how
 * many were put in front.
 */
export function spanBeats(
  beats: readonly number[],
  durationSec: number,
): { beats: number[]; before: number } {
  if (beats.length < 2) {
    const gap = 60 / GAME_ANALYSIS.fallbackTempo;
    const from = beats.length === 1 ? (beats[0] ?? 0) % gap : 0;
    const grid: number[] = [];
    for (let t = from; t < durationSec; t += gap) grid.push(t);
    return {
      beats: grid,
      before: beats.length === 1 ? Math.round(((beats[0] ?? 0) - from) / gap) : 0,
    };
  }
  const gaps = beats.slice(1).map((beat, i) => beat - (beats[i] ?? 0));
  const lead = median(gaps.slice(0, 8));
  const tail = median(gaps.slice(-8));
  const front: number[] = [];
  for (let t = (beats[0] ?? 0) - lead; t >= 0; t -= lead) front.unshift(t);
  const back: number[] = [];
  for (let t = (beats.at(-1) ?? 0) + tail; t < durationSec; t += tail) back.push(t);
  return { beats: [...front, ...beats, ...back], before: front.length };
}

/**
 * The first beat of each bar, as indices into `beats`: the analyser's bar starts where it heard
 * them, carried on in whole bars to both ends. With none heard, bars start at the first beat.
 */
export function barStarts(
  beats: readonly number[],
  downbeatTimes: readonly number[],
  beatsPerBar: number,
): number[] {
  const heard: number[] = [];
  let at = 0;
  for (const time of downbeatTimes) {
    while (
      at + 1 < beats.length &&
      Math.abs((beats[at + 1] ?? 0) - time) <= Math.abs((beats[at] ?? 0) - time)
    ) {
      at++;
    }
    if (heard.at(-1) !== at) heard.push(at);
  }
  if (heard.length === 0) heard.push(0);
  const starts: number[] = [];
  for (let beat = (heard[0] ?? 0) % beatsPerBar; beat < (heard[0] ?? 0); beat += beatsPerBar) {
    starts.push(beat);
  }
  starts.push(...heard);
  for (let beat = (heard.at(-1) ?? 0) + beatsPerBar; beat < beats.length; beat += beatsPerBar) {
    starts.push(beat);
  }
  return starts;
}

/** The share of the gaps between beats that are within `steady` of the usual gap: 0–1. */
export function beatSteadiness(beats: readonly number[]): number {
  if (beats.length < 3) return 0;
  const gaps = beats.slice(1).map((beat, i) => beat - (beats[i] ?? 0));
  const usual = median(gaps);
  const even = gaps.filter((gap) => Math.abs(gap - usual) <= GAME_ANALYSIS.steady * usual);
  return even.length / gaps.length;
}

/** The key the song is in for longest, if any was found. */
function mainKey(heard: Heard): SongKey | null {
  let best: SongKey | null = null;
  let longest = 0;
  for (const key of heard.keys ?? []) {
    if (key.end - key.start > longest) {
      longest = key.end - key.start;
      best = { tonic: key.tonic, minor: key.mode === 'minor' };
    }
  }
  return best;
}

/** The game's analysis of a recording. */
export function analysisOfAudio(mix: MixAudio, options: GameAnalysisOptions = {}): GameAnalysis {
  const samples = monoOf(mix);
  const { sampleRate } = mix;
  const durationSec = samples.length / sampleRate;
  const heard = analyze(
    { samples, sampleRate },
    {
      onProgress: ({ stage }) => options.onProgress?.({ stage, fraction: shareDoneAfter(stage) }),
    },
  );

  const found = heard.beats ?? [];
  const { beats } = spanBeats(found, durationSec);
  const beatsPerBar = heard.beatsPerBar ?? 4;
  const usual = median(beats.slice(1).map((beat, i) => beat - (beats[i] ?? 0)));

  const energy = frameEnergy({ samples, sampleRate });
  let loudest = 0;
  for (const value of energy) loudest = Math.max(loudest, value);
  const loud = Math.sqrt(loudest) || 1;

  const layers = options.stems ? layersFromStems(options.stems) : layersFromSpectrum(mix);
  options.onProgress?.({ stage: 'layers', fraction: 1 });

  return {
    v: 1,
    durationSec,
    beats,
    downbeats: barStarts(beats, heard.downbeats ?? [], beatsPerBar),
    beatsPerBar,
    tempo: heard.tempo ?? (usual > 0 ? 60 / usual : GAME_ANALYSIS.fallbackTempo),
    // A beat that was not found is not to be trusted at all; one that was, as far as it is even.
    beatConfidence: found.length < 2 ? 0 : beatSteadiness(found),
    key: mainKey(heard),
    sections: (heard.sections ?? []).map((s) => ({ t0: s.start, t1: s.end, label: s.label })),
    energy: Uint8Array.from(energy, (value) => Math.round((255 * Math.sqrt(value)) / loud)),
    layers,
    layerSource: options.stems ? 'stems' : 'spectral',
  };
}
