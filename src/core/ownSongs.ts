/**
 * A player's own songs (ADR 11): what a recording must be to be taken in, what it is called in
 * the library, and what the device keeps of it.
 */
import type { Corrections } from './corrections.ts';
import { songIdOf, type SongEntry } from './library.ts';
import type { Analysis, RideCourse } from './types.ts';

export const IMPORT_LIMITS = {
  /** Seconds: shorter than this there is no song to ride. */
  minSec: 45,
  /** Seconds: longer than this the analysis and its memory are more than a phone should be asked for. */
  maxSec: 480,
} as const;

/** Every own song's id starts with this; no built song's does. */
export const OWN_PREFIX = 'own-';

export const isOwnId = (id: string): boolean => id.startsWith(OWN_PREFIX);

/** Why a recording of this length cannot be taken in, in plain words; null when it can. */
export function lengthProblem(durationSec: number): string | null {
  if (!(durationSec >= IMPORT_LIMITS.minSec)) {
    return `That is too short to ride: it needs at least ${IMPORT_LIMITS.minSec} seconds of sound.`;
  }
  if (durationSec > IMPORT_LIMITS.maxSec) {
    return `That is too long: the longest song that can be added is ${IMPORT_LIMITS.maxSec / 60} minutes.`;
  }
  return null;
}

/** What to say when a file is not sound the browser can read. */
export const NOT_SOUND =
  'That file is not sound this device can read. Try an MP3, M4A or WAV file.';

/** A song's title from its file's name: the name without its ending, tidied. */
export function titleOf(fileName: string): string {
  const plain = fileName
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[_\s]+/g, ' ')
    .trim();
  return plain || 'My song';
}

/** An id for a new own song called `fileName`, unlike every id in `taken`. */
export function ownIdOf(fileName: string, taken: readonly string[]): string {
  const base = `${OWN_PREFIX}${songIdOf(titleOf(fileName))}`.slice(0, 60);
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** What is kept of an own song beside its sound and its place in the list. */
export interface OwnRides {
  readonly id: string;
  /** Kept so that a correction makes the rides again without hearing the song again. */
  readonly analysis: Analysis;
  /** The song's own seed, before any remix. */
  readonly seed: number;
  /** What the player put right; the rides are made from the analysis with these applied. */
  readonly corrections?: Corrections;
  /** One ride for each intensity, lowest first. */
  readonly rides: readonly RideCourse[];
  /** What the ride check said of each ride; empty lists when all are good to ride. */
  readonly problems: readonly (readonly string[])[];
}

/** An own song's place in the list. */
export function ownEntry(
  id: string,
  title: string,
  durationSec: number,
): SongEntry & { own: true } {
  return { id, title, artist: '', durationSec, intensities: [0, 1, 2], own: true };
}

/** The own songs in `value` (what the device kept), anything else left out. */
export function ownSongList(value: unknown): SongEntry[] {
  if (!Array.isArray(value)) return [];
  const songs: SongEntry[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, title, durationSec } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || !isOwnId(id)) continue;
    if (typeof title !== 'string' || title === '') continue;
    if (typeof durationSec !== 'number' || !(durationSec > 0)) continue;
    if (!songs.some((song) => song.id === id)) songs.push(ownEntry(id, title, durationSec));
  }
  return songs;
}

/**
 * The name of a file the phone handed the app by its address ("Open in Surf a Song"), or null
 * when the address is not a file's: only `file:` and `content:` addresses are taken.
 */
export function openedFileName(address: string): string | null {
  if (!/^(file|content):/i.test(address)) return null;
  const path = address.replace(/[?#].*$/, '');
  const last = path.slice(path.lastIndexOf('/') + 1);
  try {
    // A document's address may carry its whole path, escaped, as its last part.
    const plain = decodeURIComponent(last);
    return plain.slice(Math.max(plain.lastIndexOf('/'), plain.lastIndexOf(':')) + 1) || 'My song';
  } catch {
    return last || 'My song';
  }
}
