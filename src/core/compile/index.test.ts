import { describe, expect, it } from 'vitest';
import { layersFromSpectrum } from '../../analysis/spectral';
import { renderSong } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import { distanceAt, timeAtDistance } from '../clock';
import { checkCourse } from '../course';
import { ENV_RATE, isActive } from '../layers';
import { RIDE } from '../rideTuning';
import { buildSurface, SURFACE_STEP } from '../surface';
import { RIBBON_STEP, type Analysis, type Intensity } from '../types';
import { compile, rideLayerOf } from './index';

const songs = SYNTH_SONGS.map((song) => {
  const analysis = analysisOfSong(renderSong(song));
  const options = { id: song.id, title: song.id, artist: 'Synthetic', seed: song.seed };
  return { song, analysis, options, ride: compile(analysis, { ...options, intensity: 1 }) };
});

/** The sharpest bend in a shape: the most its slope changes in a metre. */
function sharpest(shape: Float32Array): number {
  let most = 0;
  for (let i = 1; i < shape.length - 1; i++) {
    const bend = (shape[i - 1] ?? 0) - 2 * (shape[i] ?? 0) + (shape[i + 1] ?? 0);
    most = Math.max(most, Math.abs(bend) / (SURFACE_STEP * SURFACE_STEP));
  }
  return most;
}

describe('a ride layer', () => {
  it('carries the notes as times and strengths, in time order', () => {
    const layer = rideLayerOf({
      role: 'keys',
      env: Uint8Array.of(0, 128, 255),
      active: [[0.004, 2.996]],
      share: 0.123456,
      onsets: [
        { t: 2.00049, strength: 0.337 },
        { t: 0.5, strength: 1.2 },
        { t: 1, strength: 0.004 },
      ],
    });
    // The note too soft to stand is left out; one louder than the loudest is the loudest.
    expect(layer.onsets).toEqual([0.5, 1, 2, 0.34]);
    expect(layer.active).toEqual([[0, 3]]);
    expect(layer.share).toBe(0.1235);
    expect(layer.env).toBe('AID/');
  });
});

