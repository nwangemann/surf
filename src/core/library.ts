/**
 * The songs there are to ride. `npm run courses` writes a list of the rides it built beside them
 * (`tracks/index.json`); where there is none, the one ride the app carries inside it is the whole
 * library. The list is read as untrusted data: anything in it that is not a song is left out.
 */
import type { Intensity } from './types.ts';

export interface SongEntry {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly durationSec: number;
  /** The intensities a ride of it was built at, lowest first. */
  readonly intensities: readonly Intensity[];
  /** The ride the app carries inside it, which needs no file but the song's sound. */
  readonly builtIn?: boolean;
  /** A song the player added: its sound and rides are kept on the device (ADR 11). */
  readonly own?: boolean;
  /** The look of its world (ADR 23). */
  readonly theme?: string;
  /** Its place in the library; a song without one comes after every song with one. */
  readonly order?: number;
}

/** The fixture ride of synthetic song 1 (`src/core/__fixtures__/sunrise.ride.json`). */
export const BUILT_IN: SongEntry = {
  id: 'synth-01-sunrise',
  title: 'Sunrise',
  artist: 'Synthetic',
  durationSec: 98,
  intensities: [1],
  builtIn: true,
};

/** What each intensity is called where one is chosen. */
export const INTENSITY_NAMES: readonly string[] = ['Calm', 'Flowing', 'Wild'];

const isIntensity = (value: unknown): value is Intensity =>
  value === 0 || value === 1 || value === 2;

function entryOf(value: unknown): SongEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, title, artist, durationSec, intensities, theme, order } = value as Record<
    string,
    unknown
  >;
  // An id that starts "own-" belongs to a song the player added, never to a built one.
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || id.startsWith('own-')) return null;
  if (typeof title !== 'string' || title === '') return null;
  if (typeof durationSec !== 'number' || !(durationSec > 0)) return null;
  if (!Array.isArray(intensities)) return null;
  const built = [0, 1, 2].filter((n) => intensities.includes(n)).filter(isIntensity);
  if (built.length === 0) return null;
  return {
    id,
    title,
    artist: typeof artist === 'string' ? artist : '',
    durationSec,
    intensities: built,
    ...(typeof theme === 'string' ? { theme } : {}),
    ...(typeof order === 'number' && Number.isFinite(order) ? { order } : {}),
  };
}

/**
 * The library from what `tracks/index.json` held (`null` when there was none): its songs in its
 * order, each id once, or the built-in ride alone when it names none.
 */
export function songList(index: unknown): readonly SongEntry[] {
  const songs: SongEntry[] = [];
  if (Array.isArray(index)) {
    for (const value of index) {
      const entry = entryOf(value);
      if (entry && !songs.some((song) => song.id === entry.id)) songs.push(entry);
    }
  }
  return songs.length > 0 ? songs : [BUILT_IN];
}

/** The intensity every downhill ride is made from (ADR 30): the wildest built ride. */
export const DOWNHILL_INTENSITY: Intensity = 2;

/** The intensity a song is ridden at when `wanted` is asked for: the nearest it was built at. */
export function intensityFor(song: SongEntry, wanted: Intensity): Intensity {
  let best = song.intensities[0] ?? 1;
  for (const built of song.intensities) {
    if (Math.abs(built - wanted) < Math.abs(best - wanted)) best = built;
  }
  return best;
}

/** A song's length as minutes and seconds: 98 is "1:38". */
export function lengthLabel(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** The list with `built` put in: a song already listed is replaced where it stands. */
export function mergeIndex(index: unknown, built: readonly SongEntry[]): readonly SongEntry[] {
  const songs = Array.isArray(index)
    ? index.map(entryOf).filter((entry): entry is SongEntry => entry !== null)
    : [];
  for (const entry of built) {
    const at = songs.findIndex((song) => song.id === entry.id);
    if (at < 0) songs.push(entry);
    else songs[at] = entry;
  }
  return songs;
}

/** An id of the repository's own songs: `synth-01-sunrise`, `pack-06-slowjam`. */
const REPOSITORY_ID = /^(synth|pack)-\d{2}-[a-z0-9-]+$/;

/**
 * The listed songs the repository no longer has: those not in `current` that were built from it
 * (`known`, the songs the build remembers) or carry one of its ids. A recording built from a file
 * is neither, and stays.
 */
export function removedSongs(
  songs: readonly SongEntry[],
  current: readonly string[],
  known: readonly string[],
): SongEntry[] {
  return songs.filter(
    (song) =>
      !song.builtIn &&
      !current.includes(song.id) &&
      (known.includes(song.id) || REPOSITORY_ID.test(song.id)),
  );
}

/**
 * The songs in library order: by `order`, then by id. A song without a place (the two synthetic
 * songs) comes after every song with one, so the pack leads the list.
 */
export function byOrder(songs: readonly SongEntry[]): SongEntry[] {
  return songs.toSorted(
    (a, b) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** A song's id from a file's name: lower case, with everything but letters and digits as hyphens. */
export function songIdOf(name: string): string {
  const plain = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return plain || 'song';
}
