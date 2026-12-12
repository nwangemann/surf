import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/sunrise.ride.json';
import { reviewStrip, STRIP_RATE } from './reviewStrip';
import type { RideCourse } from './types';

const ride = fixture as unknown as RideCourse;

describe('a ride seen from above for the review', () => {
  const strip = reviewStrip(ride);

  it('has a ribbon for each instrument, each stretch in time order inside the song', () => {
    expect(strip.ribbons.map((ribbon) => ribbon.role)).toEqual(ride.ribbons.map((r) => r.role));
    for (const ribbon of strip.ribbons) {
      expect(ribbon.spans.length).toBeGreaterThan(0);
      for (const span of ribbon.spans) {
        expect(span.times[0]).toBeGreaterThanOrEqual(0);
        expect(span.times.at(-1)).toBeLessThanOrEqual(ride.durationSec);
        span.times.forEach((time, i) => {
          if (i > 0) expect(time).toBeGreaterThanOrEqual(span.times[i - 1] ?? 0);
          expect(span.high[i]).toBeGreaterThanOrEqual(span.low[i] ?? 0);
          expect(Math.abs(span.high[i] ?? 0)).toBeLessThanOrEqual(strip.reach);
          expect(Math.abs(span.low[i] ?? 0)).toBeLessThanOrEqual(strip.reach);
        });
      }
    }
  });

  it('shows an instrument that rests as more than one stretch, or one shorter than the song', () => {
    const played = strip.ribbons.map((ribbon) =>
      ribbon.spans.reduce((sum, span) => sum + (span.times.at(-1) ?? 0) - (span.times[0] ?? 0), 0),
    );
    expect(Math.min(...played)).toBeLessThan(ride.durationSec * 0.9);
  });

  it('carries the sections from calmest to fullest and the loudness of the whole song', () => {
    expect(strip.sections).toHaveLength(ride.sections.length);
    const full = strip.sections.map((section) => section.full);
    expect(Math.min(...full)).toBe(0);
    expect(Math.max(...full)).toBe(1);
    expect(strip.loudness.length / STRIP_RATE).toBeCloseTo(ride.durationSec, 0);
    expect(Math.max(...strip.loudness)).toBeLessThanOrEqual(1);
  });
});
