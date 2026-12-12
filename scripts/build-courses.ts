// Build the library's rides with the generator (ADR 14): for each song, one ride at each of the
// three intensities, written with the song where the game reads them
// (public/tracks/<id>.<intensity>.json and <id>.wav, which git ignores). The game plays one at
// ?course=<id>&intensity=<0|1|2>. The songs built are listed in public/tracks/index.json, which is
// what the game's song list shows; a song already listed there is replaced where it stands. A song
// taken out of src/testset/songs.ts leaves the list and its files are deleted; a recording stays.
//
// With no --from the songs are the repository's own (src/testset/songs.ts: the two synthetic
// ones and the sample pack), analysed from their true beats and stems. A song whose description
// and rendering code are unchanged keeps its WAV, AAC and analysis; one whose analysis and
// compiling code are also unchanged keeps its rides too and is skipped (scripts/song-cache.ts);
// --force builds it anyway. The pack's styled songs are encoded at AAC
// quality 80, the old ones at 100.
//
// With --from <path> the song is a recording, analysed by ear (src/analysis/gameAnalysis.ts):
//   - an audio file: its layers are heard in its spectrum;
//   - a folder holding mix.<ext> and stems named by role (drums, bass, vocals, guitar, keys,
//     synth, as scripts/separate.sh writes them): its layers are the stems.
// 16-bit and float WAV files are read as they are; anything else is first converted to 16-bit WAV
// with afconvert (macOS). The WAV that was analysed is the one written for the game to play, so
// the beats cannot be shifted by a codec. The song's id is --id or its file name made plain; its
// title is --title or the file name, its artist --artist. --id, --title and --artist go with one
// --from only. Recordings are never committed: public/tracks is git-ignored.
//
// A song's overrides, if it has any, are read from courses/<id>.json.
// A ride with anything wrong with it (checkRide) is reported and not written.
//
// Usage: npm run courses [-- --force] [<song id> …]
//        npm run courses -- --from <file or folder> [--id <id>] [--title <t>] [--artist <a>]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { analysisOfAudio } from '../src/analysis/gameAnalysis.ts';
import { checkRide } from '../src/core/compile/check.ts';
import { compile } from '../src/core/compile/index.ts';
import { packRide } from '../src/core/packRide.ts';
import { readOverrides, type Overrides } from '../src/core/compile/overrides.ts';
import {
  byOrder,
  mergeIndex,
  removedSongs,
  songIdOf,
  type SongEntry,
} from '../src/core/library.ts';
import { hashString } from '../src/core/rng.ts';
import type { Analysis, Intensity } from '../src/core/types.ts';
import { renderSong } from '../src/testset/song.ts';
import { SONGS } from '../src/testset/songs.ts';
import { analysisOfSong } from '../src/testset/truthAnalysis.ts';
import { encodeWav } from '../src/testset/wav.ts';
import { writeSong } from './encode-aac.ts';
import { readRecording } from './recordings.ts';
import {
  codeHash,
  ANALYSIS_DIR,
  readAnalysis,
  readCache,
  RIDE_SOURCES,
  songHash,
  SOUND_SOURCES,
  writeAnalysis,
  writeCache,
} from './song-cache.ts';

const OUT = 'public/tracks';
const INTENSITIES: readonly Intensity[] = [0, 1, 2];
/** Options that take a value. */
const VALUED = ['--from', '--id', '--title', '--artist'];

const args = process.argv.slice(2);
const valuesOf = (name: string) =>
  args.flatMap((arg, i) => (arg === name && args[i + 1] !== undefined ? [args[i + 1] ?? ''] : []));
