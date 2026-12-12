// Songs are shipped as AAC in an MPEG-4 file (`.m4a`), about a sixth of the WAV's size, because
// the song is most of a first visit's wait. The WAV stays beside it for the tools that read the
// samples themselves (the import tests, the library test); the build leaves it out
// (scripts/songs-plugin.ts). AAC is encoded by
// `afconvert` on a Mac and by `ffmpeg` elsewhere; both write the encoder's delay into the file,
// so browsers trim it and the sound starts on the song clock's zero.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/** The `.m4a` that goes beside a `.wav`. */
export const aacPathOf = (wavPath: string) => wavPath.replace(/\.wav$/i, '.m4a');

/** The ways to encode, in the order they are tried: a program and its arguments. */
function encoders(from: string, to: string, quality: number): [string, string[]][] {
  // ffmpeg's encoder takes a bit rate: 96 kb/s at the top quality, scaled down with it.
  const bitRate = `${Math.round((96 * quality) / 100)}k`;
  return [
    // Variable bit rate at a fixed quality: about 60 kb/s for the mono test songs at 100.
    ['afconvert', ['-f', 'm4af', '-d', 'aac', '-s', '3', '-u', 'vbrq', String(quality), from, to]],
    ['ffmpeg', ['-y', '-loglevel', 'error', '-i', from, '-c:a', 'aac', '-b:a', bitRate, to]],
  ];
}

/**
 * Encodes the WAV at `wavPath` to AAC beside it and returns the new file's path. `quality` is
 * the encoder's variable-bit-rate quality, 0 to 127: the old songs use 100, the sample pack's
 * 32 kHz songs 80 (about the same size, ADR 23).
 */
export function encodeAac(wavPath: string, quality = 100): string {
  const to = aacPathOf(wavPath);
  const tried: string[] = [];
  for (const [program, args] of encoders(wavPath, to, quality)) {
    const run = spawnSync(program, args, { encoding: 'utf8' });
    if (run.status === 0) return to;
    tried.push(
      `${program}: ${run.error ? 'not found' : run.stderr.trim() || `exit ${run.status}`}`,
    );
  }
  throw new Error(
    `Could not encode ${wavPath} to AAC. It needs afconvert (macOS) or ffmpeg.\n${tried.join('\n')}`,
  );
}

/** Writes a song as WAV and as AAC beside it. */
export function writeSong(wavPath: string, wav: Uint8Array, quality = 100): void {
  writeFileSync(wavPath, wav);
  encodeAac(wavPath, quality);
}
