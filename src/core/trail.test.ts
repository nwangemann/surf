import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { createBot } from './bot';
import { createRide, createRideLog, createRideState, RIDE_RATE, stepRide } from './ride';
import { buildSurface } from './surface';
import { createTrail, nextTrailTick, recordTrail, slideLean, TRAIL, trailSlot } from './trail';
import type { RideCourse } from './types';

const course = ride as unknown as RideCourse;
const prepared = createRide(course, buildSurface(course));

/** Rides to song time `t` in frames of `frame` seconds, recording the trail at its steps. */
function rideTo(t: number, frame: number) {
  const state = createRideState(prepared);
  const log = createRideLog();
  const bot = createBot(prepared, course.seed);
  const trail = createTrail();
  for (let now = frame; now < t + frame; now += frame) {
    const until = Math.min(now, t);
    for (let next = nextTrailTick(state); next / RIDE_RATE <= until; next += TRAIL.every) {
      bot.run(prepared, state, log, next / RIDE_RATE);
      if (state.tick < next) break;
      recordTrail(trail, state, prepared.tuning.slideLet);
    }
    bot.run(prepared, state, log, until);
  }
  return { state, trail };
}

describe('the trail', () => {
  it('is the same whatever the frame rate', () => {
    const a = rideTo(12, 1 / 60);
    const b = rideTo(12, 0.071);
    expect(b.state.tick).toBe(a.state.tick);
    expect(b.trail.n).toBe(a.trail.n);
    expect(Array.from(b.trail.x)).toEqual(Array.from(a.trail.x));
    expect(Array.from(b.trail.y)).toEqual(Array.from(a.trail.y));
  });

  it('holds the newest records in order, a fixed number of steps apart', () => {
    const { state, trail } = rideTo(12, 1 / 60);
    let last = state.tick + 1;
    for (let back = 0; back < TRAIL.samples; back++) {
      const at = trailSlot(trail, back, state.tick);
      expect(at).toBeGreaterThanOrEqual(0);
      const tick = trail.tick[at] ?? 0;
      expect(tick).toBeLessThan(last);
      expect(tick % TRAIL.every).toBe(0);
      last = tick;
    }
    expect(trailSlot(trail, TRAIL.samples, state.tick)).toBe(-1);
  });

  it('forgets what was ridden after the time a ride is put back to', () => {
    const { state, trail } = rideTo(12, 1 / 60);
    const earlier = createRideState(prepared);
    stepRide(prepared, earlier, createRideLog(), 11.5);
    recordTrail(trail, earlier, prepared.tuning.slideLet);
    expect(trailSlot(trail, 0, earlier.tick)).toBeGreaterThanOrEqual(0);
    expect(trail.tick[trailSlot(trail, 0, earlier.tick)]).toBe(earlier.tick);
    for (let back = 1; back < TRAIL.samples; back++) {
      const at = trailSlot(trail, back, state.tick);
      if (at >= 0) expect(trail.tick[at] ?? 0).toBeLessThan(earlier.tick);
    }
  });

  it('records the edge slide: its side, its ribbon and how hard the thumb leans', () => {
    const trail = createTrail();
    const state = createRideState(prepared);
    recordTrail(trail, state, 0.5);
    const off = trailSlot(trail, 0, state.tick);
    expect([trail.slide[off], trail.slideRibbon[off], trail.lean[off]]).toEqual([0, -1, 0]);
    const held = { ...state, tick: state.tick + TRAIL.every, slide: -1, slideRibbon: 2 };
    recordTrail(trail, { ...held, slideCarve: 0, carving: true, carve: -0.2 }, 0.5);
    const on = trailSlot(trail, 0, held.tick);
    expect(trail.slide[on]).toBe(-1);
    expect(trail.slideRibbon[on]).toBe(2);
    expect(trail.lean[on]).toBeCloseTo(0.4);
    expect(trail.upper[on]).toBe(0);
  });

  it('records whether the slide is on an upper rail (ADR 31)', () => {
    const trail = createTrail();
    const state = createRideState(prepared);
    recordTrail(trail, { ...state, slide: 1, slideRibbon: 0, upper: 0 }, 0.5);
    expect(trail.upper[trailSlot(trail, 0, state.tick)]).toBe(1);
    const later = { ...state, tick: state.tick + TRAIL.every };
    recordTrail(trail, later, 0.5);
    expect(trail.upper[trailSlot(trail, 0, later.tick)]).toBe(0);
  });
});

describe('the slide lean', () => {
  const sliding = { ...createRideState(prepared), slide: 1, slideRibbon: 0, slideCarve: 0.1 };

  it('is the carve turned since the catch as a share of the turn that ends the slide', () => {
    expect(slideLean({ ...sliding, carving: true, carve: 0.35 }, 0.5)).toBeCloseTo(0.5);
    expect(slideLean({ ...sliding, carving: true, carve: -0.15 }, 0.5)).toBeCloseTo(0.5);
    expect(slideLean({ ...sliding, carving: false, carve: 0.9 }, 0.5)).toBeCloseTo(0.2);
  });

  it('is at most 1, and 0 off an edge', () => {
    expect(slideLean({ ...sliding, carving: true, carve: 2 }, 0.5)).toBe(1);
    expect(slideLean({ ...sliding, slide: 0, carving: true, carve: 0.4 }, 0.5)).toBe(0);
  });
});
