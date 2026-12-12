import { describe, expect, it } from 'vitest';
import sunrise from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { bytesToBase64 } from './course';
import { ENV_RATE, type Role } from './layers';
import {
  airborne,
  CHARGE_TIME,
  chargeShareAt,
  copyRideState,
  GRAB,
  createRide,
  createRideLog,
  createRideState,
  flickRates,
  flickTrick,
  hashRideState,
  overspinAt,
  overspinShare,
  poseAhead,
  poweredShareAt,
  settleAngle,
  steadyPose,
  pushRideIntent,
  recordRideIntent,
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_INTENT,
  RIDE_MODE,
  RIDE_RATE,
  rideBlendAt,
  airGravityAt,
  rideGravity,
  stepRide,
  type RideIntentKind,
  type RideState,
} from './ride';
import {
  CHARACTERS,
  RIDE,
  wallRun,
  withCharacters,
  withRideTuning,
  type RideTuning,
} from './rideTuning';
import { createRng } from './rng';
import { bowlWall, buildSurface, heightAt } from './surface';
import { DIST_RATE, RIBBON_STEP, SPINE_STEP, type RideCourse } from './types';

const DT = 1 / RIDE_RATE;
const SPEED = 16;
const SECONDS = 30;

interface Strip {
  role: Role;
  centre: number;
  half: number;
  base: number;
  /** Loudness 0–1 for the whole song: 0 leaves the ribbon flat. */
  loud?: number;
  /** Song times of notes at full strength. */
  notes?: number[];
  /** Where along the path it exists, in metres; everywhere unless given. */
  from?: number;
  to?: number;
  /** The distance it rises from the sea over before `from`, and tapers over after `to`. */
  ramp?: number;
  /** How far its middle line moves across for each metre along from `driftFrom` metres: none unless given. */
  drift?: number;
  driftFrom?: number;
}

/**
 * The crest these tests throw the rider with: 0.7 m tall and 5 m long, on the drums' ribbon,
 * whatever the drums' own character is tuned to.
 */
const TALL = withCharacters({ drums: { crest: 0.7, crestHalf: 2.5 } });

/** A straight course at a steady 16 m/s and 100 beats a minute, with the ribbons given. */
// Most tests are about a ride on a ribbon or in the air: the floor's ramps (ADR 27) are off in
// them, and on in the floor's own tests.
const NO_RAMPS: RideTuning = { ...RIDE, floorRampHeight: 0 };

function world(strips: Strip[], characters = TALL, tuning: RideTuning = NO_RAMPS) {
  const length = SPEED * SECONDS;
  const dist = Array.from({ length: SECONDS * DIST_RATE + 1 }, (_, i) => (i * SPEED) / DIST_RATE);
  const samples = Math.ceil(length / RIBBON_STEP) + 1;
  const course = {
    durationSec: SECONDS,
    intensity: 1,
    jumpBeats: 1,
    beats: Array.from({ length: SECONDS / 0.6 + 1 }, (_, i) => i * 0.6),
    dist,
    spine: Array.from({ length: 2 * (Math.ceil(length / SPINE_STEP) + 1) }, () => 0),
    layers: strips.map((strip) => ({
      role: strip.role,
      env: bytesToBase64(new Uint8Array(SECONDS * ENV_RATE).fill(255 * (strip.loud ?? 0))),
      active: [[0, SECONDS]] as const,
      share: 1 / strips.length,
      onsets: (strip.notes ?? []).flatMap((at) => [at, 1]),
    })),
    ribbons: strips.map((strip) => ({
      role: strip.role,
      centre: Array.from(
        { length: samples },
        (_, i) =>
          strip.centre + (strip.drift ?? 0) * Math.max(0, i * RIBBON_STEP - (strip.driftFrom ?? 0)),
      ),
      half: Array.from({ length: samples }, () => strip.half),
      base: Array.from({ length: samples }, () => strip.base),
      rise: Array.from({ length: samples }, (_, i) => {
        const s = i * RIBBON_STEP;
        const outside = Math.max((strip.from ?? -1) - s, s - (strip.to ?? length + 1), 0);
        return Math.max(0, 1 - outside / (strip.ramp ?? 1e-9));
      }),
    })),
  } as unknown as RideCourse;
  const surface = buildSurface(course, tuning, characters);
  return { course, surface, ride: createRide(course, surface) };
}

type Script = [t: number, kind: RideIntentKind, value?: number][];

function logOf(script: Script) {
  const log = createRideLog();
  for (const [t, kind, value] of script) pushRideIntent(log, kind, t, value);
  return log;
}

/** Rides `script` to song time `until`, from `x` metres across if given. */
function run(w: ReturnType<typeof world>, script: Script, until: number, x = 0): RideState {
  const state = createRideState(w.ride, x);
  stepRide(w.ride, state, logOf(script), until);
  return state;
}

/** The tuning with the return (ADR 18) left out, for tests of the sea and the sides themselves. */

const flat = (tuning: RideTuning = RIDE) =>
  world([{ role: 'bass', centre: 0, half: 20, base: 0.6 }], TALL, tuning);

// A dome 16 m wide and about a metre and a half tall in the middle.
const dome = () => world([{ role: 'vocals', centre: 0, half: 8, base: 0.6, loud: 1 }]);

describe('across on one surface', () => {
  it('stands on the surface', () => {
    const w = flat();
    const state = run(w, [], 2);
    expect(state.tick).toBe(2 * RIDE_RATE);
    expect(state.y).toBeCloseTo(0.6, 5);
    expect(state.ribbon).toBe(0);
    expect(state.x).toBe(0);
  });

  it('carves to a sideways speed, not to a place', () => {
    const w = flat();
    const state = run(w, [[1, RIDE_INTENT.carve, 1]], 2);
    expect(state.vx).toBeCloseTo(RIDE.carveSpeed, 1);
    // Grip 8 a second: most of the speed inside a quarter of a second.
    expect(run(w, [[1, RIDE_INTENT.carve, 1]], 1.25).vx).toBeGreaterThan(0.8 * RIDE.carveSpeed);
    const later = run(w, [[1, RIDE_INTENT.carve, 1]], 2.5);
    expect(later.x - state.x).toBeCloseTo(RIDE.carveSpeed * 0.5, 1);
    expect(run(w, [[1, RIDE_INTENT.carve, -0.5]], 2).vx).toBeCloseTo(-0.5 * RIDE.carveSpeed, 1);
    expect(run(w, [[1, RIDE_INTENT.carve, 7]], 2).vx).toBeCloseTo(RIDE.carveSpeed, 1);
  });

  it('draws an arc when the carve changes side', () => {
    const w = flat();
    const state = createRideState(w.ride);
    const log = logOf([
      [1, RIDE_INTENT.carve, 1],
      [2, RIDE_INTENT.carve, -1],
    ]);
    let most = 0;
    let before = 0;
    let turned = 0;
    for (let t = 1; t <= 3; t += DT) {
      stepRide(w.ride, state, log, t);
      // Speed changes by a little each step: no corner.
      expect(Math.abs(state.vx - before)).toBeLessThan(2 * RIDE.carveSpeed * RIDE.grip * DT + 1e-9);
      before = state.vx;
      most = Math.max(most, state.x);
      if (state.tick === 2 * RIDE_RATE) turned = state.x;
    }
    // It ran on to the right after the thumb crossed over, then came back: a short run on, since
    // the grip is quick (ADR 16).
    expect(most).toBeGreaterThan(turned + 0.1);
    expect(state.x).toBeLessThan(most - 5);
  });

  it('glides on with the thumb lifted, losing half its sideways speed in a second and a half', () => {
    const w = flat();
    const script: Script = [
      [1, RIDE_INTENT.carve, 0.5],
      [2, RIDE_INTENT.release],
    ];
    const at = run(w, script, 2);
    const after = run(w, script, 2 + RIDE.glideHalf);
    expect(after.vx / at.vx).toBeCloseTo(0.5, 2);
    expect(after.x).toBeGreaterThan(at.x + 4);
  });

  it('follows the surface as it is at each moment', () => {
    // A voice: a dome across, a swell along.
    const w = world([{ role: 'vocals', centre: 0, half: 8, base: 0.6, loud: 1 }]);
    const state = run(w, [[1, RIDE_INTENT.carve, 0.3]], 2.2);
    const t = state.tick / RIDE_RATE;
    // The same sum, though not always added in the same order: to the last bit or two.
    expect(state.y).toBeCloseTo(heightAt(w.surface, SPEED * t, state.x, t), 12);
    expect(state.floor).toBe(state.y);
  });
});

/**
 * A bowl to ride (ADR 19): one ribbon 10 m each side of the middle, the sea as the outer shelf
 * from 10.8 m, and the wall from its foot at about 20.4 m to the lip at 26 m. No return.
 */
const bowl = () => world([{ role: 'bass', centre: 0, half: 10, base: 0.6 }], TALL);
const LIP_X = RIDE.acrossLimit - RIDE.lipIn;
const LIP_Y = RIDE.wallRadius * (1 - Math.sqrt(1 - RIDE.wallLip * RIDE.wallLip));

/** Steps `state` to `until`, keeping the highest it went and the farthest across. */
function rideBowl(w: ReturnType<typeof bowl>, script: Script, until: number, x: number) {
  const state = createRideState(w.ride, x);
  const log = logOf(script);
  const out = { state, top: -Infinity, far: 0, lipAt: NaN, landAt: NaN };
  while (state.tick < Math.round(until * RIDE_RATE)) {
    const count = state.fxCount;
    stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
    out.top = Math.max(out.top, state.y);
    out.far = Math.max(out.far, Math.abs(state.x));
    for (const h of happenings(state).slice(count)) {
      if (h[1] === RIDE_FX.lip && Number.isNaN(out.lipAt)) out.lipAt = state.tick / RIDE_RATE;
      if (h[1] === RIDE_FX.land && !Number.isNaN(out.lipAt) && Number.isNaN(out.landAt))
        out.landAt = state.tick / RIDE_RATE;
    }
  }
  return out;
}

const skinG = (w: ReturnType<typeof bowl>) => airGravityAt(w.ride, 1);

describe('the bowl', () => {
  const foot = RIDE.acrossLimit - wallRun(RIDE);

  it('keeps speed up the wall and gives it back coming down', () => {
    // Gliding at 7 m/s from the shelf: short of the lip, up and back down at rest across.
    const w = bowl();
    const script: Script = [
      [0.1, RIDE_INTENT.carve, 7 / RIDE.carveSpeed],
      [0.9, RIDE_INTENT.release],
    ];
    const at = run(w, script, 0.95, 13);
    expect(at.x).toBeLessThan(foot);
    const out = rideBowl(w, script, 4, 13);
    // As high as the speed reaches under the lighter gravity, near enough.
    const v = Math.abs(at.vx);
    // The glide still takes a little on the flat and the wall's gentle foot.
    expect(out.top).toBeGreaterThan(0.6 * ((v * v) / (2 * skinG(w))));
    expect(out.top).toBeLessThan(LIP_Y);
    expect(Number.isNaN(out.lipAt)).toBe(true);
    // Back on the shelf heading in, with most of the speed (the glide takes a little on the flat).
    // Back at the foot heading in, with most of the speed it reached the wall with.
    const back = createRideState(w.ride, 13);
    const log = logOf(script);
    stepRide(w.ride, back, log, 1.5);
    while (back.x > foot && back.tick < 6 * RIDE_RATE) {
      stepRide(w.ride, back, log, (back.tick + 1) / RIDE_RATE);
    }
    expect(back.x).toBeLessThan(foot);
    expect(back.vx).toBeLessThan(-0.7 * v);
    expect(back.mode).toBe(RIDE_MODE.surf);
  });

  it('sends a full carve off the lip straight up, and takes it back onto the same wall, softly', () => {
    const w = bowl();
    const script: Script = [[0.1, RIDE_INTENT.carve, 1]];
    const out = rideBowl(w, script, 5, 15);
    expect(out.lipAt).toBeGreaterThan(0);
    // Never over the deck; up past the lip by what the speed left at the lip gives.
    expect(out.far).toBeLessThanOrEqual(LIP_X + 1e-9);
    expect(out.top).toBeGreaterThan(LIP_Y + 0.5);
    // A full carve from the foot reaches about 11² / 2g over the shelf (ADR 19: 5.2 m at 100 BPM).
    expect(out.top).toBeCloseTo((RIDE.carveSpeed * RIDE.carveSpeed) / (2 * skinG(w)), 0);
    const upAt = run(w, script, out.lipAt + 0.1, 15);
    expect(upAt.mode).toBe(RIDE_MODE.air);
    expect(upAt.vx).toBe(0);
    expect(upAt.x).toBe(LIP_X);
    // Down onto the wall it left: a soft landing, then down the wall towards the middle.
    expect(out.landAt).toBeGreaterThan(out.lipAt);
    const landed = run(w, script, out.landAt, 15);
    const lands = happenings(landed).filter((h) => h[1] === RIDE_FX.land);
    expect((lands.at(-1)?.[3] ?? 0) / 1000).toBeLessThan(RIDE.softLanding);
    expect(landed.x).toBeGreaterThan(foot);
    expect(landed.vx).toBeLessThan(0);
    // Its air counts as a pop's: lighter gravity, and a pop in it is a pop off nothing.
    expect(landed.jumps).toBe(0);
  });

  it('pumps: a carve held downhill adds speed, up to pumpSpeed at the foot', () => {
    const w = bowl();
    // Up the wall at a full carve, then the thumb turned to the middle (downhill) on the wall.
    const into: Script = [[0.1, RIDE_INTENT.carve, 1]];
    const at = rideBowl(w, into, 1.2, 15).state;
    expect(at.x).toBeGreaterThan(foot + 1);
    const plain = rideBowl(w, [...into, [1.2, RIDE_INTENT.release]], 5, 15);
    const pumped = rideBowl(w, [...into, [1.2, RIDE_INTENT.carve, -1]], 5, 15);
    expect(pumped.top).toBeGreaterThan(plain.top + 0.4);
    // Never more than the energy of pumpSpeed at the foot.
    expect(pumped.top).toBeLessThan((RIDE.pumpSpeed * RIDE.pumpSpeed) / (2 * skinG(w)) + 0.05);
    expect(pumped.far).toBeLessThanOrEqual(LIP_X + 1e-9);
  });

  it('lands on the wall by the speed into it alone, and keeps the speed along it', () => {
    // A pop off the shelf at a full carve flies into the wall's face: the speed into the face is
    // the impact, the rest carries the rider on up the wall.
    const w = bowl();
    const script: Script = [[0.1, RIDE_INTENT.carve, 1], ...tap(0.9)];
    const out = rideBowl(w, script, 3, 12);
    const first = happenings(out.state).find((h) => h[1] === RIDE_FX.land);
    expect(first).toBeDefined();
    const at = (first?.[0] ?? 0) / RIDE_RATE;
    const before = run(w, script, at - DT, 12);
    const after = run(w, script, at, 12);
    const speed = Math.hypot(before.vx, before.vy);
    expect(after.x).toBeGreaterThan(foot);
    expect((first?.[3] ?? 0) / 1000).toBeLessThan(0.75 * speed);
    // Still going up the wall, along it, after the landing.
    expect(after.vx).toBeGreaterThan(0);
    expect(after.vy).toBeGreaterThan(0);
  });

  it('holds the return while the rider is up the wall', () => {
    const w = world([{ role: 'bass', centre: 0, half: 10, base: 0.6 }]);
    const state = run(w, [[0.1, RIDE_INTENT.carve, 1]], 1.4, 15);
    expect(bowlWall(RIDE, state.x)).toBeGreaterThan(0);
    const before = state.offFor;
    stepRide(w.ride, state, createRideLog(), 1.6);
    if (bowlWall(RIDE, state.x) > 0) expect(state.offFor).toBe(before);
  });
});

