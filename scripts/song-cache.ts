// What `npm run courses` remembers between runs, in two parts per song id
// (node_modules/.cache/surf-songs.json): a hash of the sound (the song's description with the code
// that renders and analyses it), which decides whether the WAV, the AAC and the analysis are made
// again, and a hash of the rides (the analysis with the code that compiles it), which decides
// whether the three rides are. The analysis is kept as JSON beside the cache.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const CACHE_PATH = 'node_modules/.cache/surf-songs.json';

export const ANALYSIS_DIR = 'node_modules/.cache/surf-analysis';

/** The code that renders a song and analyses it (the core files are the ones it imports). */
export const SOUND_SOURCES = [
  'src/testset',
  'src/analysis',
  'src/core/layers.ts',
  'src/core/rng.ts',
  'src/core/types.ts',
];
/** The code that compiles an analysis into rides. */
export const RIDE_SOURCES = ['src/core'];

export interface SongCache {
  readonly sound: string;
  readonly rides: string;
}

/** Every `.ts` file under `dir` (or `dir` itself, a file) that is not a test, sorted. */
function sourcesUnder(dir: string): string[] {
  if (dir.endsWith('.ts')) return [dir];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => join(dir, name))
    .toSorted();
}

/** A hash of the code that makes every song; read once per run. */
export function codeHash(roots: readonly string[]): string {
  const hash = createHash('sha1');
  for (const file of roots.flatMap(sourcesUnder)) {
    hash.update(file);
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

/** A hash of a value (a song's description, an analysis) taken with the code that makes from it. */
export function songHash(value: unknown, code: string): string {
  return createHash('sha1').update(JSON.stringify(value)).update(code).digest('hex');
}

export function readCache(path = CACHE_PATH): Record<string, SongCache> {
  try {
    const cache: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!cache || typeof cache !== 'object') return {};
    return Object.fromEntries(
      Object.entries(cache).filter(
        (entry): entry is [string, SongCache] =>
          typeof entry[1] === 'object' &&
          entry[1] !== null &&
          typeof (entry[1] as SongCache).sound === 'string' &&
          typeof (entry[1] as SongCache).rides === 'string',
      ),
    );
  } catch {
    return {};
  }
}

export function writeCache(cache: Record<string, SongCache>, path = CACHE_PATH): void {
  if (!existsSync(dirname(path))) mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(cache, null, 2)}\n`);
}

/** The analysis kept for a song, or null when there is none. */
export function readAnalysis<T>(id: string, dir = ANALYSIS_DIR): T | null {
  try {
    return JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'), (_key, value: unknown) =>
      isBytes(value) ? new Uint8Array(Buffer.from(value.bytes, 'base64')) : value,
    ) as T;
  } catch {
    return null;
  }
}

export function writeAnalysis(id: string, analysis: unknown, dir = ANALYSIS_DIR): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${id}.json`),
    JSON.stringify(analysis, function (this: unknown, key: string, value: unknown) {
      // `value` has already been through toJSON; a Uint8Array has none, so read the raw one.
      const raw = (this as Record<string, unknown>)[key];
      return raw instanceof Uint8Array ? { bytes: Buffer.from(raw).toString('base64') } : value;
    }),
  );
}

/** Whether a parsed value is a Uint8Array as `writeAnalysis` keeps it. */
function isBytes(value: unknown): value is { bytes: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === 1 &&
    typeof (value as { bytes?: unknown }).bytes === 'string'
  );
}
