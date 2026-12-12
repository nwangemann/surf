import { describe, expect, it } from 'vitest';
import { renderSong, type Song } from '../../testset/song';
import { SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import type { Intensity } from '../types';
import { checkRide } from './check';
import { compile } from './index';

const rush = SONGS.find((song) => song.id === 'synth-02-rush');
if (!rush) throw new Error('no rush');

/** Rush re-tempoed: launches at fast tempos once caught the rider past the lip (ADR 24). */
const fast: readonly Song[] = [
  { ...rush, id: 'rush-165', bpm: 165 },
  { ...rush, id: 'rush-174-twice', bpm: 174, sections: [...rush.sections, ...rush.sections] },
];

describe('launches at fast tempos', () => {
  it.each(fast)('$id rides cleanly at intensities 1 and 2', (song) => {
    const analysis = analysisOfSong(renderSong(song));
    for (const intensity of [1, 2] as Intensity[]) {
      const ride = compile(analysis, { id: song.id, title: 'x', artist: 'x', seed: 5, intensity });
      expect(checkRide(ride), `intensity ${intensity}`).toEqual([]);
    }
  });
});
