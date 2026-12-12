/**
 * The autopilot (ADR 14, and ADR 7 as amended): a rider that carves and pops plausibly across the
 * ribbons, for the preview behind the menu, for tests that play a whole song without a person, and
 * for the exact frame at a song time. It proves nothing and sets no target.
 *
 * It rides as a thumb does: it only writes intents into the ride's log, and under human limits.
 * It thinks eight times a second, what it decides takes effect a reaction time later, and it pops
 * at most twice a beat. It never reads further ahead than a rider can see.
 *
 * A thought goes: work out where the rider will be when the decision lands (the ride itself,
 * stepped ahead in a copy); keep or choose a ribbon to be on; weave along it, or make for it. A
 * crossing to another ribbon is tried in a copy of the ride first (carve, and pop after a short
 * run), and taken only when the copy comes down on a ribbon; until one does the rider waits a
 * little back from the edge, and after a while thinks of somewhere else to be.
 *
 * Everything it does follows from the ride, the seed and the song time, and thoughts fall on fixed
 * steps of the ride, so the same seed rides the same ride at any frame rate. A thought allocates
 * nothing.
 */
import { beatLengthAt, distanceAt } from './clock.ts';
import {
  airborne,
  copyRideState,
  createRideLog,
  createRideState,
  pushRideIntent,
  RIDE_INTENT,
  RIDE_MODE,
  RIDE_RATE,
  airPullAt,
  stepRide,
  type Ride,
  type RideIntentKind,
  type RideLog,
  type RideState,
} from './ride.ts';
import { createRng } from './rng.ts';
import { heightAt, ribbonSpanAt, riseAt } from './surface.ts';
import { upperAt, upperIndexAt, upperRiseAt } from './upper.ts';

/** The autopilot's limits and habits. Times are in steps of the ride (1/120 s) unless named. */
export const BOT = {
  /** Steps between thoughts, and from a thought to its effect: an eighth and a quarter of a second. */
  thinkTicks: 15,
  reactionTicks: 30,
  /** The most pops in a beat. */
  popsPerBeat: 2,
  /** A tap holds the pop this long; a float holds it this long (a whole number of thoughts). */
  tapTicks: 6,
  floatTicks: 90,

  /** A ribbon counts as there when it has risen this far from the sea. */
  risen: 0.6,
  /** Seconds ahead a ribbon must still be there to be worth riding, and that a rising one is seen. */
  staySec: 1.5,
  comingSec: 5,
  /** Ribbons further off than this across are not thought of, in metres. */
  reach: 14,
  /** How long a ribbon is ridden before thinking of another, in beats: this, or this and as much again. */
  phraseBeats: 8,
  /** Seconds a crossing is waited for before somewhere else is chosen. */
  patienceSec: 4,

  /** Steering: the sideways speed asked for is this times the distance to go, a second. */
  steer: 2,
  /** The weave keeps this far from a ribbon's edge, and swings by this share of its half-width at most. */
  margin: 1.5,
  weaveMin: 0.25,
  weaveMore: 0.4,
  /** A crossing waits this far back from the edge, and is tried from within this distance of it. */
  runUp: 1.5,
  tryWithin: 5,
  /** Seconds a tried crossing is followed for in the copy. */
  trySec: 1.5,
  /**
   * From the floor (ADR 18), a crossing that comes down on the floor this much higher counts too:
   * a step of the stairs, a pop at a time. And the floor is looked along in steps this long for
   * the first side up.
   */
  stepUp: 0.5,
  lookStep: 0.2,

  /** The chance of a pop at each thought, on a crest that is lifting the rider this fast or on none. */
  crestLift: 1.5,
  /**
   * Seconds before a launch's lip (ADR 21) that the rider stops weaving and lets its sideways speed
   * die, so the long air carries it straight on rather than out to the bowl's wall.
   */
  lipSec: 1,
  /** Seconds to spare between the end of a pop's air and a launch's lip. */
  launchClear: 0.25,
  popOnCrest: 0.3,
  popElsewhere: 0.03,
  /** How many of those pops are held to float, and how many airs long enough are spun. */
  floatShare: 0.35,
  spinShare: 0.6,
  /** Seconds of air left that a half turn and a whole one need: a half turn fits in a pop at 140
   * beats a minute. */
  halfTurnSec: 0.35,
  wholeTurnSec: 0.95,
  /** The most whole turns spun in one air: a launch's long air (ADR 21) fits two. */
  maxTurns: 2,
  /** How many airs with at least `flipSec` left are flipped as well (ADR 16), most of them back. */
  flipShare: 0.35,
  flipSec: 0.55,
  /**
   * Upper rails (ADR 31): in a launch's air the rider makes for a rail it meets within this many
   * seconds, at most this share of `railAcross` across at the catch, crossing faster until this
   * many seconds before it.
   */
  railSec: 3,
  railAcross: 0.8,
  railBrake: 0.5,
  /** Seconds before a rail's launch that the rider makes for the rail's ribbon. */
  railLeadSec: 8,
} as const;