describe('the slope under the rider', () => {
  it('pulls a gliding rider downhill', () => {
    const w = dome();
    const right = run(w, [], 2, 3);
    expect(right.vx).toBeGreaterThan(0.5);
    expect(right.x).toBeGreaterThan(3.3);
    const left = run(w, [], 2, -3);
    expect(left.vx).toBeCloseTo(-right.vx, 9);
    // On the top of the dome nothing pulls.
    expect(run(w, [], 2).x).toBe(0);
  });

  it('holds a turn on a bank: across a slope the same carve goes slower uphill than down', () => {
    const w = dome();
    const up = 6 - run(w, [[0.1, RIDE_INTENT.carve, -0.5]], 0.6, 6).x;
    const down = run(w, [[0.1, RIDE_INTENT.carve, 0.5]], 0.6, 3).x - 3;
    const level = 6 - run(flat(), [[0.1, RIDE_INTENT.carve, -0.5]], 0.6, 6).x;
    expect(up).toBeGreaterThan(0.5);
    expect(up).toBeLessThan(level - 0.05);
    expect(down).toBeGreaterThan(level + 0.05);
  });

  it('never beats the thumb on open surface', () => {
    const w = dome();
    // From the low edge, a full carve climbs over the top and down the far side.
    const state = createRideState(w.ride, 7.5);
    const log = logOf([[0.05, RIDE_INTENT.carve, -1]]);
    for (let t = 0.3; t <= 1.6; t += DT) {
      stepRide(w.ride, state, log, t);
      if (state.x > -7.5) expect(state.vx).toBeLessThan(-0.6 * RIDE.carveSpeed);
    }
    expect(state.x).toBeLessThan(-2);
    // The pull's limit is under what the carve can give.
    expect(RIDE.pullMax).toBeLessThan(RIDE.grip * RIDE.carveSpeed * 0.5);
  });

  it('gives way only to a steep side', () => {
    // From the outer shelf 0.9 m up (ADR 19), straight at the side of a ribbon standing 0.9 m
    // above it, its edge at 6 m.
    const w = world([{ role: 'bass', centre: 10, half: 4, base: 1.8 }], TALL);
    const shelf = 1.8 - RIDE.shelfBelow;
    const foot = 6 - RIDE.skirt;
    const state = createRideState(w.ride);
    const log = logOf([[0.1, RIDE_INTENT.carve, 1]]);
    expect(state.y).toBeCloseTo(shelf, 5);
    let highest = 0;
    for (let t = 0.2; t <= 4; t += DT) {
      stepRide(w.ride, state, log, t);
      highest = Math.max(highest, state.y - shelf);
    }
    // It ran up the foot of the side, lost its speed there and was not let onto the top.
    expect(state.x).toBeGreaterThan(foot);
    expect(state.x).toBeLessThan(6);
    expect(highest).toBeLessThan(RIDE.shelfBelow * 0.8);
    expect(highest).toBeGreaterThan(0.05);
    // With the thumb lifted it slides back to the shelf.
    const let_go = run(
      w,
      [
        [0.1, RIDE_INTENT.carve, 1],
        [2, RIDE_INTENT.release],
      ],
      6,
    );
    expect(let_go.y - shelf).toBeLessThan(0.02);
  });
});

/** What a ride did, step by step, from song time `from` to `until`. */
function trace(w: ReturnType<typeof world>, script: Script, from: number, until: number, x = 0) {
  const state = createRideState(w.ride, x);
  const log = logOf(script);
  stepRide(w.ride, state, log, from);
  const out = { top: -Infinity, clear: 0, left: NaN, landed: NaN, air: 0, state };
  while (state.tick < Math.round(until * RIDE_RATE)) {
    const was = state.mode;
    stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
    const t = state.tick / RIDE_RATE;
    out.top = Math.max(out.top, state.y);
    out.clear = Math.max(out.clear, state.y - state.floor);
    if (state.mode === RIDE_MODE.air) out.air++;
    if (was === RIDE_MODE.surf && state.mode === RIDE_MODE.air && Number.isNaN(out.left)) {
      out.left = t;
    }
    if (was === RIDE_MODE.air && state.mode === RIDE_MODE.surf) out.landed = t;
  }
  return out;
}

/** The happenings a state remembers, oldest first, as [step, kind, ribbon, strength]. */
function happenings(state: RideState): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < state.fxCount; i++) {
    out.push(Array.from(state.fx.slice(i * RIDE_FX_SIZE, (i + 1) * RIDE_FX_SIZE)));
  }
  return out;
}

/** Quick taps of the pop at `times`. */
const taps = (times: number[]): Script =>
  times.flatMap((t) => [
    [t, RIDE_INTENT.popDown],
    [t + 0.03, RIDE_INTENT.popUp],
  ]);

