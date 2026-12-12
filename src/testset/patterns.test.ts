import { describe, expect, it } from 'vitest';
import { modeScale } from '../analysis/mode';
import {
  COMP_SYMBOLS,
  FIGURE_SYMBOLS,
  parseDrumGrid,
  parseMotif,
  parsePitchedGrid,
  stepBeats,
} from './patterns';

const major = modeScale('major');

describe('drum grids', () => {
  it('reads velocities by step, bar by bar', () => {
    const [one, two] = parseDrumGrid('X---x---o---g--- | ----------------');
    expect(one).toEqual([
      { step: 0, velocity: 1 },
      { step: 4, velocity: 0.8 },
      { step: 8, velocity: 0.5 },
      { step: 12, velocity: 0.25 },
    ]);
    expect(two).toEqual([]);
  });

  it('splits a roll evenly through its step', () => {
    const [bar] = parseDrumGrid('r-t-------------');
    expect(bar).toEqual([
      { step: 0, velocity: 0.7 },
      { step: 0.5, velocity: 0.7 },
      { step: 2, velocity: 0.6 },
      { step: 2 + 1 / 3, velocity: 0.6 },
      { step: 2 + 2 / 3, velocity: 0.6 },
    ]);
  });

  it('throws on a short bar or a bad character', () => {
    expect(() => parseDrumGrid('X---')).toThrow(/16 steps/);
    expect(() => parseDrumGrid('X---q-----------')).toThrow(/Bad drum step/);
  });
});

describe('pitched grids', () => {
  it('a note lasts to the next note or a stop, else to the bar end', () => {
    const [bar] = parsePitchedGrid('1---5-.-8-------', FIGURE_SYMBOLS);
    expect(bar).toEqual([
      { symbol: '1', step: 0, end: 4 },
      { symbol: '5', step: 4, end: 6 },
      { symbol: '8', step: 8, end: 16 },
    ]);
  });

  it('allows only its own symbols', () => {
    expect(parsePitchedGrid('x--X------------', COMP_SYMBOLS)[0]).toHaveLength(2);
    expect(() => parsePitchedGrid('1---------------', COMP_SYMBOLS)).toThrow(/Bad grid step/);
  });
});

describe('motifs', () => {
  it('reads degrees, accidentals, octaves, bends and rests', () => {
    const [bar] = parseMotif("1:4 b3^:4 5':2 r:2 7,:4", major);
    expect(bar).toEqual([
      { step: 0, steps: 4, semitones: 0, bend: false, glide: false },
      { step: 4, steps: 4, semitones: 3, bend: true, glide: false },
      { step: 8, steps: 2, semitones: 19, bend: false, glide: false },
      { step: 10, steps: 2, semitones: null, bend: false, glide: false },
      { step: 12, steps: 4, semitones: -1, bend: false, glide: false },
    ]);
  });

  it('reads a glide after the octave marks', () => {
    const [bar] = parseMotif("5,~:2 1'~^:14", major);
    expect(bar).toEqual([
      { step: 0, steps: 2, semitones: -5, bend: false, glide: true },
      { step: 2, steps: 14, semitones: 12, bend: true, glide: true },
    ]);
    expect(() => parseMotif('5^~:16', major)).toThrow(/Bad motif token/);
  });

  it('throws when a bar does not add up, or a token is bad', () => {
    expect(() => parseMotif('1:4 2:4', major)).toThrow(/add up/);
    expect(() => parseMotif('9:16', major)).toThrow(/Bad motif token/);
  });
});

describe('the swung grid', () => {
  it('is straight with no swing, and moves only the off-beats with it', () => {
    expect([0, 1, 2, 3, 4, 16].map((k) => stepBeats(k, 0))).toEqual([0, 0.25, 0.5, 0.75, 1, 4]);
    expect(stepBeats(2, 0.15)).toBeCloseTo(0.65);
    expect(stepBeats(4, 0.15)).toBe(1);
    expect(stepBeats(1, 0.15)).toBeCloseTo(0.325);
    expect(stepBeats(3, 0.15)).toBeCloseTo(0.825);
  });
});
