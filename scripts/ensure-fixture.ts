// The fixture song is rendered, not committed. Render it if it is missing, so that a fresh
// checkout can run the dev server, the build and the browser tests without a manual step. A WAV
// from before songs were shipped as AAC gets its AAC beside it.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { aacPathOf, encodeAac } from './encode-aac.ts';

const WAV = 'public/tracks/synth-01-sunrise.wav';

if (!existsSync(WAV)) {
  console.log('Rendering the fixture song (npm run fixture)…');
  const { status } = spawnSync(process.execPath, ['scripts/build-fixture.ts'], {
    stdio: 'inherit',
  });
  process.exit(status ?? 1);
}
if (!existsSync(aacPathOf(WAV))) encodeAac(WAV);