describe('air', () => {
  const BEAT = 0.6;

  it('pops higher from a charged thumb, up to the charged height, in proportion', () => {
    const w = flat();
    const top = (charge: number) =>
      trace(
        w,
        [
          [1, RIDE_INTENT.popDown, charge],
          [1.05, RIDE_INTENT.popUp],
        ],
        0.9,
        3.5,
      );
    const full = top(1);
    expect(full.top - 0.6).toBeGreaterThan(RIDE.chargedPopHeight - 0.05);
    expect(full.top - 0.6).toBeLessThan(RIDE.chargedPopHeight + 0.01);
    const half = top(0.5).top - 0.6;
    expect(half).toBeCloseTo((RIDE.popHeight + RIDE.chargedPopHeight) / 2, 1);
    // Out of range is held to it, and the happening tells how far it was charged.
    expect(top(3).top).toBe(full.top);
    expect(top(-1).top - 0.6).toBeLessThan(RIDE.popHeight + 0.01);
    expect(happenings(top(0.5).state)[0]?.[3]).toBe(500);
    expect(full.landed - full.left).toBeGreaterThan(top(0).landed - top(0).left + 0.2);
  });

  it('keeps the charge of a pop asked for just before landing', () => {
    const w = flat();
    const script: Script = [
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const first = trace(w, script, 0.9, 3).landed;
    const again = (charge: number) =>
      trace(
        w,
        [...script, [first - 0.06, RIDE_INTENT.popDown, charge], [first - 0.03, RIDE_INTENT.popUp]],
        0.9,
        first + 2,
      );
    expect(again(1).top).toBeGreaterThan(again(0).top + 0.9);
  });

  it('pops high on the flat, under a lighter share of the gravity set from the beat', () => {
    const w = flat();
    // Gravity is that of a hop `weight` high lasting a beat, and a pop's air has `airGravity` of
    // it; the pop rises `popHeight` under that.
    expect(rideGravity(w.ride, 1)).toBeCloseTo((8 * RIDE.weight) / (BEAT * BEAT), 9);
    const g = airGravityAt(w.ride, 1);
    expect(g).toBeCloseTo(rideGravity(w.ride, 1) * RIDE.airGravity, 9);
    const rise = Math.sqrt(2 * g * RIDE.popHeight);
    const air = trace(
      w,
      [
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
      ],
      0.9,
      2.5,
    );
    expect(air.top - 0.6).toBeGreaterThan(RIDE.popHeight - 0.05);
    expect(air.top - 0.6).toBeLessThan(RIDE.popHeight + 0.01);
    expect(air.left).toBeCloseTo(1, 5);
    expect(air.landed - air.left).toBeGreaterThan((2 * rise) / g - 3 * DT);
    expect(air.landed - air.left).toBeLessThan((2 * rise) / g + 3 * DT);
    // Longer than a beat: time for a trick.
    expect(air.landed - air.left).toBeGreaterThan(1.2 * BEAT);
    expect(air.state.y).toBeCloseTo(0.6, 5);
    const [popped, landed] = happenings(air.state);
    expect(popped?.slice(0, 3)).toEqual([RIDE_RATE, RIDE_FX.pop, 0]);
    expect(landed?.[1]).toBe(RIDE_FX.land);
    expect(landed?.[2]).toBe(0);
    // It met a level surface at the speed it left it with.
    expect((landed?.[3] ?? 0) / 1000).toBeCloseTo(rise, 0);
    expect(air.state.fxCount).toBe(2);
  });

  it('says it is in the air only once clear of the surface', () => {
    const w = flat();
    const state = run(w, [[1, RIDE_INTENT.popDown]], 1 + DT);
    expect(state.mode).toBe(RIDE_MODE.air);
    expect(airborne(w.ride, state)).toBe(false);
    expect(airborne(w.ride, run(w, [[1, RIDE_INTENT.popDown]], 1.3))).toBe(true);
    expect(airborne(w.ride, run(w, [], 1.3))).toBe(false);
  });

  it('floats while the pop is held, for a while', () => {
    const w = flat();
    const tap = trace(
      w,
      [
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
      ],
      0.9,
      4,
    );
    const held = trace(w, [[1, RIDE_INTENT.popDown]], 0.9, 4);
    expect(held.top).toBeCloseTo(tap.top, 9);
    expect(held.landed).toBeGreaterThan(tap.landed + 0.15);
    expect(held.landed).toBeLessThan(tap.landed + RIDE.floatBeats * BEAT);
    // Letting go part way down ends it.
    const part = trace(
      w,
      [
        [1, RIDE_INTENT.popDown],
        [1.9, RIDE_INTENT.popUp],
      ],
      0.9,
      4,
    );
    expect(part.landed).toBeGreaterThan(tap.landed);
    expect(part.landed).toBeLessThan(held.landed);
  });

  it('dives', () => {
    const w = flat();
    const tap = trace(
      w,
      [
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
      ],
      0.9,
      4,
    );
    const dive = trace(
      w,
      [
        [1, RIDE_INTENT.popDown],
        [1.3, RIDE_INTENT.dive],
      ],
      0.9,
      4,
    );
    expect(dive.landed).toBeLessThan(tap.landed - 0.08);
    const strength = (air: typeof tap) =>
      happenings(air.state).findLast((h) => h[1] === RIDE_FX.land)?.[3] ?? 0;
    expect(strength(dive)).toBeGreaterThan(strength(tap));
    // A dive on the surface does nothing, and does not wait for the next air.
    const later = trace(
      w,
      [
        [0.95, RIDE_INTENT.dive],
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
      ],
      0.9,
      4,
    );
    expect(later.landed).toBe(tap.landed);
  });

  it('takes a pop asked for just before landing, and with no air pops left forgets an early one', () => {
    const w = flat();
    const tap: Script = [
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const landed = trace(w, tap, 0.9, 2.5).landed;
    // Just before landing it is kept for the surface, where a pop goes higher than one in the air.
    const again = trace(
      w,
      [...tap, [landed - 0.06, RIDE_INTENT.popDown], [landed - 0.04, RIDE_INTENT.popUp]],
      0.9,
      landed + 0.15,
    );
    expect(again.state.mode).toBe(RIDE_MODE.air);
    expect(again.state.jumps).toBe(1);
    expect(happenings(again.state).map((h) => h[1])).toEqual([
      RIDE_FX.pop,
      RIDE_FX.land,
      RIDE_FX.pop,
    ]);
    const spent = flat(withRideTuning({ airPops: 0 }));
    const early = trace(
      spent,
      [...tap, [1.3, RIDE_INTENT.popDown], [1.32, RIDE_INTENT.popUp]],
      0.9,
      landed + 0.15,
    );
    expect(early.state.mode).toBe(RIDE_MODE.surf);
  });

  it('pops again in the air, twice: a double and a triple, and no more', () => {
    const w = flat();
    const g = airGravityAt(w.ride, 1);
    const single = trace(w, taps([1]), 0.9, 4);
    const double = trace(w, taps([1, 1.4]), 0.9, 4);
    const triple = trace(w, taps([1, 1.4, 1.8]), 0.9, 5);
    const fourth = trace(w, taps([1, 1.4, 1.8, 2.2]), 0.9, 5);
    // Each pop in the air rises about `airPopHeight` from where it was taken, near the top.
    expect(double.top - single.top).toBeGreaterThan(RIDE.airPopHeight * 0.8);
    expect(triple.top - double.top).toBeGreaterThan(RIDE.airPopHeight * 0.5);
    expect(double.landed).toBeGreaterThan(single.landed + Math.sqrt((2 * RIDE.airPopHeight) / g));
    expect(triple.landed).toBeGreaterThan(double.landed);
    // A fourth finds nothing to push off: the air is as the triple's.
    expect(fourth.top).toBe(triple.top);
    const told = happenings(triple.state);
    expect(told.map((h) => [h[1], h[3]])).toEqual([
      [RIDE_FX.pop, 0],
      [RIDE_FX.airPop, 2000],
      [RIDE_FX.airPop, 3000],
      [RIDE_FX.land, told[3]?.[3]],
      [RIDE_FX.trick, 2000],
    ]);
    // Only one air: the next pop from the surface starts the count again.
    expect(triple.state.jumps).toBe(0);
  });

  it('keeps its sideways speed in the air while the thumb is still', () => {
    const w = flat();
    const state = createRideState(w.ride);
    const log = logOf([
      [0.2, RIDE_INTENT.carve, 0.5],
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ]);
    stepRide(w.ride, state, log, 1.15);
    const going = state.vx;
    expect(going).toBeGreaterThan(4);
    stepRide(w.ride, state, log, 1.5);
    expect(airborne(w.ride, state)).toBe(true);
    expect(state.vx).toBeCloseTo(going, 9);
  });

  it('steers in the air by the change in the carve, softly (ADR 22)', () => {
    const w = flat();
    const state = createRideState(w.ride);
    const log = logOf([
      [0.2, RIDE_INTENT.carve, 0.5],
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
      [1.2, RIDE_INTENT.carve, -1],
    ]);
    stepRide(w.ride, state, log, 1.19);
    const going = state.vx;
    // A change of 1.5 carves asks for `airSteer` × 1.5 of a full carve less.
    const want = going - 1.5 * RIDE.airSteer * RIDE.carveSpeed;
    stepRide(w.ride, state, log, 1.2 + 1 / 60);
    expect(airborne(w.ride, state)).toBe(true);
    // Softly: after two steps far from there, still well short of the surface's grip.
    expect(state.vx).toBeLessThan(going);
    expect(state.vx).toBeGreaterThan(going - 0.25 * (going - want));
    stepRide(w.ride, state, log, 1.8);
    expect(airborne(w.ride, state)).toBe(true);
    expect(state.vx).toBeCloseTo(want, 0);
    // Back on the surface the carve grips as ever.
    stepRide(w.ride, state, log, 3.2);
    expect(state.vx).toBeLessThan(-RIDE.carveSpeed * 0.95);
  });

  it('is not braked by a thumb put down in the air', () => {
    const w = flat();
    const script: Script = [
      [0.2, RIDE_INTENT.carve, 0.8],
      [0.9, RIDE_INTENT.release],
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const plain = run(w, script, 1.8);
    // A new thumb in the air: its first carve is only where it starts; its moves then steer.
    const still = run(w, [...script, [1.3, RIDE_INTENT.carve, 0]], 1.8);
    expect(still.vx).toBe(plain.vx);
    const moved = run(
      w,
      [...script, [1.3, RIDE_INTENT.carve, 0], [1.35, RIDE_INTENT.carve, 0.4]],
      1.8,
    );
    expect(moved.vx).toBeGreaterThan(plain.vx + 1);
  });

  it('never steers past a full carve in the air', () => {
    const w = flat();
    const state = run(
      w,
      [
        [0.2, RIDE_INTENT.carve, 1],
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
        [1.2, RIDE_INTENT.carve, -1],
        [1.25, RIDE_INTENT.carve, 1],
        [1.3, RIDE_INTENT.carve, -1],
        [1.35, RIDE_INTENT.carve, 1],
        [1.4, RIDE_INTENT.carve, -1],
        [1.45, RIDE_INTENT.carve, 1],
      ],
      1.9,
    );
    expect(airborne(w.ride, state)).toBe(true);
    expect(state.vx).toBeLessThanOrEqual(RIDE.carveSpeed + 1e-9);
    expect(state.airWant).toBeLessThanOrEqual(RIDE.carveSpeed + 1e-9);
  });

  it('leaves the surface over a crest, and not where there is none', () => {
    // A drum ribbon with one hard hit: a crest 0.7 m tall whose top is under the rider at 5 s.
    const w = world([{ role: 'drums', centre: 0, half: 8, base: 0.6, notes: [5] }]);
    const air = trace(w, [], 4, 7);
    expect(air.left).toBeGreaterThan(4.9);
    expect(air.left).toBeLessThan(5.1);
    expect(air.clear).toBeGreaterThan(0.3);
    expect(air.landed).toBeGreaterThan(air.left + 0.2);
    expect(air.state.mode).toBe(RIDE_MODE.surf);
    expect(happenings(air.state).map((h) => h[1])).toEqual([RIDE_FX.land]);
    // Before the crest and after it, the rider never leaves.
    expect(trace(w, [], 0, 4.5).air).toBe(0);
    expect(trace(flat(), [], 0, 10).air).toBe(0);
  });

  it('launches when the pop is taken on a rising slope', () => {
    const w = world([{ role: 'drums', centre: 0, half: 8, base: 0.6, notes: [5] }]);
    // On the way up the crest, about a metre and a half before its top.
    const up = trace(
      w,
      [
        [4.9, RIDE_INTENT.popDown],
        [4.95, RIDE_INTENT.popUp],
      ],
      4,
      8,
    );
    const level = trace(
      w,
      [
        [2, RIDE_INTENT.popDown],
        [2.05, RIDE_INTENT.popUp],
      ],
      1,
      4,
    );
    expect(up.top - 0.6).toBeGreaterThan(level.top - 0.6 + 0.5);
    expect(up.landed - up.left).toBeGreaterThan(level.landed - level.left + 0.2);
  });

  it('leaves over an edge and lands on the outer shelf, the last thing below', () => {
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 1.8 }]);
    // Read at 2.4 s, on the shelf before the carve has run on to the bowl's wall.
    const air = trace(w, [[1, RIDE_INTENT.carve, 1]], 0.9, 2.4);
    // The edge is 4 m out; a full carve reaches it in about half a second.
    expect(air.left).toBeGreaterThan(1.4);
    expect(air.left).toBeLessThan(1.7);
    expect(air.landed - air.left).toBeGreaterThan(0.3);
    expect(air.top).toBeLessThan(1.8 + 0.05);
    // The shelf a pop under the edge (ADR 19), where the stairs went down to the sea.
    expect(air.state.y).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
    expect(air.state.ribbon).toBe(-1);
    expect(air.state.x).toBeGreaterThan(4 + RIDE.skirt);
    expect(happenings(air.state)).toHaveLength(1);
    expect(happenings(air.state)[0]?.slice(1, 3)).toEqual([RIDE_FX.land, -1]);
  });

  it('slides down a side when it comes to the edge slowly', () => {
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 0.6 }], TALL);
    const slow = trace(w, [[0.1, RIDE_INTENT.carve, 0.08]], 0, 12, 3.5);
    expect(slow.state.x).toBeGreaterThan(4 + RIDE.skirt);
    expect(slow.state.y).toBe(0);
    expect(slow.clear).toBeLessThan(RIDE.skim);
    expect(slow.state.fxCount).toBe(0);
  });
});

/** A terrace `up` metres above a lower ribbon to its right, 2 m of open water between them. */
const terraces = (up: number, notes: number[] = [], characters = TALL) =>
  world(
    [
      { role: 'bass', centre: 0, half: 4, base: 0.6 + up },
      { role: 'drums', centre: 10, half: 4, base: 0.6, notes },
    ],
    characters,
  );
const tap = (t: number): Script => [
  [t, RIDE_INTENT.popDown],
  [t + 0.05, RIDE_INTENT.popUp],
];

describe('between ribbons', () => {
  it('drops off an edge onto the ribbon below', () => {
    const w = terraces(1.2);
    const air = trace(
      w,
      [
        [1, RIDE_INTENT.carve, 1],
        [1.9, RIDE_INTENT.release],
      ],
      0.9,
      2.2,
    );
    expect(air.left).toBeGreaterThan(1.4);
    expect(air.state.ribbon).toBe(1);
    expect(air.state.y).toBeCloseTo(0.6, 5);
    expect(air.state.mode).toBe(RIDE_MODE.surf);
    expect(air.state.vx).toBeGreaterThan(2);
    expect(happenings(air.state).map((h) => h.slice(1, 3))).toEqual([[RIDE_FX.land, 1]]);
  });

  it('reaches a low terrace with a pop from the flat', () => {
    const w = terraces(0.9);
    // Carving left from the lower ribbon at a part of full speed: at full speed a pop's air now
    // carries a rider further than a ribbon is wide (ADR 16).
    const air = trace(w, [[1, RIDE_INTENT.carve, -0.4], ...tap(1.37)], 0.9, 3.2, 10);
    expect(air.state.ribbon).toBe(0);
    expect(air.state.y).toBeCloseTo(1.5, 5);
    expect(air.state.x).toBeLessThan(4);
  });

  it('is turned back by the side of a terrace it has not the height for', () => {
    const w = terraces(2.2);
    const state = createRideState(w.ride, 10);
    const log = logOf([[1, RIDE_INTENT.carve, -1], ...tap(1.37), [1.5, RIDE_INTENT.release]]);
    stepRide(w.ride, state, log, 1.3);
    let rose = 0;
    while (state.tick < 3 * RIDE_RATE) {
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      rose = Math.max(rose, state.y - state.py);
      expect(state.x).toBeGreaterThan(4);
    }
    // It met the side part way up and was set on it there, without a jump upward.
    expect(rose).toBeLessThan(RIDE.ledge);
    expect(state.ribbon).not.toBe(0);
    expect(state.y).toBeLessThan(0.7);
  });

  it('reaches a full terrace with a pop from a crest', () => {
    // The lower ribbon has a crest whose top passes at 2 s; the pop is taken on its rise.
    const w = terraces(1.2, [2]);
    const air = trace(
      w,
      [[1.6, RIDE_INTENT.carve, -0.5], ...tap(1.9), [2, RIDE_INTENT.release]],
      0.9,
      4.3,
      10,
    );
    expect(air.state.ribbon).toBe(0);
    expect(air.state.y).toBeCloseTo(1.8, 5);
    expect(Math.abs(air.state.x)).toBeLessThan(4);
    expect(air.top).toBeGreaterThan(2.2);
  });

  it('reaches a full terrace with a pop from a crest of the drums as they are tuned', () => {
    const w = terraces(1.2, [2], CHARACTERS);
    const air = trace(
      w,
      [[1.6, RIDE_INTENT.carve, -0.5], ...tap(1.9), [2, RIDE_INTENT.release]],
      0.9,
      4.3,
      10,
    );
    expect(air.state.ribbon).toBe(0);
    expect(air.state.y).toBeCloseTo(1.8, 5);
    // And a rider who only rides over that crest is not thrown clear of the water.
    const over = trace(
      world([{ role: 'drums', centre: 0, half: 8, base: 0.6, notes: [5] }], CHARACTERS),
      [],
      4,
      7,
    );
    expect(over.clear).toBeLessThan(0.3);
  });

  it('gets onto the lowest ribbon from the sea by carving at it', () => {
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 0.6 }]);
    const air = trace(
      w,
      [
        [1, RIDE_INTENT.carve, -0.5],
        // Held until over the lip: let go on the side, the rider slides back down it.
        [2.6, RIDE_INTENT.release],
      ],
      0.9,
      4,
      12,
    );
    expect(air.state.ribbon).toBe(0);
    expect(air.state.y).toBeCloseTo(0.6, 5);
    expect(Math.abs(air.state.x)).toBeLessThan(4);
    // The lip gave a hop, no more.
    expect(air.clear).toBeLessThan(0.5);
  });

  it('climbs out of a gap: from rest on the shelf, a carve and a pop reach the lower neighbour', () => {
    // A terrace 3 m up with its edge at 4 m, a lower one 1.8 m up from 6 m: the shelf between
    // lies 0.9 m under the lower edge (ADR 18).
    const w = world([
      { role: 'keys', centre: 0, half: 4, base: 3 },
      { role: 'bass', centre: 10, half: 4, base: 1.8 },
    ]);
    const start = createRideState(w.ride, 5);
    expect(start.y).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
    expect(start.ribbon).toBe(-1);
    const out = run(
      w,
      [[1, RIDE_INTENT.carve, 0.5], ...tap(1.05), [1.5, RIDE_INTENT.release]],
      3,
      5,
    );
    expect(out.ribbon).toBe(1);
    expect(out.y).toBeCloseTo(1.8, 5);
    expect(out.x).toBeGreaterThan(6);
    expect(out.x).toBeLessThan(14);
    // Without the pop the side holds: it is a wall, not a ramp.
    const held = run(w, [[1, RIDE_INTENT.carve, 1]], 3, 5);
    expect(held.y).toBeLessThan(1.8 - 0.4);
    expect(held.x).toBeLessThan(6);
  });

  it('is lifted by a ribbon rising from the sea, and let down where it tapers', () => {
    // It exists from 160 m to 320 m (10 s to 20 s), with 40 m of rise before and taper after.
    const w = world(
      [{ role: 'bass', centre: 0, half: 6, base: 1.8, from: 160, to: 320, ramp: 40 }],
      TALL,
    );
    const state = createRideState(w.ride);
    const log = createRideLog();
    expect(state.y).toBe(0);
    let clear = 0;
    let fastest = 0;
    const seen: number[] = [];
    while (!state.done) {
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      clear = Math.max(clear, state.y - state.floor);
      fastest = Math.max(fastest, Math.abs(state.y - state.py) * RIDE_RATE);
      if (state.tick % RIDE_RATE === 0) seen.push(Math.round(state.y * 10) / 10);
    }
    expect(seen.slice(6, 12)).toEqual([0, 0.4, 1.1, 1.8, 1.8, 1.8]);
    expect(seen.slice(19, 23)).toEqual([1.8, 1.1, 0.4, 0]);
    // Never thrown and never dropped: it stays within reach of the surface all the way.
    expect(clear).toBeLessThan(RIDE.skim);
    expect(fastest).toBeLessThan(1.2);
    expect(state.fxCount).toBe(0);
    // Beside the ribbon, a rider is lifted only by the outer shelf, a pop under its edge.
    expect(trace(w, [], 0, SECONDS, 12).top).toBeLessThan(1.8 - RIDE.shelfBelow + 0.01);
  });
});

