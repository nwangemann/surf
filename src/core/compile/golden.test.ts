import { expect, it } from 'vitest';
import { renderSong } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import { timeAtDistance } from '../clock';
import { hashString } from '../rng';
import { RIBBON_STEP, type Intensity, type RideCourse } from '../types';
import { checkRide } from './check';
import { compile } from './index';

/**
 * The golden rides: both synthetic songs at the three intensities, held as a short description
 * and a hash of the whole ride. A change here means the generator now makes a different ride of
 * the same song: look at it (`npm run courses`, then `?course=<id>`), and if it is meant, update
 * the snapshot with `npx vitest run src/core/compile/golden.test.ts -u`.
 */
function describeRide(ride: RideCourse) {
  const at = (t: number) => {
    // Who is out of the sea at a song time, from the left of the path to the right.
    const i = Math.round((ride.dist[Math.round(t * 10)] ?? 0) / RIBBON_STEP);
    return ride.ribbons
      .filter((ribbon) => (ribbon.rise[i] ?? 0) > 0.5)
      .toSorted((a, b) => (a.centre[i] ?? 0) - (b.centre[i] ?? 0))
      .map((ribbon) => `${ribbon.role} ${ribbon.centre[i]}±${ribbon.half[i]} up ${ribbon.base[i]}`)
      .join(' | ');
  };
  const length = ride.dist.at(-1) ?? 0;
  return {
    metres: Math.round(length),
    seconds: Number(timeAtDistance(ride.dist, length).toFixed(1)),
    popBeats: ride.jumpBeats,
    sections: ride.sections.map((s) => `${s.label} ${s.tier}`).join(', '),
    lifts: (ride.lifts ?? [])
      .map((l) => `${l.kind} ${l.t} s${l.gravity === undefined ? '' : ` g ${l.gravity}`}`)
      .join(', '),
    notes: ride.layers.map((layer) => `${layer.role} ${layer.onsets.length / 2}`).join(', '),
    world: Object.fromEntries(
      [0.1, 0.25, 0.5, 0.75, 0.95].map((share) => {
        const t = Math.round(ride.durationSec * share);
        return [`${t} s`, at(t)];
      }),
    ),
    hash: hashString(JSON.stringify(ride)).toString(16),
  };
}

it.each(SYNTH_SONGS)('makes the same rides of $id as before', (song) => {
  const analysis = analysisOfSong(renderSong(song));
  for (const intensity of [0, 1, 2] as Intensity[]) {
    const ride = compile(analysis, {
      id: song.id,
      title: song.title,
      artist: 'Synthetic',
      seed: song.seed,
      intensity,
    });
    expect(checkRide(ride)).toEqual([]);
    expect(describeRide(ride)).toMatchSnapshot(`${song.id} at intensity ${intensity}`);
  }
});
