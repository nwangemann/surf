/**
 * Song time is the only clock (ADR 4). These look up, from a time in the song, where the player
 * is along the wave and where they are in the music. Nothing here simulates anything.
 */
import { DIST_RATE } from './types.ts';

/** Metres along the wave at song time `t`. Before the song it is the start; after it, the end. */
export function distanceAt(dist: ArrayLike<number>, t: number): number {
  const last = dist.length - 1;
  if (last < 0) return 0;
  const x = t * DIST_RATE;
  if (x <= 0) return dist[0] ?? 0;
  if (x >= last) return dist[last] ?? 0;
  const i = Math.floor(x);
  const a = dist[i] ?? 0;
  return a + ((dist[i + 1] ?? a) - a) * (x - i);
}

/** Forward speed in m/s at song time `t`. */
export function speedAt(dist: ArrayLike<number>, t: number): number {
  const last = dist.length - 1;
  if (last < 1) return 0;
  const i = Math.min(last - 1, Math.max(0, Math.floor(t * DIST_RATE)));
  return ((dist[i + 1] ?? 0) - (dist[i] ?? 0)) * DIST_RATE;
}

/**
 * The song time at which the player is `s` metres along the wave: the inverse of `distanceAt`.
 * Where the wave stands still, the earliest such time.
 */
export function timeAtDistance(dist: ArrayLike<number>, s: number): number {
  const last = dist.length - 1;
  if (last < 0 || s <= (dist[0] ?? 0)) return 0;
  if (s >= (dist[last] ?? 0)) return last / DIST_RATE;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((dist[mid] ?? 0) < s) lo = mid;
    else hi = mid;
  }
  const a = dist[lo] ?? 0;
  const b = dist[hi] ?? a;
  return (lo + (b > a ? (s - a) / (b - a) : 0)) / DIST_RATE;
}

/** Index of the last value at or before `t` in a sorted list, or −1. */
function lastAtOrBefore(times: ArrayLike<number>, t: number): number {
  let lo = -1;
  let hi = times.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] ?? 0) <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Where `t` is in the music, in beats: 0 at the first beat, 1.5 half-way from the second to the
 * third. Before the first beat and after the last, the nearest beat's length carries on.
 */
export function beatAt(beats: ArrayLike<number>, t: number): number {
  const n = beats.length;
  if (n === 0) return 0;
  if (n === 1) return t - (beats[0] ?? 0);
  const i = Math.min(n - 2, Math.max(0, lastAtOrBefore(beats, t)));
  const a = beats[i] ?? 0;
  const b = beats[i + 1] ?? a;
  return i + (b > a ? (t - a) / (b - a) : 0);
}

/** The song time of a position in beats: the inverse of `beatAt`. */
export function timeOfBeat(beats: ArrayLike<number>, beat: number): number {
  const n = beats.length;
  if (n === 0) return 0;
  if (n === 1) return (beats[0] ?? 0) + beat;
  const i = Math.min(n - 2, Math.max(0, Math.floor(beat)));
  const a = beats[i] ?? 0;
  return a + ((beats[i + 1] ?? a) - a) * (beat - i);
}

/** Seconds per beat around song time `t`. */
export function beatLengthAt(beats: ArrayLike<number>, t: number): number {
  const n = beats.length;
  if (n < 2) return 0.5;
  const i = Math.min(n - 2, Math.max(0, lastAtOrBefore(beats, t)));
  return (beats[i + 1] ?? 0) - (beats[i] ?? 0);
}

/** Seconds from `t` to the nearest beat or subdivision of one: negative when `t` is early. */
export function offBeat(beats: ArrayLike<number>, t: number, perBeat = 1): number {
  const position = beatAt(beats, t) * perBeat;
  const nearest = Math.round(position) / perBeat;
  return t - timeOfBeat(beats, nearest);
}
