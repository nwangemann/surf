/**
 * A ride's file form (ADR 23's size budget). The long number lists of a ride (its beats, distance,
 * path, ribbons and onsets) are written as whole-number steps from one value to the next, at the
 * fewest decimal places that hold every value, which about halves the file. Unpacking gives back
 * every number exactly: a list that would not come back exactly is written as it is. A ride file
 * may hold either form, so the fixture ride and older files still read.
 */
import type { RideCourse, RideLayer, RibbonTrack } from './types.ts';

/** A packed number list: `steps` from 0 in units of 10^−`places`, each lane of `stride` apart. */
export interface PackedNumbers {
  readonly places: number;
  readonly stride?: number;
  readonly steps: readonly number[];
}

const MOST_PLACES = 6;

/** The most decimal places any value of `values` is written with, or −1 past `MOST_PLACES`. */
function placesOf(values: readonly number[]): number {
  let most = 0;
  for (const v of values) {
    const text = String(v);
    if (text.includes('e')) return -1;
    const dot = text.indexOf('.');
    const places = dot < 0 ? 0 : text.length - dot - 1;
    if (places > most) most = places;
  }
  return most > MOST_PLACES ? -1 : most;
}

/** `values` packed, or as they are when packing would not give them back exactly. */
export function packNumbers(
  values: readonly number[],
  stride = 1,
): PackedNumbers | readonly number[] {
  const places = placesOf(values);
  if (places < 0) return values;
  const scale = 10 ** places;
  const steps: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const before = i < stride ? 0 : Math.round((values[i - stride] ?? 0) * scale);
    const now = Math.round((values[i] ?? 0) * scale);
    if (!Number.isSafeInteger(now)) return values;
    steps.push(now - before);
  }
  const packed: PackedNumbers = stride === 1 ? { places, steps } : { places, stride, steps };
  const back = unpackNumbers(packed);
  for (let i = 0; i < values.length; i++) if (back[i] !== values[i]) return values;
  return packed;
}

/** The numbers `held` stands for, packed or not. */
export function unpackNumbers(held: PackedNumbers | readonly number[]): number[] {
  if (Array.isArray(held)) return held as number[];
  const { places, steps } = held as PackedNumbers;
  const stride = (held as PackedNumbers).stride ?? 1;
  const scale = 10 ** places;
  const sums = Array.from<number>({ length: stride }).fill(0);
  const out = Array.from<number>({ length: steps.length });
  for (let i = 0; i < steps.length; i++) {
    const lane = i % stride;
    sums[lane] = (sums[lane] ?? 0) + (steps[i] ?? 0);
    // Division is correctly rounded, so this is the very number the decimal text would parse to.
    out[i] = (sums[lane] ?? 0) / scale;
  }
  return out;
}

type Packable<T> = { [K in keyof T]: T[K] extends readonly number[] ? T[K] | PackedNumbers : T[K] };

/** A ride as a file holds it: any of its long lists may be packed. */
export type PackedRide = Omit<Packable<RideCourse>, 'layers' | 'ribbons'> & {
  readonly layers: readonly Packable<RideLayer>[];
  readonly ribbons: readonly Packable<RibbonTrack>[];
};

/** `ride` in its file form. */
export function packRide(ride: RideCourse): PackedRide {
  return {
    ...ride,
    beats: packNumbers(ride.beats),
    dist: packNumbers(ride.dist),
    spine: packNumbers(ride.spine, 2),
    layers: ride.layers.map((layer) => ({ ...layer, onsets: packNumbers(layer.onsets, 2) })),
    ribbons: ride.ribbons.map((ribbon) => ({
      ...ribbon,
      centre: packNumbers(ribbon.centre),
      half: packNumbers(ribbon.half),
      base: packNumbers(ribbon.base),
      rise: packNumbers(ribbon.rise),
    })),
  };
}

/** A list as a file held it, unpacked if it was packed. */
const list = (value: unknown): unknown =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && 'steps' in value
    ? unpackNumbers(value as PackedNumbers)
    : value;

/** Each of `items` with its lists named by `keys` unpacked. */
const each = (items: unknown, keys: readonly string[]): unknown =>
  Array.isArray(items)
    ? items.map((item: unknown) => {
        if (typeof item !== 'object' || item === null) return item;
        const out: Record<string, unknown> = { ...(item as Record<string, unknown>) };
        for (const key of keys) out[key] = list(out[key]);
        return out;
      })
    : items;

/** The ride a file held, packed or not. Anything else is passed through for the checks to judge. */
export function unpackRide(held: unknown): unknown {
  if (typeof held !== 'object' || held === null) return held;
  const ride = held as PackedRide;
  return {
    ...ride,
    beats: list(ride.beats),
    dist: list(ride.dist),
    spine: list(ride.spine),
    layers: each(ride.layers, ['onsets']),
    ribbons: each(ride.ribbons, ['centre', 'half', 'base', 'rise']),
  };
}
