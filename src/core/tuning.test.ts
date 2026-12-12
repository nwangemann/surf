import { describe, expect, it } from 'vitest';
import { jumpBeatsFor, popSecondsFor } from './tuning';

const gravityAt = (bpm: number) => (8 * 0.8) / popSecondsFor(60 / bpm) ** 2;

describe('popSecondsFor', () => {
  it('lasts half a second at 120 BPM', () => {
    expect(popSecondsFor(0.5)).toBeCloseTo(0.5, 10);
  });

  it('grows strictly shorter as the tempo rises from 60 to 200 BPM', () => {
    for (let bpm = 61; bpm <= 200; bpm++) {
      expect(popSecondsFor(60 / bpm), `${bpm} BPM`).toBeLessThan(popSecondsFor(60 / (bpm - 1)));
    }
  });

  it('keeps gravity between 15 and 40 m/s² from 60 to 200 BPM, with no cliff', () => {
    for (let bpm = 60; bpm <= 200; bpm++) {
      expect(gravityAt(bpm), `${bpm} BPM`).toBeGreaterThan(15);
      expect(gravityAt(bpm), `${bpm} BPM`).toBeLessThan(40);
      if (bpm > 60) {
        const change = Math.abs(gravityAt(bpm) / gravityAt(bpm - 1) - 1);
        expect(change, `${bpm} BPM`).toBeLessThan(0.03);
      }
    }
  });
});

describe('jumpBeatsFor', () => {
  it("is the pop's length in beats", () => {
    expect(jumpBeatsFor(0.5)).toBe(1);
    expect(jumpBeatsFor(60 / 100) * (60 / 100)).toBeCloseTo(popSecondsFor(60 / 100), 3);
  });
});
