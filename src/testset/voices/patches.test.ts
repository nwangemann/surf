import { describe, expect, it } from 'vitest';
import { midiToFrequency } from '../../analysis/pitch';
import { Fft, hann } from '../../analysis/dsp';
import { PATCHES } from './patches';
import { renderPart } from './render';
import type { Patch } from './types';

const SR = 32000;
const N = 4096;
const one = (midi: number) => [{ start: 0, duration: 1, midi, velocity: 1 }];

/** Share of a note's energy away from the harmonics of its lowest partial. */
function aliasShare(x: Float32Array, f: number): number {
  const fft = new Fft(N);
  const mags = new Float64Array(N / 2 + 1);
  fft.magnitudes(x, Math.floor(SR / 2 - N / 2), hann(N), mags);
  const binHz = SR / N;
  let total = 0;
  let off = 0;
  mags.forEach((m, bin) => {
    const e = m * m;
    total += e;
    const h = Math.round((bin * binHz) / f);
    if (h === 0 || Math.abs(bin - (h * f) / binHz) > 2) off += e;
  });
  return off / total;
}

describe('the patches', () => {
  for (const [id, patch] of Object.entries(PATCHES)) {
    it(`${id} renders cleanly at two pitches`, () => {
      for (const midi of [57, 93]) {
        const x = renderPart(one(midi), patch, 1.5, SR, 7);
        expect(x.length).toBe(1.5 * SR);
        expect(x.some((v) => Number.isNaN(v))).toBe(false);
        const peak = x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
        expect(peak, `${id} at ${midi}`).toBeGreaterThan(0.01);
        expect(peak, `${id} at ${midi}`).toBeLessThan(1.5);
        const mean = x.reduce((sum, v) => sum + v, 0) / x.length;
        expect(Math.abs(mean), `${id} at ${midi}`).toBeLessThan(0.01);
        expect(renderPart(one(midi), patch, 1.5, SR, 7)).toEqual(x);
      }
    });

    if (patch.source.kind === 'osc') {
      const { source } = patch;
      it(`${id} keeps its alias under 3% of its energy`, () => {
        // The filter, vibrato and unison are taken off: only the waveform is judged.
        const bare: Patch = {
          source: { ...source, voices: 1, detune: 0 },
          amp: patch.amp,
          gain: patch.gain,
        };
        const x = renderPart(one(93), bare, 1.5, SR, 7);
        const f0 = midiToFrequency(93);
        const f = (source.sub ?? 0) > 0 ? f0 / 2 : f0;
        expect(aliasShare(x, f)).toBeLessThan(0.03);
      });
    }
  }
});
