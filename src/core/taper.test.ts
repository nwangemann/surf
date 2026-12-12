import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { createBot } from './bot';
import { distanceAt } from './clock';
import { DOWNHILL_TUNING, toDownhill } from './downhill';
import { createRide, createRideLog, createRideState } from './ride';
import { RIDE, type RideTuning } from './rideTuning';
import {
  buildSurface,
  heightAt,
  railAt,
  ribbonHeightAt,
  ribbonRowAt,
  ribbonSpanAt,
  riseAt,
} from './surface';
import type { RideCourse } from './types';

const course = ride as unknown as RideCourse;
const tapered: RideTuning = { ...DOWNHILL_TUNING, edgeTaper: 0.4 };
const downhill = toDownhill(course, tapered);
const surface = buildSurface(downhill, tapered);
const span = new Float32Array(2);

describe('tapered ribbon edges (ADR 34)', () => {
  it('are off unless asked for', () => {
    expect(RIDE.edgeTaper).toBe(0);
    expect(DOWNHILL_TUNING.edgeTaper).toBe(0);
  });

  it('bring each ribbon down to the sea at its edge, and leave nothing beyond it', () => {
    let edges = 0;
    for (let r = 0; r < surface.ribbons.length; r++) {
      for (let t = 1; t < downhill.durationSec; t += 1.3) {
        const s = distanceAt(surface.dist, t);
        if (riseAt(surface, r, s) <= 0) continue;
        ribbonSpanAt(surface, r, s, span);
        const sea = ribbonHeightAt(surface, r, s, -1000, s, t);
        for (const side of [-1, 1]) {
          const edgeX = (span[0] ?? 0) + side * (span[1] ?? 0);
          expect(ribbonHeightAt(surface, r, s, edgeX, s, t)).toBeCloseTo(sea, 5);
          expect(ribbonHeightAt(surface, r, s, edgeX + side * 0.3, s, t)).toBe(sea);
          edges++;
        }
      }
    }
    expect(edges).toBeGreaterThan(100);
  });

  it('make one continuous surface: no step across any ribbon edge', () => {
    let checked = 0;
    for (let r = 0; r < surface.ribbons.length; r++) {
      for (let t = 1; t < downhill.durationSec; t += 0.9) {
        const s = distanceAt(surface.dist, t);
        if (riseAt(surface, r, s) <= 0) continue;
        ribbonSpanAt(surface, r, s, span);
        const half = span[1] ?? 0;
        for (const side of [-1, 1]) {
          const edgeX = (span[0] ?? 0) + side * half;
          // Steps of 2 cm from inside the taper to beyond the edge: each changes the height by
          // no more than the steepest taper could (its full height over its width, and half again).
          const from = edgeX - side * 0.5 * half;
          const steps = Math.ceil((0.5 * half + 0.5) / 0.02);
          for (let k = 0; k < steps; k++) {
            const x = from + side * k * 0.02;
            const a = heightAt(surface, s, x, t);
            const b = heightAt(surface, s, x + side * 0.02, t);
            expect(Math.abs(b - a), `ribbon ${r} at ${t} s, ${x} m`).toBeLessThan(
              (0.02 * 1.5 * 14) / (0.4 * half),
            );
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('give no edge to grind: no rail line anywhere', () => {
    for (let r = 0; r < surface.ribbons.length; r++) {
      for (let t = 1; t < downhill.durationSec; t += 2.1) {
        const s = distanceAt(surface.dist, t);
        expect(railAt(surface, r, s, -1, t)).toBe(0);
        expect(railAt(surface, r, s, 1, t)).toBe(0);
      }
    }
  });

  it('draw a row with exactly the heights of the ribbon point by point', () => {
    const xs = new Float32Array(9);
    const ys = new Float32Array(9);
    for (let r = 0; r < surface.ribbons.length; r++) {
      for (let t = 1; t < downhill.durationSec; t += 3.1) {
        const s = distanceAt(surface.dist, t);
        ribbonSpanAt(surface, r, s, span);
        for (let j = 0; j < 9; j++) xs[j] = (span[0] ?? 0) + ((j - 4) / 3) * (span[1] ?? 0);
        ribbonRowAt(surface, r, s, s, t, xs, ys, 0, 9);
        for (let j = 0; j < 9; j++) {
          expect(ys[j]).toBe(Math.fround(ribbonHeightAt(surface, r, s, xs[j] ?? 0, s, t)));
        }
      }
    }
  });

  it('are ridden to the end by the autopilot, never caught on an edge', () => {
    const one = createRide(downhill, surface, tapered);
    const state = createRideState(one);
    const log = createRideLog();
    const bot = createBot(one, downhill.seed);
    let edgeSlides = 0;
    for (let t = 0; !state.done && t < downhill.durationSec + 5; t += 1 / 60) {
      bot.run(one, state, log, t);
      if (state.slide !== 0 && state.upper < 0) edgeSlides++;
      expect(Number.isFinite(state.x) && Number.isFinite(state.y)).toBe(true);
    }
    expect(state.done).toBe(true);
    expect(edgeSlides).toBe(0);
  });
});
