import { describe, expect, it } from 'vitest';
import { ENV_RATE } from '../core/layers';
import {
  MONO_ROLE_MAP,
  SCORE_PAN,
  scoreLayers,
  STEM_ROLE_MAP,
  STEREO_ROLE_MAP,
  stereoMix,
} from '../testset/layerScore';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { finishLayers, frameEnergy, layersFromStems, pickOnsets, type RawLayer } from './layers';
import { layersFromSpectrum } from './spectral';

const songs = SYNTH_SONGS.map((song) => renderSong(song));
const stemsOf = (song: (typeof songs)[number]) =>
  song.roles.map((role) => ({ role, samples: song.stems[role], sampleRate: song.sampleRate }));

describe('layersFromStems', () => {
  it('finds every part: when it plays, how loud, and its notes', () => {
    for (const song of songs) {
      const layers = layersFromStems(stemsOf(song));
      expect(layers.map((l) => l.role).toSorted()).toEqual([...song.roles].toSorted());
      expect(layers.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1, 6);
      for (const layer of layers) {
        expect(layer.env.length).toBe(Math.ceil(song.truth.duration * ENV_RATE));
        expect(Math.max(...layer.env)).toBe(255);
      }
      for (const score of scoreLayers(layers, song, STEM_ROLE_MAP)) {
        expect(score.activity, `${song.truth.id} ${score.role}`).toBeGreaterThan(0.97);
        expect(score.f, `${song.truth.id} ${score.role}`).toBeGreaterThan(0.9);
      }
    }
  });

  it('adds stems that share a role', () => {
    const song = songs[0]!;
    const layers = layersFromStems(
      stemsOf(song).map((stem) => ({ ...stem, role: stem.role === 'vocals' ? 'keys' : stem.role })),
    );
    expect(layers.map((l) => l.role).toSorted()).toEqual(['bass', 'drums', 'keys']);
    // The keys rest in the second verse and the voice does not: together they play through it.
    const keys = layers.find((l) => l.role === 'keys')!;
    expect(keys.active).toHaveLength(1);
  });

  it('reports nothing for silence', () => {
    expect(
      layersFromStems([{ role: 'bass', samples: new Float32Array(22050), sampleRate: 22050 }]),
    ).toEqual([]);
  });
});

const raw = (role: RawLayer['role'], level: number, seconds = 4): RawLayer => ({
  role,
  energy: new Float64Array(seconds * ENV_RATE).fill(level * level),
  flux: { values: new Float64Array(seconds * 50), hop: 0.02 },
});

describe('finishLayers', () => {
  it('drops a layer that is only a trace of the song', () => {
    const layers = finishLayers([raw('drums', 1), raw('synth', 0.05)]);
    expect(layers.map((l) => l.role)).toEqual(['drums']);
    expect(layers[0]!.share).toBe(1);
  });

  it('bridges the gaps between notes and drops blips', () => {
    const energy = new Float64Array(10 * ENV_RATE);
    const on = (from: number, to: number) => energy.fill(1, from * ENV_RATE, to * ENV_RATE);
    on(0, 2);
    on(3, 5); // a 1 s gap: the same span
    on(8, 8.5); // half a second, 3 s later: a blip
    const [layer] = finishLayers([{ ...raw('bass', 1), energy }]);
    expect(layer!.active).toEqual([[0, 5]]);
  });
});

describe('pickOnsets', () => {
  it('finds peaks inside the playing spans only', () => {
    const values = new Float64Array(500);
    for (const i of [50, 100, 150, 400]) values[i] = 5;
    const onsets = pickOnsets({ values, hop: 0.01 }, [[0, 2]]);
    expect(onsets.map((o) => o.t)).toEqual([0.5, 1, 1.5]);
    expect(onsets.every((o) => o.strength === 1)).toBe(true);
  });

  it('keeps one onset where two peaks are closer than the gap', () => {
    const values = new Float64Array(200);
    values[50] = 5;
    values[53] = 4;
    expect(pickOnsets({ values, hop: 0.01 }, [[0, 2]]).map((o) => o.t)).toEqual([0.5]);
  });
});

describe('frameEnergy', () => {
  it('is the mean square of each envelope frame', () => {
    const samples = new Float32Array(3000).fill(0.5, 0, 1000);
    const energy = frameEnergy({ samples, sampleRate: 30000 });
    expect(Array.from(energy)).toEqual([0.25, 0, 0]);
  });
});

// The measured floor of the method on the synthetic songs (see ADR 12): a change that drops below
// it has made the method worse.
describe('layersFromSpectrum', () => {
  it('finds drums, bass, voice and the rest in a stereo mix', () => {
    for (const song of songs) {
      const layers = layersFromSpectrum(stereoMix(song, SCORE_PAN));
      expect(layers.map((l) => l.role).toSorted()).toEqual(['bass', 'drums', 'synth', 'vocals']);
      for (const score of scoreLayers(layers, song, STEREO_ROLE_MAP)) {
        expect(score.envelope, `${song.truth.id} ${score.role}`).toBeGreaterThan(0.6);
        expect(score.activity, `${song.truth.id} ${score.role}`).toBeGreaterThan(0.65);
      }
    }
  });

  it('reports no voice for a mono mix', () => {
    for (const song of songs) {
      const layers = layersFromSpectrum({ left: song.mix, sampleRate: song.sampleRate });
      expect(layers.map((l) => l.role).toSorted()).toEqual(['bass', 'drums', 'synth']);
      const scores = scoreLayers(layers, song, MONO_ROLE_MAP);
      const drums = scores.find((s) => s.role === 'drums')!;
      expect(drums.f).toBeGreaterThan(0.9);
      expect(drums.precision).toBeGreaterThan(0.95);
      for (const score of scores) expect(score.envelope).toBeGreaterThan(0.6);
    }
  });

  it('gives the same layers for a mono file and the same audio on both channels', () => {
    const song = songs[1]!;
    const mono = layersFromSpectrum({ left: song.mix, sampleRate: song.sampleRate });
    const both = layersFromSpectrum({
      left: song.mix,
      right: song.mix,
      sampleRate: song.sampleRate,
    });
    const bass = (layers: typeof mono) => layers.find((l) => l.role === 'bass')!;
    expect(bass(both).env).toEqual(bass(mono).env);
  });
});
