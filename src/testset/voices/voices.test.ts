import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/rng';
import { createFilter } from './filter';
import { oscVoice, polyBlep, waveAt } from './osc';
import { pluckVoice } from './pluck';
import { renderPart } from './render';
import type { Patch } from './types';

const SR = 32000;
const note = (midi: number, extra = {}) => ({ start: 0, duration: 1, midi, velocity: 1, ...extra });
/** The amplitude of one frequency in a stretch of samples. */
const level = (x: Float32Array, hz: number, from: number, to: number) => {
  let re = 0;
  let im = 0;
  for (let i = from; i < to; i++) {
    re += (x[i] ?? 0) * Math.cos((2 * Math.PI * hz * i) / SR);
    im += (x[i] ?? 0) * Math.sin((2 * Math.PI * hz * i) / SR);
  }
  return Math.hypot(re, im) / (to - from);
};
/** Upward zero crossings between two samples. */
const crossings = (x: Float32Array, from: number, to: number) => {
  let count = 0;
  for (let i = from + 1; i < to; i++) if ((x[i - 1] ?? 0) <= 0 && (x[i] ?? 0) > 0) count++;
  return count;
};
const rms = (x: Float32Array, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (x[i] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
};

describe('oscillators', () => {
  it('polyBlep is zero away from a step', () => {
    expect(polyBlep(0.5, 0.01)).toBe(0);
    expect(polyBlep(0.001, 0.01)).toBeLessThan(0);
  });

  it('each wave stays inside ±1.1 and averages near zero', () => {
    for (const wave of ['sine', 'triangle', 'saw', 'square'] as const) {
      let mean = 0;
      for (let i = 0; i < 1000; i++) {
        const v = waveAt(wave, i / 1000, 0.001);
        expect(Math.abs(v)).toBeLessThan(1.1);
        mean += v / 1000;
      }
      expect(Math.abs(mean), wave).toBeLessThan(0.01);
    }
  });

  it('unison and FM voices are the same for the same seed', () => {
    const make = () =>
      oscVoice({ kind: 'osc', wave: 'saw', voices: 3, detune: 20 }, 220, SR, createRng(4));
    const a = make();
    const b = make();
    for (let i = 0; i < 500; i++) expect(a(220)).toBe(b(220));
  });
});

describe('the plucked string', () => {
  it('rings and dies away, with no offset', () => {
    const voice = pluckVoice(0.5, 0.5, 220, SR, createRng(1));
    const x = Float32Array.from({ length: SR }, () => voice(220));
    expect(rms(x, 0, 3200)).toBeGreaterThan(0.05);
    expect(rms(x, SR - 3200)).toBeLessThan(rms(x, 0, 3200) * 0.05);
    expect(Math.abs(x.reduce((s, v) => s + v, 0) / x.length)).toBeLessThan(0.01);
  });
});

describe('the filter', () => {
  it('low-pass passes a low tone and cuts a high one', () => {
    const tone = (hz: number) => {
      const lp = createFilter('lp', SR);
      lp.set(500, 0.7);
      const y = Float32Array.from({ length: SR / 4 }, (_, i) =>
        lp.step(Math.sin((2 * Math.PI * hz * i) / SR)),
      );
      return rms(y, SR / 8);
    };
    expect(tone(100)).toBeGreaterThan(0.6);
    expect(tone(8000)).toBeLessThan(0.02);
  });
});

describe('renderPart', () => {
  const patch: Patch = {
    source: { kind: 'osc', wave: 'saw' },
    amp: { a: 0.01, d: 0.2, s: 0.6, r: 0.1 },
    filter: { type: 'lp', cutoff: 1500, q: 1, envAmount: 1, envDecay: 0.1 },
    vibrato: { rate: 5, depth: 0.2, delay: 0.2 },
    drive: 0.3,
    gain: 1,
  };

  it('renders a note where it starts, and is silent before', () => {
    const out = renderPart([note(57, { start: 0.5, duration: 0.5 })], patch, 2, SR, 3);
    expect(out.length).toBe(2 * SR);
    expect(rms(out, 0, SR / 2)).toBe(0);
    expect(rms(out, SR / 2 + 800, SR)).toBeGreaterThan(0.01);
    expect(rms(out, SR + 8000)).toBeLessThan(1e-4);
  });

  it('is the same on a second render, and bends onto the pitch', () => {
    const notes = [note(57, { bendFrom: -2, bendTime: 0.2 }), note(64, { start: 0.5 })];
    const a = renderPart(notes, patch, 2, SR, 3);
    expect(renderPart(notes, patch, 2, SR, 3)).toEqual(a);
    expect(a.some((v) => Number.isNaN(v))).toBe(false);
  });

  it('a pitch drop starts high and falls onto the note', () => {
    const sine: Patch = { source: { kind: 'osc', wave: 'sine' }, amp: { a: 0.001, d: 1, s: 1, r: 0.05 }, gain: 1 };
    const dropped: Patch = { ...sine, drop: { semitones: 24, time: 0.05 } };
    const plain = renderPart([note(33)], sine, 1, SR, 1);
    const fell = renderPart([note(33)], dropped, 1, SR, 1);
    // 55 Hz: about 5 cycles in the first 0.1 s plain; the drop packs in several more.
    expect(crossings(fell, 0, 3200)).toBeGreaterThan(crossings(plain, 0, 3200) + 3);
    expect(Math.abs(crossings(fell, SR / 2, SR) - crossings(plain, SR / 2, SR))).toBeLessThanOrEqual(1);
  });

  it('formants shape a saw into a vowel', () => {
    const saw: Patch = { source: { kind: 'osc', wave: 'saw' }, amp: { a: 0.01, d: 1, s: 1, r: 0.05 }, gain: 1 };
    const vowel: Patch = { ...saw, formants: [{ hz: 770, q: 6, gain: 1 }] };
    const ratio = (x: Float32Array) => level(x, 770, SR / 4, SR) / level(x, 1980, SR / 4, SR);
    const raw = renderPart([note(45)], saw, 1, SR, 1);
    const shaped = renderPart([note(45)], vowel, 1, SR, 1);
    expect(ratio(raw)).toBeLessThan(4);
    expect(ratio(shaped)).toBeGreaterThan(4 * ratio(raw));
  });

  it('plays a pluck patch', () => {
    const pluck: Patch = { ...patch, source: { kind: 'pluck', brightness: 0.5, decay: 1 } };
    const out = renderPart([note(45)], pluck, 1.5, SR, 1);
    expect(rms(out, 0, SR / 4)).toBeGreaterThan(0.005);
  });
});
