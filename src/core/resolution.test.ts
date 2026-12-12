import { describe, expect, it } from 'vitest';
import { createGovernor, governFrame, MIN_SCALE, type Governor } from './resolution.ts';

/** Runs `seconds` of frames whose length is `frameMs(scale)`, and returns the scales seen. */
function run(g: Governor, seconds: number, frameMs: (scale: number) => number): number[] {
  const seen: number[] = [];
  for (let elapsed = 0; elapsed < seconds * 1000;) {
    const ms = frameMs(g.scale);
    governFrame(g, ms);
    seen.push(g.scale);
    elapsed += ms;
  }
  return seen;
}

/** A display that shows a frame every 16.7 ms: work that overruns waits for the next one. */
const onDisplay = (workMs: number) => Math.ceil(workMs / 16.667 - 1e-6) * 16.667;

describe('governFrame', () => {
  it('starts at its ceiling and never steps above it', () => {
    const g = createGovernor(0.6);
    expect(g.scale).toBe(0.6);
    expect(Math.max(...run(g, 40, () => 10))).toBe(0.6);
  });

  it('stays at full size while frames are on time', () => {
    const g = createGovernor();
    expect(new Set(run(g, 20, () => 16.667))).toEqual(new Set([1]));
  });

  it('steps down until frames fit, and stays there', () => {
    // Work that grows with the pixels drawn: 30 ms at full size, on time below about 0.75.
    const g = createGovernor();
    const seen = run(g, 20, (scale) => onDisplay(30 * scale * scale));
    expect(g.scale).toBeLessThan(1);
    expect(g.scale).toBeGreaterThanOrEqual(0.6);
    expect(onDisplay(30 * g.scale * g.scale)).toBeCloseTo(16.667);
    // It settles: over the last five seconds it moves at most one step, to try a larger size.
    const tail = seen.slice(-300);
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('steps down for a stutter that the average hides', () => {
    // One frame in nine takes two turns of the display until the scene is under 0.85.
    const g = createGovernor();
    let n = 0;
    run(g, 10, (scale) => (scale > 0.85 && n++ % 9 === 0 ? 33.333 : 16.667));
    expect(g.scale).toBe(0.8);
  });

  it('tries a larger size less and less often when it does not fit', () => {
    const g = createGovernor();
    const seen = run(g, 120, (scale) => onDisplay(30 * scale * scale));
    let rises = 0;
    for (let i = 1; i < seen.length; i++) if ((seen[i] ?? 0) > (seen[i - 1] ?? 0)) rises++;
    expect(rises).toBeGreaterThan(0);
    expect(rises).toBeLessThan(8);
  });

  it('comes back to full size when the load lifts', () => {
    const g = createGovernor();
    run(g, 10, (scale) => onDisplay(30 * scale * scale));
    expect(g.scale).toBeLessThan(1);
    run(g, 60, () => 16.667);
    expect(g.scale).toBe(1);
  });

  it('gives the size back when a smaller picture is no faster', () => {
    // A display at 30 frames a second: nothing the resolution does changes the frame time.
    const g = createGovernor();
    const seen = run(g, 10, () => 33.333);
    expect(Math.min(...seen)).toBe(MIN_SCALE);
    expect(g.scale).toBe(1);
    // And it is left alone for a good while after.
    expect(new Set(run(g, 15, () => 33.333))).toEqual(new Set([1]));
  });

  it('keeps the smallest size when it helped but was not enough', () => {
    const g = createGovernor();
    run(g, 10, (scale) => 20 + 60 * scale * scale);
    expect(g.scale).toBe(MIN_SCALE);
  });

  it('ignores pauses and nonsense', () => {
    const g = createGovernor();
    for (const ms of [0, -5, 250, 4000, Number.NaN]) governFrame(g, ms);
    expect(g.scale).toBe(1);
    expect(g.average).toBeCloseTo(1000 / 60);
  });

  it('never leaves its range and moves in tenths', () => {
    const g = createGovernor();
    let state = 7;
    const seen = run(g, 60, () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return 10 + (state / 2147483648) * 40;
    });
    for (const scale of seen) {
      expect(scale).toBeGreaterThanOrEqual(MIN_SCALE);
      expect(scale).toBeLessThanOrEqual(1);
      expect(Math.abs(scale * 10 - Math.round(scale * 10))).toBeLessThan(1e-9);
    }
  });
});
