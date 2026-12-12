// Render the repository's songs (the two synthetic ones and the sample pack): for each, the mix, one WAV per stem and the exact answers.
// Usage: npm run songs [-- <output folder>]   (default: testset/, which git ignores)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderSong } from '../src/testset/song.ts';
import { SONGS } from '../src/testset/songs.ts';
import { encodeWav } from '../src/testset/wav.ts';

const outDir = process.argv[2] ?? 'testset';
const started = performance.now();
for (const song of SONGS) {
  const { truth, roles, sampleRate, stems, mix } = renderSong(song);
  const dir = join(outDir, song.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'mix.wav'), encodeWav(mix, sampleRate));
  for (const role of roles) {
    writeFileSync(join(dir, `${role}.wav`), encodeWav(stems[role], sampleRate));
  }
  writeFileSync(join(dir, 'truth.json'), `${JSON.stringify(truth, null, 2)}\n`);
  console.log(`${song.id}  ${truth.duration.toFixed(1)} s  ${song.bpm} BPM`);
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`Rendered ${SONGS.length} songs to ${outDir}/ in ${seconds} s`);