describe.each(songs)('the ride made of $song.id', ({ analysis, options, ride }) => {
  it('is a sound version 2 course', () => {
    expect(ride.v).toBe(2);
    expect(checkCourse(ride)).toEqual([]);
  });

  it('has one layer and one ribbon for each instrument, with every note', () => {
    expect(ride.layers.map((l) => l.role)).toEqual(analysis.layers.map((l) => l.role));
    expect(ride.ribbons.map((r) => r.role)).toEqual(analysis.layers.map((l) => l.role));
    ride.layers.forEach((layer, i) => {
      const heard = analysis.layers[i]?.onsets ?? [];
      expect(heard.length).toBeGreaterThan(10);
      // Only notes too soft to round above nothing are dropped.
      expect(layer.onsets.length / 2).toBeGreaterThan(heard.length * 0.9);
      expect(layer.onsets.length / 2).toBeLessThanOrEqual(heard.length);
    });
  });

  it('has a ribbon wherever its instrument plays, and none far from where it does', () => {
    const bar = (60 / analysis.tempo) * analysis.beatsPerBar;
    ride.ribbons.forEach((ribbon, i) => {
      const layer = analysis.layers[i];
      if (!layer) throw new Error('no layer');
      ribbon.rise.forEach((rise, k) => {
        const t = timeAtDistance(ride.dist, k * RIBBON_STEP);
        if (isActive(layer, t)) expect(rise, `${ribbon.role} at ${t}`).toBeGreaterThan(0.95);
        const near = layer.active.some(([a, b]) => t > a - 1.1 * bar && t < b + 1.1 * bar);
        if (!near) expect(rise, `${ribbon.role} at ${t}`).toBe(0);
      });
    });
  });

  it('never lets two ribbons out of the sea share water', () => {
    const count = ride.ribbons[0]?.rise.length ?? 0;
    for (let i = 0; i < count; i++) {
      const up = ride.ribbons.filter((ribbon) => (ribbon.rise[i] ?? 0) > 0);
      for (const a of up) {
        for (const b of up) {
          if ((a.centre[i] ?? 0) >= (b.centre[i] ?? 0)) continue;
          const gap = (b.centre[i] ?? 0) - (b.half[i] ?? 0) - (a.centre[i] ?? 0) - (a.half[i] ?? 0);
          // The bowl may press a side's gaps in with its widths (ADR 19): never shut.
          expect(gap, `${a.role} and ${b.role} at ${i}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('opens with its first instrument alone in the middle, and wide', () => {
    const first = ride.ribbons.find((ribbon) => (ribbon.rise[0] ?? 0) > 0);
    expect(first?.centre[0]).toBe(0);
    expect(first?.half[0]).toBe(RIDE.ribbonAlone / 2);
    expect(first?.base[0]).toBe(RIDE.ribbonBase);
  });

  it('shapes each ribbon from its own notes: a crest under the rider at a hard, lone one', () => {
    const surface = buildSurface(ride);
    let found = 0;
    ride.layers.forEach((layer, r) => {
      const shape = surface.ribbons[r]?.shape;
      if (!shape) throw new Error('no ribbon');
      for (let k = 0; k + 1 < layer.onsets.length; k += 2) {
        const t = layer.onsets[k] ?? 0;
        if ((layer.onsets[k + 1] ?? 0) < 0.8) continue;
        if (t - (layer.onsets[k - 2] ?? -9) < 1 || (layer.onsets[k + 2] ?? 999) - t < 1) continue;
        const i = Math.round(distanceAt(ride.dist, t) / SURFACE_STEP);
        const beside = ((shape[i - 6] ?? 9) + (shape[i + 6] ?? 9)) / 2;
        expect(shape[i] ?? 0, `${layer.role} at ${t}`).toBeGreaterThan(beside);
        found++;
      }
    });
    expect(found).toBeGreaterThan(3);
  });

  it('keeps every shape inside the limits, how steep and how sharply bent, however wild', () => {
    for (const intensity of [0, 1, 2] as Intensity[]) {
      const surface = buildSurface(compile(analysis, { ...options, intensity }));
      for (const ribbon of surface.ribbons) {
        let steepest = 0;
        for (let i = 1; i < ribbon.shape.length; i++) {
          const step = Math.abs((ribbon.shape[i] ?? 0) - (ribbon.shape[i - 1] ?? 0));
          steepest = Math.max(steepest, step / SURFACE_STEP);
        }
        expect(steepest, `${ribbon.role} at ${intensity}`).toBeLessThanOrEqual(RIDE.slopeMax);
        expect(sharpest(ribbon.shape), `${ribbon.role} at ${intensity}`).toBeLessThan(
          RIDE.curveMax * 1.02,
        );
      }
    }
  });

  it('stands a ribbon taller where its instrument is louder', () => {
    const surface = buildSurface(ride);
    ride.layers.forEach((layer, r) => {
      const ribbon = surface.ribbons[r];
      if (!ribbon) throw new Error('no ribbon');
      // The drums are mostly crests: their notes decide the height instead. Their swell is near
      // their crest's height, so a comparison of the two would not tell them apart.
      if (layer.role === 'drums') return;
      // The mean shape over the loudest and the quietest tenth of the time it plays.
      const samples: { loud: number; tall: number }[] = [];
      for (const [a, b] of layer.active) {
        for (let t = a + 1; t < b - 1; t += 0.25) {
          const i = Math.round(distanceAt(ride.dist, t) / SURFACE_STEP);
          samples.push({
            loud: ribbon.calm[Math.round(t * ENV_RATE)] ?? 0,
            tall: ribbon.shape[i] ?? 0,
          });
        }
      }
      samples.sort((a, b) => a.loud - b.loud);
      const tenth = Math.max(1, Math.floor(samples.length / 10));
      const mean = (part: typeof samples) => part.reduce((sum, s) => sum + s.tall, 0) / part.length;
      const quiet = samples.slice(0, tenth);
      const loud = samples.slice(-tenth);
      if ((loud.at(-1)?.loud ?? 0) - (quiet[0]?.loud ?? 0) < 0.1) return;
      expect(mean(loud), layer.role).toBeGreaterThan(mean(quiet));
    });
  });

  it('is the same every time, and another landscape from another seed', () => {
    const again = compile(analysis, { ...options, intensity: 1 });
    expect(JSON.stringify(again)).toBe(JSON.stringify(ride));
    const other = compile(analysis, { ...options, intensity: 1, seed: options.seed + 1 });
    expect(other.spine).not.toEqual(ride.spine);
    // The seed turns the path; the ribbons' notes and spans are the song's.
    expect(other.layers).toEqual(ride.layers);
    expect(other.ribbons.map((r) => r.rise)).toEqual(ride.ribbons.map((r) => r.rise));
    expect(other.ribbons.map((r) => r.half)).toEqual(ride.ribbons.map((r) => r.half));
  });

  it('runs faster at a wilder intensity', () => {
    const lengths = ([0, 1, 2] as Intensity[]).map(
      (intensity) => compile(analysis, { ...options, intensity }).dist.at(-1) ?? 0,
    );
    expect(lengths[1]).toBeGreaterThan(lengths[0] ?? Infinity);
    expect(lengths[2]).toBeGreaterThan(lengths[1] ?? Infinity);
  });

  it('takes its seed and its beat grid from the overrides', () => {
    const moved = compile(analysis, {
      ...options,
      intensity: 1,
      overrides: { seed: 7, beatShift: 0.02 },
    });
    expect(moved.seed).toBe(7);
    expect(moved.beats[4]).toBeCloseTo((ride.beats[4] ?? 0) + 0.02, 3);
  });
});

describe.each(songs)(
  'the ride made of $song.id from its mix alone',
  ({ song, analysis, options }) => {
    const rendered = renderSong(song);
    const spectral: Analysis = {
      ...analysis,
      layers: layersFromSpectrum({ left: rendered.mix, sampleRate: rendered.sampleRate }),
      layerSource: 'spectral',
    };
    const ride = compile(spectral, { ...options, intensity: 1 });

    it('is sound, with a ribbon for each layer heard', () => {
      expect(checkCourse(ride)).toEqual([]);
      expect(ride.ribbons.map((r) => r.role)).toEqual(spectral.layers.map((l) => l.role));
      expect(ride.ribbons.length).toBeGreaterThan(1);
    });

    it('keeps the notes of the drums only', () => {
      for (const layer of ride.layers) {
        if (layer.role === 'drums') expect(layer.onsets.length).toBeGreaterThan(20);
        else expect(layer.onsets).toEqual([]);
      }
    });

    it('shapes the other ribbons by loudness alone: smoother than from the stems', () => {
      // Without the lows (ADR 14), which follow loudness alone in both and bend both alike.
      const flat = { ...RIDE, lowDepth: 0 };
      const smooth = buildSurface(ride, flat);
      const exact = buildSurface(compile(analysis, { ...options, intensity: 1 }), flat);
      for (const ribbon of smooth.ribbons) {
        if (ribbon.role === 'drums') continue;
        const twin = exact.ribbons.find((other) => other.role === ribbon.role);
        expect(Math.max(...ribbon.shape), ribbon.role).toBeGreaterThan(0.2);
        if (twin) expect(sharpest(ribbon.shape), ribbon.role).toBeLessThan(sharpest(twin.shape));
      }
    });
  },
);

describe('compile', () => {
  it('makes a ride of a song with one instrument, or with none', () => {
    const base = songs[0]?.analysis;
    if (!base) throw new Error('no song');
    const keys = base.layers.find((l) => l.role === 'keys');
    if (!keys) throw new Error('no keys');
    const options = { id: 'x', title: 'x', artist: 'x', seed: 1, intensity: 1 as const };
    const alone: Analysis = { ...base, layers: [{ ...keys, share: 1 }] };
    const ride = compile(alone, options);
    expect(checkCourse(ride)).toEqual([]);
    expect(ride.ribbons).toHaveLength(1);
    expect(Math.max(...(ride.ribbons[0]?.centre ?? [1]).map(Math.abs))).toBe(0);
    const empty = compile({ ...base, layers: [] }, options);
    expect(checkCourse(empty)).toEqual([]);
    expect(buildSurface(empty).ribbons).toHaveLength(0);
  });

  it("carries the key for the landing tone, and a theme's own hue", () => {
    const first = songs[0];
    if (!first) throw new Error('no song');
    const options = { id: 'x', title: 'x', artist: 'x', seed: 1, intensity: 1 as const };
    const plain = compile(first.analysis, options);
    expect(plain.theme).toBeUndefined();
    expect(plain.tonic).toBe(first.analysis.key?.tonic);
    expect(plain.minor).toBe(first.analysis.key?.minor);
    const themed = compile(first.analysis, { ...options, theme: 'blue-hour' });
    expect(themed.theme).toBe('blue-hour');
    expect(themed.hue).toBe(255);
    expect(checkCourse(themed)).toEqual([]);
    const keyless = compile({ ...first.analysis, key: null }, options);
    expect(keyless.hue).toBe(280);
    expect(keyless.tonic).toBeUndefined();
  });
});