const wanted = args.filter(
  (arg, i) => !arg.startsWith('--') && !VALUED.includes(args[i - 1] ?? ''),
);
const froms = valuesOf('--from');
const unknown = wanted.filter((id) => !SONGS.some((song) => song.id === id));
if (unknown.length > 0) {
  console.error(
    `No such song: ${unknown.join(', ')}. There are: ${SONGS.map((s) => s.id).join(', ')}`,
  );
  process.exit(1);
}
if (froms.length > 1 && VALUED.slice(1).some((name) => valuesOf(name).length > 0)) {
  console.error('--id, --title and --artist go with one --from only.');
  process.exit(1);
}
function overridesOf(id: string): Overrides {
  const path = `courses/${id}.json`;
  if (!existsSync(path)) return {};
  try {
    return readOverrides(JSON.parse(readFileSync(path, 'utf8')));
  } catch (error) {
    throw new Error(`${path}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}

interface Song {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly seed: number;
  readonly analysis: Analysis;
  /** The song as the game will play it; null keeps the WAV and AAC already written. */
  readonly wav: Uint8Array | null;
  /** The AAC encoder's quality (scripts/encode-aac.ts). */
  readonly quality?: number;
  /** The look of its world and its place in the library (ADR 23). */
  readonly theme?: string;
  readonly order?: number;
}

mkdirSync(OUT, { recursive: true });
let failed = false;
const listed: SongEntry[] = [];

/** Writes a song and its rides at the three intensities; lists it if any ride was good. */
function buildSong(song: Song): void {
  const overrides = overridesOf(song.id);
  if (song.wav) writeSong(`${OUT}/${song.id}.wav`, song.wav, song.quality);
  const built: Intensity[] = [];
  for (const intensity of INTENSITIES) {
    const ride = compile(song.analysis, {
      id: song.id,
      title: song.title,
      artist: song.artist,
      seed: song.seed,
      intensity,
      overrides,
      ...(song.theme === undefined ? {} : { theme: song.theme }),
    });
    const problems = checkRide(ride);
    if (problems.length > 0) {
      failed = true;
      console.error(`${song.id}.${intensity}: not written:\n  ${problems.join('\n  ')}`);
      continue;
    }
    const json = `${JSON.stringify(packRide(ride))}\n`;
    writeFileSync(`${OUT}/${song.id}.${intensity}.json`, json);
    built.push(intensity);
    const notes = ride.layers.reduce((sum, layer) => sum + layer.onsets.length / 2, 0);
    console.log(
      `${song.id}.${intensity}: ${ride.durationSec} s, ${Math.round(ride.dist.at(-1) ?? 0)} m, ` +
        `${ride.ribbons.length} ribbons (${ride.ribbons.map((r) => r.role).join(', ')}), ` +
        `${notes} notes, ${Math.round(json.length / 1024)} kB`,
    );
  }
  if (built.length > 0) {
    listed.push({
      id: song.id,
      title: song.title,
      artist: song.artist,
      durationSec: Math.round(song.analysis.durationSec),
      intensities: built,
      ...(song.theme === undefined ? {} : { theme: song.theme }),
      ...(song.order === undefined ? {} : { order: song.order }),
    });
  }
}

for (const from of froms) {
  try {
    const recording = readRecording(from);
    const id = valuesOf('--id')[0] ?? songIdOf(recording.name);
    const analysis = analysisOfAudio(
      recording.mix,
      recording.stems ? { stems: recording.stems } : {},
    );
    console.log(
      `${id}: ${analysis.tempo.toFixed(1)} beats a minute (evenness ${analysis.beatConfidence.toFixed(2)}), ` +
        `${analysis.downbeats.length} bars of ${analysis.beatsPerBar}, ${analysis.sections.length} sections, ` +
        `layers from ${analysis.layerSource === 'stems' ? 'stems' : 'the spectrum'}`,
    );
    buildSong({
      id,
      title: valuesOf('--title')[0] ?? recording.name,
      artist: valuesOf('--artist')[0] ?? '',
      seed: hashString(id),
      analysis,
      wav: recording.bytes,
    });
  } catch (error) {
    failed = true;
    console.error(error instanceof Error ? error.message : String(error));
  }
}

/** The index as it stands, to keep a skipped song listed. */
function readIndex(): unknown {
  try {
    return JSON.parse(readFileSync(`${OUT}/index.json`, 'utf8'));
  } catch {
    return null;
  }
}

const force = args.includes('--force');
const cache = readCache();
const soundCode = codeHash(SOUND_SOURCES);
const rideCode = codeHash(RIDE_SOURCES);
const indexBefore = mergeIndex(readIndex(), []);

for (const song of SONGS) {
  if (wanted.length > 0 ? !wanted.includes(song.id) : froms.length > 0) continue;
  const sound = songHash(song, soundCode);
  const entry = indexBefore.find((listedSong) => listedSong.id === song.id);
  const kept = readAnalysis<Analysis>(song.id);
  const soundKept =
    !force &&
    kept !== null &&
    cache[song.id]?.sound === sound &&
    existsSync(`${OUT}/${song.id}.wav`) &&
    existsSync(`${OUT}/${song.id}.m4a`);
  const rides = soundKept && kept ? songHash(kept, rideCode) : null;
  const ridesKept =
    soundKept &&
    cache[song.id]?.rides === rides &&
    entry !== undefined &&
    entry.intensities.every((intensity) => existsSync(`${OUT}/${song.id}.${intensity}.json`));
  if (ridesKept) {
    console.log(`${song.id}: unchanged, skipped (--force builds it)`);
    continue;
  }
  const failedBefore: boolean = failed;
  failed = false;
  let analysis: Analysis;
  let wav: Uint8Array | null = null;
  if (soundKept && kept) {
    analysis = kept;
    console.log(`${song.id}: sound unchanged, rides made again`);
  } else {
    const rendered = renderSong(song);
    analysis = analysisOfSong(rendered);
    wav = encodeWav(rendered.mix, rendered.sampleRate);
    writeAnalysis(song.id, analysis);
  }
  buildSong({
    id: song.id,
    title: song.title,
    artist: song.style?.artist ?? 'Synthetic',
    seed: song.seed,
    analysis,
    wav,
    quality: song.style ? 80 : 100,
    ...(song.style ? { theme: song.style.theme, order: song.style.order } : {}),
  });
  // Only a song whose every ride was good is remembered as built.
  if (failed) delete cache[song.id];
  else cache[song.id] = { sound, rides: songHash(analysis, rideCode) };
  failed ||= failedBefore;
}
// A song taken out of the repository leaves the list, with its sound, rides and cached analysis.
const removed = removedSongs(
  mergeIndex(readIndex(), listed),
  SONGS.map((song) => song.id),
  Object.keys(cache),
);
for (const song of removed) {
  const files = [
    `${song.id}.wav`,
    `${song.id}.m4a`,
    ...INTENSITIES.map((n) => `${song.id}.${n}.json`),
  ];
  for (const file of files) rmSync(`${OUT}/${file}`, { force: true });
  rmSync(join(ANALYSIS_DIR, `${song.id}.json`), { force: true });
  delete cache[song.id];
  console.log(`${song.id}: no longer a song here, taken off the list`);
}
writeCache(cache);
if (listed.length > 0 || removed.length > 0) {
  const path = `${OUT}/index.json`;
  const gone = new Set(removed.map((song) => song.id));
  const songs = mergeIndex(readIndex(), listed).filter((song) => !gone.has(song.id));
  writeFileSync(path, `${JSON.stringify(byOrder(songs), null, 2)}\n`);
}
process.exit(failed ? 1 : 0);
