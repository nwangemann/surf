import { describe, expect, it } from 'vitest';
import ride from '../core/__fixtures__/sunrise.ride.json' with { type: 'json' };
import type { RideCourse } from '../core/types';
import {
  audioChecks,
  briefChecks,
  centroid,
  distance,
  fingerprint,
  ribbonsStanding,
  spectrogram,
} from './measure';
import { STEM_ROLES, type RenderedSong, type StemRole } from './song';

const course = ride as unknown as RideCourse;
const RATE = 8000;

const tone = (hz: number, seconds: number, level: number) =>
  Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const t = i / RATE;
    // Silent for the first half second and the last quarter.
    const on = t > 0.5 && t < seconds - 0.25 ? 1 : 0;
    return on * level * Math.sin(2 * Math.PI * hz * t);
  });

/** A made-up rendered song of two stems, a low and a high tone. */
function song(levels: Partial<Record<StemRole, number>>): RenderedSong {
  const seconds = 4;
  const stems = {} as Record<StemRole, Float32Array>;
  for (const role of STEM_ROLES) stems[role] = new Float32Array(0);
  const roles = Object.keys(levels) as StemRole[];
  const mix = new Float32Array(seconds * RATE);
  for (const role of roles) {
    stems[role] = tone(role === 'bass' ? 110 : 880, seconds, levels[role] ?? 0);
    for (let i = 0; i < mix.length; i++) mix[i] = (mix[i] ?? 0) + (stems[role][i] ?? 0);
  }
  const quiet = { onsets: [], active: [] };
  const truth = {
    bpm: 120,
    duration: seconds,
    chords: [
      { start: 0, end: 2, quality: 'min7' },
      { start: 2, end: 4, quality: 'maj' },
    ],
    stems: Object.fromEntries(
      STEM_ROLES.map((role) => [
        role,
        roles.includes(role)
          ? { onsets: [0.5, 1, 1.5, 2, 2.5, 3], active: [[0.5, 3.5]] }
          : quiet,
      ]),
    ),
  };
  return { truth, roles, sampleRate: RATE, stems, mix } as unknown as RenderedSong;
}

describe('the audio checks', () => {
  it('pass nothing that is too quiet, and name each fault', () => {
    const problems = audioChecks(song({ bass: 0.01, synth: 0.01 }));
    expect(problems.some((p) => p.startsWith('loudness'))).toBe(true);
    expect(problems.some((p) => p.includes('lead-in'))).toBe(false);
  });

  it('catch a peak, an offset and a stem that is all of the mix', () => {
    const loud = song({ bass: 1, synth: 0.001 });
    loud.mix.fill(0.05, 0, 0.4 * RATE);
    const problems = audioChecks(loud);
    expect(problems.some((p) => p.startsWith('peak'))).toBe(true);
    expect(problems.some((p) => p.includes('lead-in'))).toBe(true);
    expect(problems.some((p) => p.startsWith('synth is'))).toBe(true);
  });
});

describe('the fingerprint', () => {
  it('finds a high tone brighter than a low one', () => {
    expect(centroid(tone(880, 2, 0.5), RATE)).toBeGreaterThan(centroid(tone(110, 2, 0.5), RATE));
    expect(centroid(new Float32Array(RATE), RATE)).toBe(0);
  });

  it('has its entries in 0–1 and its fixed length, and tells two songs apart', () => {
    const a = fingerprint(song({ bass: 0.3, synth: 0.3 }), course, 0.2);
    const b = fingerprint(song({ bass: 0.3, keys: 0.3 }), course, 0.2, 1 / 6);
    expect(a).toHaveLength(2 + 18 + 2 + 5);
    for (const v of [...a, ...b]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    // Two beats a second is 120 BPM; half the chord time is on a minor seventh.
    expect(a[0]).toBeCloseTo(0.5, 9);
    expect(a[20]).toBeCloseTo(0.5, 9);
    expect(a[21]).toBeCloseTo(0.5, 9);
    expect(distance(a, a)).toBe(0);
    expect(distance(a, b)).toBeGreaterThan(0.05);
    expect(distance([0, 0], [3, 4])).toBeCloseTo(Math.sqrt(12.5), 9);
  });
});

describe('the ride’s shape', () => {
  it('counts the ribbons standing through the song, ten times a second', () => {
    const standing = ribbonsStanding(course);
    expect(standing).toHaveLength(Math.floor(course.durationSec * 10));
    expect(Math.max(...standing)).toBeLessThanOrEqual(course.ribbons.length);
    expect(Math.max(...standing)).toBeGreaterThan(0);
  });

  it('checks a ride against a brief', () => {
    expect(briefChecks({ launches: [0, 99], ribbons: [0, 6], loneSeconds: 0 }, course)).toEqual(
      [],
    );
    const problems = briefChecks({ launches: [5, 9], ribbons: [6, 6], loneSeconds: 999 }, course);
    expect(problems).toHaveLength(3);
  });
});

describe('the spectrogram', () => {
  it('lights the row of a tone’s frequency and leaves the rest dark', () => {
    const grey = spectrogram(tone(1000, 3, 0.5), RATE, 20, 64);
    expect(grey).toHaveLength(20 * 64);
    const column = Array.from({ length: 64 }, (_, r) => grey[r * 20 + 10] ?? 0);
    const brightest = column.indexOf(Math.max(...column));
    // 1 kHz on a log axis from 40 Hz to 4 kHz, rows from the top.
    const expected = 63 - Math.floor((Math.log(1000 / 40) / Math.log(4000 / 40)) * 64);
    expect(Math.abs(brightest - expected)).toBeLessThanOrEqual(1);
    expect(column[0]).toBeLessThan(128);
  });
});
