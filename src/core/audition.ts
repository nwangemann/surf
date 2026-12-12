/**
 * Auditioning a candidate song (ADR 10): what its analysis says about how well it suits the game,
 * as numbers to rank a folder of candidates by. Nothing here listens: it reads the game's
 * `Analysis` and what the ride check said of the rides made from it.
 */
import { ENV_RATE, isActive, type Layer, type Role } from './layers.ts';
import type { Analysis } from './types.ts';

/** The numbers a candidate is judged against. Times are seconds. */
export const AUDITION = {
  /** Local tempo is taken over runs of this many beats. */
  tempoWindow: 16,
  /** A layer's level is averaged over spans this long before its change is measured. */
  changeWindow: 4,
  /** The spread of a layer's level that counts as changing fully. */
  changeFull: 0.35,
  /** A layer is present when it plays for at least this share of the song. */
  present: 0.1,
  /** The layers and sections a song should have at least (ADR 10's criteria). */
  layersWanted: 4,
  sectionsWanted: 4,
  /** The length a library song should have, and how far outside it the mark falls to nothing. */
  lengthFrom: 120,
  lengthTo: 210,
  lengthSlack: 90,
  /** What each part counts for in the score; they add up to 1. */
  weights: {
    beat: 0.2,
    tempo: 0.15,
    sections: 0.1,
    layers: 0.2,
    change: 0.15,
    rides: 0.15,
    length: 0.05,
  },
} as const;

export interface LayerAudition {
  readonly role: Role;
  /** The share of the song in which it plays, 0–1. */
  readonly presence: number;
  /** How many times it comes in. */
  readonly entries: number;
  /** How much its level changes over the song, 0–1: 0 for a layer that plays evenly throughout. */
  readonly change: number;
}

