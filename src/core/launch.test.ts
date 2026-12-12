import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { createBot } from './bot';
import { compile } from './compile/index';
import {
  airPullAt,
  createRide,
  createRideLog,
  createRideState,
  launchViewAt,
  pushRideIntent,
  rideGravity,
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_FX_SLOTS,
  RIDE_INTENT,
  RIDE_MODE,
  RIDE_RATE,
  stepRide,
  type Ride,
  type RideLog,
  type RideState,
} from './ride';
import { RIDE } from './rideTuning';
import { buildSurface, loudnessAt } from './surface';
import { streamerGlowAt } from './touch';
import type { Intensity, RideCourse } from './types';

/** The generator's ride of each synthetic song at each intensity. */
const COURSES: RideCourse[] = SYNTH_SONGS.flatMap((song) => {
  const analysis = analysisOfSong(renderSong(song));
  return ([0, 1, 2] as Intensity[]).map((intensity) =>
    compile(analysis, {
      id: song.id,
      title: song.title,
      artist: 'Synthetic',
      seed: song.seed,
      intensity,
    }),
  );
});

/** One air off a lift, as ridden. */
interface Air {
  lift: number;
  left: number;
  time: number;
  /** Its top over where it left, and the sideways speed just before and just after the landing. */
  top: number;
  vxBefore: number;
  vxAfter: number;
  /** The gravity it fell under at its top, before any float or dive, and the song time of the top. */
  pull: number;
  topAt: number;
  /** Whether it came down caught on an edge (ADR 17), which sets its own speed. */
  caught: boolean;
  /** The most whole turns of spin it held, and the hardest landing told. */
  spun: number;
  impact: number;
}

