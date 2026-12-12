import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { compile } from './compile/index';
import { DOWNHILL_TUNING, toDownhill } from './downhill';
import { withRideTuning } from './rideTuning';
import {
  RIDE_FX,
  RIDE_INTENT,
  RIDE_FX_SIZE,
  RIDE_FX_SLOTS,
  RIDE_MODE,
  RIDE_RATE,
  airborne,
  createRide,
  createRideLog,
  createRideState,
  hashRideState,
  pushRideIntent,
  stepRide,
  type RideState,
} from './ride';
import { buildSurface, heightAt } from './surface';
import { upperAt } from './upper';
import { distanceAt } from './clock';
import { createBot } from './bot';

const song = SYNTH_SONGS[1] ?? SYNTH_SONGS[0];
if (!song) throw new Error('no synthetic song');
const downhill = toDownhill(
  compile(analysisOfSong(renderSong(song)), {
    id: song.id,
    title: song.title,
    artist: 'Synthetic',
    seed: song.seed,
    intensity: 2,
  }),
);
const ride = createRide(downhill, buildSurface(downhill, DOWNHILL_TUNING), DOWNHILL_TUNING);
const line = new Float32Array(2);

/** The fx codes told since `from` (an fx count). */
function toldSince(state: RideState, from: number): number[] {
  const codes: number[] = [];
  for (let n = from; n < state.fxCount; n++) {
    codes.push(state.fx[(n % RIDE_FX_SLOTS) * RIDE_FX_SIZE + 1] ?? -1);
  }
  return codes;
}

/**
 * Rides with no input to the launch before rail `index`, then, in its air, puts the rider over the
 * rail's line with nothing across: as a rider who steered there would be.
 */
function overRail(index: number): { state: RideState; log: ReturnType<typeof createRideLog> } {
  const rail = ride.uppers[index];
  if (!rail) throw new Error('no such rail');
  const state = createRideState(ride);
  const log = createRideLog();
  stepRide(ride, state, log, rail.t0);
  expect(state.mode).toBe(RIDE_MODE.air);
  const along = distanceAt(ride.surface.dist, rail.t0);
  upperAt(ride.surface, rail, along, along, rail.t0, line);
  state.x = line[0] ?? 0;
  state.vx = 0;
  state.airWant = 0;
  return { state, log };
}

/** Rides `state` on from `t` until `done` says so or `until`; returns the song time it stopped. */
function rideUntil(
  state: RideState,
  log: ReturnType<typeof createRideLog>,
  t: number,
  until: number,
  done: () => boolean,
): number {
  let at = t;
  while (!done() && at < until) {
    at += 1 / RIDE_RATE;
    stepRide(ride, state, log, at);
  }
  return at;
}

/** A rider caught on rail `index` from the launch's air; the song time they were caught. */
function caught(index: number): {
  state: RideState;
  log: ReturnType<typeof createRideLog>;
  t: number;
} {
  const rail = ride.uppers[index];
  if (!rail) throw new Error('no rail');
  const { state, log } = overRail(index);
  const t = rideUntil(state, log, rail.t0, rail.t1, () => state.upper >= 0);
  expect(state.upper).toBe(index);
  return { state, log, t };
}

/** The height of the ribbons under the rider, where they are. */
function ribbonUnder(state: RideState): number {
  const at = state.tick / RIDE_RATE;
  return heightAt(ride.surface, distanceAt(ride.surface.dist, at), state.x, at);
}

