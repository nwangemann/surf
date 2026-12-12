import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/sunrise.ride.json';
import {
  createRide,
  createRideLog,
  createRideState,
  pushRideIntent,
  RIDE_INTENT,
  RIDE_MODE,
  type RideState,
  stepRide,
} from './ride';
import { RIDE } from './rideTuning';
import { buildSurface } from './surface';
import {
  countTurns,
  createTurnCount,
  linkBonusOf,
  linksShown,
  TURN_COUNT,
  turnsLanded,
  turnsShown,
} from './turnCount';
import type { RideCourse } from './types';

const course = fixture as unknown as RideCourse;
const surface = buildSurface(course, RIDE);
const ride = createRide(course, surface, RIDE);

/** A rider in the air, at rest at spin and flip 0. */
function inAir(): RideState {
  const s = createRideState(ride);
  s.mode = RIDE_MODE.air;
  return s;
}

/** Counts `s` at 60 frames a second from `from` to `to`, `turn` setting its angles each frame. */
function frames(
  c: ReturnType<typeof createTurnCount>,
  s: RideState,
  from: number,
  to: number,
  turn: (s: RideState, t: number) => void,
  seen: number[] = [],
): number[] {
  for (let t = from; t <= to + 1e-9; t += 1 / 60) {
    turn(s, t);
    countTurns(c, s, t);
    seen.push(turnsShown(c, t));
  }
  return seen;
}

/** Spins `turns` in the air from `from`, two turns a second, then catches a rail for `grind` s. */
function spinThenGrind(
  c: ReturnType<typeof createTurnCount>,
  s: RideState,
  from: number,
  turns: number,
  grind: number,
): number {
  const start = s.spin;
  const spun = from + turns / 2;
  frames(c, s, from, spun, (r, t) => {
    r.mode = RIDE_MODE.air;
    r.slide = 0;
    r.spin = start + (t - from) * 2;
  });
  frames(c, s, spun + 1 / 60, spun + grind, (r) => {
    r.mode = RIDE_MODE.surf;
    r.slide = 1;
  });
  return spun + grind + 1 / 60;
}

