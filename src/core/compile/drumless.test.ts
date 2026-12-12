import { describe, expect, it } from 'vitest';
import { renderSong, type Song } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import type { Intensity } from '../types';
import { checkRide } from './check';
import { compile } from './index';

/** The old songs with the drums taken out of every section: a ride with no drums at all. */
const drumless: readonly Song[] = SYNTH_SONGS.map((song) => ({
  ...song,
  id: `${song.id}-drumless`,
  sections: song.sections.map((section) => ({
    ...section,
    roles: section.roles.filter((role) => role !== 'drums'),
  })),
}));

describe('a ride with no drums', () => {
  it.each(drumless)('$id compiles, keeps its launches and passes the check', (song) => {
    const analysis = analysisOfSong(renderSong(song));
    for (const intensity of [0, 1, 2] as Intensity[]) {
      const ride = compile(analysis, { id: song.id, title: 'x', artist: 'x', seed: 5, intensity });
      expect(checkRide(ride), `intensity ${intensity}`).toEqual([]);
      const lifts = ride.lifts ?? [];
      expect(lifts.some((one) => one.kind === 'launch')).toBe(true);
      expect(lifts.some((one) => one.kind === 'drum')).toBe(false);
    }
  });
});
