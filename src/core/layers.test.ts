import { describe, expect, it } from 'vitest';
import { ENV_RATE, envAt, isActive, type Layer } from './layers';

const layer: Layer = {
  role: 'bass',
  env: Uint8Array.from([0, 255, 51]),
  onsets: [],
  active: [
    [1, 2],
    [4, 5],
  ],
  share: 1,
};

describe('envAt', () => {
  it('interpolates between envelope values', () => {
    expect(envAt(layer, 0)).toBe(0);
    expect(envAt(layer, 0.5 / ENV_RATE)).toBeCloseTo(0.5);
    expect(envAt(layer, 1 / ENV_RATE)).toBe(1);
    expect(envAt(layer, 2 / ENV_RATE)).toBeCloseTo(0.2);
  });

  it('is zero outside the song', () => {
    expect(envAt(layer, -1)).toBe(0);
    expect(envAt(layer, 10)).toBe(0);
  });
});

describe('isActive', () => {
  it('is true inside a span, start included and end excluded', () => {
    expect(isActive(layer, 1)).toBe(true);
    expect(isActive(layer, 1.99)).toBe(true);
    expect(isActive(layer, 2)).toBe(false);
    expect(isActive(layer, 3)).toBe(false);
    expect(isActive(layer, 4.5)).toBe(true);
  });
});