/** The thumb travelling to `turns` over a quarter of a second in the air. */
const drag = (turns: number, from = 1.15): Script =>
  Array.from({ length: 6 }, (_, i) => [from + i * 0.05, RIDE_INTENT.spin, (turns * (i + 1)) / 6]);

describe('the flick', () => {
  it('picks the trick from its shape', () => {
    expect(flickTrick(0)).toEqual({ across: 0, spin: 0, flip: 1 });
    expect(flickTrick(0.25)).toMatchObject({ spin: 1, flip: 0 });
    expect(flickTrick(-0.25)).toMatchObject({ spin: -1, flip: 0 });
    expect(flickTrick(0.25).across).toBeCloseTo(1);
    // Up and to the side: a half spin that way with a backflip.
    expect(flickTrick(-0.08)).toMatchObject({ spin: -0.5, flip: 1 });
    expect(flickTrick(0.08)).toMatchObject({ spin: 0.5, flip: 1 });
  });

  it('rises twice as high as a pop in the air', () => {
    expect(RIDE.popHeight).toBe(2 * RIDE.airPopHeight);
  });

  it('pops a tap high, throws the rider its way and lands the trick it picked', () => {
    const w = flat();
    const sideways = trace(w, [[1, RIDE_INTENT.flick, 0.25]], 0.9, 3.5);
    expect(sideways.top - 0.6).toBeCloseTo(RIDE.popHeight, 1);
    const right = sideways.state;
    expect(right.x).toBeGreaterThan(6);
    expect(right.spin).toBeCloseTo(1, 2);
    expect(happenings(right).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 2000]);
    // To the left, the other way.
    const left = run(w, [[1, RIDE_INTENT.flick, -0.25]], 3.5);
    expect(left.x).toBeCloseTo(-right.x, 5);
    expect(left.spin).toBeCloseTo(-1, 2);
    // Straight up: a backflip, and nowhere across.
    const back = run(w, [[1, RIDE_INTENT.flick, 0]], 3.5);
    expect(back.x).toBe(0);
    expect(back.flip).toBeCloseTo(1, 2);
    expect(happenings(back).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 1000]);
    // Up and to the right: a half spin and a backflip, two moves.
    const both = run(w, [[1, RIDE_INTENT.flick, 0.08]], 3.5);
    expect(both.x).toBeGreaterThan(1);
    expect(both.spin).toBeCloseTo(0.5, 2);
    expect(both.flip).toBeCloseTo(1, 2);
    expect(happenings(both).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 2000]);
  });

  it('goes across no faster than the flick throws, whatever the carve was', () => {
    const w = flat();
    const fast = trace(
      w,
      [
        [0.2, RIDE_INTENT.carve, 1],
        [1, RIDE_INTENT.flick, 0.25],
        [1, RIDE_INTENT.release],
      ],
      0.9,
      1.3,
    );
    expect(fast.state.vx).toBeLessThanOrEqual(RIDE.flickSpeed);
    expect(fast.state.vx).toBeGreaterThan(RIDE.flickSpeed * 0.95);
  });

  it('nudges the rider its way in the air, more the harder it is, and turns nothing with set tricks (ADR 22)', () => {
    const w = flat();
    const script: Script = [
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const plain = run(w, script, 1.5);
    expect(plain.vx).toBe(0);
    // A gentle flick (the slowest) is a small nudge; a hard one throws all the way.
    const gentle = run(w, [...script, [1.3, RIDE_INTENT.flick, 0.25]], 1.5);
    expect(gentle.vx).toBeCloseTo(RIDE.flickSpeed * RIDE.airFlickMin, 9);
    const hard = run(
      w,
      [...script, [1.3, RIDE_INTENT.flickPace, RIDE.airFlickPace], [1.3, RIDE_INTENT.flick, 0.25]],
      1.5,
    );
    expect(hard.vx).toBeCloseTo(RIDE.flickSpeed, 9);
    const between = run(
      w,
      [...script, [1.3, RIDE_INTENT.flickPace, 1.2], [1.3, RIDE_INTENT.flick, 0.25]],
      1.5,
    );
    expect(between.vx).toBeGreaterThan(gentle.vx);
    expect(between.vx).toBeLessThan(hard.vx);
    expect(hard.spin).toBe(plain.spin);
    expect(hard.jumps).toBe(plain.jumps);
    // Straight up slows the drift; a hard one stops it. Up and to the left sends the rider left.
    const drift: Script = [[0.2, RIDE_INTENT.carve, 0.6], [0.95, RIDE_INTENT.release], ...script];
    const drifting = run(w, drift, 1.5).vx;
    const slowed = run(w, [...drift, [1.3, RIDE_INTENT.flick, 0]], 1.5);
    expect(slowed.vx).toBeCloseTo(drifting * (1 - RIDE.airFlickMin), 9);
    const stopped = run(
      w,
      [...drift, [1.3, RIDE_INTENT.flickPace, 3], [1.3, RIDE_INTENT.flick, 0]],
      1.5,
    );
    expect(stopped.vx).toBe(0);
    const back = run(
      w,
      [...drift, [1.3, RIDE_INTENT.flickPace, 3], [1.3, RIDE_INTENT.flick, -0.125]],
      1.5,
    );
    expect(back.vx).toBeCloseTo(-RIDE.flickSpeed * Math.SQRT1_2, 9);
  });

  it('never slows a rider already going faster its way', () => {
    const w = flat();
    const script: Script = [
      [0.2, RIDE_INTENT.carve, 1],
      [0.98, RIDE_INTENT.release],
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const plain = run(w, script, 1.5);
    expect(plain.vx).toBeGreaterThan(RIDE.flickSpeed);
    const flicked = run(w, [...script, [1.3, RIDE_INTENT.flick, 0.25]], 1.5);
    expect(flicked.vx).toBe(plain.vx);
  });
});

/** The ride's tuning with free rotation's drag off (ADR 20, amendment): the turn runs unslowed. */
const UNDRAGGED: RideTuning = { ...RIDE, turnDrag: 0, turnDragGrow: 0 };

/** The same world ridden with free rotation (ADR 20). */
const freely = (w: ReturnType<typeof world>) => ({
  ...w,
  ride: createRide(w.course, w.surface, w.surface.tuning, 'free'),
});

describe('free rotation', () => {
  it('takes its rates from the flick’s direction and speed', () => {
    const out = { spin: 0, flip: 0 };
    // The slowest flick, straight across: about one turn a second, no flip.
    flickRates(RIDE, 0.25, 0, out);
    expect(out.spin).toBeCloseTo(0.4 * RIDE.flickTurn, 5);
    expect(out.flip).toBeCloseTo(0, 5);
    // Straight up, twice as fast: a backflip at twice the rate.
    flickRates(RIDE, 0, 0.8, out);
    expect(out.spin).toBeCloseTo(0, 5);
    expect(out.flip).toBeCloseTo(0.8 * RIDE.flickTurn, 5);
    // To the left and up: both, the spin the other way.
    flickRates(RIDE, -0.125, 0.8, out);
    expect(out.spin).toBeLessThan(0);
    expect(out.flip).toBeGreaterThan(0);
    // Very fast: no more than the ceiling.
    flickRates(RIDE, 0.25, 100, out);
    expect(out.spin).toBeCloseTo(RIDE.spinCeiling, 5);
  });

  it('turns at the flick’s rate, unslowed with the drag off, until it lands', () => {
    const w = freely(flat(UNDRAGGED));
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 0.8],
      [1, RIDE_INTENT.flick, 0.25],
    ];
    const rate = 0.8 * RIDE.flickTurn;
    const early = run(w, script, 1.3);
    const later = run(w, script, 1.5);
    expect(early.mode).toBe(RIDE_MODE.air);
    expect(later.mode).toBe(RIDE_MODE.air);
    expect(later.spinRate).toBe(rate);
    expect(later.spin - early.spin).toBeCloseTo(rate * 0.2, 5);
    // Down: the turn stops, and the rider settles to a straight heading.
    const down = run(w, script, 3);
    expect(down.mode).toBe(RIDE_MODE.surf);
    expect(down.spinRate).toBe(0);
    expect(down.spin * 2).toBeCloseTo(Math.round(down.spin * 2), 2);
  });

  it('slows the turn barely at first and more the longer it is left alone (the drag)', () => {
    // A long air: a launch-sized throw, with nothing under the rider for a while.
    const w = freely(flat());
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 1],
      [1, RIDE_INTENT.flick, 0.25],
    ];
    const rate = RIDE.flickTurn;
    const at = (until: number) => run(w, script, until);
    const soon = at(1.2);
    const later = at(1.6);
    expect(soon.mode).toBe(RIDE_MODE.air);
    expect(later.mode).toBe(RIDE_MODE.air);
    // A fifth of a second in: barely slowed.
    expect(soon.spinRate / rate).toBeGreaterThan(0.99);
    expect(soon.spinRate).toBeLessThan(rate);
    // Each later fifth of a second loses more than the first did.
    const mid = at(1.4);
    const first = 1 - soon.spinRate / rate;
    const second = 1 - mid.spinRate / soon.spinRate;
    const third = 1 - later.spinRate / mid.spinRate;
    expect(second).toBeGreaterThan(first * 2);
    expect(third).toBeGreaterThan(second);
    // The figure turns by what the rates carry it: never backwards.
    expect(later.spin).toBeGreaterThan(mid.spin);
    expect(mid.spin).toBeGreaterThan(soon.spin);
    // The same every time.
    expect(hashRideState(at(1.6))).toBe(hashRideState(later));
  });

  it('starts the drag again on a push, and still settles straight', () => {
    const w = freely(flat());
    const flicked: Script = [
      [1, RIDE_INTENT.flickPace, 1],
      [1, RIDE_INTENT.flick, 0.25],
    ];
    const pushed: Script = [...flicked, [1.5, RIDE_INTENT.spin, 0.01]];
    const left = run(w, flicked, 1.5 + 4 * DT);
    const kept = run(w, pushed, 1.5 + 4 * DT);
    expect(left.turnFor).toBeGreaterThan(0.4);
    expect(kept.turnFor).toBeLessThan(0.05);
    const down = run(w, pushed, 3.5);
    expect(down.mode).toBe(RIDE_MODE.surf);
    expect(down.spinRate).toBe(0);
    expect(down.spin * 2).toBeCloseTo(Math.round(down.spin * 2), 2);
  });

  it('draws a turn faster than the limit at the limit, and keeps what was asked', () => {
    const w = freely(flat(UNDRAGGED));
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 3],
      [1, RIDE_INTENT.flick, 0.25],
    ];
    const early = run(w, script, 1.3);
    const later = run(w, script, 1.5);
    expect(later.spinRate).toBeCloseTo(3 * RIDE.flickTurn, 5);
    expect(later.spin - early.spin).toBeCloseTo(RIDE.spinMax * 0.2, 5);
  });

  it('is pushed by a drag in the air, either way', () => {
    const w = freely(flat(UNDRAGGED));
    const popped: Script = [
      [1, RIDE_INTENT.popDown],
      [1.05, RIDE_INTENT.popUp],
    ];
    const pushed = run(w, [...popped, [1.3, RIDE_INTENT.spin, 0.5]], 1.4);
    expect(pushed.spinRate).toBeCloseTo(0.5 * RIDE.dragPush, 5);
    const back = run(
      w,
      [...popped, [1.3, RIDE_INTENT.spin, 0.5], [1.35, RIDE_INTENT.spin, 0]],
      1.4,
    );
    expect(back.spinRate).toBeCloseTo(0, 5);
    const flipped = run(w, [...popped, [1.3, RIDE_INTENT.flip, 0.5]], 1.4);
    expect(flipped.flipRate).toBeCloseTo(0.5 * RIDE.dragPush, 5);
  });

  it('takes a flick in the air as a new turn and a pop off nothing', () => {
    const w = freely(flat(UNDRAGGED));
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 0.8],
      [1, RIDE_INTENT.flick, 0.25],
      [1.3, RIDE_INTENT.flickPace, 0.4],
      [1.3, RIDE_INTENT.flick, -0.25],
    ];
    const state = run(w, script, 1.35);
    expect(state.spinRate).toBeCloseTo(-0.4 * RIDE.flickTurn, 5);
    expect(state.jumps).toBe(2);
    expect(state.flickPace).toBe(0);
  });

  it('keeps a plain pop in the air from changing the turn', () => {
    const w = freely(flat(UNDRAGGED));
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 0.8],
      [1, RIDE_INTENT.flick, 0.25],
      [1.3, RIDE_INTENT.popDown],
      [1.35, RIDE_INTENT.popUp],
    ];
    const state = run(w, script, 1.4);
    expect(state.jumps).toBe(2);
    expect(state.spinRate).toBeCloseTo(0.8 * RIDE.flickTurn, 5);
  });

  it('gives the same state at any frame pacing', () => {
    const w = freely(flat());
    const script: Script = [
      [1, RIDE_INTENT.flickPace, 2],
      [1, RIDE_INTENT.flick, 0.1],
      [1.2, RIDE_INTENT.spin, -0.3],
      [1.4, RIDE_INTENT.flickPace, 1],
      [1.4, RIDE_INTENT.flick, -0.2],
    ];
    const once = run(w, script, 4);
    const stepped = createRideState(w.ride, 0);
    const log = logOf(script);
    for (let t = 0; t < 4; t += 0.0137) stepRide(w.ride, stepped, log, t);
    stepRide(w.ride, stepped, log, 4);
    expect(hashRideState(stepped)).toBe(hashRideState(once));
  });

  it('leaves a ride of set tricks as it was: a flick’s pace is not even kept', () => {
    const w = flat();
    const plain = run(w, [[1, RIDE_INTENT.flick, 0.25]], 3.5);
    const paced = run(
      w,
      [
        [1, RIDE_INTENT.flickPace, 2],
        [1, RIDE_INTENT.flick, 0.25],
      ],
      3.5,
    );
    // The paced log holds one intent more, so only the read cursor may differ.
    expect(paced.cursor).toBe(plain.cursor + 1);
    expect(hashRideState({ ...paced, cursor: plain.cursor })).toBe(hashRideState(plain));
    expect(paced.spinRate).toBe(0);
  });
});

