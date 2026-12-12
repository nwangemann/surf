// Write the fixture ride the surfaces, the ride and the game are developed against: synthetic
// song 1 with its true beats and stems, a gently winding path, and its four stems as four ribbons.
// It is not made by the course generator and does not change with it.
// Usage: npm run fixture
import { writeFileSync } from 'node:fs';
import { layersFromStems, frameEnergy } from '../src/analysis/layers.ts';
import { layoutRibbons } from '../src/core/compile/ribbons.ts';
import { bytesToBase64, checkCourse } from '../src/core/course.ts';
import { hueForKey } from '../src/core/palette.ts';
import { jumpBeatsFor, TUNING } from '../src/core/tuning.ts';
import { DIST_RATE, SPINE_STEP, type RideCourse, type Tier } from '../src/core/types.ts';
import { renderSong } from '../src/testset/song.ts';
import { SONGS } from '../src/testset/songs.ts';
import { encodeWav } from '../src/testset/wav.ts';
import { writeSong } from './encode-aac.ts';

const song = SONGS[0];
if (!song) throw new Error('No synthetic song');
const rendered = renderSong(song);
const { truth } = rendered;
const beat = 60 / truth.bpm;
const round = (v: number, places: number) => Number(v.toFixed(places));

// Speed follows each section's level, eased over two seconds so it never jumps.
const levelAt = (t: number) => truth.levels.find((l) => t >= l.start && t < l.end)?.level ?? 0;
const count = Math.ceil(truth.duration * DIST_RATE) + 1;
const dist: number[] = [0];
let speed = TUNING.baseSpeed[1] ?? 17;
for (let i = 1; i < count; i++) {
  const target =
    (TUNING.baseSpeed[1] ?? 17) * (0.85 + TUNING.speedSwing * (levelAt(i / DIST_RATE) / 3));
  speed += (target - speed) * (1 / DIST_RATE / 2);
  dist.push(round((dist[i - 1] ?? 0) + speed / DIST_RATE, 2));
}
const length = dist.at(-1) ?? 0;

// A slow S-curve with a rise through each chorus and a fall after it.
const spine: number[] = [];
for (let i = 0; i < Math.ceil(length / SPINE_STEP) + 8; i++) {
  const s = i * SPINE_STEP;
  spine.push(round(0.02 * Math.sin(s / 90), 4), round(0.004 * Math.sin(s / 140), 4));
}

const layers = layersFromStems(
  rendered.roles.map((role) => ({
    role,
    samples: rendered.stems[role],
    sampleRate: rendered.sampleRate,
  })),
);
const mixEnergy = frameEnergy({ samples: rendered.mix, sampleRate: rendered.sampleRate });
const loud = Math.sqrt(Math.max(...mixEnergy));
const energy = Uint8Array.from(mixEnergy, (e) => Math.round((255 * Math.sqrt(e)) / loud));

// The song as a ride (ADR 13, ADR 14): its four true stems as four ribbons, laid out by who is
// playing. The keys play alone at the start, the band joins, the voice enters at the first chorus,
// the keys rest through the second verse, and the drums and bass leave before the end.
const courseLayers = layers.map((layer) => ({
  role: layer.role,
  env: bytesToBase64(layer.env),
  active: layer.active.map(([a, b]) => [round(a, 2), round(b, 2)] as const),
  share: round(layer.share, 4),
  onsets: layer.onsets.flatMap((o) => [round(o.t, 3), round(o.strength, 2)]),
}));
const ride: RideCourse = {
  v: 2,
  id: song.id,
  title: 'Sunrise',
  artist: 'Synthetic',
  durationSec: round(truth.duration, 3),
  seed: song.seed,
  intensity: 1,
  beats: truth.beats.map((t) => round(t, 3)),
  bars: truth.downbeats.map((_, i) => i * truth.beatsPerBar),
  jumpBeats: jumpBeatsFor(beat),
  sections: (truth.sections ?? []).map((s, i) => ({
    t0: round(s.start, 3),
    t1: round(s.end, 3),
    label: s.label,
    tier: (truth.levels[i]?.level ?? 0) as Tier,
  })),
  dist,
  spine,
  hue: hueForKey({ tonic: truth.keys[0]?.tonic ?? 0, minor: truth.keys[0]?.mode === 'minor' }),
  energy: bytesToBase64(energy),
  layers: courseLayers,
  ribbons: layoutRibbons(courseLayers, dist, beat * truth.beatsPerBar),
};
// Rounding the shares can leave them a hair off 1; that is within the check's tolerance.
const problems = checkCourse(ride);
if (problems.length > 0) throw new Error(problems.join('\n'));

writeFileSync('src/core/__fixtures__/sunrise.ride.json', `${JSON.stringify(ride)}\n`);
writeSong('public/tracks/synth-01-sunrise.wav', encodeWav(rendered.mix, rendered.sampleRate));
console.log(
  `${ride.id}: ${ride.durationSec} s, ${Math.round(length)} m, ${ride.ribbons.length} ribbons, pop ${ride.jumpBeats} beat`,
);