describe('grinding an upper rail (ADR 31)', () => {
  it('the ride has rails', () => {
    expect(ride.uppers.length).toBeGreaterThan(3);
  });

  it('catches a rider coming down from the launch onto it, as a landing, and holds them', () => {
    const index = 1;
    const rail = ride.uppers[index];
    if (!rail) throw new Error('no rail');
    const { state, log } = overRail(index);
    const from = state.fxCount;
    let t = rail.t0;
    while (state.upper < 0 && t < rail.t1) {
      t += 1 / RIDE_RATE;
      stepRide(ride, state, log, t);
      // Rising, nothing is caught.
      if (state.vy > 0) expect(state.upper).toBe(-1);
    }
    expect(state.upper).toBe(index);
    expect(state.slide).not.toBe(0);
    expect(state.slideRibbon).toBe(rail.ribbon);
    expect(toldSince(state, from)).toEqual(expect.arrayContaining([RIDE_FX.land, RIDE_FX.slide]));
    // The slide is told with a side of ±2, so its sound is a rail's.
    const told = ((state.fxCount - 1) % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    expect(state.fx[told + 1]).toBe(RIDE_FX.slide);
    expect(Math.abs(state.fx[told + 3] ?? 0)).toBe(2000);
    // Held on the rail's line at its height, landed, until the rail ends.
    const end = distanceAt(ride.surface.dist, rail.t1);
    while (state.upper >= 0) {
      t += 1 / RIDE_RATE;
      stepRide(ride, state, log, t);
      if (state.upper < 0) break;
      // The state's own step time: `t` runs a little ahead of it.
      const at = state.tick / RIDE_RATE;
      const along = distanceAt(ride.surface.dist, at);
      upperAt(ride.surface, rail, along, along, at, line);
      expect(state.x).toBeCloseTo(line[0] ?? 0, 4);
      expect(state.y).toBeCloseTo(line[1] ?? 0, 2);
      expect(state.mode).toBe(RIDE_MODE.surf);
      expect(airborne(ride, state)).toBe(false);
    }
    // It ends where the rail sinks into its ribbon, on that ribbon, and is told as a trick.
    expect(distanceAt(ride.surface.dist, t)).toBeGreaterThanOrEqual(end - 0.5);
    expect(state.slide).toBe(0);
    expect(state.mode).toBe(RIDE_MODE.surf);
    expect(toldSince(state, from)).toContain(RIDE_FX.trick);
  });

  it('lets a rider far from its line fall past it', () => {
    const rail = ride.uppers[1];
    if (!rail) throw new Error('no rail');
    const { state, log } = overRail(1);
    state.x += 3;
    for (let t = rail.t0; t < rail.t1; t += 1 / RIDE_RATE) {
      stepRide(ride, state, log, t);
      expect(state.upper).toBe(-1);
    }
  });

  it('replays the same', () => {
    const a = overRail(2);
    const b = overRail(2);
    const end = (ride.uppers[2]?.t1 ?? 0) + 1;
    stepRide(ride, a.state, a.log, end);
    stepRide(ride, b.state, b.log, end);
    expect(hashRideState(a.state)).toBe(hashRideState(b.state));
  });

  for (const way of [-1, 1]) {
    it(`steps off ${way < 0 ? 'left' : 'right'} on a carve and falls from the rail's height to the ribbon below`, () => {
      const rail = ride.uppers[1];
      if (!rail) throw new Error('no rail');
      const { state, log, t } = caught(1);
      // A little carve holds on; a carve by `slideLet` steps off.
      pushRideIntent(log, RIDE_INTENT.carve, t + 0.1, way * 0.3);
      let at = rideUntil(state, log, t, t + 0.3, () => false);
      expect(state.upper).toBe(1);
      const lineAt = state.tick / RIDE_RATE;
      upperAt(ride.surface, rail, distanceAt(ride.surface.dist, lineAt), 0, lineAt, line);
      pushRideIntent(log, RIDE_INTENT.carve, at + 0.05, way);
      at = rideUntil(state, log, at, at + 0.5, () => state.upper < 0);
      const left = state.y;
      expect(state.upper).toBe(-1);
      expect(state.slide).toBe(0);
      expect((state.x - (line[0] ?? 0)) * way).toBeGreaterThan(0);
      // Into the air, its peak no higher than the rail it left.
      at = rideUntil(state, log, at, at + 0.2, () => state.mode === RIDE_MODE.air);
      expect(state.mode).toBe(RIDE_MODE.air);
      expect(left - ribbonUnder(state)).toBeGreaterThan(1);
      // And down onto the ribbon below, still under the rail.
      pushRideIntent(log, RIDE_INTENT.release, at, 0);
      rideUntil(state, log, at, rail.t1, () => state.mode === RIDE_MODE.surf);
      expect(state.mode).toBe(RIDE_MODE.surf);
      expect(state.upper).toBe(-1);
      expect(state.ribbon).toBeGreaterThanOrEqual(0);
      // The rail's own climb may carry the rider a little higher; nothing more.
      expect(state.peak).toBeLessThan(left + 0.15);
    });
  }

  it('pops off the rail into a new air and is caught on it again coming down', () => {
    const rail = ride.uppers[1];
    if (!rail) throw new Error('no rail');
    const { state, log, t } = caught(1);
    const from = state.fxCount;
    pushRideIntent(log, RIDE_INTENT.popDown, t + 0.1, 0);
    pushRideIntent(log, RIDE_INTENT.popUp, t + 0.15, 0);
    let at = rideUntil(state, log, t, t + 0.3, () => state.mode === RIDE_MODE.air);
    expect(state.mode).toBe(RIDE_MODE.air);
    expect(state.upper).toBe(-1);
    expect(toldSince(state, from)).toEqual(expect.arrayContaining([RIDE_FX.pop, RIDE_FX.trick]));
    at = rideUntil(state, log, at, rail.t1, () => state.upper >= 0);
    expect(state.upper).toBe(1);
    expect(at).toBeLessThan(rail.t1);
  });

  it('lets a tap pop from the ribbon below rise up through the rail, and catches it coming down', () => {
    const rail = ride.uppers[1];
    if (!rail) throw new Error('no rail');
    const { state, log } = overRail(1);
    state.x += 2;
    let at = rideUntil(state, log, rail.t0, rail.t1, () => state.mode === RIDE_MODE.surf);
    expect(state.mode).toBe(RIDE_MODE.surf);
    // On the ribbon under the rail, with nothing across.
    const lineAt = state.tick / RIDE_RATE;
    const along = distanceAt(ride.surface.dist, lineAt);
    upperAt(ride.surface, rail, along, along, lineAt, line);
    state.x = line[0] ?? 0;
    state.vx = 0;
    at = rideUntil(state, log, at, at + 0.1, () => false);
    at = rideUntil(state, log, at, rail.t1, () => state.mode === RIDE_MODE.surf);
    expect(state.mode).toBe(RIDE_MODE.surf);
    expect(state.ribbon).toBe(rail.ribbon);
    pushRideIntent(log, RIDE_INTENT.popDown, at + 0.02, 0);
    pushRideIntent(log, RIDE_INTENT.popUp, at + 0.05, 0);
    let rose = false;
    while (state.upper < 0 && at < rail.t1) {
      at += 1 / RIDE_RATE;
      stepRide(ride, state, log, at);
      if (state.vy > 0) {
        expect(state.upper).toBe(-1);
        const now = state.tick / RIDE_RATE;
        const s = distanceAt(ride.surface.dist, now);
        upperAt(ride.surface, rail, s, s, now, line);
        if (state.y > (line[1] ?? 0)) rose = true;
      }
    }
    expect(rose).toBe(true);
    expect(state.upper).toBe(1);
  });
});

describe('the autopilot on the upper rails (ADR 31)', () => {
  it('catches most rails from the launches’ air and rides them to their end', () => {
    const state = createRideState(ride);
    const log = createRideLog();
    const bot = createBot(ride, downhill.seed);
    const caughtRails = new Set<number>();
    const ridden = new Set<number>();
    let on = -1;
    let onAlong = 0;
    for (let t = 0; !state.done; t += 1 / 60) {
      bot.run(ride, state, log, t);
      if (state.upper >= 0) {
        on = state.upper;
        caughtRails.add(on);
        onAlong = distanceAt(ride.surface.dist, state.tick / RIDE_RATE);
      } else if (on >= 0) {
        const rail = ride.uppers[on];
        if (rail && onAlong >= rail.s1 - 1) ridden.add(on);
        on = -1;
      }
    }
    expect(caughtRails.size).toBeGreaterThanOrEqual(ride.uppers.length / 2);
    expect(ridden.size).toBe(caughtRails.size);
  });
});

/** Whether a rider put `offset` across of rail 1's line in the launch's air, wanting `want` across, is caught on it. */
function catchesFrom(on: typeof ride, offset: number, want: number): boolean {
  const rail = on.uppers[1];
  if (!rail) throw new Error('no rail');
  const state = createRideState(on);
  const log = createRideLog();
  stepRide(on, state, log, rail.t0);
  const along = distanceAt(on.surface.dist, rail.t0);
  upperAt(on.surface, rail, along, along, rail.t0, line);
  state.x = (line[0] ?? 0) + offset;
  state.vx = want;
  state.airWant = want;
  for (let t = rail.t0; t < rail.t1 && state.mode === RIDE_MODE.air; t += 1 / RIDE_RATE) {
    stepRide(on, state, log, t);
    if (state.upper >= 0) return true;
  }
  return false;
}

describe('an easier catch on an upper rail (ADR 33)', () => {
  // The catch before ADR 33: a narrow line and no pull.
  const narrowTuning = withRideTuning({
    ...DOWNHILL_TUNING,
    railCatch: 0.45,
    railAcross: 3,
    railBelow: 0.3,
    railPullRate: 0,
  });
  const narrow = createRide(downhill, buildSurface(downhill, narrowTuning), narrowTuning);

  for (const way of [-1, 1]) {
    it(`catches a rider coming down 0.8 m to the ${way < 0 ? 'left' : 'right'}, a near miss before`, () => {
      expect(catchesFrom(narrow, way * 0.8, 0)).toBe(false);
      expect(catchesFrom(ride, way * 0.8, 0)).toBe(true);
    });

    it(`pulls a rider falling 1.8 m to the ${way < 0 ? 'left' : 'right'} onto it`, () => {
      expect(catchesFrom(narrow, way * 1.8, 0)).toBe(false);
      expect(catchesFrom(ride, way * 1.8, 0)).toBe(true);
    });

    it(`lets a rider ${way < 0 ? 'left' : 'right'} of it whose thumb asks away miss it`, () => {
      expect(catchesFrom(ride, way * 1.8, way * 2)).toBe(false);
    });
  }
});