describe('turn count', () => {
  it('ticks from the first whole turn, each turn as it is made', () => {
    const c = createTurnCount();
    const s = inAir();
    const seen = frames(c, s, 10, 11.5, (r, t) => {
      r.spin = (t - 10) * 2;
    });
    expect(c.turns).toBe(3);
    expect(TURN_COUNT.from).toBe(1);
    for (const n of [1, 2, 3]) expect(seen).toContain(n);
    expect(seen[0]).toBe(0);
  });

  it('adds whole spins and whole flips', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 11, (r, t) => {
      r.spin = (t - 10) * 4;
      r.flip = -(t - 10) * 1.2;
    });
    // 4 spins and 1 front flip.
    expect(c.turns).toBe(5);
  });

  it('counts a turn that changes direction both ways, never cancelling', () => {
    const c = createTurnCount();
    const s = inAir();
    // Two turns to the right, then three back to the left: five turns made, net one.
    frames(c, s, 10, 11, (r, t) => {
      r.spin = (t - 10) * 2;
    });
    frames(c, s, 11 + 1 / 60, 12.5, (r, t) => {
      r.spin = 2 - (t - 11) * 2;
    });
    expect(c.turns).toBe(5);
  });

  it('keeps counting through skims, landings and pops while the figure still turns', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 12, (r, t) => {
      r.spin = (t - 10) * 2;
      // On a surface every other tenth of a second, as a rider skimming crests is.
      r.mode = Math.floor(t * 10) % 2 === 0 ? RIDE_MODE.air : RIDE_MODE.surf;
      r.airAt = Math.floor(t * 10) / 10;
    });
    expect(c.turns).toBe(4);
    expect(turnsLanded(c)).toBe(false);
  });

  it('counts a turn eased nearly to a whole one as made', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 11, (r, t) => {
      r.spin = 1 - Math.exp(-(t - 10) * 8);
    });
    expect(c.turns).toBe(1);
  });

  it('holds while the figure is still in the air', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 11, (r, t) => {
      r.spin = Math.min(2, (t - 10) * 4);
    });
    // Still for half a second, still in the air: the run goes on.
    expect(turnsLanded(c)).toBe(false);
    frames(c, s, 11 + 1 / 60, 11.5, (r, t) => {
      r.spin = 2 + (t - 11) * 2;
    });
    expect(c.turns).toBe(3);
  });

  it('lingers once the figure is still on a surface, then is gone, and starts afresh', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 10.75, (r, t) => {
      r.spin = (t - 10) * 4;
    });
    s.mode = RIDE_MODE.surf;
    const end = 10.75 + TURN_COUNT.stillSec + 0.05;
    frames(c, s, 10.76, end, () => {});
    expect(turnsLanded(c)).toBe(true);
    expect(turnsShown(c, end)).toBe(3);
    frames(c, s, end, end + TURN_COUNT.fadeSec + 0.05, () => {});
    expect(turnsShown(c, end + TURN_COUNT.fadeSec + 0.05)).toBe(0);
    // The next turn begins a new run.
    const next = end + TURN_COUNT.fadeSec + 0.1;
    s.mode = RIDE_MODE.air;
    frames(c, s, next, next + 0.3, (r, t) => {
      r.spin = 3 + (t - next) * 2;
    });
    expect(c.turns).toBe(0);
    expect(turnsLanded(c)).toBe(false);
  });

  it('forgets when the ride is taken back to an earlier time', () => {
    const c = createTurnCount();
    const s = inAir();
    frames(c, s, 10, 11, (r, t) => {
      r.spin = (t - 10) * 3;
    });
    countTurns(c, s, 10.2);
    expect(turnsShown(c, 10.2)).toBe(0);
  });

  it('counts every turn the figure makes in a ride, flicked one way then the other', () => {
    const free = createRide(course, surface, RIDE, 'free');
    const s = createRideState(free);
    const log = createRideLog();
    const c = createTurnCount();
    let drawn = 0;
    let most = 0;
    let last = s.spin;
    let way = 1;
    let next = 0;
    for (let f = 0; f < 60 * 20; f++) {
      const t = 20 + f / 60;
      if (t >= next && (s.mode !== RIDE_MODE.air || s.clear)) {
        // A flick every half second, alternating right and left.
        pushRideIntent(log, RIDE_INTENT.flickPace, t, 3);
        pushRideIntent(log, RIDE_INTENT.flick, t, 0.25 * way);
        way = -way;
        next = t + 0.5;
      }
      stepRide(free, s, log, t);
      const was = c.running;
      countTurns(c, s, t);
      // The turn the figure was drawn making through this run, whichever way.
      if (c.running && !was) drawn = 0;
      if (c.running || was) drawn += Math.abs(s.spin - last);
      last = s.spin;
      expect(c.turns).toBe(Math.floor(drawn + 0.02));
      if (c.turns > most) most = c.turns;
    }
    // A run held several whole turns, though the flicks turned the figure back and forth.
    expect(most).toBeGreaterThan(3);
  });

  describe('through grinds (ADR 39)', () => {
    it('keeps one run through a grind, and links spin, grind, spin', () => {
      const c = createTurnCount();
      const s = inAir();
      let t = spinThenGrind(c, s, 10, 2, 1.5);
      expect(c.running).toBe(true);
      expect(turnsShown(c, t)).toBe(2);
      t = spinThenGrind(c, s, t, 2, 0);
      expect(c.turns).toBe(4);
      expect(c.links).toBe(1);
      expect(turnsShown(c, t)).toBe(4 + linkBonusOf(1));
      expect(linksShown(c, t)).toBe(1);
    });

    it('grows the bonus with the chain', () => {
      expect([1, 2, 3].map(linkBonusOf)).toEqual([1, 3, 6]);
      const c = createTurnCount();
      const s = inAir();
      let t = 10;
      for (let k = 0; k < 3; k++) t = spinThenGrind(c, s, t, 1, 0.8);
      t = spinThenGrind(c, s, t, 1, 0);
      expect(c.links).toBe(3);
      expect(turnsShown(c, t)).toBe(4 + 6);
    });

    it('gives no link for a grind with no spin after it, and ends the run on the surface', () => {
      const c = createTurnCount();
      const s = inAir();
      const t = spinThenGrind(c, s, 10, 2, 1);
      frames(c, s, t, t + 1, (r) => {
        r.slide = 0;
      });
      expect(c.links).toBe(0);
      expect(turnsLanded(c)).toBe(true);
    });

    it('counts no link for a grind before the first spin', () => {
      const c = createTurnCount();
      const s = inAir();
      frames(c, s, 10, 11, (r) => {
        r.mode = RIDE_MODE.surf;
        r.slide = 1;
      });
      spinThenGrind(c, s, 11 + 1 / 60, 2, 0);
      expect(c.links).toBe(0);
    });
  });
});
