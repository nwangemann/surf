import { describe, expect, it } from 'vitest';
import { applyEffects, tailGate } from './effects';

const SR = 32000;
const impulse = (seconds: number, at = 0) => {
  const x = new Float32Array(Math.round(seconds * SR));
  x[at] = 1;
  return x;
};
const context = { sampleRate: SR, beatSeconds: 0.5, kicks: [] as number[] };
const peakIn = (x: Float32Array, from: number, to: number) => {
  let most = 0;
  for (let i = Math.round(from * SR); i < Math.min(x.length, Math.round(to * SR)); i++)
    most = Math.max(most, Math.abs(x[i] ?? 0));
  return most;
};

describe('the effects', () => {
  it('a crush at 8 bits and hold 1 stays within a step of the input', () => {
    const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 17) * 0.8);
    const y = Float32Array.from(x);
    applyEffects(y, [{ kind: 'crush', bits: 8, hold: 1, mix: 1 }], context);
    for (let i = 0; i < x.length; i++) expect(Math.abs((y[i] ?? 0) - (x[i] ?? 0))).toBeLessThanOrEqual(1 / 256);
    expect(y.some((v, i) => v !== x[i])).toBe(true);
  });

  it('a tremolo of depth 0 leaves a stem as it was', () => {
    const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 7));
    const y = Float32Array.from(x);
    applyEffects(y, [{ kind: 'tremolo', beats: 0.5, depth: 0 }], context);
    expect(y).toEqual(x);
  });

  it('a tremolo dips to 1 − depth at half its period and is back at 1 on the beat grid', () => {
    const y = new Float32Array(SR).fill(1);
    applyEffects(y, [{ kind: 'tremolo', beats: 0.5, depth: 0.4 }], context);
    const period = 0.5 * 0.5 * SR;
    expect(y[0]).toBeCloseTo(1, 6);
    expect(y[period / 2]).toBeCloseTo(0.6, 5);
    expect(y[period]).toBeCloseTo(1, 5);
  });

  it('a crush with hold 2 gives pairs of equal wet samples', () => {
    const y = Float32Array.from({ length: 100 }, (_, i) => Math.sin(i / 5));
    applyEffects(y, [{ kind: 'crush', bits: 12, hold: 2, mix: 1 }], context);
    for (let i = 0; i < y.length; i += 2) expect(y[i + 1]).toBe(y[i]);
    expect(y[2]).not.toBe(y[0]);
  });

  it('a delay echoes an impulse at each beat length', () => {
    const x = impulse(2);
    applyEffects(x, [{ kind: 'delay', beats: 0.5, feedback: 0.5, mix: 0.6 }], context);
    const step = 0.25 * SR;
    expect(x[0]).toBe(1);
    expect(x[step]).toBeCloseTo(0.6, 5);
    expect(Math.abs(x[2 * step] ?? 0)).toBeGreaterThan(0.05);
    expect(x[step - 1]).toBe(0);
    expect(x[step + 1]).toBe(0);
  });

  it('a reverb of an impulse dies under −50 dB by 1.3 times its decay', () => {
    const decay = 1.2;
    const x = impulse(2.5);
    applyEffects(x, [{ kind: 'reverb', size: 1, decay, mix: 1 }], context);
    const early = peakIn(x, 0.01, 0.2);
    expect(early).toBeGreaterThan(0);
    expect(peakIn(x, 1.3 * decay, 1.3 * decay + 0.2)).toBeLessThan(early * 10 ** (-50 / 20));
  });

  it('a duck dips the stem to 1 − depth just after a kick, without a step', () => {
    const x = new Float32Array(SR).fill(1);
    applyEffects(x, [{ kind: 'duck', depth: 0.6, release: 0.1 }], { ...context, kicks: [0.5] });
    expect(x[Math.round(0.49 * SR)]).toBe(1);
    expect(x[Math.round(0.506 * SR)]).toBeCloseTo(0.4, 1);
    let jump = 0;
    for (let i = 1; i < x.length; i++) jump = Math.max(jump, Math.abs((x[i] ?? 0) - (x[i - 1] ?? 0)));
    expect(jump).toBeLessThan(0.01);
  });

  it('the tail gate lets a tail ring for one bar and no more', () => {
    const x = new Float32Array(4 * SR).fill(1);
    tailGate(x, [[0, 1], [3, 4]], 0.5, SR);
    expect(x[Math.round(0.5 * SR)]).toBe(1);
    expect(x[Math.round(1.25 * SR)]).toBeCloseTo(0.5, 3);
    expect(x[Math.round(1.6 * SR)]).toBe(0);
    expect(x[Math.round(2.99 * SR)]).toBe(0);
    expect(x[Math.round(2.998 * SR)]).toBe(1);
    expect(x[Math.round(3.5 * SR)]).toBe(1);
  });
});