describe('the steadying (free rotation, ADR 20 amendment)', () => {
  /** A flick up and across at 1 s, and a second pop off nothing at 1.4 s for a longer air. */
  const flicked: Script = [
    [1, RIDE_INTENT.flickPace, 1.2],
    [1, RIDE_INTENT.flick, 0.15],
    [1.4, RIDE_INTENT.popDown],
    [1.45, RIDE_INTENT.popUp],
  ];
  const held: Script = [...flicked, [1.5, RIDE_INTENT.steady, 1]];

  /** Steps `script` and gives the state just before the settle began, and the landing's state. */
  function ride(w: ReturnType<typeof world>, script: Script) {
    const state = createRideState(w.ride, 0);
    const log = logOf(script);
    const before = createRideState(w.ride, 0);
    let landedAt = -1;
    for (let tick = 1; tick <= 5 * RIDE_RATE; tick++) {
      const wasAir = state.mode === RIDE_MODE.air;
      stepRide(w.ride, state, log, tick / RIDE_RATE);
      if (state.mode === RIDE_MODE.air && state.settleAt < 0) {
        copyRideState(before, state);
      }
      if (wasAir && state.mode !== RIDE_MODE.air && tick / RIDE_RATE > 1.1) {
        landedAt = tick / RIDE_RATE;
        break;
      }
    }
    return { before, landed: state, landedAt };
  }

  it('aims at the forward pose ahead, by the short way', () => {
    expect(steadyPose(0.2, 0, 3.5, 1)).toBe(0);
    expect(steadyPose(0.6, 0, 3.5, 1)).toBe(1);
    expect(steadyPose(-0.6, 0, 3.5, 1)).toBe(-1);
    // Turning, at least rate ÷ k ahead the way it turns.
    expect(steadyPose(0.2, 2.7, 3.5, 1)).toBe(1);
    expect(steadyPose(0.4, 2.7, 3.5, 1)).toBe(2);
    expect(steadyPose(0.2, -2.7, 3.5, 1)).toBe(-1);
  });

  it('brings the rates near zero and the rider to a forward pose before touchdown', () => {
    const w = freely(flat());
    const free = ride(w, flicked);
    const steadied = ride(w, held);
    // About a second held before the settle begins.
    expect(steadied.before.tick / RIDE_RATE - 1.5).toBeGreaterThan(1);
    // Left alone the rider is still turning hard as the settle begins.
    const loose = Math.hypot(free.before.spinRate, free.before.flipRate);
    expect(loose).toBeGreaterThan(1);
    // Held, the rates are near zero and the pose near a whole turn and upright before the settle.
    const { before } = steadied;
    const rate = Math.hypot(before.spinRate, before.flipRate);
    expect(rate).toBeLessThan(0.35);
    expect(rate).toBeLessThan(loose / 5);
    expect(Math.abs(before.spin - Math.round(before.spin))).toBeLessThan(0.1);
    expect(Math.abs(before.flip - Math.round(before.flip))).toBeLessThan(0.1);
    // It lands on that pose, facing forward.
    expect(steadied.landed.spinTo).toBe(Math.round(before.spin));
    expect(steadied.landed.flipTo).toBe(Math.round(before.flip));
  });

  it('never turns back on the way to its pose', () => {
    const w = freely(flat());
    const state = createRideState(w.ride, 0);
    const log = logOf(held);
    stepRide(w.ride, state, log, 1.5);
    const sign = Math.sign(state.spinRate);
    const flipSign = Math.sign(state.flipRate);
    expect(sign).not.toBe(0);
    let spin = state.spin;
    let flip = state.flip;
    for (let tick = 1.5 * RIDE_RATE + 1; tick < 2.3 * RIDE_RATE; tick++) {
      stepRide(w.ride, state, log, tick / RIDE_RATE);
      expect((state.spin - spin) * sign).toBeGreaterThanOrEqual(-1e-12);
      expect((state.flip - flip) * flipSign).toBeGreaterThanOrEqual(-1e-12);
      spin = state.spin;
      flip = state.flip;
    }
  });

  it('fades the heightened moment rather than dropping it', () => {
    const w = freely(flat(UNDRAGGED));
    const fast: Script = [
      [1, RIDE_INTENT.flickPace, 3],
      [1, RIDE_INTENT.flick, 0.25],
      [1.2, RIDE_INTENT.steady, 1],
    ];
    const was = run(w, fast, 1.2 - DT);
    const at = run(w, fast, 1.2 + DT);
    const later = run(w, fast, 1.5);
    const strong = overspinAt(w.ride, was, 1.2 - DT);
    expect(strong).toBeGreaterThan(0.3);
    expect(overspinAt(w.ride, at, 1.2 + DT)).toBeGreaterThan(strong * 0.95);
    expect(overspinAt(w.ride, later, 1.5)).toBeLessThan(strong * 0.6);
  });

  it('ends when the thumb moves or lifts, and the rates run on from there', () => {
    const w = freely(flat());
    const lifted = run(w, [...held, [1.8, RIDE_INTENT.release]], 1.8 + DT);
    expect(lifted.steady).toBe(false);
    const moved = run(w, [...held, [1.8, RIDE_INTENT.spin, 0]], 1.8 + DT);
    expect(moved.steady).toBe(false);
    const still = run(w, held, 1.8 + DT);
    expect(still.steady).toBe(true);
  });

  it('is the same at any frame pacing, and changes nothing in set tricks', () => {
    const w = freely(flat());
    const once = run(w, held, 3);
    const stepped = createRideState(w.ride, 0);
    const log = logOf(held);
    for (let t = 0; t < 3; t += 0.0137) stepRide(w.ride, stepped, log, t);
    stepRide(w.ride, stepped, log, 3);
    expect(hashRideState(stepped)).toBe(hashRideState(once));
    const tricks = flat();
    const plain = run(tricks, flicked, 3);
    const asked = run(tricks, held, 3);
    expect(asked.steady).toBe(false);
    expect(hashRideState({ ...asked, cursor: plain.cursor })).toBe(hashRideState(plain));
  });
});

describe('the heightened moment (free rotation)', () => {
  it('is nothing up to spinMax and rises evenly to 1 at spinCeiling', () => {
    const middle = (RIDE.spinMax + RIDE.spinCeiling) / 2;
    expect(overspinShare(RIDE, RIDE.spinMax, 0)).toBe(0);
    expect(overspinShare(RIDE, 0, -2)).toBe(0);
    expect(overspinShare(RIDE, middle, 0)).toBeCloseTo(0.5, 12);
    expect(overspinShare(RIDE, 0, -RIDE.spinCeiling)).toBe(1);
    expect(overspinShare(RIDE, 30, 40)).toBe(1);
  });

  it('follows a fast flick, fades over the settle without a jump, and is gone on the surface', () => {
    const w = freely(flat(UNDRAGGED));
    const state = createRideState(w.ride, 0);
    const log = logOf([
      [1, RIDE_INTENT.flickPace, 3],
      [1, RIDE_INTENT.flick, 0.25],
    ]);
    let most = 0;
    let last = 0;
    let biggestJump = 0;
    let atLanding = -1;
    while (state.tick < 4 * RIDE_RATE) {
      const air = state.mode === RIDE_MODE.air;
      const t = (state.tick + 1) / RIDE_RATE;
      stepRide(w.ride, state, log, t);
      const over = overspinAt(w.ride, state, t);
      expect(over).toBeGreaterThanOrEqual(0);
      expect(over).toBeLessThanOrEqual(1);
      // Past the flick's own onset it never changes by much from one step to the next.
      if (most > 0) biggestJump = Math.max(biggestJump, Math.abs(over - last));
      most = Math.max(most, over);
      last = over;
      if (air && state.mode === RIDE_MODE.surf) atLanding = over;
    }
    // 3 px/ms asks 3 × flickTurn turns a second, most of the way to the ceiling.
    expect(most).toBeCloseTo(
      (3 * RIDE.flickTurn - RIDE.spinMax) / (RIDE.spinCeiling - RIDE.spinMax),
      6,
    );
    expect(biggestJump).toBeLessThan(0.15);
    expect(atLanding).toBeLessThan(0.2);
    expect(last).toBe(0);
  });

  it('never shows in a ride of set tricks', () => {
    const w = flat();
    const state = createRideState(w.ride, 0);
    const log = logOf([
      [1, RIDE_INTENT.flickPace, 3],
      [1, RIDE_INTENT.flick, 0.25],
    ]);
    while (state.tick < 2 * RIDE_RATE) {
      const t = (state.tick + 1) / RIDE_RATE;
      stepRide(w.ride, state, log, t);
      expect(overspinAt(w.ride, state, t)).toBe(0);
    }
  });
});

