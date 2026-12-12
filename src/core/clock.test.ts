import { describe, expect, it } from 'vitest';
import {
  beatAt,
  beatLengthAt,
  distanceAt,
  offBeat,
  speedAt,
  timeAtDistance,
  timeOfBeat,
} from './clock';

// 10 values a second: one second at 10 m/s, then one at 20 m/s.
const dist = [
  ...Array.from({ length: 11 }, (_, i) => i),
  ...Array.from({ length: 10 }, (_, i) => 12 + 2 * i),
];

describe('distanceAt', () => {
  it('interpolates between samples', () => {
    expect(distanceAt(dist, 0)).toBe(0);
    expect(distanceAt(dist, 0.55)).toBeCloseTo(5.5);
    expect(distanceAt(dist, 1.25)).toBeCloseTo(15);
  });

  it('holds the ends before the song and after it', () => {
    expect(distanceAt(dist, -3)).toBe(0);
    expect(distanceAt(dist, 99)).toBe(30);
    expect(distanceAt([], 1)).toBe(0);
  });

  it('never goes backwards', () => {
    let last = -1;
    for (let t = -0.5; t < 2.5; t += 0.013) {
      const s = distanceAt(dist, t);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
  });
});

describe('speedAt', () => {
  it('is the slope of the distance', () => {
    expect(speedAt(dist, 0.5)).toBeCloseTo(10);
    expect(speedAt(dist, 1.5)).toBeCloseTo(20);
    expect(speedAt(dist, 99)).toBeCloseTo(20);
  });
});

describe('timeAtDistance', () => {
  it('undoes distanceAt', () => {
    for (const t of [0, 0.31, 0.99, 1.0, 1.42, 1.97]) {
      expect(timeAtDistance(dist, distanceAt(dist, t))).toBeCloseTo(t, 6);
    }
  });

  it('gives the earliest time where the wave stands still', () => {
    expect(timeAtDistance([0, 1, 1, 1, 2], 1)).toBeCloseTo(0.1);
  });

  it('clamps outside the wave', () => {
    expect(timeAtDistance(dist, -5)).toBe(0);
    expect(timeAtDistance(dist, 500)).toBe(2);
  });
});

// Beats at 0.5 s every 0.6 s, then the tempo doubles.
const beats = [0.5, 1.1, 1.7, 2.3, 2.6, 2.9];

describe('beatAt and timeOfBeat', () => {
  it('counts beats, with fractions between them', () => {
    expect(beatAt(beats, 0.5)).toBe(0);
    expect(beatAt(beats, 1.4)).toBeCloseTo(1.5);
    expect(beatAt(beats, 2.45)).toBeCloseTo(3.5);
  });

  it('carries the nearest beat length on past either end', () => {
    expect(beatAt(beats, -0.1)).toBeCloseTo(-1);
    expect(beatAt(beats, 3.2)).toBeCloseTo(6);
  });

  it('undo each other', () => {
    for (const t of [-0.4, 0.5, 0.93, 2.3, 2.71, 3.4]) {
      expect(timeOfBeat(beats, beatAt(beats, t))).toBeCloseTo(t, 9);
    }
  });

  it('cope with one beat or none', () => {
    expect(beatAt([], 3)).toBe(0);
    expect(beatAt([2], 3)).toBe(1);
    expect(timeOfBeat([2], 1)).toBe(3);
  });
});

describe('beatLengthAt', () => {
  it('follows a tempo change', () => {
    expect(beatLengthAt(beats, 1)).toBeCloseTo(0.6);
    expect(beatLengthAt(beats, 2.7)).toBeCloseTo(0.3);
    expect(beatLengthAt(beats, 10)).toBeCloseTo(0.3);
  });
});

describe('offBeat', () => {
  it('is how early or late a moment is against the nearest beat', () => {
    expect(offBeat(beats, 1.13)).toBeCloseTo(0.03);
    expect(offBeat(beats, 1.06)).toBeCloseTo(-0.04);
  });

  it('can measure against half beats', () => {
    expect(offBeat(beats, 1.42, 2)).toBeCloseTo(0.02);
    expect(offBeat(beats, 1.42)).toBeCloseTo(-0.28);
  });
});
