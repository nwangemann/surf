// Reading recordings for the scripts that analyse them (build-courses, audition): an audio file,
// or a folder holding mix.<ext> and stems named by role (drums, bass, vocals, guitar, keys, synth,
// as scripts/separate.sh writes them). 16-bit and float WAV files are read as they are; anything
// else is first converted to 16-bit WAV with afconvert (macOS).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import type { Stem } from '../src/analysis/layers.ts';
import type { MixAudio } from '../src/analysis/spectral.ts';
import { ROLES } from '../src/core/layers.ts';
import { decodeWav, type DecodedWav } from '../src/testset/wav.ts';

/** The kinds of audio file looked for. */
const EXTENSIONS = ['wav', 'flac', 'm4a', 'mp3', 'aiff', 'aif'];

/** A WAV file's bytes and samples; anything the reader cannot take goes through afconvert first. */
function readAudio(path: string): { bytes: Uint8Array; audio: DecodedWav } {
  if (extname(path).toLowerCase() === '.wav') {
    const bytes = readFileSync(path);
    try {
      return { bytes, audio: decodeWav(bytes) };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const made = join(mkdtempSync(join(tmpdir(), 'surf-')), 'audio.wav');
  try {
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', path, made], { stdio: 'pipe' });
  } catch (error) {
    throw new Error(`${path}: could not be converted to WAV with afconvert`, { cause: error });
  }
  const bytes = readFileSync(made);
  return { bytes, audio: decodeWav(bytes) };
}

const monoOf = ({ channels }: DecodedWav): Float32Array => {
  const [first, ...rest] = channels;
  if (!first) throw new Error('no audio');
  if (rest.length === 0) return first;
  return first.map(
    (value, i) => rest.reduce((sum, c) => sum + (c[i] ?? 0), value) / channels.length,
  );
};

export interface Recording {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly mix: MixAudio;
  readonly stems?: Stem[];
}

/** A recording from a file, or from a folder of a mix and its stems. */
export function readRecording(path: string): Recording {
  if (!existsSync(path)) throw new Error(`${path}: no such file or folder`);
  const folder = statSync(path).isDirectory();
  const find = (stem: string) =>
    EXTENSIONS.map((ext) => join(path, `${stem}.${ext}`)).find((file) => existsSync(file));
  const mixPath = folder ? find('mix') : path;
  if (!mixPath) throw new Error(`${path}: a folder needs a mix.wav (or .flac, .m4a, .mp3, .aiff)`);
  const { bytes, audio } = readAudio(mixPath);
  const [left, right] = audio.channels;
  if (!left) throw new Error(`${mixPath}: no audio`);
  const mix: MixAudio = { left, ...(right ? { right } : {}), sampleRate: audio.sampleRate };
  // A file called "mix" is named after the folder it lies in.
  const own = basename(path, folder ? '' : extname(path));
  const name = !folder && own.toLowerCase() === 'mix' ? basename(join(path, '..')) : own;
  if (!folder) return { name, bytes, mix };
  const stems: Stem[] = [];
  for (const role of ROLES) {
    const file = find(role);
    if (!file) continue;
    const stem = readAudio(file).audio;
    const samples = monoOf(stem);
    const seconds = samples.length / stem.sampleRate;
    if (Math.abs(seconds - left.length / audio.sampleRate) > 0.5) {
      throw new Error(`${file}: ${seconds.toFixed(1)} s long, not the length of the mix`);
    }
    stems.push({ role, samples, sampleRate: stem.sampleRate });
  }
  return stems.length > 0 ? { name, bytes, mix, stems } : { name, bytes, mix };
}

const isAudio = (name: string) => EXTENSIONS.includes(extname(name).slice(1).toLowerCase());
const hasMix = (path: string) => EXTENSIONS.some((ext) => existsSync(join(path, `mix.${ext}`)));

/**
 * The recordings in a folder of candidates: each audio file in it, and each folder in it that
 * holds a mix. A folder that itself holds a mix is the one recording.
 */
export function recordingsIn(folder: string): string[] {
  if (!existsSync(folder)) throw new Error(`${folder}: no such file or folder`);
  if (!statSync(folder).isDirectory()) return [folder];
  if (hasMix(folder)) return [folder];
  return readdirSync(folder)
    .filter((name) => !name.startsWith('.'))
    .map((name) => join(folder, name))
    .filter((path) => (statSync(path).isDirectory() ? hasMix(path) : isAudio(path)))
    .toSorted();
}