describe('the settle (free rotation)', () => {
  it('picks the pose ahead, never behind, and eases there without turning back', () => {
    // Turning forwards at 2 turns a second over 0.3 s: half the way is 0.3 turns on.
    expect(poseAhead(0.1, 2, 0.3, 0.5)).toBe(0.5);
    // A pose that close ahead is less than a third of the way: the next one.
    expect(poseAhead(0.45, 2, 0.3, 0.5)).toBe(1);
    expect(poseAhead(-0.1, -2, 0.3, 0.5)).toBe(-0.5);
    expect(poseAhead(0.2, 0, 0.3, 0.5)).toBe(0);
    expect(poseAhead(0.3, 3, 0.3, 1)).toBe(1);
    for (const [from, rate] of [
      [0.1, 2],
      [0.45, 2],
      [0.3, 8],
      [-0.2, -3],
      [0.24, 0.01],
    ] as [number, number][]) {
      const to = poseAhead(from, rate, 0.3, 0.5);
      let last = from;
      for (let u = 0.01; u <= 1.0001; u += 0.01) {
        const angle = settleAngle(from, rate, to, 0.3, Math.min(u, 1));
        expect((angle - last) * Math.sign(rate)).toBeGreaterThanOrEqual(-1e-12);
        last = angle;
      }
      expect(last).toBeCloseTo(to, 12);
    }
  });

  it('lands straight at any rate, never turns back, and costs nothing', () => {
    for (const pace of [0.4, 1, 2.5, 6]) {
      for (const direction of [0.25, -0.25, 0, 0.1, -0.15]) {
        const w = freely(flat());
        const state = createRideState(w.ride, 0);
        const log = logOf([
          [1, RIDE_INTENT.flickPace, pace],
          [1, RIDE_INTENT.flick, direction],
        ]);
        let landedAt = -1;
        let vxBefore = 0;
        let spinWay = 0;
        let flipWay = 0;
        while (state.tick < 4 * RIDE_RATE) {
          const air = state.mode === RIDE_MODE.air;
          const vx = state.vx;
          stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
          if (state.spinRate !== 0 && spinWay === 0) spinWay = Math.sign(state.spinRate);
          if (state.flipRate !== 0 && flipWay === 0) flipWay = Math.sign(state.flipRate);
          // Never back against the way the flick turned the rider.
          if (spinWay !== 0) expect((state.spin - state.pspin) * spinWay).toBeGreaterThan(-1e-12);
          if (flipWay !== 0) expect((state.flip - state.pflip) * flipWay).toBeGreaterThan(-1e-12);
          if (air && state.mode === RIDE_MODE.surf && landedAt < 0) {
            landedAt = state.tick;
            vxBefore = vx;
          }
        }
        expect(landedAt).toBeGreaterThan(0);
        expect(state.spin * 2).toBe(Math.round(state.spin * 2));
        expect(state.flip).toBe(Math.round(state.flip));
        expect(state.settleAt).toBeLessThan(0);
        // No crooked landing, and the landing's step lost no sideways speed to the landing.
        const fx = happenings(state).map((h) => h[1]);
        expect(fx).not.toContain(RIDE_FX.crooked);
        expect(fx).toContain(RIDE_FX.land);
        const landed = run(
          w,
          [
            [1, RIDE_INTENT.flickPace, pace],
            [1, RIDE_INTENT.flick, direction],
          ],
          landedAt / RIDE_RATE,
        );
        expect(Math.abs(landed.vx)).toBeGreaterThanOrEqual(Math.abs(vxBefore) * 0.97);
      }
    }
  });

  it('begins about settleTime before contact, and lands at the pose it picked', () => {
    const w = freely(flat());
    const state = createRideState(w.ride, 0);
    const log = logOf([
      [1, RIDE_INTENT.flickPace, 1],
      [1, RIDE_INTENT.flick, 0.25],
    ]);
    let began = -1;
    let landed = -1;
    let to = 0;
    while (state.tick < 4 * RIDE_RATE) {
      const air = state.mode === RIDE_MODE.air;
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      if (began < 0 && state.settleAt >= 0) {
        began = state.tick;
        to = state.settleSpinTo;
      }
      if (air && state.mode === RIDE_MODE.surf) landed = state.tick;
    }
    expect(began).toBeGreaterThan(0);
    expect((landed - began) / RIDE_RATE).toBeCloseTo(RIDE.settleTime, 1);
    expect(state.spin).toBe(to);
    // The moves told are the pose's half turns.
    const tricks = happenings(state).filter((h) => h[1] === RIDE_FX.trick);
    expect(tricks.map((h) => h[3])).toEqual([Math.round(Math.abs(to) * 2) * 1000]);
  });

  it('is ended by a pop in the air, and the turn runs on', () => {
    const w = freely(flat(UNDRAGGED));
    const state = createRideState(w.ride, 0);
    const log = createRideLog();
    pushRideIntent(log, RIDE_INTENT.flickPace, 1, 1);
    pushRideIntent(log, RIDE_INTENT.flick, 1, 0.25);
    while (state.settleAt < 0 && state.tick < 4 * RIDE_RATE) {
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
    }
    expect(state.settleAt).toBeGreaterThan(0);
    const t = (state.tick + 1) / RIDE_RATE;
    pushRideIntent(log, RIDE_INTENT.popDown, t);
    pushRideIntent(log, RIDE_INTENT.popUp, t + 0.05);
    stepRide(w.ride, state, log, t + 0.1);
    expect(state.settleAt).toBeLessThan(0);
    expect(state.jumps).toBe(2);
    expect(state.spinRate).toBeCloseTo(RIDE.flickTurn, 5);
    expect(state.spin - state.pspin).toBeCloseTo(RIDE.flickTurn * DT, 5);
  });

  it('keeps set tricks’ landing in set tricks: a crooked one still costs', () => {
    const w = flat();
    const state = run(
      w,
      [
        [0.2, RIDE_INTENT.carve, 0.5],
        [1, RIDE_INTENT.popDown],
        [1.05, RIDE_INTENT.popUp],
        ...drag(0.25),
      ],
      3,
    );
    expect(state.settleAt).toBeLessThan(0);
    expect(happenings(state).map((h) => h[1])).toContain(RIDE_FX.crooked);
  });
});

describe('spins', () => {
  const up: Script = [
    [0.2, RIDE_INTENT.carve, 0.5],
    [1, RIDE_INTENT.popDown],
    [1.05, RIDE_INTENT.popUp],
  ];
  it('turns with the thumb in the air, smoothly, and lands a whole turn straight', () => {
    const w = flat();
    const state = createRideState(w.ride);
    const log = logOf([...up, ...drag(1)]);
    let fastest = 0;
    while (state.tick < 2.5 * RIDE_RATE) {
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      fastest = Math.max(fastest, Math.abs(state.spin - state.pspin));
      if (state.tick === Math.round(1.25 * RIDE_RATE)) {
        expect(state.spin).toBeGreaterThan(0.1);
        expect(state.spin).toBeLessThan(0.5);
      }
    }
    expect(state.spin).toBeCloseTo(1, 2);
    // No more than six turns a second at its fastest: it never snaps.
    expect(fastest).toBeLessThan(6 * DT);
    // A clean whole turn is two moves of a trick.
    expect(happenings(state).map((h) => [h[1], h[3]])).toEqual([
      [RIDE_FX.pop, 0],
      [RIDE_FX.land, happenings(state)[1]?.[3]],
      [RIDE_FX.trick, 2000],
    ]);
    // It kept what a straight landing keeps.
    expect(state.vx).toBe(run(w, up, 2.5).vx);
    expect(run(w, up, 2.5).spin).toBe(0);
  });

  it('lands a half turn straight too: riding backwards', () => {
    const state = run(flat(), [...up, ...drag(-0.5)], 2.5);
    expect(state.spin).toBeCloseTo(-0.5, 2);
    expect(happenings(state).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 1000]);
  });

  it('does not turn on the surface, but follows the thumb from where it is', () => {
    const w = flat();
    expect(run(w, [[0.5, RIDE_INTENT.spin, 0.4]], 1).spin).toBe(0);
    // The thumb had already travelled 0.4 of a turn when the rider left: only the rest counts.
    const state = run(w, [[0.5, RIDE_INTENT.spin, 0.4], ...up, [1.2, RIDE_INTENT.spin, 0.9]], 1.5);
    expect(state.spin).toBeCloseTo(0.5, 1);
    // Lifting the thumb forgets its travel.
    const again = run(
      w,
      [
        [0.5, RIDE_INTENT.spin, 0.4],
        [0.6, RIDE_INTENT.release],
        ...up,
        [1.2, RIDE_INTENT.spin, 0.5],
      ],
      1.5,
    );
    expect(again.spin).toBeCloseTo(0.5, 1);
  });

  it('pays for a crooked landing in sideways speed, then straightens', () => {
    const w = flat();
    // The thumb is lifted in the air, so that nothing makes the speed up again after landing.
    const loose: Script = [...up, [1.1, RIDE_INTENT.release]];
    const straight = run(w, loose, 3);
    const crooked = run(w, [...loose, ...drag(0.25)], 3);
    expect(straight.mode).toBe(RIDE_MODE.surf);
    expect(crooked.mode).toBe(RIDE_MODE.surf);
    expect(crooked.vx).toBeLessThan(straight.vx * 0.55);
    expect(crooked.vx).toBeGreaterThan(0);
    const told = happenings(crooked);
    expect(told.map((h) => h[1])).toEqual([RIDE_FX.pop, RIDE_FX.land, RIDE_FX.crooked]);
    expect((told[2]?.[3] ?? 0) / 1000).toBeGreaterThan(0.2);
    // A little off straight costs nothing.
    const nearly = run(w, [...loose, ...drag(1.05)], 3);
    expect(nearly.vx).toBe(straight.vx);
    expect(happenings(nearly).map((h) => h[1])).toEqual([RIDE_FX.pop, RIDE_FX.land, RIDE_FX.trick]);
    // On the surface it comes round to straight, without a step.
    const later = run(w, [...up, ...drag(0.25)], 3.5);
    expect(Math.abs(later.spin * 2 - Math.round(later.spin * 2))).toBeLessThan(0.001);
  });
});

/** The thumb travelling up `turns` of flip over a quarter of a second in the air. */
const flick = (turns: number, from = 1.15): Script =>
  Array.from({ length: 6 }, (_, i) => [from + i * 0.05, RIDE_INTENT.flip, (turns * (i + 1)) / 6]);

describe('flips', () => {
  const up: Script = [
    [0.2, RIDE_INTENT.carve, 0.5],
    [1, RIDE_INTENT.popDown],
    [1.05, RIDE_INTENT.popUp],
  ];

  it('flips with the thumb in the air, and lands upright: a backflip is one move', () => {
    const w = flat();
    const state = createRideState(w.ride);
    const log = logOf([...up, ...flick(1)]);
    let fastest = 0;
    while (state.tick < 2.5 * RIDE_RATE) {
      stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      fastest = Math.max(fastest, Math.abs(state.flip - state.pflip));
    }
    expect(state.flip).toBeCloseTo(1, 2);
    expect(fastest).toBeLessThan(6 * DT);
    expect(happenings(state).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 1000]);
    expect(state.vx).toBe(run(w, up, 2.5).vx);
  });

  it('does not flip on the surface', () => {
    expect(run(flat(), [[0.5, RIDE_INTENT.flip, 0.6]], 1).flip).toBe(0);
  });

  it('pays for coming down upside down, and comes upright on the surface', () => {
    const w = flat();
    const loose: Script = [...up, [1.1, RIDE_INTENT.release]];
    const straight = run(w, loose, 3);
    const half = run(w, [...loose, ...flick(-0.5)], 3);
    expect(half.vx).toBeLessThan(straight.vx * (1 - RIDE.crookedShed) + 0.01);
    expect(happenings(half).at(-1)?.[1]).toBe(RIDE_FX.crooked);
    expect(Math.abs(run(w, [...up, ...flick(-0.5)], 3.5).flip % 1)).toBeLessThan(0.001);
  });

  it('counts each part of a combination: a double with a 360 and a backflip is four moves', () => {
    const w = flat();
    const state = run(
      w,
      [
        ...up,
        [1.3, RIDE_INTENT.popDown],
        [1.33, RIDE_INTENT.popUp],
        ...drag(1, 1.15),
        ...flick(1, 1.4),
      ],
      3,
    );
    expect(state.mode).toBe(RIDE_MODE.surf);
    expect(happenings(state).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 4000]);
  });
});

const kinds = (state: RideState) => happenings(state).map((h) => h[1]);

describe('grabs', () => {
  const up: Script = [
    [0.2, RIDE_INTENT.carve, 0.5],
    [1, RIDE_INTENT.popDown],
  ];

  it('counts a held pop as the middle grab, once it has lasted', () => {
    const w = flat();
    const state = run(w, [...up, [1.6, RIDE_INTENT.popUp]], 2.5);
    const grab = happenings(state).find((h) => h[1] === RIDE_FX.grab);
    expect(grab?.slice(2)).toEqual([0, GRAB.middle * 1000]);
    // Clear of the surface for `grabHold` seconds: after the pop, not at it.
    expect((grab?.[0] ?? 0) / RIDE_RATE).toBeGreaterThan(1 + RIDE.grabHold);
    expect(happenings(state).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 1000]);
  });

  it('does not count a grab let go too soon', () => {
    const state = run(flat(), [...up, [1.15, RIDE_INTENT.popUp]], 2.5);
    expect(kinds(state)).not.toContain(RIDE_FX.grab);
    expect(kinds(state)).not.toContain(RIDE_FX.trick);
  });

  it('counts each different grab of an air as a move, and the same one twice once', () => {
    const w = flat();
    const three = run(
      w,
      [
        ...up,
        [1.05, RIDE_INTENT.grab, GRAB.nose],
        [1.4, RIDE_INTENT.grab, GRAB.tail],
        [1.7, RIDE_INTENT.grab, GRAB.nose],
        [1.75, RIDE_INTENT.popUp],
      ],
      3,
    );
    const grabs = happenings(three).filter((h) => h[1] === RIDE_FX.grab);
    expect(grabs.map((h) => h[3])).toEqual([GRAB.nose * 1000, GRAB.tail * 1000]);
    expect(happenings(three).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 2000]);
  });

  it('starts each hold as the middle grab, and takes no way out of range', () => {
    const w = flat();
    const state = run(w, [[1, RIDE_INTENT.grab, GRAB.left], ...up], 1.1);
    expect(state.grabWay).toBe(GRAB.middle);
    expect(run(w, [...up, [1.05, RIDE_INTENT.grab, 9]], 1.1).grabWay).toBe(GRAB.middle);
    expect(run(w, [...up, [1.05, RIDE_INTENT.grab, GRAB.right]], 1.1).grabWay).toBe(GRAB.right);
  });

  it('changes nothing of the ride itself', () => {
    const w = flat();
    const plain = run(w, [...up, [1.7, RIDE_INTENT.popUp]], 3);
    const named = run(w, [...up, [1.1, RIDE_INTENT.grab, GRAB.tail], [1.7, RIDE_INTENT.popUp]], 3);
    expect([named.x, named.y, named.vx]).toEqual([plain.x, plain.y, plain.vx]);
  });
});

