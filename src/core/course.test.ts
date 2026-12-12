import { describe, expect, it } from 'vitest';
import { distanceAt } from './clock';
import { base64ToBytes, bytesToBase64, checkCourse } from './course';
import fixture from './__fixtures__/sunrise.ride.json';
import { ENV_RATE } from './layers';
import { TUNING } from './tuning';
import type { RideCourse } from './types';

const course = fixture as unknown as RideCourse;

describe('base64', () => {
  it('round-trips bytes, including a long run', () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    expect(bytesToBase64(Uint8Array.from([104, 105]))).toBe('aGk=');
  });
});

describe('the fixture ride', () => {
  it('is sound', () => {
    expect(checkCourse(course)).toEqual([]);
  });

  it('carries the mix and four instruments, each with a ribbon', () => {
    expect(base64ToBytes(course.energy).length).toBe(Math.ceil(course.durationSec * ENV_RATE));
    expect(course.layers.map((l) => l.role).toSorted()).toEqual([
      'bass',
      'drums',
      'keys',
      'vocals',
    ]);
    expect(course.ribbons.map((r) => r.role)).toEqual(course.layers.map((l) => l.role));
  });

  it('has the voice resting in the first verse and singing in the chorus', () => {
    const vocals = course.layers.find((l) => l.role === 'vocals')!;
    const verse = course.sections.find((s) => s.label === 'verse')!;
    const chorus = course.sections.find((s) => s.label === 'chorus')!;
    const playing = (t: number) => vocals.active.some(([a, b]) => t >= a && t < b);
    expect(playing((verse.t0 + verse.t1) / 2)).toBe(false);
    expect(playing((chorus.t0 + chorus.t1) / 2)).toBe(true);
  });

  it('moves at a rideable speed throughout', () => {
    const dist = Float32Array.from(course.dist);
    for (let t = 1; t < course.durationSec - 1; t += 0.5) {
      const speed = distanceAt(dist, t + 0.5) - distanceAt(dist, t - 0.5);
      expect(speed).toBeGreaterThan(TUNING.baseSpeed[1]! * 0.8);
      expect(speed).toBeLessThan(TUNING.baseSpeed[1]! * 1.35);
    }
  });
});

const broken = (change: Partial<RideCourse>) => checkCourse({ ...course, ...change });

describe('checkCourse', () => {
  it('names what is wrong', () => {
    expect(broken({ beats: [3, 2, 1] })).toContain('the beats are not in order');
    expect(broken({ dist: course.dist.slice(0, 10) })[0]).toMatch(/dist has 10 values/);
    expect(broken({ dist: course.dist.map((d, i) => (i === 5 ? -1 : d)) })).toContain(
      'the distance goes backwards',
    );
    expect(broken({ spine: [0, 0] })).toContain('the spine is shorter than the distance');
    expect(broken({ hue: 400 })).toContain('the hue is outside 0–360');
    expect(broken({ tonic: 12 })).toContain('the tonic is not a pitch class');
    expect(broken({ theme: 3 as unknown as string })).toContain('the theme is not a name');
    expect(broken({ minor: 'yes' as unknown as boolean })).toContain('minor is not true or false');
    expect(broken({ energy: '!!' })).toContain('the energy is not base64');
    expect(broken({ layers: course.layers.slice(1) })).toContain(
      'the layer shares do not add up to 1',
    );
  });

  it('checks the ribbons against the layers', () => {
    expect(broken({ ribbons: course.ribbons.slice(1) })[0]).toMatch(/3 ribbons for 4 layers/);
    const [first, ...rest] = course.ribbons;
    expect(broken({ ribbons: [{ ...first!, half: first!.half.slice(0, 5) }, ...rest] })[0]).toMatch(
      /ribbon's half has 5 values/,
    );
    expect(
      broken({ ribbons: [{ ...first!, rise: first!.rise.map(() => 2) }, ...rest] })[0],
    ).toMatch(/rise is outside 0–1/);
  });

  it('checks the onsets', () => {
    const [first, ...rest] = course.layers;
    expect(broken({ layers: [{ ...first!, onsets: [2, 1, 1, 1] }, ...rest] })[0]).toMatch(
      /onsets are not in order/,
    );
  });
});
