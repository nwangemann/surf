import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { encodeWav } from '../src/testset/wav.ts';
import { aacPathOf, encodeAac, writeSong } from './encode-aac.ts';

const canEncode = ['afconvert', 'ffmpeg'].some(
  (program) => spawnSync('which', [program]).status === 0,
);

it('puts the AAC beside the WAV', () => {
  expect(aacPathOf('public/tracks/a-song.wav')).toBe('public/tracks/a-song.m4a');
});

it.skipIf(!canEncode)('writes the WAV and a much smaller MPEG-4 file beside it', () => {
  const rate = 22_050;
  const tone = Float32Array.from(
    { length: rate * 3 },
    (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate) * 0.5,
  );
  const wav = join(mkdtempSync(join(tmpdir(), 'surf-aac-')), 'tone.wav');
  writeSong(wav, encodeWav(tone, rate));
  expect(existsSync(wav)).toBe(true);
  const aac = readFileSync(aacPathOf(wav));
  // An MPEG-4 file opens with its `ftyp` box.
  expect(aac.subarray(4, 8).toString('latin1')).toBe('ftyp');
  expect(aac.byteLength).toBeLessThan(readFileSync(wav).byteLength / 4);
});

it.skipIf(!canEncode)('makes a smaller file at a lower quality', () => {
  const rate = 32_000;
  // A bright, busy sound, so the quality setting has something to spend bits on.
  let seed = 7;
  const noise = Float32Array.from({ length: rate * 3 }, () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 2 ** 32 - 0.5) * 0.5;
  });
  const wav = join(mkdtempSync(join(tmpdir(), 'surf-aac-')), 'noise.wav');
  writeSong(wav, encodeWav(noise, rate));
  const high = readFileSync(aacPathOf(wav)).byteLength;
  encodeAac(wav, 60);
  expect(readFileSync(aacPathOf(wav)).byteLength).toBeLessThan(high);
});
