/**
 * A song's overrides: the few things a person changes about a generated course, kept in a small
 * JSON file beside the song so the course can be built again and come out the same.
 *
 * ```json
 * { "seed": 7, "beatShift": 0.02 }
 * ```
 *
 * - `seed`: build from this seed, not the song's own.
 * - `beatShift`: move every beat this many seconds later (earlier when negative), for a grid the
 *   analysis heard a little off.
 */
import type { Analysis } from '../types.ts';

export interface Overrides {
  readonly seed?: number;
  readonly beatShift?: number;
}

/** The value is not an overrides file. The message says what is wrong. */
export class OverridesError extends Error {
  override readonly name = 'OverridesError';
}

const fail = (why: string): never => {
  throw new OverridesError(`overrides: ${why}`);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks parsed JSON and gives it back as `Overrides`. Throws an `OverridesError` otherwise. */
export function readOverrides(value: unknown): Overrides {
  if (!isObject(value)) return fail('the file must hold one object');
  for (const key of Object.keys(value)) {
    if (!['seed', 'beatShift'].includes(key)) fail(`unknown key "${key}"`);
  }
  const { seed, beatShift } = value;
  if (seed !== undefined && !(Number.isInteger(seed) && (seed as number) >= 0)) {
    fail('"seed" must be a whole number, 0 or more');
  }
  if (beatShift !== undefined && !(typeof beatShift === 'number' && Math.abs(beatShift) <= 1)) {
    fail('"beatShift" must be a number of seconds between -1 and 1');
  }
  return {
    ...(seed === undefined ? {} : { seed: seed as number }),
    ...(beatShift === undefined ? {} : { beatShift: beatShift as number }),
  };
}

/** The analysis with every beat moved `seconds` later, none before the start of the song. */
export function shiftBeats(analysis: Analysis, seconds: number): Analysis {
  if (seconds === 0) return analysis;
  return { ...analysis, beats: analysis.beats.map((t) => Math.max(0, t + seconds)) };
}
