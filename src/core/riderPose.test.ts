import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { createRide, createRideState, GRAB, RIDE_FX, RIDE_MODE, RIDE_RATE } from './ride';
import { createRiderPose, POSE, riderPoseAt } from './riderPose';
import { buildSurface } from './surface';
import type { RideCourse } from './types';

const course = ride as unknown as RideCourse;
const prepared = createRide(course, buildSurface(course));

/** A rider caught on side `side` of a ribbon a second ago, turned `spin` turns. */
const sliding = (side: number, spin: number) => {
  const state = createRideState(prepared);
  state.tick = 10 * RIDE_RATE;
  state.slide = side;
  state.slideRibbon = 0;
  state.slideAt = 9;
  state.spin = spin;
  state.pspin = spin;
  return state;
};

/** Caught on the right side at 9 s, the slide told as a trick at 10 s, `seconds` later; straight. */
const ended = (seconds: number) => {
  const state = createRideState(prepared);
  const tell = (step: number, code: number, strength: number) => {
    const at = state.fxCount * 4;
    state.fx[at] = step;
    state.fx[at + 1] = code;
    state.fx[at + 2] = 0;
    state.fx[at + 3] = strength * 1000;
    state.fxCount++;
  };
  tell(9 * RIDE_RATE, RIDE_FX.slide, 1);
  tell(10 * RIDE_RATE, RIDE_FX.trick, 1);
  state.tick = 10 * RIDE_RATE + 1 + seconds * RIDE_RATE;
  return riderPoseAt(state, 17, 0, createRiderPose());
};

describe('the rider’s pose', () => {
  it('stands straight when nothing is happening', () => {
    const pose = riderPoseAt(createRideState(prepared), 17, 1, createRiderPose());
    expect(pose.roll).toBeCloseTo(0);
    expect(pose.yaw).toBeCloseTo(0);
    expect(pose.pitch).toBeCloseTo(0);
    expect(pose.tall).toBe(1);
  });

  it('leans into a carve and turns the board the way it is going, within limits', () => {
    const state = createRideState(prepared);
    state.vx = 6;
    state.carve = 1;
    const right = riderPoseAt(state, 17, 1, createRiderPose());
    expect(right.roll).toBeLessThan(-0.2);
    expect(right.yaw).toBeGreaterThan(0.2);
    state.vx = -500;
    state.carve = -1;
    const left = riderPoseAt(state, 17, 1, createRiderPose());
    expect(left.roll).toBe(POSE.leanMax);
    expect(left.yaw).toBe(-POSE.headingMax);
  });

  it('pitches with the surface under it, and with its own rise in the air', () => {
    const state = createRideState(prepared);
    state.lift = 3;
    state.vy = -9;
    expect(riderPoseAt(state, 17, 1, createRiderPose()).pitch).toBeGreaterThan(0.1);
    state.mode = RIDE_MODE.air;
    const falling = riderPoseAt(state, 17, 1, createRiderPose());
    expect(falling.pitch).toBeLessThan(-0.2);
    expect(falling.tall).toBeCloseTo(1 + POSE.stretchMax);
  });

  it('is squashed by a landing, less as it passes, and never by one still to come', () => {
    const state = createRideState(prepared);
    state.tick = 1200;
    state.fx.set([1200, RIDE_FX.land, 1, 8000], 0);
    state.fxCount = 1;
    const tallAt = (tick: number) => {
      state.tick = tick;
      return riderPoseAt(state, 17, 1, createRiderPose()).tall;
    };
    expect(tallAt(1200)).toBeCloseTo(1 - POSE.squashMax);
    expect(tallAt(1212)).toBeGreaterThan(tallAt(1200));
    expect(tallAt(1200 + RIDE_RATE)).toBeCloseTo(1, 3);
    expect(tallAt(1100)).toBe(1);
  });

  it('tucks while a rotation is under way, and grabs the board while the pop is held', () => {
    const state = createRideState(prepared);
    state.mode = RIDE_MODE.air;
    state.y = state.floor + 2;
    const plain = riderPoseAt(state, 17, 1, createRiderPose());
    expect(plain.grab).toBe(0);
    state.flipTo = 1;
    const tucked = riderPoseAt(state, 17, 1, createRiderPose());
    expect(tucked.tall).toBeCloseTo(1 - POSE.tuckSquash);
    state.flipTo = 0;
    state.held = true;
    expect(riderPoseAt(state, 17, 1, createRiderPose()).grab).toBe(1);
    // On the surface there is no grab, held or not.
    state.mode = RIDE_MODE.surf;
    expect(riderPoseAt(state, 17, 1, createRiderPose()).grab).toBe(0);
  });

  it('tweaks the board each grab’s own way, only while it is held clear of the surface', () => {
    const state = createRideState(prepared);
    state.mode = RIDE_MODE.air;
    state.held = true;
    state.y = state.floor + POSE.tweakClear;
    const tweak = (way: number) => {
      state.grabWay = way;
      const pose = riderPoseAt(state, 17, 1, createRiderPose());
      return [pose.tweakRoll, pose.tweakPitch];
    };
    expect(tweak(GRAB.middle)).toEqual([POSE.tweakRoll, 0]);
    expect(tweak(GRAB.nose)).toEqual([0, POSE.tweakPitch]);
    expect(tweak(GRAB.tail)).toEqual([0, -POSE.tweakPitch]);
    expect(tweak(GRAB.left)).toEqual([POSE.tweakSide, 0]);
    expect(tweak(GRAB.right)).toEqual([-POSE.tweakSide, 0]);
    state.held = false;
    expect(tweak(GRAB.left)).toEqual([0, 0]);
  });

  describe('on an edge slide (ADR 25)', () => {
    it('leans the figure in towards the ribbon and crouches it', () => {
      for (const side of [-1, 1]) {
        const pose = riderPoseAt(sliding(side, 0.25 * side), 17, 1, createRiderPose());
        expect(pose.roll).toBeCloseTo(side * POSE.slideLeanIn);
        expect(pose.tall).toBeCloseTo(1 - POSE.slideCrouch);
      }
    });

    it('tips the board down over the drop about the line of travel, however it is turned', () => {
      // Turned a quarter, the board's own pitch is the dip about the travel; straight, its roll.
      const across = riderPoseAt(sliding(1, 0.25), 17, 1, createRiderPose());
      expect(across.tweakRoll).toBeCloseTo(0);
      expect(across.tweakPitch).toBeCloseTo(-POSE.slideDip);
      const straight = riderPoseAt(sliding(1, 0), 17, 1, createRiderPose());
      expect(straight.tweakRoll).toBeCloseTo(-POSE.slideDip);
      expect(straight.tweakPitch).toBeCloseTo(0);
      // Down over the drop, beyond the figure's lean in: the board's tip outweighs it.
      expect(straight.roll + straight.tweakRoll).toBeLessThan(-0.2);
      const left = riderPoseAt(sliding(-1, 0), 17, 1, createRiderPose());
      expect(left.tweakRoll).toBeCloseTo(POSE.slideDip);
    });

    it('eases in from the catch', () => {
      const state = sliding(1, 0);
      state.slideAt = state.tick / RIDE_RATE - POSE.slideEase / 2;
      const half = riderPoseAt(state, 17, 1, createRiderPose());
      expect(half.tweakRoll).toBeCloseTo(-POSE.slideDip / 2);
      expect(half.tall).toBeCloseTo(1 - POSE.slideCrouch / 2);
    });
    it('eases out over a tenth of a second when the slide ends', () => {
      const end = ended(0);
      expect(end.tweakRoll).toBeCloseTo(-POSE.slideDip);
      expect(end.tall).toBeCloseTo(1 - POSE.slideCrouch);
      const half = ended(POSE.slideEaseOut / 2);
      expect(half.tweakRoll).toBeCloseTo(-POSE.slideDip / 2);
      expect(half.roll).toBeCloseTo(POSE.slideLeanIn / 2);
      const after = ended(POSE.slideEaseOut);
      expect(after.tweakRoll).toBe(0);
      expect(after.tall).toBe(1);
    });

    it('does not ease out of a trick that was not a slide', () => {
      const state = createRideState(prepared);
      state.fx[0] = 10 * RIDE_RATE;
      state.fx[1] = RIDE_FX.trick;
      state.fx[3] = 1000;
      state.fxCount = 1;
      state.tick = 10 * RIDE_RATE + 1;
      expect(riderPoseAt(state, 17, 0, createRiderPose()).tweakRoll).toBe(0);
    });
  });
});