export interface Audition {
  readonly name: string;
  readonly durationSec: number;
  readonly tempo: number;
  /** How even the beat is, 0–1 (`Analysis.beatConfidence`). */
  readonly beat: number;
  /** How well the tempo holds over the song, 0–1. */
  readonly tempoStability: number;
  readonly sections: number;
  readonly layerSource: Analysis['layerSource'];
  readonly layers: readonly LayerAudition[];
  /** How many rides were made, how many were good, and what the ride check said of the others. */
  readonly rides: number;
  readonly goodRides: number;
  readonly complaints: readonly string[];
  /** 0–1, for ranking: higher suits the game better. */
  readonly score: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

/**
 * How well the tempo holds, 0–1: 1 less the spread of the local beat length (the median gap over
 * each run of `tempoWindow` beats) as a share of the usual one. A song that speeds up by a tenth
 * scores 0.9; too few beats to tell scores 0.
 */
export function tempoStability(beats: readonly number[]): number {
  const gaps = beats.slice(1).map((beat, i) => beat - (beats[i] ?? 0));
  if (gaps.length < 2) return 0;
  const usual = median(gaps);
  if (usual <= 0) return 0;
  let least = Infinity;
  let most = 0;
  for (let from = 0; from < gaps.length; from += AUDITION.tempoWindow) {
    const run = gaps.slice(from, from + AUDITION.tempoWindow);
    // A short last run is too few gaps to give a tempo of its own.
    if (run.length < AUDITION.tempoWindow / 2 && from > 0) break;
    const local = median(run);
    least = Math.min(least, local);
    most = Math.max(most, local);
  }
  return clamp01(1 - (most - least) / usual);
}

/** One layer's part in the arrangement: how much of the song it plays in and how it changes. */
export function layerAudition(layer: Layer, durationSec: number): LayerAudition {
  let played = 0;
  for (const [start, end] of layer.active)
    played += Math.min(end, durationSec) - Math.max(start, 0);
  // Its level, span by span: its envelope while it plays, nothing while it rests.
  const size = AUDITION.changeWindow * ENV_RATE;
  const levels: number[] = [];
  for (let from = 0; from + size <= layer.env.length; from += size) {
    let sum = 0;
    for (let i = from; i < from + size; i++) {
      if (isActive(layer, i / ENV_RATE)) sum += layer.env[i] ?? 0;
    }
    levels.push(sum / size / 255);
  }
  const mean = levels.reduce((sum, level) => sum + level, 0) / (levels.length || 1);
  const spread = Math.sqrt(
    levels.reduce((sum, level) => sum + (level - mean) ** 2, 0) / (levels.length || 1),
  );
  return {
    role: layer.role,
    presence: durationSec > 0 ? clamp01(played / durationSec) : 0,
    entries: layer.active.length,
    change: clamp01(spread / AUDITION.changeFull),
  };
}

/** 1 inside the wanted length, falling to 0 over `lengthSlack` either side. */
function lengthMark(durationSec: number): number {
  const { lengthFrom, lengthTo, lengthSlack } = AUDITION;
  if (durationSec < lengthFrom) return clamp01(1 - (lengthFrom - durationSec) / lengthSlack);
  return clamp01(1 - (durationSec - lengthTo) / lengthSlack);
}

/**
 * A candidate's audition. `rideProblems` holds, for each ride made of it, what `checkRide` said:
 * an empty list for a good ride.
 */
export function audition(
  name: string,
  analysis: Analysis,
  rideProblems: readonly (readonly string[])[],
): Audition {
  const layers = analysis.layers.map((layer) => layerAudition(layer, analysis.durationSec));
  const present = layers.filter((layer) => layer.presence >= AUDITION.present);
  // The arrangement is as rich as its most changing layers, up to the number wanted.
  const changing = present
    .map((layer) => layer.change)
    .toSorted((a, b) => b - a)
    .slice(0, AUDITION.layersWanted);
  const change = changing.reduce((sum, value) => sum + value, 0) / AUDITION.layersWanted;
  const good = rideProblems.filter((problems) => problems.length === 0).length;
  const stability = tempoStability(analysis.beats);
  const w = AUDITION.weights;
  const score =
    w.beat * clamp01(analysis.beatConfidence) +
    w.tempo * stability +
    w.sections * clamp01(analysis.sections.length / AUDITION.sectionsWanted) +
    w.layers * clamp01(present.length / AUDITION.layersWanted) +
    w.change * change +
    w.rides * (rideProblems.length > 0 ? good / rideProblems.length : 0) +
    w.length * lengthMark(analysis.durationSec);
  return {
    name,
    durationSec: analysis.durationSec,
    tempo: analysis.tempo,
    beat: clamp01(analysis.beatConfidence),
    tempoStability: stability,
    sections: analysis.sections.length,
    layerSource: analysis.layerSource,
    layers,
    rides: rideProblems.length,
    goodRides: good,
    complaints: [...new Set(rideProblems.flat())],
    score,
  };
}

/** The candidates best first; equal scores in name order, so the report is the same every run. */
export function ranked(auditions: readonly Audition[]): Audition[] {
  return auditions.toSorted((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** The report's heading, to go over `auditionLine`s. */
export const AUDITION_HEADING =
  'score  beat  tempo  bpm  sect  length  rides  song: layers (share of the song playing, change)';

/** One candidate as a line of the report. */
export function auditionLine(a: Audition): string {
  const minutes = `${Math.floor(a.durationSec / 60)}:${String(Math.round(a.durationSec) % 60).padStart(2, '0')}`;
  const layers = a.layers
    .map((layer) => `${layer.role} ${Math.round(layer.presence * 100)}% ${layer.change.toFixed(2)}`)
    .join(', ');
  return [
    a.score.toFixed(2).padStart(5),
    a.beat.toFixed(2).padStart(5),
    a.tempoStability.toFixed(2).padStart(6),
    String(Math.round(a.tempo)).padStart(4),
    String(a.sections).padStart(5),
    minutes.padStart(7),
    `${a.goodRides}/${a.rides}`.padStart(6),
    ` ${a.name}:`,
    `${layers}${a.layerSource === 'spectral' ? ' (heard in the spectrum)' : ''}`,
  ].join(' ');
}
