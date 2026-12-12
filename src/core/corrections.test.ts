import { describe, expect, it } from 'vitest';
import { checkRide } from './compile/check';
import { compile } from './compile/index';
import {
  corrected,
  CORRECTION,
  firstCorrections,
  isUnsure,
  nudged,
  readCorrections,
  seedFor,
  type Corrections,
} from './corrections';
import { analysisOfSong } from '../testset/truthAnalysis';
import { renderSong } from '../testset/song';
import { SONGS } from '../testset/songs';

const analysis = analysisOfSong(renderSong(SONGS[0]!));
const none = firstCorrections(analysis);
const gaps = (beats: readonly number[]) => beats.slice(1).map((beat, i) => beat - beats[i]!);

describe('a player’s corrections to their song’s analysis', () => {
  it('start as none for a song with a steady beat, and change nothing', () => {
    expect(isUnsure(analysis)).toBe(false);
    expect(none).toEqual({ beatShiftMs: 0, tempo: 1, remix: 0, freeFlow: false });
    expect(corrected(analysis, none)).toBe(analysis);
    expect(seedFor(7, 0)).toBe(7);
  });

  it('move every beat by the shift, and no further than the limit', () => {
    const later = corrected(analysis, nudged(none, 3));
    expect(later.beats[10]! - analysis.beats[10]!).toBeCloseTo((3 * CORRECTION.nudgeMs) / 1000);
    expect(later.downbeats).toEqual(analysis.downbeats);
    expect(nudged(none, 1000).beatShiftMs).toBe(CORRECTION.maxShiftMs);
    expect(nudged(none, -1000).beatShiftMs).toBe(-CORRECTION.maxShiftMs);
    expect(Math.min(...corrected(analysis, nudged(none, -30)).beats)).toBeGreaterThanOrEqual(0);
  });

  it('halve and double the tempo, with bars still starting where a bar started', () => {
    const half = corrected(analysis, { ...none, tempo: 0.5 });
    const double = corrected(analysis, { ...none, tempo: 2 });
    expect(half.tempo).toBe(analysis.tempo / 2);
    expect(double.tempo).toBe(analysis.tempo * 2);
    expect(half.beats.length).toBeCloseTo(analysis.beats.length / 2, -1);
    expect(double.beats.length).toBe(analysis.beats.length * 2 - 1);
    const firstBar = analysis.beats[analysis.downbeats[0]!]!;
    for (const grid of [half, double]) {
      expect(grid.downbeats.map((i) => grid.beats[i])).toContain(firstBar);
      expect(new Set(gaps(grid.downbeats))).toEqual(new Set([grid.beatsPerBar]));
      for (const gap of gaps(grid.beats)) expect(gap).toBeGreaterThan(0);
    }
  });

  it('give a new seed for each remix, the same one each time', () => {
    const seeds = [0, 1, 2, 3].map((remix) => seedFor(7, remix));
    expect(new Set(seeds).size).toBe(4);
    expect(seedFor(7, 2)).toBe(seeds[2]);
  });

  it('offer an even grid when the beat is unsure', () => {
    const shaky = { ...analysis, beatConfidence: 0.2, tempo: 300 };
    expect(isUnsure(shaky)).toBe(true);
    expect(firstCorrections(shaky).freeFlow).toBe(true);
    const free = corrected(shaky, firstCorrections(shaky));
    expect(free.tempo).toBe(75);
    for (const gap of gaps(free.beats)) expect(gap).toBeCloseTo(0.8);
    expect(free.beats.at(-1)).toBeLessThan(shaky.durationSec);
    expect(free.downbeats[0]).toBe(0);
  });

  it('make rides that pass the ride check, whatever is corrected', () => {
    // A song heard at twice its tempo is the one that wants halving, and the other way about.
    const heardDouble = corrected(analysis, { ...none, tempo: 2 });
    const heardHalf = corrected(analysis, { ...none, tempo: 0.5 });
    const tried: (readonly [typeof analysis, Corrections])[] = [
      [heardDouble, { ...none, tempo: 0.5 }],
      [heardHalf, { ...none, tempo: 2 }],
      [analysis, { ...none, beatShiftMs: -120 }],
      [analysis, { ...none, remix: 2 }],
      [analysis, { ...none, freeFlow: true }],
    ];
    for (const [heard, corrections] of tried) {
      const ride = compile(corrected(heard, corrections), {
        id: 'own-test',
        title: 'Test',
        artist: '',
        seed: seedFor(7, corrections.remix),
        intensity: 1,
      });
      expect(checkRide(ride), JSON.stringify(corrections)).toEqual([]);
    }
    const again = corrected(heardDouble, { ...none, tempo: 0.5 });
    expect(again.beats).toEqual(analysis.beats);
    expect(again.downbeats).toEqual(analysis.downbeats);
  });

  it('are read back as untrusted data', () => {
    expect(readCorrections(undefined, analysis)).toEqual(none);
    expect(
      readCorrections({ beatShiftMs: 9999, tempo: 3, remix: -1, freeFlow: 'yes' }, analysis),
    ).toEqual(none);
    const kept = { beatShiftMs: -40, tempo: 2, remix: 3, freeFlow: false };
    expect(readCorrections(kept, analysis)).toEqual(kept);
  });
});