/** One ribbon 8 m wide and 1.8 m above the sea: its right edge is 4 m across. */
const ledge = (base = 1.8) => world([{ role: 'bass', centre: 0, half: 4, base }]);
/** A pop straight up at 1 s from just inside the right edge: it comes down by it near 2.1 s. */
const hop: Script = tap(1);
const caught = (w: ReturnType<typeof ledge>, more: Script, until: number, x = 3.7) =>
  run(w, [...hop, ...more], until, x);

/** The ledge, and from 40 m along a second ribbon beyond its edge with the top at `base`. */
const beyond = (base: number) =>
  world([
    { role: 'bass', centre: 0, half: 4, base: 1.8 },
    { role: 'drums', centre: 7, half: 3, base, from: 40 },
  ]);

describe('edge slides', () => {
  const BEAT = 0.6;
  it('catches a rider coming down by an edge that falls away, as a landing', () => {
    const state = caught(ledge(), [], 2.5);
    expect(state.slide).toBe(1);
    expect(state.slideRibbon).toBe(0);
    expect(state.mode).toBe(RIDE_MODE.surf);
    expect(state.x).toBeCloseTo(4, 5);
    expect(state.y).toBeCloseTo(1.8, 5);
    // The board turns a quarter across the edge.
    expect(state.spinTo).toBe(0.25);
    expect(kinds(state)).toEqual([RIDE_FX.pop, RIDE_FX.land, RIDE_FX.slide]);
    expect(happenings(state).at(-1)?.slice(2)).toEqual([0, 1000]);
    // From the other side, the left edge.
    expect(caught(ledge(), [], 2.5, -3.7).slide).toBe(-1);
  });

  it('is held on the edge: the slope does not push and a small carve does not steer', () => {
    const state = caught(ledge(), [[2.4, RIDE_INTENT.carve, 0.4]], 4);
    expect(state.slide).toBe(1);
    expect(state.x).toBeCloseTo(4, 5);
    expect(state.y).toBeCloseTo(1.8, 5);
  });

  it('moves with an edge that moves across, and is not thrown off it', () => {
    // From 2.5 s (40 m along) the ribbon drifts left at 2.4 m/s, under a rider caught before.
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 1.8, drift: -0.15, driftFrom: 40 }]);
    const state = caught(w, [], 4);
    expect(state.slide).toBe(1);
    expect(state.mode).toBe(RIDE_MODE.surf);
    expect(state.x).toBeCloseTo(4 - 0.15 * 16 * 1.5, 1);
    expect(state.y).toBeCloseTo(1.8, 5);
  });

  it('catches a rider coming down 0.55 m in from the edge, which landed on the top before (ADR 33)', () => {
    expect(RIDE.slideCatch).toBeGreaterThan(0.55);
    const near = caught(ledge(), [], 2.5, 3.45);
    expect(near.slide).toBe(1);
    expect(near.x).toBeCloseTo(4, 5);
    const before = world([{ role: 'bass', centre: 0, half: 4, base: 1.8 }], TALL, {
      ...NO_RAMPS,
      slideCatch: 0.45,
    });
    expect(caught(before, [], 2.5, 3.45).slide).toBe(0);
  });

  it('is not caught away from an edge, by an edge without a drop, or when not coming from above', () => {
    // Too far in: a landing on the top.
    const inside = caught(ledge(), [], 2.5, 3);
    expect(inside.slide).toBe(0);
    expect(inside.x).toBeCloseTo(3, 5);
    // A side that falls less than `slideDrop`.
    expect(caught(ledge(0.4), [], 2.5).slide).toBe(0);
    // Carving off the edge with no pop rises nothing above it: down to the outer shelf.
    const off = run(ledge(), [[1, RIDE_INTENT.carve, 1]], 2.4);
    expect(off.slide).toBe(0);
    expect(off.y).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
  });

  it('drops off the outside on a carve away, and the slide is told as a trick', () => {
    const state = caught(ledge(), [[2.5, RIDE_INTENT.carve, 0.6]], 3.5);
    expect(state.slide).toBe(0);
    expect(state.x).toBeGreaterThan(4 + RIDE.skirt);
    expect(state.y).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
    expect(state.spinTo).toBe(0);
    const trick = happenings(state).find((h) => h[1] === RIDE_FX.trick);
    expect(trick?.slice(2)).toEqual([0, 1000]);
    expect(trick?.[0]).toBe(Math.round(2.5 * RIDE_RATE));
  });

  it('steps onto the top on a carve in, measured from the carve held when caught', () => {
    const state = caught(ledge(), [[2.5, RIDE_INTENT.carve, -0.6]], 2.6);
    expect(state.slide).toBe(0);
    expect(state.ribbon).toBe(0);
    expect(state.y).toBeCloseTo(1.8, 5);
    expect(state.x).toBeLessThan(4);
    // A release while sliding lets the next carve count from nothing.
    const held = caught(
      ledge(),
      [
        [2.3, RIDE_INTENT.carve, 0.4],
        [2.4, RIDE_INTENT.release],
        [2.5, RIDE_INTENT.carve, 0.4],
      ],
      2.6,
    );
    expect(held.slide).toBe(1);
  });

  it('pops off the edge as off any surface', () => {
    const state = caught(ledge(), tap(2.5), 2.6);
    expect(state.slide).toBe(0);
    expect(state.mode).toBe(RIDE_MODE.air);
    expect(kinds(state).slice(-2)).toEqual([RIDE_FX.trick, RIDE_FX.pop]);
  });

  it('lasts at most `slideBeats` beats, then steps onto the top; each two beats is a move', () => {
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 1.8 }], TALL, {
      ...NO_RAMPS,
      slideBeats: 8,
    });
    const at = caught(w, [], 2.5);
    const from = at.slideAt;
    const state = caught(w, [], from + 8 * BEAT + 0.05);
    expect(state.slide).toBe(0);
    expect(state.x).toBeCloseTo(4 - RIDE.slideOff, 5);
    expect(happenings(state).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 4000]);
    // Five beats: one move for the slide and two for its two-beat spans.
    const short = caught(w, [[from + 5 * BEAT, RIDE_INTENT.carve, 0.6]], from + 5 * BEAT + 0.05);
    expect(happenings(short).at(-1)?.slice(1)).toEqual([RIDE_FX.trick, 0, 3000]);
  });

  it('is held for as long as the edge is, far past eight beats (ADR 25)', () => {
    const state = caught(ledge(), [], 2.5 + 10 * 8 * BEAT * 0.5);
    expect(state.slide).toBe(1);
    expect(state.x).toBeCloseTo(4, 5);
  });

  it('is kept while the side still falls 0.4 of `slideDrop`, and let go below that (ADR 25)', () => {
    // From 40 m along (2.5 s), after the catch, a second ribbon rises beyond the edge: its top
    // leaves a fall of 0.4 m (under the 0.5 m a catch needs, over the 0.2 m that keeps) or 0.1 m.
    expect(caught(beyond(1.4), [], 4).slide).toBe(1);
    expect(caught(beyond(1.7), [], 4).slide).toBe(0);
  });

  it('ends where the edge goes', () => {
    // The ribbon tapers to the sea from 40 m along (2.5 s) over 8 m.
    const w = world([{ role: 'bass', centre: 0, half: 4, base: 1.8, to: 40, ramp: 8 }]);
    const state = run(w, hop, 3.5, 3.7);
    expect(kinds(state)).toContain(RIDE_FX.slide);
    expect(state.slide).toBe(0);
    expect(kinds(state)).toContain(RIDE_FX.trick);
  });

  it('is caught only by an air that came from above the edge, moving across slowly', () => {
    // A hop across from the lower ribbon onto a low terrace lands on its top.
    const w = terraces(0.9);
    const across = run(w, [[1, RIDE_INTENT.carve, -1], ...tap(1.37)], 2.2, 10);
    expect(kinds(across)).not.toContain(RIDE_FX.slide);
  });
});

const strength = (state: RideState) =>
  (happenings(state).findLast((h) => h[1] === RIDE_FX.land)?.[3] ?? NaN) / 1000;

/** A ride over drum crests at `notes`, gliding sideways from before the first. */
// The strip is silent, so breathing sinks its crests near the rider: the distances below were
// found under a breath of 0.15, kept here so the crests stand as tall as they did.
const thrown = (notes: number[]) =>
  trace(
    world([{ role: 'drums', centre: 0, half: 20, base: 0.6, notes }], TALL, {
      ...RIDE,
      breathe: 0.15,
    }),
    [
      [4.2, RIDE_INTENT.carve, 0.5],
      [4.8, RIDE_INTENT.release],
    ],
    4,
    6.5,
  );

describe('landings', () => {
  const going: Script = [[0.2, RIDE_INTENT.carve, 0.5]];
  it('keeps nearly all its speed over a small drop', () => {
    // Off the edge of a ribbon onto one that begins under it, 0.3 m lower.
    const w = world([
      { role: 'bass', centre: 0, half: 4, base: 0.9 },
      { role: 'drums', centre: 10, half: 6, base: 0.6 },
    ]);
    const air = trace(w, going, 0.1, 2);
    expect(air.state.ribbon).toBe(1);
    expect(strength(air.state)).toBeLessThan(RIDE.softLanding + 1);
    expect(air.clear).toBeGreaterThan(RIDE.skim);
    expect(air.state.vx).toBeCloseTo(0.5 * RIDE.carveSpeed, 1);
  });

  it('sheds some on the flat, and more the harder it comes down', () => {
    const w = flat();
    const none = run(w, going, 1.75).vx;
    const flatPop = run(w, [...going, ...tap(1)], trace(w, tap(1), 0.9, 3).landed + 0.02);
    expect(flatPop.mode).toBe(RIDE_MODE.surf);
    expect(flatPop.vx / none).toBeGreaterThan(0.75);
    expect(flatPop.vx / none).toBeLessThan(0.85);
    const diving: Script = [...going, ...tap(1), [1.25, RIDE_INTENT.dive]];
    const dived = run(w, diving, trace(w, diving, 0.9, 3).landed + 0.02);
    expect(dived.mode).toBe(RIDE_MODE.surf);
    expect(strength(dived)).toBeGreaterThan(strength(flatPop) + 2);
    expect(dived.vx).toBeLessThan(flatPop.vx - 0.2);
    // Never more than the tuning's share, however hard.
    expect(dived.vx / none).toBeGreaterThan(1 - RIDE.landShed - 0.01);
  });

  it('is smooth on the back of a crest: a downward slope keeps the speed', () => {
    // A crest throws the rider. With nothing beyond it they come down on the level; with a second
    // crest at the right distance they come down on its back, falling as fast as it falls away.
    const level = thrown([5]);
    expect(strength(level.state)).toBeGreaterThan(RIDE.softLanding + 1);
    const best = thrown([5, 5.4]);
    expect(happenings(best.state)).toHaveLength(1);
    expect(strength(best.state)).toBeLessThan(RIDE.softLanding);
    expect(best.state.vx).toBeGreaterThan(level.state.vx + 0.1);
  });
});

const rampsAt = (w: ReturnType<typeof world>, x: number, seconds: number) => {
  const state = createRideState(w.ride, x);
  const log = createRideLog();
  let grown = 0;
  while (state.tick < seconds * RIDE_RATE) {
    stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
    grown = Math.max(grown, state.rampGrow);
  }
  return { state, grown };
};

