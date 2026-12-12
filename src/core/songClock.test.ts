import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/sunrise.ride.json';
import { advanceClock, clockAt, CLOCK_SLEW, createRenderClock, resumePoint } from './songClock';
import type { RideCourse } from './types';

const sunrise = fixture as unknown as RideCourse;

/** An audio clock as a browser reports it: true time, in steps of `quantum` seconds. */
const stepped = (t: number, quantum: number) => Math.floor(t / quantum) * quantum;

describe('the render clock', () => {
  it('takes the audio time when it starts', () => {
    const clock = createRenderClock();
    expect(advanceClock(clock, 1000, 12.5, true)).toBe(12.5);
  });

  it('moves smoothly while the audio clock moves in steps, and stays close to it', () => {
    const clock = createRenderClock();
    const quantum = 1024 / 48000; // a coarse audio callback: 21 ms
    let worst = 0;
    let last = -1;
    for (let frame = 0; frame < 600; frame++) {
      const now = frame * (1000 / 60);
      const truth = 3 + now / 1000;
      const t = advanceClock(clock, now, stepped(truth, quantum), true);
      if (frame > 0) {
        const moved = t - last;
        expect(moved).toBeGreaterThan(1 / 60 - CLOCK_SLEW - 1e-9);
        expect(moved).toBeLessThan(1 / 60 + CLOCK_SLEW + 1e-9);
      }
      // The stepped clock reads behind the truth by half a step on average.
      if (frame > 120) worst = Math.max(worst, Math.abs(t - (truth - quantum / 2)));
      last = t;
    }
    expect(worst).toBeLessThan(0.005);
  });

  it('pulls out a drift between the display timer and the audio clock', () => {
    const clock = createRenderClock();
    let t = 0;
    for (let frame = 0; frame < 1200; frame++) {
      const now = frame * (1000 / 60);
      // The audio runs 0.1% fast against the display timer.
      t = advanceClock(clock, now, (now / 1000) * 1.001, true);
    }
    expect(Math.abs(t - (1199 / 60) * 1.001)).toBeLessThan(0.002);
  });

  it('jumps when it is far off, as after a seek or a stall', () => {
    const clock = createRenderClock();
    advanceClock(clock, 0, 10, true);
    expect(advanceClock(clock, 16, 40, true)).toBe(40);
    // A frame that took a second: the audio played on, and so does the clock.
    expect(advanceClock(clock, 1016, 41, true)).toBeCloseTo(41, 2);
  });

  it('holds still while paused and picks up from the audio time after', () => {
    const clock = createRenderClock();
    advanceClock(clock, 0, 10, true);
    expect(advanceClock(clock, 500, 10.2, false)).toBe(10.2);
    expect(advanceClock(clock, 900, 10.2, false)).toBe(10.2);
    expect(clockAt(clock, 2000)).toBe(10.2);
    expect(advanceClock(clock, 1000, 6, true)).toBe(6);
  });

  it('gives the song time of a moment between frames', () => {
    const clock = createRenderClock();
    advanceClock(clock, 1000, 5, true);
    advanceClock(clock, 1016, 5.016, true);
    expect(clockAt(clock, 1010)).toBeCloseTo(5.01, 6);
    expect(clockAt(clock, 1020)).toBeCloseTo(5.02, 6);
  });
});

describe('resuming after a pause', () => {
  const beats = Array.from({ length: 32 }, (_, i) => 0.5 + i * 0.6);
  const bars = [0, 4, 8, 12, 16, 20, 24, 28];

  it('goes back to the start of the bar, with one bar of count-in on the beat', () => {
    const point = resumePoint(beats, bars, 0.5 + 9.3 * 0.6);
    expect(point.from).toBeCloseTo(0.5 + 8 * 0.6);
    expect(point.leadIn).toBeCloseTo(2.4);
    expect(point.clicks).toHaveLength(4);
    point.clicks.forEach((t, i) => expect(t).toBeCloseTo(beats[4 + i]!));
  });

  it('uses the bar before for the tempo in the last bar', () => {
    const point = resumePoint(beats, bars, beats[30]!);
    expect(point.from).toBeCloseTo(beats[28]!);
    expect(point.leadIn).toBeCloseTo(2.4);
  });

  it('starts from the top before the first bar', () => {
    expect(resumePoint(beats, bars, 0.2)).toEqual({ from: 0, leadIn: 0, clicks: [] });
  });

  it('follows a tempo that changes', () => {
    const uneven = [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.5];
    const point = resumePoint(uneven, [0, 4, 8], 5.2);
    expect(point.from).toBe(4);
    expect(point.leadIn).toBeCloseTo(2);
    expect(point.clicks[0]).toBeCloseTo(2);
  });

  it('works on the fixture ride', () => {
    const point = resumePoint(sunrise.beats, sunrise.bars, 30);
    expect(point.from).toBeLessThanOrEqual(30);
    expect(30 - point.from).toBeLessThan(point.leadIn);
    expect(sunrise.beats).toContain(point.from);
  });
});