/** The shares of the way across to the rail the aim is tried at: the guess first, then either side. */
const RAIL_AIM = [1, 0.9, 1.1, 0.8, 1.2] as const;

/** Ways to try a crossing: thoughts of run before the pop (−1: no pop), and whether it is held. */
const TRY_DELAY = [-1, 0, 1, 2, 3, 1, 2, 0] as const;
const TRY_HOLD = [false, false, false, false, false, true, true, true] as const;
/** How many of them one thought tries. */
const TRIES_A_THOUGHT = 2;

const NEVER = Number.MAX_SAFE_INTEGER;

const clampCarve = (c: number) => (c > 1 ? 1 : c < -1 ? -1 : c);

export interface Bot {
  /**
   * Advances `state` to song time `t` as `stepRide` does, thinking on the way and writing what it
   * decides into `log`. Call it in place of `stepRide`, with the ride as it is now.
   */
  run(ride: Ride, state: RideState, log: RideLog, t: number): void;
  /** Forgets its plans: after the state has been put back to an earlier time. */
  reset(state: RideState): void;
}

export function createBot(first: Ride, seed: number): Bot {
  const rng = createRng(seed).fork('autopilot');
  const count = first.surface.ribbons.length;
  const indices = Array.from({ length: count }, (_, i) => i);
  const weights = Array.from({ length: count }, () => 0);
  const span = new Float32Array(2);
  const line = new Float32Array(2);
  /** The rider when this thought takes effect, and the rider of a tried crossing. */
  const ahead = createRideState(first);
  const trial = createRideState(first);
  /** The intents not yet taken, then those of a tried crossing. */
  const pending = createRideLog(256);

  let ride = first;
  let thought = -1;

  /** The ribbon to be on (−1: none), whether the rider has got there, and one given up on. */
  let goal = -1;
  let arrived = false;
  let avoid = -1;
  let changeTick = 0;
  let giveUpTick = 0;
  let weave = 0.4;
  let weaveBeats = 4;
  let weaveFrom = 0;

  /** A crossing under way: its direction, where it left from, when it pops and when it is over. */
  let commitUntil = 0;
  let commitDir = 0;
  let commitFrom = -1;
  let popTick = NEVER;
  let popHold = false;
  let nextTry = 0;

  let lastCarve = Number.NaN;
  let lastPop = -NEVER;
  let held = false;
  let releaseTick = 0;
  /** The spin asked for so far in turns, the rest of a spin being made, and whether this air has been judged. */
  let spinSent = 0;
  let spinRest = 0;
  /** The same for the flip: the bot's thumb travels up as well as across. */
  let flipSent = 0;
  let flipRest = 0;
  let spinning = false;
  let judged = false;

  const rise = (ribbon: number, t: number) =>
    riseAt(ride.surface, ribbon, distanceAt(ride.surface.dist, t));

  /** Whether `x` is on the ribbon's top at `s` metres along, `margin` in from its edge. */
  const within = (ribbon: number, x: number, s: number, margin: number) => {
    ribbonSpanAt(ride.surface, ribbon, s, span);
    const off = x - (span[0] ?? 0);
    return (off < 0 ? -off : off) <= (span[1] ?? 0) - margin;
  };

  /** Whether a ribbon is worth being on at `t`: still there shortly, or about to rise. */
  const worth = (ribbon: number, t: number) =>
    rise(ribbon, t + BOT.staySec) >= BOT.risen ||
    (rise(ribbon, t) < BOT.risen && rise(ribbon, t + BOT.comingSec) >= BOT.risen);

  function pop(log: RideLog, tick: number, hold: boolean): void {
    pushRideIntent(log, RIDE_INTENT.popDown, tick / RIDE_RATE);
    if (hold) {
      // A grab by the step it pops at, not by a random number, so its rides stay as they were
      // (ADR 17); the middle grab now and then.
      pushRideIntent(log, RIDE_INTENT.grab, tick / RIDE_RATE, Math.floor(tick / 7) % 5);
      held = true;
      releaseTick = tick + BOT.floatTicks;
    } else {
      pushRideIntent(log, RIDE_INTENT.popUp, (tick + BOT.tapTicks) / RIDE_RATE);
    }
    lastPop = tick;
  }

  /** Chooses the ribbon to be on, for a rider who will be on `standing` (−1: none) at `t`. */
  function choose(standing: number, tick: number): void {
    const t = tick / RIDE_RATE;
    const s = distanceAt(ride.surface.dist, t);
    avoid = goal >= 0 && !arrived ? goal : -1;
    const homeless = standing < 0 || !worth(standing, t);
    let any = false;
    /** The nearest ribbon worth being on, however far: for a rider left with none in reach. */
    let nearest = -1;
    let nearestGap = Number.POSITIVE_INFINITY;
    for (let r = 0; r < count; r++) {
      let weight = 0;
      if (worth(r, t)) {
        if (r === standing) {
          weight = 2;
        } else {
          ribbonSpanAt(ride.surface, r, s, span);
          const off = ahead.x - (span[0] ?? 0);
          const gap = Math.max(0, (off < 0 ? -off : off) - (span[1] ?? 0));
          if (gap < nearestGap) {
            nearest = r;
            nearestGap = gap;
          }
          if (gap <= BOT.reach) {
            // One about to rise is for a rider with nowhere to be: they wait where it will come up.
            if (rise(r, t) < BOT.risen) weight = homeless ? 4 : 0;
            else weight = standing < 0 ? 1 : 2;
            weight /= 1 + gap / 5;
            if (r === avoid) weight *= 0.15;
          }
        }
      }
      weights[r] = weight;
      if (weight > 0) any = true;
    }
    // Nothing in reach, as when the ribbons near the bowl's wall sink and the rest rise across
    // it: the nearest, rather than standing on a shelf until the song ends.
    goal = any ? rng.pick(indices, weights) : nearest;
    arrived = false;
    giveUpTick = tick + BOT.patienceSec * RIDE_RATE;
    weave = BOT.weaveMin + BOT.weaveMore * rng.next();
    weaveBeats = rng.next() < 0.5 ? 4 : 8;
    weaveFrom = t;
  }

  /**
   * From the floor at `x`, `s` metres along at `t`: the foot of the first side up towards `dir`
   * (a step of the stairs or a ribbon's own), looked for as far as `limit`.
   */
  function sideFoot(s: number, t: number, x: number, dir: number, limit: number): number {
    const { surface, tuning } = ride;
    const side = BOT.lookStep * tuning.sideSlope;
    let h = heightAt(surface, s, x, t);
    for (let at = x + dir * BOT.lookStep; dir * (limit - at) > 0; at += dir * BOT.lookStep) {
      const next = heightAt(surface, s, at, t);
      if (next - h > side) return at - dir * BOT.lookStep;
      h = next;
    }
    return limit;
  }

  /**
   * Tries a crossing towards `dir` in a copy of the ride, a couple of ways each thought. When one
   * comes down on another ribbon, or from the floor on a step up (unless `steps` is false), it is
   * taken.
   */
  function tryCrossing(
    standing: number,
    dir: number,
    tick: number,
    popGap: number,
    steps = true,
  ): boolean {
    // Intents already given for the thought's own moment are kept; later ones (a tap's release)
    // are left out, as the tried ones go after them.
    let base = ahead.cursor;
    while (base < pending.n && (pending.t[base] ?? 0) <= tick / RIDE_RATE) base++;
    for (let n = 0; n < TRIES_A_THOUGHT; n++) {
      const which = nextTry;
      nextTry = (nextTry + 1) % TRY_DELAY.length;
      const delay = TRY_DELAY[which] ?? -1;
      const hold = TRY_HOLD[which] ?? false;
      const popsAt = delay < 0 ? NEVER : tick + delay * BOT.thinkTicks;
      if (delay >= 0 && popsAt - lastPop < popGap) continue;

      pending.n = base;
      pushRideIntent(pending, RIDE_INTENT.carve, tick / RIDE_RATE, dir);
      if (delay >= 0) {
        pushRideIntent(pending, RIDE_INTENT.popDown, popsAt / RIDE_RATE);
        pushRideIntent(
          pending,
          RIDE_INTENT.popUp,
          (popsAt + (hold ? BOT.floatTicks : BOT.tapTicks)) / RIDE_RATE,
        );
      }
      copyRideState(trial, ahead);
      const end = (delay < 0 ? tick : popsAt) + BOT.trySec * RIDE_RATE;
      let landed = false;
      while (trial.tick < end && !trial.done) {
        const before = trial.tick;
        stepRide(ride, trial, pending, (trial.tick + 4) / RIDE_RATE);
        if (trial.tick === before) break;
        if (trial.mode !== RIDE_MODE.surf) continue;
        if (trial.ribbon === standing) {
          // From the floor, a step up the stairs is a way on: the next pop goes on from there.
          if (steps && standing < 0 && trial.y - ahead.y >= BOT.stepUp) {
            landed = true;
            break;
          }
          continue;
        }
        // Down somewhere else: on a ribbon's top, or in the sea.
        const t = trial.tick / RIDE_RATE;
        landed =
          trial.ribbon >= 0 &&
          rise(trial.ribbon, t) >= BOT.risen &&
          within(trial.ribbon, trial.x, distanceAt(ride.surface.dist, t), 0.5);
        if (landed || trial.tick > popsAt) break;
      }
      pending.n = base;
      if (landed) {
        commitDir = dir;
        commitFrom = standing;
        popTick = popsAt;
        popHold = hold;
        commitUntil = end;
        return true;
      }
    }
    return false;
  }

  /**
   * In a launch's air with an upper rail ahead (ADR 31): the carve that steers the rider onto the
   * rail's line, tried in a copy of the ride, or NaN when no way the copy tries is caught. A way
   * crosses at a speed that gets there `railBrake` seconds early, then eases to the catch's speed.
   */
  function railCarve(tick: number): number {
    const { surface, tuning, course, uppers } = ride;
    if (uppers.length === 0 || ahead.upper >= 0 || !ahead.carving) return Number.NaN;
    if (ahead.airFrom < 0 || course.lifts?.[ahead.airFrom]?.kind !== 'launch') return Number.NaN;
    const t = tick / RIDE_RATE;
    const s = distanceAt(surface.dist, t);
    let i = upperIndexAt(uppers, s);
    if (i < 0) {
      i = 0;
      while (i < uppers.length && (uppers[i]?.s1 ?? Infinity) < s) i++;
    }
    const rail = uppers[i];
    if (!rail || rail.t0 > t + BOT.railSec) return Number.NaN;
    // When the fall passes down through the rail's height, guessed twice over.
    const g = airPullAt(ride, ahead, t);
    let left = BOT.railSec;
    let at = s;
    for (let n = 0; n < 2; n++) {
      at = distanceAt(surface.dist, t + left);
      upperAt(surface, rail, at < rail.s0 ? rail.s0 : at, at, t + left, line);
      const room = ahead.vy * ahead.vy + 2 * g * (ahead.y - (line[1] ?? 0));
      if (room < 0) return Number.NaN;
      left = (ahead.vy + Math.sqrt(room)) / g;
    }
    if (left <= 0 || upperRiseAt(rail, at) <= 0) return Number.NaN;
    const steer = tuning.airSteer * tuning.carveSpeed;
    const slow = BOT.railAcross * tuning.railAcross;
    let base = ahead.cursor;
    while (base < pending.n && (pending.t[base] ?? 0) <= t) base++;
    const end = tick + (left + 0.5) * RIDE_RATE;
    const cruise = left - BOT.railBrake;
    const gap = (line[0] ?? 0) - ahead.x;
    for (const share of RAIL_AIM) {
      // Fast while there is time, then the catch's speed; or the catch's speed all the way.
      const fast = cruise > 0.1 && (gap < 0 ? -gap : gap) > slow * left;
      const want = fast ? (gap * share) / cruise : (gap * share) / left;
      const start = fast ? want : want > slow ? slow : want < -slow ? -slow : want;
      const carve = clampCarve(ahead.carve + (start - ahead.airWant) / steer);
      pending.n = base;
      pushRideIntent(pending, RIDE_INTENT.carve, t, carve);
      if (fast) {
        const then = want > slow ? slow : want < -slow ? -slow : want;
        const eased = clampCarve(carve + (then - start) / steer);
        pushRideIntent(pending, RIDE_INTENT.carve, t + cruise, eased);
      }
      copyRideState(trial, ahead);
      let caught = false;
      while (trial.tick < end && !trial.done) {
        const before = trial.tick;
        stepRide(ride, trial, pending, (trial.tick + 4) / RIDE_RATE);
        if (trial.tick === before) break;
        if (trial.upper >= 0) {
          caught = true;
          break;
        }
        if (trial.mode === RIDE_MODE.surf) break;
      }
      pending.n = base;
      if (caught) return carve;
    }
    return Number.NaN;
  }

  function think(state: RideState, log: RideLog): void {
    const { surface, tuning, course } = ride;
    const tick = state.tick + BOT.reactionTicks;
    const t = tick / RIDE_RATE;

    // Where the rider will be when this thought takes effect: the ride itself, a little ahead.
    pending.n = 0;
    for (let i = state.cursor; i < log.n; i++) {
      pushRideIntent(pending, (log.k[i] ?? 0) as RideIntentKind, log.t[i] ?? 0, log.x[i] ?? 0);
    }
    // One step short: the step that takes it to the thought's moment is the one that takes what
    // the thought decides, as in the ride itself, so a tried crossing is the crossing to the step.
    copyRideState(ahead, state);
    ahead.cursor = 0;
    stepRide(ride, ahead, pending, (tick - 1) / RIDE_RATE);

    const s = distanceAt(surface.dist, t);
    const beat = beatLengthAt(course.beats, t);
    const beatTicks = beat * RIDE_RATE;
    const grounded = !airborne(ride, ahead);
    const standing = ahead.ribbon >= 0 && within(ahead.ribbon, ahead.x, s, 0) ? ahead.ribbon : -1;

    if (held && tick >= releaseTick) {
      pushRideIntent(log, RIDE_INTENT.popUp, t);
      held = false;
    }

    // A crossing is over once the rider is down somewhere else, or back where they left from. Low
    // over another ribbon's top counts as down: a rider skipping across it at full carve would
    // otherwise be carried on over its far edge.
    if (tick < commitUntil && popTick === NEVER && grounded) {
      if (ahead.mode === RIDE_MODE.surf) {
        if (standing !== commitFrom || tick - lastPop > 60) commitUntil = 0;
      } else if (standing >= 0 && standing !== commitFrom) {
        commitUntil = 0;
      }
    }
    const committed = tick < commitUntil;

    // Before a launch an upper rail follows (ADR 31), the rail's ribbon: from it the launch's
    // air comes down near the rail.
    let railLead = false;
    for (const rail of ride.uppers) {
      if (rail.t0 <= t) continue;
      if (rail.t0 - t < BOT.railLeadSec && worth(rail.ribbon, t)) {
        railLead = true;
        if (goal !== rail.ribbon && grounded && !committed) {
          goal = rail.ribbon;
          arrived = false;
          giveUpTick = tick + BOT.patienceSec * RIDE_RATE;
        }
      }
      break;
    }
    // The ribbon to be on.
    if (goal >= 0 && !worth(goal, t)) {
      goal = -1;
      commitUntil = 0;
    }
    if (arrived && grounded && standing !== goal) {
      arrived = false;
      giveUpTick = tick + BOT.patienceSec * RIDE_RATE;
    }
    if (
      !railLead &&
      !committed &&
      grounded &&
      (goal < 0 || tick >= (arrived ? changeTick : giveUpTick))
    ) {
      choose(standing, tick);
    }
    if (goal >= 0 && !arrived && grounded && standing === goal) {
      arrived = true;
      commitUntil = 0;
      popTick = NEVER;
      changeTick = tick + Math.round(BOT.phraseBeats * (1 + rng.int(2)) * beatTicks);
    }

    // No pop whose air would still be up when a launch's lip comes (ADR 21): the launch would
    // find the rider in the air and throw nobody.
    const popAir = course.jumpBeats * beat + BOT.launchClear;
    let launchSoon = false;
    for (const one of course.lifts ?? []) {
      if (one.kind === 'launch' && one.t >= t && one.t - t < popAir) launchSoon = true;
    }

    // The carve.
    let carve = 0;
    let target = ahead.x;
    let steering = true;
    if (goal >= 0) {
      ribbonSpanAt(surface, goal, distanceAt(surface.dist, t + 0.25), span);
      const centre = span[0] ?? 0;
      const half = span[1] ?? 0;
      if (standing === goal) {
        // Along it, in long turns: a smooth wave between the two sides.
        const turns = (t - weaveFrom) / (beat * weaveBeats);
        const q = 2 * (turns - Math.floor(turns));
        const wave = q < 1 ? 4 * q * (1 - q) : -4 * (q - 1) * (2 - q);
        const room = Math.max(0, half - BOT.margin);
        const off = wave * weave * half;
        target = centre + (off > room ? room : off < -room ? -room : off);
        let lipNear = false;
        for (const one of course.lifts ?? []) {
          if (one.kind === 'launch' && one.t >= t && one.t - t < BOT.lipSec) lipNear = true;
        }
        if (lipNear) target = ahead.x;
        if (
          !lipNear &&
          !launchSoon &&
          grounded &&
          ahead.mode === RIDE_MODE.surf &&
          !held &&
          ahead.upper < 0 &&
          tick - lastPop >= beatTicks &&
          Math.abs(ahead.x - centre) + Math.abs(ahead.vx) * 0.9 < half - 1 &&
          rng.next() < (ahead.lift > BOT.crestLift ? BOT.popOnCrest : BOT.popElsewhere)
        ) {
          pop(log, tick, rng.next() < BOT.floatShare);
        }
      } else if (rise(goal, t) < BOT.risen) {
        // Not up yet: be where it will rise.
        target = centre;
      } else if (tick < commitUntil) {
        carve = commitDir;
        steering = false;
      } else {
        const dir = centre > ahead.x ? 1 : -1;
        // The edge to leave from: this ribbon's, or from the floor the foot of the first side up
        // towards the one wanted, its own or a step of the stairs (ADR 18).
        let edge: number;
        if (standing >= 0) {
          ribbonSpanAt(surface, standing, s, span);
          edge = (span[0] ?? 0) + dir * (span[1] ?? 0);
          target = edge - dir * BOT.runUp;
        } else {
          ribbonSpanAt(surface, goal, s, span);
          const foot = (span[0] ?? 0) - dir * ((span[1] ?? 0) + tuning.skirt);
          edge = sideFoot(s, t, ahead.x, dir, foot);
          target = edge - dir * BOT.runUp;
          // The run-up stays on the step or shelf the rider is on: never down a step, nor up the
          // side behind.
          const here = heightAt(surface, s, ahead.x, t);
          if (Math.abs(heightAt(surface, s, target, t) - here) > BOT.stepUp) target = ahead.x;
        }
        const room = dir * (edge - ahead.x);
        const popGap = beatTicks / BOT.popsPerBeat;
        if (launchSoon) {
          // Stay down until the launch has thrown the rider.
          target = ahead.x;
        } else if (grounded && room < BOT.tryWithin && tryCrossing(standing, dir, tick, popGap)) {
          carve = dir;
          steering = false;
        } else if (
          grounded &&
          standing < 0 &&
          room < BOT.tryWithin &&
          tryCrossing(standing, -dir, tick, popGap, false)
        ) {
          // In a gap whose side towards the one wanted is higher than a pop: onto the ribbon on
          // the other side first, and on from there. Not a step that way: the bowl's wall would
          // count as one.
          carve = -dir;
          steering = false;
        }
      }
      if (tick < commitUntil && tick >= popTick && ahead.upper < 0) {
        pop(log, tick, popHold);
        popTick = NEVER;
      }
    }
    if (ahead.slide !== 0) {
      // Caught on an edge (ADR 17): the thumb keeps still, so the slide runs out onto the top
      // instead of a drifting carve throwing the rider off the outside.
      carve = ahead.slideCarve;
      // A grind is held until ended (ADR 25): the autopilot steps in after eight beats. An upper
      // rail it rides to its end (ADR 31).
      if (ahead.upper < 0 && t - ahead.slideAt >= 8 * beat)
        carve = Math.max(-1, Math.min(1, carve - ahead.slide));
      steering = false;
    } else if (ahead.mode === RIDE_MODE.air) {
      // In a launch's air, onto an upper rail ahead when a copy of the ride says it is caught.
      const onto = railCarve(tick);
      if (!Number.isNaN(onto)) {
        carve = onto;
        steering = false;
      }
    }
    if (steering) {
      const want = ((target - ahead.x) * BOT.steer) / tuning.carveSpeed;
      carve = want < -1 ? -1 : want > 1 ? 1 : want;
    }
    if (!(Math.abs(carve - lastCarve) < 0.02)) {
      pushRideIntent(log, RIDE_INTENT.carve, t, carve);
      lastCarve = carve;
    }

    /** The rest of a drag under way: the spin and the flip both finished. */
    const finish = () => {
      spinSent += spinRest;
      flipSent += flipRest;
      pushRideIntent(log, RIDE_INTENT.spin, t, spinSent);
      pushRideIntent(log, RIDE_INTENT.flip, t, flipSent);
      spinRest = flipRest = 0;
      spinning = false;
    };
    // In an air long enough, a spin and perhaps a flip: half of each now and the rest at the next
    // thought, as a drag is.
    if (ahead.mode === RIDE_MODE.air && ahead.clear) {
      if (spinning) {
        finish();
      } else if (!judged) {
        judged = true;
        const gravity = airPullAt(ride, ahead, t);
        const up = ahead.y - ahead.floor;
        const left = (ahead.vy + Math.sqrt(ahead.vy * ahead.vy + 2 * gravity * up)) / gravity;
        // A launch's long air (ADR 21) is always spun: it is the ride's big moment.
        const launched = ahead.airFrom >= 0 && course.lifts?.[ahead.airFrom]?.kind === 'launch';
        if (left > BOT.halfTurnSec && (rng.next() < BOT.spinShare || launched)) {
          // As many whole turns as the air left holds, up to `maxTurns`; a half turn in a short one.
          const whole = Math.min(BOT.maxTurns, Math.floor(left / BOT.wholeTurnSec));
          const turns = (whole > 0 ? whole : 0.5) * (rng.next() < 0.5 ? -1 : 1);
          spinRest = turns / 2;
          spinSent += spinRest;
          pushRideIntent(log, RIDE_INTENT.spin, t, spinSent);
          spinning = true;
        }
        if (left > BOT.flipSec && rng.next() < BOT.flipShare) {
          flipRest = (rng.next() < 0.75 ? 1 : -1) / 2;
          flipSent += flipRest;
          pushRideIntent(log, RIDE_INTENT.flip, t, flipSent);
          spinning = true;
        }
      }
    } else if (ahead.mode === RIDE_MODE.surf) {
      judged = false;
      // Down before the drag was finished: the thumb finishes it all the same.
      if (spinning) finish();
    }
  }

  return {
    run(now, state, log, t) {
      ride = now;
      for (;;) {
        if (state.done) return;
        if (state.tick % BOT.thinkTicks === 0 && state.tick !== thought) {
          thought = state.tick;
          think(state, log);
        }
        const next = (Math.floor(state.tick / BOT.thinkTicks) + 1) * BOT.thinkTicks;
        if (next / RIDE_RATE > t) break;
        stepRide(ride, state, log, next / RIDE_RATE);
        if (state.tick < next) return;
      }
      stepRide(ride, state, log, t);
    },
    reset(state) {
      thought = -1;
      goal = -1;
      arrived = false;
      avoid = -1;
      commitUntil = 0;
      popTick = NEVER;
      lastCarve = Number.NaN;
      lastPop = -NEVER;
      // A pop held when the state was saved is let go at the next thought.
      held = true;
      releaseTick = 0;
      spinSent = state.spinGrab;
      flipSent = state.flipGrab;
      spinRest = flipRest = 0;
      spinning = false;
      judged = false;
    },
  };
}