describe('the floor', () => {
  it('grows ramps only once the rider has been on the floor a while (ADR 27)', () => {
    const w = world([{ role: 'bass', centre: 10, half: 4, base: 1.8 }], TALL, RIDE);
    const early = rampsAt(w, 0, RIDE.floorRampAfter - 0.2);
    expect(early.grown).toBe(0);
    const late = rampsAt(w, 0, RIDE.floorRampAfter + RIDE.floorRampGrow + 0.5);
    expect(late.state.rampGrow).toBe(1);
    // They lie towards the ribbon, which is on the right, and stand ahead of the rider.
    expect(late.state.rampDir).toBe(1);
    expect(
      heightAt(w.ride.surface, late.state.rampS + RIDE.floorRampLead + 6, 0, 3),
    ).toBeGreaterThan(0.3);
  });

  it('stands the ramps in the middle of the open floor between the ribbons (ADR 27)', () => {
    const w = world(
      [
        { role: 'bass', centre: -5, half: 2, base: 1.8 },
        { role: 'drums', centre: 4, half: 2, base: 1.8 },
      ],
      TALL,
      RIDE,
    );
    const { state } = rampsAt(w, -1, RIDE.floorRampAfter + RIDE.floorRampGrow + 0.5);
    // The gap is from −3 to 2: its middle, and no wider than it.
    expect(state.rampX).toBeCloseTo(-0.5, 1);
    expect(state.rampHalf).toBeCloseTo(2.5, 1);
    const w2 = world([{ role: 'bass', centre: 10, half: 4, base: 1.8 }], TALL, RIDE);
    const one = rampsAt(w2, 0, RIDE.floorRampAfter + RIDE.floorRampGrow + 0.5).state;
    expect(one.rampX).toBeCloseTo(0, 1);
    expect(one.rampHalf).toBe(RIDE.floorRampHalf);
  });

  it('has no ramps for a rider on a ribbon, and they fade once back on one', () => {
    const w = world([{ role: 'bass', centre: 0, half: 6, base: 1.8 }], TALL, RIDE);
    expect(rampsAt(w, 0, 6).grown).toBe(0);
    const state = createRideState(w.ride, 0);
    state.rampGrow = 1;
    state.rampX = 3;
    const log = createRideLog();
    stepRide(w.ride, state, log, RIDE.floorRampFade + 0.1);
    expect(state.rampGrow).toBe(0);
  });

  it('keeps a rider where they are, however long they stay (ADR 27)', () => {
    const w = world([{ role: 'bass', centre: 10, half: 4, base: 1.8 }]);
    for (const x of [0, 4.4]) {
      const state = createRideState(w.ride, x);
      const log = createRideLog();
      while (state.tick < 12 * RIDE_RATE)
        stepRide(w.ride, state, log, (state.tick + 1) / RIDE_RATE);
      expect(state.x).toBeCloseTo(x, 3);
      expect(state.ribbon).toBe(-1);
      expect(state.mode).toBe(RIDE_MODE.surf);
      expect(state.fxCount).toBe(0);
      expect(state.offFor).toBeGreaterThan(10);
    }
  });

  it('is the same every time', () => {
    const w = world([{ role: 'bass', centre: 10, half: 4, base: 1.8 }]);
    expect(hashRideState(run(w, [], 4))).toBe(hashRideState(run(w, [], 4)));
  });

  it('leaves a rider on a ribbon alone', () => {
    expect(run(flat(), [], 6).fxCount).toBe(0);
  });
});

describe('the whole fixture ride', () => {
  const course = sunrise as unknown as RideCourse;
  const ride = createRide(course, buildSurface(course));

  /** A ride's worth of carving, popping, floating, diving and spinning, from a seed. */
  function busyScript(seed: number): Script {
    const rng = createRng(seed);
    const script: Script = [];
    let t = 0.3;
    while (t < course.durationSec) {
      const roll = rng.next();
      if (roll < 0.4) {
        script.push([t, RIDE_INTENT.carve, rng.next() * 2 - 1]);
      } else if (roll < 0.5) {
        script.push([t, RIDE_INTENT.release]);
      } else if (roll < 0.8) {
        const hold = 0.03 + rng.next() * 0.6;
        script.push([t, RIDE_INTENT.popDown]);
        if (rng.next() < 0.3) script.push([t + hold * 0.5, RIDE_INTENT.dive]);
        if (rng.next() < 0.5) script.push([t + hold * 0.4, RIDE_INTENT.spin, rng.next() * 2 - 1]);
        script.push([t + hold, RIDE_INTENT.popUp]);
        t += hold;
      } else if (roll < 0.9) {
        script.push([t, RIDE_INTENT.spin, rng.next() * 2 - 1]);
      } else {
        script.push([t, RIDE_INTENT.dive]);
      }
      t += rng.next() * 0.4;
    }
    return script.toSorted((a, b) => a[0] - b[0]);
  }
  const script = busyScript(7);

  /** Rides the whole song, calling `stepRide` at the times a display of `fps` would. */
  function play(fps: number, jitter = 0, live = false): RideState {
    const state = createRideState(ride);
    const rng = createRng(99);
    const log = live ? createRideLog() : logOf(script);
    let given = 0;
    for (let t = 0; t < course.durationSec + 0.5; t += (1 + jitter * rng.next()) / fps) {
      if (live) {
        // As in play: an intent reaches the log on the first frame after it was made.
        while (given < script.length && script[given]![0] <= t) {
          const [at, kind, value] = script[given++]!;
          recordRideIntent(log, state, kind, at, value);
        }
      }
      stepRide(ride, state, log, t);
    }
    return state;
  }

  it('reaches the same state at 30, 60 and 120 frames a second, and at an uneven pace', () => {
    const reference = play(120);
    expect(reference.done).toBe(true);
    expect(reference.tick).toBe(Math.ceil(course.durationSec * RIDE_RATE));
    // The script does enough to make the comparison mean something.
    expect(reference.fxCount).toBeGreaterThan(100);
    expect(Math.abs(reference.spin)).toBeGreaterThan(1);
    for (const state of [play(60), play(30), play(144), play(60, 1.5)]) {
      expect(hashRideState(state)).toBe(hashRideState(reference));
      expect(state).toEqual(reference);
    }
    // A different ride is a different hash.
    const other = createRideState(ride);
    stepRide(ride, other, logOf(busyScript(8)), course.durationSec + 1);
    expect(hashRideState(other)).not.toBe(hashRideState(reference));
  });

  it('replays a ride played live from the log it left', () => {
    const state = createRideState(ride);
    const log = createRideLog(4);
    const rng = createRng(5);
    let given = 0;
    for (let t = 0; t < course.durationSec + 0.5; t += (1 + rng.next()) / 60) {
      while (given < script.length && script[given]![0] <= t) {
        const [at, kind, value] = script[given++]!;
        recordRideIntent(log, state, kind, at, value);
      }
      stepRide(ride, state, log, t);
    }
    expect(log.n).toBe(script.length);
    const replay = createRideState(ride);
    stepRide(ride, replay, log, course.durationSec + 1);
    expect(replay).toEqual(state);
  });

  it('carries on from a copy of its state', () => {
    const log = logOf(script);
    const state = createRideState(ride);
    stepRide(ride, state, log, 40);
    const copy = createRideState(ride);
    copyRideState(copy, state);
    expect(copy).toEqual(state);
    expect(copy.fx).not.toBe(state.fx);
    stepRide(ride, state, log, 60);
    expect(hashRideState(copy)).not.toBe(hashRideState(state));
    stepRide(ride, copy, log, 60);
    expect(copy).toEqual(state);
  });

  it('stays sane all the way: on or above the surface, inside the world, never thrown wildly', () => {
    for (const seed of [7, 8, 9]) {
      const state = createRideState(ride);
      const log = logOf(busyScript(seed));
      const ribbons = new Set<number>();
      while (!state.done) {
        stepRide(ride, state, log, (state.tick + 1) / RIDE_RATE);
        expect(state.y).toBeGreaterThanOrEqual(state.floor);
        expect(Math.abs(state.x)).toBeLessThanOrEqual(RIDE.acrossLimit);
        expect(Math.abs(state.vx)).toBeLessThan(RIDE.carveSpeed * 1.7);
        // A pop, the air pops and the lip's turn of a rise straight up (ADR 19), over a high outer
        // shelf: up to about 14 m over the floor on these scripts.
        expect(state.y - state.floor).toBeLessThan(15);
        expect(state.y - state.py).toBeLessThan(RIDE.ledge + 0.15);
        if (state.mode === RIDE_MODE.surf) ribbons.add(state.ribbon);
      }
      // It rode the sea and more than one ribbon.
      expect(ribbons.size).toBeGreaterThan(2);
    }
  });
});

describe('the frame', () => {
  it('reaches the same state however often it is stepped', () => {
    const w = world([{ role: 'vocals', centre: 0, half: 8, base: 0.6, loud: 1 }]);
    const script: Script = [
      [0.5, RIDE_INTENT.carve, 0.7],
      [1.31, RIDE_INTENT.carve, -1],
      [2.2, RIDE_INTENT.release],
    ];
    const once = run(w, script, 4);
    const state = createRideState(w.ride);
    const log = logOf(script);
    for (let t = 0; t < 4; t += 0.0371) stepRide(w.ride, state, log, t);
    stepRide(w.ride, state, log, 4);
    expect(state).toEqual(once);
  });

  it('ends with the song and blends between steps', () => {
    const w = flat();
    const state = run(w, [], SECONDS + 5);
    expect(state.done).toBe(true);
    expect(state.tick).toBe(SECONDS * RIDE_RATE);
    const part = run(w, [], 1 + DT / 4);
    expect(rideBlendAt(part, 1 + DT / 4)).toBeCloseTo(0.25);
    expect(rideBlendAt(part, 5)).toBe(1);
  });
});

/** A still thumb on the surface from 1 s, popping at 1.7 s with `charge`. */
const charged = (charge: number): Script => [
  [1, RIDE_INTENT.charge, 1],
  [1.7, RIDE_INTENT.popDown, charge],
  [1.73, RIDE_INTENT.popUp],
  [1.73, RIDE_INTENT.release],
];

describe('the crouch and the powered window (ADR 13)', () => {
  const BAR = 4 * 0.6;

  it('keeps when a still thumb began charging, for the picture only', () => {
    const w = flat();
    const state = run(w, [[1, RIDE_INTENT.charge, 1]], 1.5);
    expect(state.chargeAt).toBeCloseTo(1, 5);
    expect(chargeShareAt(state, 1 + CHARGE_TIME.tap)).toBe(0);
    expect(chargeShareAt(state, 1.41)).toBeCloseTo(0.5, 1);
    expect(chargeShareAt(state, 1 + CHARGE_TIME.full)).toBe(1);
    expect(chargeShareAt(state, 1 + CHARGE_TIME.limit - 0.01)).toBe(1);
    // Past the cap the thumb is resting: the crouch rises again.
    expect(chargeShareAt(state, 1 + CHARGE_TIME.limit + 0.5)).toBe(0);
    // Nothing else moved: the rider stands as one who was never told.
    const plain = run(w, [], 1.5);
    expect(state.x).toBe(plain.x);
    expect(state.y).toBe(plain.y);
  });

  it('forgets the charge when the thumb moves, lifts or pops', () => {
    const w = flat();
    const moved = run(
      w,
      [
        [1, RIDE_INTENT.charge, 1],
        [1.1, RIDE_INTENT.charge, 0],
      ],
      1.5,
    );
    expect(chargeShareAt(moved, 1.5)).toBe(0);
    const carved = run(
      w,
      [
        [1, RIDE_INTENT.charge, 1],
        [1.1, RIDE_INTENT.carve, 0.5],
      ],
      1.5,
    );
    expect(chargeShareAt(carved, 1.5)).toBe(0);
    expect(chargeShareAt(run(w, charged(1), 1.8), 1.8)).toBe(0);
  });

  it('powers the air of a full charge and the bars after its landing, then fades', () => {
    const w = flat();
    const out = trace(w, charged(1), 0.9, 6);
    expect(out.landed).toBeGreaterThan(out.left);
    const landed = out.landed;
    const at = (t: number) => {
      const state = run(w, charged(1), t);
      return poweredShareAt(state, t);
    };
    expect(at(1.6)).toBe(0);
    expect(at(1.8)).toBe(1);
    expect(at(landed + 2 * BAR - 0.05)).toBe(1);
    const fading = at(landed + 2.5 * BAR);
    expect(fading).toBeGreaterThan(0.2);
    expect(fading).toBeLessThan(0.8);
    const gone = run(w, charged(1), landed + 3 * BAR + 0.05);
    expect(poweredShareAt(gone, landed + 3 * BAR + 0.05)).toBe(0);
    expect(gone.poweredAt).toBeLessThan(0);
  });

  it('is not powered by less than a full charge', () => {
    const w = flat();
    expect(poweredShareAt(run(w, charged(0.9), 2), 2)).toBe(0);
  });

  it('carves further and grips quicker while powered', () => {
    const w = flat();
    const after = trace(w, charged(1), 0.9, 6).landed + 0.3;
    const carve: Script = [[after, RIDE_INTENT.carve, 1]];
    const powered = run(w, [...charged(1), ...carve], after + 0.1);
    const plain = run(w, [...charged(0.9), ...carve], after + 0.1);
    expect(powered.vx).toBeGreaterThan(plain.vx);
    const settled = run(w, [...charged(1), ...carve], after + 1);
    expect(settled.vx).toBeCloseTo(RIDE.carveSpeed * (1 + RIDE.poweredCarve), 0);
  });

  it('folds the charge into the hash only while it is set', () => {
    const w = flat();
    const state = run(w, taps([1]), 3);
    const before = hashRideState(state);
    state.chargeAt = 2.5;
    expect(hashRideState(state)).not.toBe(before);
    state.chargeAt = -1e9;
    expect(hashRideState(state)).toBe(before);
  });
});
