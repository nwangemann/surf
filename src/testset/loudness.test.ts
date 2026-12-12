import { describe, expect, it } from 'vitest';
import {
  LIMITER,
  PEAK_CEILING,
  TARGET_LOUDNESS,
  limiterGain,
  loudnessGain,
  loudnessOf,
} from './loudness';

const SR = 32000;
const sine = (seconds: number, level: number) =>
  Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => level * Math.sin((2 * Math.PI * 220 * i) / SR));
const peakOf = (x: Float32Array) => x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
const apply = (x: Float32Array, gain: Float32Array) => x.map((v, i) => v * (gain[i] ?? 1));

/** A steady sine with one loud click at 2 s: its peak alone holds a plain scalar down. */
function spiky(): Float32Array {
  const x = sine(4, 0.1);
  for (let i = 0; i < 64; i++) x[2 * SR + i] = 0.8 * Math.sin((Math.PI * i) / 64);
  return x;
}

describe('loudnessOf', () => {
  it('reads a full-scale sine as −3 dB', () => {
    const x = sine(2, 1);
    expect(loudnessOf(x, SR)).toBeGreaterThan(-3.5);
    expect(loudnessOf(x, SR)).toBeLessThan(-2.5);
  });
});

describe('limiterGain', () => {
  it('is 1 everywhere when the scaled mix stays under the ceiling', () => {
    expect(limiterGain(sine(1, 0.5), SR, 1.5).every((g) => g === 1)).toBe(true);
  });

  it('holds every sample at or under the ceiling, falling before the peak and easing back', () => {
    const x = spiky();
    const scale = 4;
    const gain = limiterGain(x, SR, scale);
    expect(peakOf(apply(x, gain).map((v) => v * scale))).toBeLessThanOrEqual(PEAK_CEILING + 1e-6);
    const at = 2 * SR + 32;
    const width = Math.round(LIMITER.lookahead * SR);
    expect(gain[2 * SR - Math.round(width / 2)]).toBeLessThan(1);
    expect(gain[2 * SR - width - 2]).toBe(1);
    // Half a release after the click the gain has come most of the way back, not all of it.
    const later = gain[at + Math.round(LIMITER.release * SR)] ?? 0;
    expect(later).toBeGreaterThan(gain[at] ?? 1);
    expect(later).toBeLessThan(1);
    expect(gain[at + SR] ?? 0).toBeGreaterThan(0.999);
    // No step between samples is larger than the fall over the lookahead allows.
    let step = 0;
    for (let i = 1; i < gain.length; i++) step = Math.max(step, Math.abs((gain[i] ?? 0) - (gain[i - 1] ?? 0)));
    expect(step).toBeLessThan(1 / width + 1e-6);
  });
});

describe('loudnessGain', () => {
  it('is one scalar to the target for a mix whose peak allows it', () => {
    const x = sine(1, 0.01);
    const gain = loudnessGain(x, SR);
    expect(gain.every((g) => g === gain[0])).toBe(true);
    expect(loudnessOf(apply(x, gain), SR)).toBeCloseTo(TARGET_LOUDNESS, 1);
  });

  it('brings a mix held down by one peak to the target, under the ceiling', () => {
    const x = spiky();
    const plain = PEAK_CEILING / peakOf(x);
    expect(loudnessOf(x.map((v) => v * plain), SR)).toBeLessThan(TARGET_LOUDNESS - 3);
    const out = apply(x, loudnessGain(x, SR));
    expect(Math.abs(loudnessOf(out, SR) - TARGET_LOUDNESS)).toBeLessThan(0.05);
    expect(peakOf(out)).toBeLessThanOrEqual(PEAK_CEILING + 1e-6);
  });

  it('limits by no more than its most, so a mix that needs more stays quieter', () => {
    const x = sine(4, 0.001);
    x[2 * SR] = 0.9;
    const out = apply(x, loudnessGain(x, SR));
    expect(peakOf(out)).toBeLessThanOrEqual(PEAK_CEILING + 1e-6);
    const steady = peakOf(out.subarray(0, SR));
    const most = (PEAK_CEILING / 0.9) * 10 ** (LIMITER.mostDb / 20);
    expect(steady).toBeCloseTo(0.001 * most, 4);
    expect(loudnessOf(out, SR)).toBeLessThan(TARGET_LOUDNESS - 1.5);
  });

  it('gives the same curve every time', () => {
    const x = spiky();
    expect(loudnessGain(x, SR)).toEqual(loudnessGain(x, SR));
  });
});
