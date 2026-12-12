import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { ENV_RATE } from './layers';
import { createSignal, HARD_HIT, hitsBefore, signalAt, trackOf } from './layerSignal';

/** An envelope that is quiet but for a hit of the given height at each of the given seconds. */
function envOf(seconds: number, hits: readonly (readonly [number, number])[]): Uint8Array {
  const env = new Uint8Array(seconds * ENV_RATE).fill(20);
  for (const [t, height] of hits) {
    const i = Math.round(t * ENV_RATE);
    env[i] = 20 + height;
    env[i + 1] = 20 + height / 2;
  }
  return env;
}
const read = (track: ReturnType<typeof trackOf>, t: number) =>
  signalAt(track, t, 2, createSignal());

describe('a layer’s signal', () => {
  const track = trackOf({
    env: envOf(20, [
      [5, 200],
      [6, 60],
      [7, 12],
    ]),
    active: [
      [4, 10],
      [14, 14.5],
    ],
  });

  it('blooms in when the layer starts and fades as slowly when it stops', () => {
    expect(read(track, 3.9).presence).toBe(0);
    expect(read(track, 5).presence).toBeCloseTo(0.5, 6);
    expect(read(track, 6).presence).toBe(1);
    expect(read(track, 10).presence).toBe(1);
    expect(read(track, 11).presence).toBeCloseTo(0.5, 6);
    expect(read(track, 12.1).presence).toBe(0);
    // A span shorter than the bloom never comes fully in, and fades from where it got to.
    const peak = read(track, 14.5).presence;
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThan(0.2);
    expect(read(track, 15.5).presence).toBeCloseTo(peak / 2, 6);
    // It never jumps.
    let last = 0;
    for (let t = 0; t < 20; t += 1 / 60) {
      const now = read(track, t).presence;
      expect(Math.abs(now - last)).toBeLessThan(0.02);
      last = now;
    }
  });

  it('keeps the times of the hard hits, by strength, and lets soft ones pass', () => {
    expect([...track.hits].filter((_, i) => i % 2 === 0)).toEqual([5, 6]);
    expect(track.hits[1]).toBe(1);
    expect(track.hits[3]).toBeCloseTo(60 / 128, 3);
    expect(hitsBefore(track, 4.99)).toBe(0);
    expect(hitsBefore(track, 5)).toBe(1);
    expect(hitsBefore(track, 5.99)).toBe(1);
    expect(hitsBefore(track, 19)).toBe(2);
  });

  it('takes the hard notes of a layer that carries its onsets', () => {
    const withOnsets = trackOf(track.layer, [1, 0.2, 2, HARD_HIT, 3, 0.59, 4, 1]);
    expect([...withOnsets.hits]).toEqual([2, Math.fround(HARD_HIT), 4, 1]);
  });

  it('reads the loudness as a mean, so a single hit barely moves it', () => {
    // Quiet is 20 of 255. The hit at 5 s is two loud steps among the 25 of the window.
    expect(read(track, 2).loud).toBeCloseTo(20 / 255, 6);
    expect(read(track, 5).loud).toBeGreaterThan(20 / 255);
    expect(read(track, 5).loud).toBeLessThan(0.15);
    expect(read(track, -1).loud).toBe(0);
    let last = read(track, 0).loud;
    for (let t = 0; t < 20; t += 1 / 60) {
      const now = read(track, t).loud;
      expect(Math.abs(now - last)).toBeLessThan(0.025);
      last = now;
    }
  });

  it('writes into what it is given, and copes with an empty layer', () => {
    const out = createSignal();
    expect(signalAt(track, 5, 2, out)).toBe(out);
    const none = trackOf({ env: new Uint8Array(0), active: [] });
    expect(read(none, 3)).toEqual({ presence: 0, loud: 0 });
    expect(hitsBefore(none, 3)).toBe(0);
  });
});

describe('hits found in the synthetic songs', () => {
  it.each(SYNTH_SONGS)('are real drum hits in $id, on time', (song) => {
    const rendered = renderSong(song);
    const drums = analysisOfSong(rendered).layers.find((layer) => layer.role === 'drums');
    const { hits } = trackOf(drums!);
    const times = [...hits].filter((_, i) => i % 2 === 0);
    const truth = rendered.truth.stems.drums.onsets;
    const off = times.map((t) => Math.min(...truth.map((x) => Math.abs(x - t))));
    // Every hit found is one that was played, within a frame or two of when.
    expect(Math.max(...off)).toBeLessThan(0.05);
    // And there are plenty: more than one a second while the drums play.
    const playing = rendered.truth.stems.drums.active.reduce((sum, [a, b]) => sum + b - a, 0);
    expect(times.length).toBeGreaterThan(playing);
  });
});