/** The pose at 10 s of a still thumb that began charging `held` seconds before. */
const charging = (held: number) => {
  const state = createRideState(prepared);
  state.tick = 10 * RIDE_RATE + 1;
  state.chargeAt = 10 - held;
  return riderPoseAt(state, 17, 0, createRiderPose());
};

describe('the crouch and the glow (ADR 13)', () => {
  it('sinks the figure as the pop charges, deepest at full charge', () => {
    expect(charging(0.1).tall).toBeCloseTo(1, 5);
    expect(charging(0.4).tall).toBeLessThan(1);
    expect(charging(0.4).tall).toBeGreaterThan(1 - POSE.chargeCrouch);
    expect(charging(0.8).tall).toBeCloseTo(1 - POSE.chargeCrouch, 5);
    expect(charging(2).tall).toBeCloseTo(1, 5);
  });

  it('glows at a full charge and while powered', () => {
    expect(charging(0.1).glow).toBe(0);
    expect(charging(0.8).glow).toBe(1);
    const state = createRideState(prepared);
    state.tick = 10 * RIDE_RATE + 1;
    state.poweredAt = 9;
    expect(riderPoseAt(state, 17, 0, createRiderPose()).glow).toBe(1);
  });
});

/** The flag's stream for a rider on the surface, carried forward at `speed`, `vx` across. */
const streamAt = (speed: number, vx = 0) => {
  const state = createRideState(prepared);
  state.tick = 10 * RIDE_RATE;
  state.vx = vx;
  return riderPoseAt(state, speed, 0, createRiderPose()).stream;
};

describe("the quaver board's flag (ADR 13)", () => {
  it('streams back with the speed through the air, from slow to fast', () => {
    expect(streamAt(POSE.streamSlow - 2)).toBe(0);
    expect(streamAt((POSE.streamSlow + POSE.streamFast) / 2)).toBeCloseTo(0.5, 5);
    expect(streamAt(POSE.streamFast + 5)).toBe(1);
  });

  it('counts speed across as well as forward', () => {
    expect(streamAt(12, 9)).toBeGreaterThan(streamAt(12));
  });
});
