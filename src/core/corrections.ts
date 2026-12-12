/**
 * What a player may put right about their own song's analysis (ADR 11): the beat a little early
 * or late, the tempo heard at half or double, another roll of the dice, and, where no steady
 * beat was found, an even grid in its place. Each is applied to the analysis that was kept, so
 * only the rides are made again.
 */
import { hashString } from './rng.ts';
import type { Analysis } from './types.ts';

export interface Corrections {
  /** Every beat this many milliseconds later; earlier when negative. */
  readonly beatShiftMs: number;
  /** The tempo against the one heard: half, as heard, or double. */
  readonly tempo: 0.5 | 1 | 2;
  /** How many times the rides have been remixed: each count is another seed. */
  readonly remix: number;
  /** Ride an even grid, not the beats that were heard. */
  readonly freeFlow: boolean;
}

export const CORRECTION = {
  /** Milliseconds one press moves the beat. */
  nudgeMs: 10,
  /** The furthest the beat may be moved either way, in milliseconds. */
  maxShiftMs: 300,
  /** Below this `beatConfidence` the beat is not to be trusted, and free-flow is offered. */
  unsure: 0.6,
  /** The even grid's tempo is brought into this range by halving or doubling. */
  freeTempo: [70, 140],
} as const;

/** Whether the beat that was heard is too uneven to trust. */
export const isUnsure = (analysis: Analysis): boolean =>
  analysis.beats.length < 8 || analysis.beatConfidence < CORRECTION.unsure;

/** The corrections a song starts with: none, but free-flow when its beat is unsure. */
export function firstCorrections(analysis: Analysis): Corrections {
  return { beatShiftMs: 0, tempo: 1, remix: 0, freeFlow: isUnsure(analysis) };
}

/** `corrections` with the beat moved `presses` presses later, inside the limit. */
export function nudged(corrections: Corrections, presses: number): Corrections {
  const { nudgeMs, maxShiftMs } = CORRECTION;
  const to = corrections.beatShiftMs + presses * nudgeMs;
  return { ...corrections, beatShiftMs: Math.max(-maxShiftMs, Math.min(maxShiftMs, to)) };
}

/** The seed the rides are made from after `remix` remixes of a song whose own seed is `seed`. */
export function seedFor(seed: number, remix: number): number {
  return remix === 0 ? seed : hashString(`${seed}:${remix}`);
}

/** Every other beat, keeping the ones the bars start on. */
function halved(analysis: Analysis): Analysis {
  const first = analysis.downbeats[0] ?? 0;
  const parity = first % 2;
  const beats = analysis.beats.filter((_, i) => i % 2 === parity);
  return regrid(analysis, beats, (first - parity) / 2, analysis.tempo / 2);
}

/** A beat put half way between each two. */
function doubled(analysis: Analysis): Analysis {
  const beats: number[] = [];
  analysis.beats.forEach((beat, i) => {
    beats.push(beat);
    const next = analysis.beats[i + 1];
    if (next !== undefined) beats.push((beat + next) / 2);
  });
  return regrid(analysis, beats, (analysis.downbeats[0] ?? 0) * 2, analysis.tempo * 2);
}

/** The analysis on `beats`, with a bar starting at beat `anchor` and every bar's length from it. */
function regrid(
  analysis: Analysis,
  beats: readonly number[],
  anchor: number,
  tempo: number,
): Analysis {
  const bar = Math.max(1, Math.round(analysis.beatsPerBar));
  const downbeats: number[] = [];
  for (let i = ((anchor % bar) + bar) % bar; i < beats.length; i += bar) downbeats.push(i);
  return { ...analysis, beats, downbeats, tempo };
}

/** An even grid over the whole song, at the tempo heard brought to a comfortable one. */
function evenGrid(analysis: Analysis): Analysis {
  const [low, high] = CORRECTION.freeTempo;
  let tempo = analysis.tempo > 0 ? analysis.tempo : 100;
  while (tempo < low) tempo *= 2;
  while (tempo > high) tempo /= 2;
  const beats: number[] = [];
  for (let i = 0; (i * 60) / tempo < analysis.durationSec; i++) beats.push((i * 60) / tempo);
  return regrid(analysis, beats, 0, tempo);
}

/**
 * The analysis as corrected. Free-flow replaces the beats that were heard with an even grid, so
 * the tempo and the shift, which are about the heard beats, do not apply to it.
 */
export function corrected(analysis: Analysis, corrections: Corrections): Analysis {
  if (corrections.freeFlow) return evenGrid(analysis);
  const timed =
    corrections.tempo === 0.5
      ? halved(analysis)
      : corrections.tempo === 2
        ? doubled(analysis)
        : analysis;
  const shift = corrections.beatShiftMs / 1000;
  if (shift === 0) return timed;
  return { ...timed, beats: timed.beats.map((beat) => Math.max(0, beat + shift)) };
}

/** Corrections read back from what the device kept: anything else is no corrections. */
export function readCorrections(value: unknown, analysis: Analysis): Corrections {
  const none = firstCorrections(analysis);
  if (typeof value !== 'object' || value === null) return none;
  const { beatShiftMs, tempo, remix, freeFlow } = value as Record<string, unknown>;
  return {
    beatShiftMs:
      typeof beatShiftMs === 'number' && Math.abs(beatShiftMs) <= CORRECTION.maxShiftMs
        ? beatShiftMs
        : 0,
    tempo: tempo === 0.5 || tempo === 2 ? tempo : 1,
    remix: typeof remix === 'number' && Number.isInteger(remix) && remix >= 0 ? remix : 0,
    freeFlow: typeof freeFlow === 'boolean' ? freeFlow : none.freeFlow,
  };
}
