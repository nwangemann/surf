// Score the ways of finding instrument layers against the synthetic songs' true parts.
// Usage: npm run score:layers
import { scoreSong } from '../src/testset/layerScore.ts';
import { renderSong } from '../src/testset/song.ts';
import { SYNTH_SONGS } from '../src/testset/songs.ts';

const pct = (v: number) => `${(v * 100).toFixed(0)}%`.padStart(5);
for (const song of SYNTH_SONGS) {
  const rendered = renderSong(song);
  console.log(`\n${song.id} (${rendered.truth.duration.toFixed(0)} s)`);
  for (const { method, seconds, layers } of scoreSong(rendered)) {
    console.log(`  ${method}  (${seconds.toFixed(1)} s)`);
    console.log('    role     envelope  activity  onset P   R     F');
    for (const l of layers) {
      console.log(
        `    ${l.role.padEnd(8)} ${l.envelope.toFixed(2).padStart(6)}    ${pct(l.activity)}    ${pct(l.precision)} ${pct(l.recall)} ${pct(l.f)}`,
      );
    }
  }
}