/** Rides `course` to its end, by the autopilot or with `log` alone, and gives every air off a lift. */
function airsOf(course: RideCourse, bot: boolean, log: RideLog = createRideLog()): Air[] {
  const ride: Ride = createRide(course, buildSurface(course));
  const s: RideState = createRideState(ride);
  const pilot = createBot(ride, course.seed);
  const airs: Air[] = [];
  let air: Air | undefined;
  let y0 = 0;
  let peak = 0;
  let fxSeen = 0;
  for (let k = 1; !s.done; k++) {
    const t = k / RIDE_RATE;
    const vx = s.vx;
    if (bot) pilot.run(ride, s, log, t);
    else stepRide(ride, s, log, t);
    if (!air && s.mode === RIDE_MODE.air && s.airFrom >= 0) {
      air = {
        lift: s.airFrom,
        left: t,
        time: 0,
        top: 0,
        vxBefore: 0,
        vxAfter: 0,
        pull: 0,
        topAt: t,
        caught: false,
        spun: 0,
        impact: 0,
      };
      y0 = peak = s.y;
    }
    if (air && s.mode === RIDE_MODE.air) {
      if (s.y > peak) {
        peak = s.y;
        air.pull = airPullAt(ride, s, t);
        air.topAt = t;
      }
      air.spun = Math.max(air.spun, Math.abs(s.spinTo - s.spinFrom));
    }
    for (; fxSeen < s.fxCount; fxSeen++) {
      const at = (fxSeen % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
      if (air && s.fx[at + 1] === RIDE_FX.land)
        air.impact = Math.max(air.impact, (s.fx[at + 3] ?? 0) / 1000);
    }
    // Down on a surface.
    if (air && s.mode === RIDE_MODE.surf) {
      air.time = t - air.left;
      air.top = peak - y0;
      air.vxBefore = vx;
      air.vxAfter = s.vx;
      air.caught = s.slide !== 0;
      // A ripple off the run-in that never got clear is not an air.
      if (air.time > 0.1) airs.push(air);
      air = undefined;
    }
  }
  return airs;
}

/** The turns of spin the autopilot held in each launch's air, over every course. */
const botSpins: number[] = [];

describe.each(COURSES.map((course) => ({ id: `${course.id} ${course.intensity}`, course })))(
  'the lifts of $id, ridden',
  ({ course }) => {
    const lifts = course.lifts ?? [];
    const planned = RIDE.launchAir[course.intensity]!;
    const idle = airsOf(course, false);
    const launchAirs = (airs: Air[]) => airs.filter((a) => lifts[a.lift]?.kind === 'launch');

    it('throw a rider who does nothing off every launch, for about its planned air', () => {
      const launches = lifts.flatMap((one, i) => (one.kind === 'launch' ? [i] : []));
      const airs = launchAirs(idle);
      expect(airs.map((a) => a.lift)).toEqual(launches);
      for (const air of airs) {
        expect(air.time).toBeGreaterThan(0.8 * planned);
        expect(air.time).toBeLessThan(1.4 * planned);
        expect(air.left - lifts[air.lift]!.t).toBeLessThan(0.15);
        expect(air.left - lifts[air.lift]!.t).toBeGreaterThan(-0.15);
        expect(air.pull).toBeCloseTo(lifts[air.lift]!.gravity!, 6);
      }
    });

    it('land a launch hard, at no cost in speed', () => {
      for (const air of launchAirs(idle)) {
        expect(air.impact).toBeGreaterThan(RIDE.hardLanding * 0.6);
        // The landing's step still carves and leans on the surface, a hair of speed; a hard
        // landing elsewhere would cost `landShed`, half of it.
        if (!air.caught) expect(Math.abs(air.vxAfter - air.vxBefore)).toBeLessThan(0.01);
      }
    });

    it("drop a rider off a kicker under a pop's gravity", () => {
      const kicked = idle.filter((a) => lifts[a.lift]?.kind !== 'launch');
      for (const air of kicked) {
        const ride = createRide(course, buildSurface(course));
        expect(air.pull).toBeCloseTo(rideGravity(ride, air.topAt) * RIDE.airGravity, 6);
      }
    });

    it('carry the autopilot through every launch', () => {
      const airs = launchAirs(airsOf(course, true));
      botSpins.push(...airs.map((a) => a.spun));
      expect(airs.length).toBe(lifts.filter((one) => one.kind === 'launch').length);
      for (const air of airs) {
        expect(air.time).toBeGreaterThan(0.75 * planned);
        expect(air.time).toBeLessThan(1.5 * planned);
      }
    });
  },
);

describe('a launch, ridden with the thumb', () => {
  const course = COURSES[1]!;
  const lift = course.lifts!.find((one) => one.kind === 'launch')!;
  const idle = airsOf(course, false).find((a) => course.lifts![a.lift] === lift)!;

  it('goes about a pop higher, and longer, popped on the ramp', () => {
    const log = createRideLog();
    pushRideIntent(log, RIDE_INTENT.popDown, lift.t - 0.05);
    pushRideIntent(log, RIDE_INTENT.popUp, lift.t - 0.02);
    const popped = airsOf(course, false, log).find((a) => course.lifts![a.lift] === lift)!;
    expect(popped.top - idle.top).toBeGreaterThan(0.7 * RIDE.popHeight);
    expect(popped.top - idle.top).toBeLessThan(1.3 * RIDE.popHeight);
    expect(popped.time - idle.time).toBeGreaterThan(0.2);
  });

  it('rises an air pop under the launch gravity, about a second more', () => {
    // Taken at the top of the untouched air: a pop taken while still rising keeps only a part
    // of that rise (ADR 16), so it would measure where in the arc it came, not the pop.
    const log = createRideLog();
    pushRideIntent(log, RIDE_INTENT.popDown, idle.topAt);
    pushRideIntent(log, RIDE_INTENT.popUp, idle.topAt + 0.02);
    const popped = airsOf(course, false, log).find((a) => course.lifts![a.lift] === lift)!;
    expect(popped.time - idle.time).toBeGreaterThan(0.7);
    expect(popped.time - idle.time).toBeLessThan(1.8);
  });
});

describe('the autopilot in a launch', () => {
  it('plans its spins by the longer air: some launches spin twice', () => {
    expect(botSpins.length).toBeGreaterThan(0);
    expect(Math.max(...botSpins)).toBeGreaterThanOrEqual(2);
  });
});

/** A happening, as told, with the song time of its step. */
interface Told {
  t: number;
  kind: number;
  ribbon: number;
  strength: number;
}

/**
 * Rides `course` to its end, by the autopilot or with `log` alone, and gives everything told, and
 * the camera's launch view and the streamer's glow at each step.
 */
function toldOf(course: RideCourse, bot: boolean, log: RideLog = createRideLog()) {
  const ride: Ride = createRide(course, buildSurface(course));
  const s: RideState = createRideState(ride);
  const pilot = createBot(ride, course.seed);
  const told: Told[] = [];
  const view: number[] = [];
  const glow: number[] = [];
  let fxSeen = 0;
  for (let k = 1; !s.done; k++) {
    const t = k / RIDE_RATE;
    if (bot) pilot.run(ride, s, log, t);
    else stepRide(ride, s, log, t);
    for (; fxSeen < s.fxCount; fxSeen++) {
      const at = (fxSeen % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
      told.push({
        t: (s.fx[at] ?? 0) / RIDE_RATE,
        kind: s.fx[at + 1] ?? 0,
        ribbon: s.fx[at + 2] ?? -1,
        strength: (s.fx[at + 3] ?? 0) / 1000,
      });
    }
    view.push(launchViewAt(ride, s, t));
    glow.push(streamerGlowAt(s, t));
  }
  return { ride, told, view, glow };
}

describe("a launch's air, answered as it goes", () => {
  const course = COURSES[1]!;
  const launches = course.lifts!.filter((one) => one.kind === 'launch');
  const { ride, told, view, glow } = toldOf(course, true);
  const moves = told.filter((one) => one.kind === RIDE_FX.move);
  const resolves = told.filter((one) => one.kind === RIDE_FX.resolve);

  it('tells the autopilot’s moves as they are made, counting up, in the voice loudest at the drop', () => {
    expect(moves.length).toBeGreaterThan(0);
    for (const lift of launches) {
      const inAir = moves.filter((one) => one.t >= lift.t - 0.2 && one.t < lift.t + 6);
      expect(inAir.length).toBeGreaterThan(0);
      expect(inAir.map((one) => one.strength)).toEqual(inAir.map((_, i) => i + 1));
      const levels = ride.surface.ribbons.map((_, r) => loudnessAt(ride.surface, r, lift.t));
      for (const one of inAir) expect(one.ribbon).toBe(levels.indexOf(Math.max(...levels)));
      // Made through the air, not all at the landing.
      if (inAir.length > 1) expect(inAir[0]!.t).toBeLessThan(inAir[inAir.length - 1]!.t);
    }
    expect(moves.length).toBeGreaterThan(launches.length);
  });

  it('resolves each launch’s landing in place of the run after it, by the moves it held', () => {
    expect(resolves.length).toBe(launches.length);
    for (const one of resolves) {
      const at = told.indexOf(one);
      const landing = told.slice(0, at).findLast((other) => other.kind === RIDE_FX.land)!;
      expect(landing.t).toBe(one.t);
      expect(one.ribbon).toBe(landing.ribbon);
      const held = moves.filter((m) => m.t <= one.t && m.t > one.t - 7);
      expect(one.strength).toBeGreaterThanOrEqual(held[held.length - 1]!.strength);
      expect(told.some((other) => other.kind === RIDE_FX.trick && other.t === one.t)).toBe(false);
    }
  });

  it('tells no move in any other air', () => {
    for (const one of moves) {
      expect(launches.some((lift) => one.t >= lift.t - 0.2 && one.t < lift.t + 6)).toBe(true);
    }
  });

  it('tells a pop in a launch’s air as a move, straight after the pop', () => {
    const lift = launches[0]!;
    const log = createRideLog();
    pushRideIntent(log, RIDE_INTENT.popDown, lift.t + 1.2);
    pushRideIntent(log, RIDE_INTENT.popUp, lift.t + 1.22);
    const idle = toldOf(course, false, log).told;
    const at = idle.findIndex((one) => one.kind === RIDE_FX.airPop && one.t > lift.t);
    expect(idle[at + 1]).toMatchObject({ kind: RIDE_FX.move, strength: 1, t: idle[at]!.t });
    const resolve = idle.find((one) => one.kind === RIDE_FX.resolve && one.t > lift.t)!;
    expect(resolve.strength).toBe(1);
  });

  it('brightens the streamer a step a move and fades it after the landing', () => {
    expect(Math.max(...glow)).toBeGreaterThan(0);
    expect(Math.max(...glow)).toBeLessThanOrEqual(1);
    const last = resolves[resolves.length - 1]!;
    const after = Math.round((last.t + 1) * RIDE_RATE);
    expect(glow[after]).toBe(0);
  });

  it('moves the camera over to the launch’s view and back without a kick', () => {
    expect(Math.max(...view)).toBe(1);
    for (let k = 1; k < view.length; k++) {
      // At most a smooth step over the rise or the ease a step (1.5 × 1/(rate × time)).
      expect(Math.abs(view[k]! - view[k - 1]!)).toBeLessThan(
        1.6 / (RIDE_RATE * Math.min(RIDE.launchCameraRise, RIDE.launchCameraEase)),
      );
    }
    for (const one of resolves) {
      expect(view[Math.round((one.t + RIDE.launchCameraEase + 0.05) * RIDE_RATE)]).toBe(0);
    }
    expect(view[Math.round((launches[0]!.t - 1) * RIDE_RATE)]).toBe(0);
  });
});
