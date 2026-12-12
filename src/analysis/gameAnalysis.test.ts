import { describe, expect, it } from 'vitest';
import { checkRide } from '../core/compile/check';
import { compile } from '../core/compile/index';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import {
  analysisOfAudio,
  barStarts,
  beatSteadiness,
  GAME_ANALYSIS_SHARES,
  GAME_ANALYSIS_STAGES,
  shareDoneAfter,
  spanBeats,
} from './gameAnalysis';

describe('the share of the analysis done after each step', () => {
  it('rises by each step\u2019s measured share of the time and ends at 1', () => {
    const total = GAME_ANALYSIS_STAGES.reduce((sum, step) => sum + GAME_ANALYSIS_SHARES[step], 0);
    expect(total).toBeCloseTo(1, 10);
    expect(shareDoneAfter('chroma')).toBeCloseTo(0.2, 10);
    expect(shareDoneAfter('beats')).toBeCloseTo(0.57, 10);
    expect(shareDoneAfter('layers')).toBe(1);
  });
});

describe('beats carried to both ends of a song', () => {
  it('go on at their own pace before the first and after the last', () => {
    const { beats, before } = spanBeats([1.1, 1.6, 2.1, 2.6], 4);
    expect(before).toBe(2);
    expect(beats.map((beat) => Math.round(beat * 10) / 10)).toEqual([
      0.1, 0.6, 1.1, 1.6, 2.1, 2.6, 3.1, 3.6,
    ]);
  });

  it('are a plain grid when none were found', () => {
    const { beats, before } = spanBeats([], 2.2);
    expect(before).toBe(0);
    expect(beats).toEqual([0, 0.5, 1, 1.5, 2]);
  });
});

describe('bar starts', () => {
  const beats = Array.from({ length: 14 }, (_, i) => 0.2 + i * 0.5);

  it('are the beats nearest the bar starts heard, carried on in whole bars', () => {
    // Heard at the sixth and tenth beats, a little off them.
    expect(barStarts(beats, [2.72, 4.68], 4)).toEqual([1, 5, 9, 13]);
  });

  it('begin at the first beat when none were heard', () => {
    expect(barStarts(beats, [], 4)).toEqual([0, 4, 8, 12]);
    expect(barStarts(beats, [], 3)).toEqual([0, 3, 6, 9, 12]);
  });
});

describe('how even the beats are', () => {
  it('is 1 for a steady beat, less for a wandering one, 0 for none', () => {
    expect(beatSteadiness([0, 0.5, 1, 1.5, 2])).toBe(1);
    expect(beatSteadiness([0, 0.5, 1.2, 1.7, 2.2])).toBe(0.75);
    expect(beatSteadiness([0, 0.5])).toBe(0);
  });
});

describe('the game’s analysis of a recording', () => {
  const rendered = SYNTH_SONGS.map((song) => renderSong(song));

  it('hears the synthetic songs as they were written, and a ride can be made of each', () => {
    for (const { truth, mix, sampleRate } of rendered) {
      const analysis = analysisOfAudio({ left: mix, sampleRate });
      expect(analysis.durationSec, truth.id).toBeCloseTo(truth.duration, 3);
      expect(Math.abs(analysis.tempo - truth.bpm), truth.id).toBeLessThan(truth.bpm * 0.01);
      expect(analysis.beatConfidence, truth.id).toBeGreaterThan(0.95);
      expect(analysis.beatsPerBar, truth.id).toBe(4);
      const key = truth.keys[0];
      expect(analysis.key, truth.id).toEqual({ tonic: key?.tonic, minor: key?.mode === 'minor' });

      // A beat under every moment of the song, and where the song has beats, on them.
      expect(analysis.beats[0], truth.id).toBeLessThan(0.6);
      expect(truth.duration - (analysis.beats.at(-1) ?? 0), truth.id).toBeLessThan(0.7);
      const first = truth.beats[0] ?? 0;
      const last = truth.beats.at(-1) ?? 0;
      const within = analysis.beats.filter((beat) => beat > first - 0.1 && beat < last + 0.1);
      const on = within.filter((beat) => truth.beats.some((t) => Math.abs(t - beat) < 0.07));
      expect(on.length / within.length, truth.id).toBeGreaterThan(0.97);
      // Bars begin where the song's bars begin.
      const bars = analysis.downbeats
        .map((beat) => analysis.beats[beat] ?? 0)
        .filter((t) => t > first - 0.1 && t < last + 0.1);
      const onBar = bars.filter((t) => truth.downbeats.some((d) => Math.abs(d - t) < 0.07));
      expect(onBar.length / bars.length, truth.id).toBeGreaterThan(0.95);

      expect(analysis.layerSource).toBe('spectral');
      expect(analysis.layers.map((layer) => layer.role)).toContain('drums');
      expect(analysis.sections.length, truth.id).toBeGreaterThan(2);
      const ride = compile(analysis, {
        id: truth.id,
        title: truth.id,
        artist: '',
        seed: 1,
        intensity: 1,
      });
      expect(checkRide(ride), truth.id).toEqual([]);
    }
  });

  it('takes its layers from stems when it is given them', () => {
    const [song] = rendered;
    if (!song) throw new Error('no song');
    const { truth, mix, sampleRate } = song;
    const stems = song.roles.map((role) => ({ role, samples: song.stems[role], sampleRate }));
    const analysis = analysisOfAudio({ left: mix, sampleRate }, { stems });
    expect(analysis.layerSource).toBe('stems');
    expect(analysis.layers.map((layer) => layer.role).toSorted()).toEqual(
      [...song.roles].toSorted(),
    );
    const ride = compile(analysis, {
      id: truth.id,
      title: truth.id,
      artist: '',
      seed: 1,
      intensity: 2,
    });
    expect(checkRide(ride)).toEqual([]);
  });

  it('gives a recording with no beat a plain one it does not trust', () => {
    // Ten seconds of a held tone.
    const sampleRate = 22050;
    const left = Float32Array.from(
      { length: sampleRate * 10 },
      (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / sampleRate),
    );
    const analysis = analysisOfAudio({ left, sampleRate });
    expect(analysis.beats.length).toBeGreaterThan(8);
    expect(analysis.downbeats[0]).toBeLessThan(analysis.beatsPerBar);
    expect(analysis.beatConfidence).toBeLessThan(0.5);
    expect(analysis.tempo).toBeGreaterThan(0);
  });
});
