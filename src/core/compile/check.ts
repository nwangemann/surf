/**
 * Whether a ride is good to ride (ADR 14): checks on the surfaces themselves, which need no
 * player. `checkCourse` says whether the data is consistent; this says whether what it describes
 * holds to the rules of the world:
 *
 * - every surface is inside its limits: how steep, how sharply bent, how fast a ribbon slides
 *   across the path or lifts, how far out it lies (inside the bowl's wall's foot, ADR 19);
 * - there is always a surface in reach: ribbons out of the sea never share water, and the ride
 *   opens with a ribbon under the rider;
 * - every ribbon's start can be ridden onto: it comes out of the sea as a ramp, long enough to
 *   be seen coming;
 * - there is always a way up (ADR 18): from anywhere on a shelf or the sea a rider can stand, the
 *   next surface up beside them is within one pop. The bowl's wall (ADR 19) rises from its foot
 *   as a ramp, so the outer shelf always has a way up outward; the side that counts is inward;
 * - what lies ahead is in view for the sight time: the path neither turns nor falls away faster
 *   than the camera can show;
 * - the ramps (ADR 21): each lip comes no sooner than the sight time, each lift keeps the slope
 *   and bend limits, a launch's gravity is between `launchGravity`'s shares of the ride's, and a
 *   rider who does nothing off a launch lands back on the world within reach of its planned air.
 */
import { beatLengthAt, distanceAt, speedAt, timeAtDistance } from '../clock.ts';
import { checkCourse } from '../course.ts';
import type { Role } from '../layers.ts';
import { CHARACTERS, layoutRoom, RIDE, type Character, type RideTuning } from '../rideTuning.ts';
import {
  buildSurface,
  createPoint,
  floorAt,
  heightAt,
  liftAt,
  ribbonHeightAt,
  sampleSurface,
  SURFACE_STEP,
  type Surface,
} from '../surface.ts';
import { DIST_RATE, RIBBON_STEP, SPINE_STEP, type RideCourse } from '../types.ts';

/** The numbers a ride is checked against. Lengths are metres, times seconds, angles radians. */
export const CHECK = {
  /** What is coming must be in view this long before the rider reaches it. */
  sightTime: 1.2,
  /** The most the path may turn, and fall away, over the distance covered in that time. */
  sightTurn: 0.32,
  sightFall: 0.3,
  /**
   * The fastest a ribbon may slide across the path, as a share of the speed a full carve gives
   * the rider: so a thumb can always stay on a ribbon that is moving aside.
   */
  slide: 0.65,
  /** The fastest a ribbon's base may lift, for each metre along the path. */
  lift: 0.1,
  /**
   * Along its middle a ribbon's whole height (its base, its rise from the sea and its shapes
   * together) may be this much steeper than the limit on the shapes alone.
   */
  slopeSlack: 0.15,
  /**
   * The way up: the most the next side up beside a rider standing on a shelf or the sea may
   * stand, foot to top, as a share of a pop's height from the flat. A place with no steep side
   * either way (everything round it a ramp) has a way up. Looked for every `wayAlong` metres
   * along the path and `wayAcross` metres across.
   */
  wayUp: 1,
  /**
   * A slope this much steeper than `sideSlope` still holds a rider who lands on it: going up it
   * costs `wall` × this a second of sideways speed, which a carve outruns. The climb ends there.
   */
  wayStand: 0.1,
  wayAlong: 4,
  wayAcross: 0.2,
  /** A launch's gravity, as a share of the ride's at its lip: at least the first, at most the second. */
  launchGravity: [0.1, 0.65],
  /**
   * A rider who does nothing off a launch, thrown from its lip at the lip's slope under its own
   * gravity, lands back on the world after this share of the planned air, at least and at most.
   * The path's plunge after a drop lowers the landing, so the air runs a little long.
   */
  launchLanding: [0.75, 1.5],
} as const;

/** A song time for a message. */
const when = (surface: Surface, i: number) =>
  `${timeAtDistance(surface.dist, i * SURFACE_STEP).toFixed(1)} s`;

/**
 * Everything wrong with a ride, in plain sentences; empty when it is good to ride. One sentence
 * for each kind of fault in each ribbon, naming the first place it happens.
 */
export function checkRide(
  course: RideCourse,
  tuning: RideTuning = RIDE,
  characters: Readonly<Record<Role, Character>> = CHARACTERS,
): string[] {
  const broken = checkCourse(course);
  if (broken.length > 0) return broken;
  const problems: string[] = [];
  const surface = buildSurface(course, tuning, characters);
  const { ribbons, count } = surface;
  // A rider far behind the start: nothing breathes, so the heights are the shapes at rest.
  const REST = -1e6;
  // How far out a ribbon's edge may lie: inside the bowl's wall's foot, a shelf to spare (ADR 19).
  const room = layoutRoom(tuning) + 0.01;

  ribbons.forEach((ribbon, r) => {
    const said = new Set<string>();
    const say = (kind: string, text: string) => {
      if (said.has(kind)) return;
      said.add(kind);
      problems.push(`the ${ribbon.role} ribbon ${text}`);
    };
    const bendMost = tuning.curveMax * SURFACE_STEP * SURFACE_STEP * 1.02;
    for (let i = 1; i < count; i++) {
      const rise = ribbon.rise[i] ?? 0;
      const before = ribbon.rise[i - 1] ?? 0;
      // Limits on the shape its sound makes.
      const step = (ribbon.shape[i] ?? 0) - (ribbon.shape[i - 1] ?? 0);
      if (Math.abs(step) > tuning.slopeMax * SURFACE_STEP + 1e-4) {
        say('steep', `is steeper than ${tuning.slopeMax} at ${when(surface, i)}`);
      }
      const bend =
        (ribbon.shape[i - 1] ?? 0) -
        2 * (ribbon.shape[i] ?? 0) +
        (ribbon.shape[i + 1] ?? ribbon.shape[i] ?? 0);
      if (Math.abs(bend) > bendMost) {
        say('bent', `bends more sharply than ${tuning.curveMax} at ${when(surface, i)}`);
      }
      if (rise <= 0) continue;
      // Its whole height along its own middle, the rise from the sea included.
      const s = i * SURFACE_STEP;
      // Without the world's lift (ADR 21), which keeps its own limits.
      const here =
        ribbonHeightAt(surface, r, s, ribbon.centre[i] ?? 0, REST, 0) - liftAt(surface, s);
      const back =
        ribbonHeightAt(surface, r, s - SURFACE_STEP, ribbon.centre[i - 1] ?? 0, REST, 0) -
        liftAt(surface, s - SURFACE_STEP);
      if (
        before > 0 &&
        Math.abs(here - back) > (tuning.slopeMax + CHECK.slopeSlack) * SURFACE_STEP
      ) {
        say(
          'face',
          `stands as a face steeper than ${tuning.slopeMax + CHECK.slopeSlack} at ${when(surface, i)}`,
        );
      }
      // Its lows keep its middle over the sea (ADR 14, lower lows).
      if (rise >= 1 && (ribbon.base[i] ?? 0) + (ribbon.shape[i] ?? 0) < tuning.lowKeep - 0.02) {
        say('low', `sinks within ${tuning.lowKeep} m of the sea at ${when(surface, i)}`);
      }
      // Its place across.
      if (before > 0) {
        const slid = Math.abs((ribbon.centre[i] ?? 0) - (ribbon.centre[i - 1] ?? 0)) / SURFACE_STEP;
        const most = CHECK.slide * tuning.carveSpeed;
        if (slid > 0.05 && slid * speedAt(surface.dist, timeAtDistance(surface.dist, s)) > most) {
          say('slide', `slides across faster than ${most.toFixed(1)} m/s at ${when(surface, i)}`);
        }
        const lifted = Math.abs((ribbon.base[i] ?? 0) - (ribbon.base[i - 1] ?? 0)) / SURFACE_STEP;
        if (lifted > CHECK.lift)
          say('lift', `lifts faster than ${CHECK.lift} m a metre at ${when(surface, i)}`);
      }
      if (Math.abs(ribbon.centre[i] ?? 0) + (ribbon.half[i] ?? 0) > room) {
        say('far', `lies beyond ${room.toFixed(1)} m from the middle at ${when(surface, i)}`);
      }
      // Its start: out of the sea as a ramp long enough to be seen coming and ridden onto.
      if (rise >= 1 && before < 1) {
        let from = i;
        while (from > 0 && (ribbon.rise[from - 1] ?? 0) > 0) from--;
        const took =
          timeAtDistance(surface.dist, i * SURFACE_STEP) -
          timeAtDistance(surface.dist, from * SURFACE_STEP);
        if (from > 0 && took < CHECK.sightTime) {
          say(
            'sudden',
            `rises in ${took.toFixed(1)} s at ${when(surface, i)}: too quick to be seen coming and ridden onto`,
          );
        }
      }
    }
  });

  // Ribbons out of the sea never share water.
  const shared = new Set<string>();
  for (let i = 0; i < count; i++) {
    for (let a = 0; a < ribbons.length; a++) {
      const one = ribbons[a];
      if (!one || (one.rise[i] ?? 0) <= 0.5) continue;
      for (let b = a + 1; b < ribbons.length; b++) {
        const other = ribbons[b];
        if (!other || (other.rise[i] ?? 0) <= 0.5) continue;
        const apart = Math.abs((one.centre[i] ?? 0) - (other.centre[i] ?? 0));
        const key = `${one.role} and ${other.role}`;
        if (apart < (one.half[i] ?? 0) + (other.half[i] ?? 0) && !shared.has(key)) {
          shared.add(key);
          problems.push(`the ${key} ribbons share water at ${when(surface, i)}`);
        }
      }
    }
  }

  problems.push(...liftProblems(course, surface, tuning));

  // A way up from every floor: the next surface up beside a rider on a shelf or the sea.
  const stuck = wayUpProblem(surface, course.durationSec, tuning);
  if (stuck) problems.push(stuck);

  // The ride opens with a ribbon under the rider: the first out of the sea lies over the middle.
  let first = -1;
  for (let i = 0; i < count && first < 0; i++) {
    if (ribbons.some((ribbon) => (ribbon.rise[i] ?? 0) > 0.5)) first = i;
  }
  if (first >= 0) {
    const under = ribbons.some(
      (ribbon) =>
        (ribbon.rise[first] ?? 0) > 0.5 &&
        Math.abs(ribbon.centre[first] ?? 0) < (ribbon.half[first] ?? 0),
    );
    if (!under)
      problems.push(`no ribbon is under the rider as the first rises, at ${when(surface, first)}`);
  }

  // Sight: over the distance covered in the sight time, the path turns and falls only so far.
  let turned = false;
  let fell = false;
  const points = Math.floor(surface.length / SPINE_STEP);
  for (let k = 0; k < points && !(turned && fell); k++) {
    const t = timeAtDistance(surface.dist, k * SPINE_STEP);
    const speed = speedAt(surface.dist, Math.min(t, course.durationSec - 1 / DIST_RATE));
    const reach = Math.max(1, Math.round((speed * CHECK.sightTime) / SPINE_STEP));
    let yaw = 0;
    let pitch = 0;
    for (let j = k; j < k + reach && j < points; j++) {
      yaw += course.spine[2 * j] ?? 0;
      pitch += course.spine[2 * j + 1] ?? 0;
    }
    if (!turned && Math.abs(yaw) > CHECK.sightTurn) {
      turned = true;
      problems.push(`the path turns out of sight at ${t.toFixed(1)} s`);
    }
    if (!fell && pitch < -CHECK.sightFall) {
      fell = true;
      problems.push(`the path falls out of sight at ${t.toFixed(1)} s`);
    }
  }
  return problems;
}

/**
 * Where a rider standing on the floor (a shelf, the stairs or the sea) first has no surface beside
 * them within one pop, as a sentence; null when there is always a way up (ADR 18). The heights are
 * those at rest: nothing breathes.
 */
function wayUpProblem(surface: Surface, duration: number, tuning: RideTuning): string | null {
  const most = CHECK.wayUp * tuning.popHeight;
  const across = CHECK.wayAcross;
  const n = Math.floor((2 * tuning.acrossLimit) / across) + 1;
  const ys = new Float64Array(n);
  const floor = new Uint8Array(n);
  const flat = new Uint8Array(n);
  const steep = (tuning.sideSlope + CHECK.wayStand) * across;
  for (let s = 0; s < surface.length; s += CHECK.wayAlong) {
    const t = timeAtDistance(surface.dist, s);
    // A song time whose rider is far from here, so that nothing here breathes.
    const away = t > duration / 2 ? 0 : duration;
    // Only settled places: while a ribbon rises or sinks the floor passes between two settled
    // floors, each checked, and a moment without a way up passes as it settles (ADR 18).
    let risen = false;
    let settled = true;
    for (let r = 0; r < surface.ribbons.length; r++) {
      const rise = riseAtSample(surface, r, s);
      if (rise > 0) risen = true;
      if (rise > 0 && rise < 1) settled = false;
    }
    if (!risen || !settled) continue;
    for (let k = 0; k < n; k++) {
      const x = -tuning.acrossLimit + k * across;
      ys[k] = heightAt(surface, s, x, away);
      floor[k] = Math.abs((ys[k] ?? 0) - floorAt(surface, s, x, away)) < 1e-6 ? 1 : 0;
    }
    for (let k = 0; k < n; k++) {
      const before = ys[k - 1] ?? ys[k] ?? 0;
      const after = ys[k + 1] ?? ys[k] ?? 0;
      const here = ys[k] ?? 0;
      flat[k] = Math.abs(here - before) < steep && Math.abs(after - here) < steep ? 1 : 0;
    }
    for (let k = 0; k < n; k++) {
      if (!floor[k] || !flat[k]) continue;
      const y = ys[k] ?? 0;
      const up = Math.min(climbFrom(ys, floor, flat, k, -1), climbFrom(ys, floor, flat, k, 1));
      if (up > most && up < Infinity) {
        const x = -tuning.acrossLimit + k * across;
        const what = y > 0 ? 'a shelf' : 'the sea';
        return `a rider on ${what} ${x.toFixed(1)} m across at ${t.toFixed(1)} s has no way up within one pop (${up.toFixed(2)} m)`;
      }
    }
  }
  return null;
}

/** What is wrong with a ride's ramps (ADR 21), in plain sentences. */
function liftProblems(course: RideCourse, surface: Surface, tuning: RideTuning): string[] {
  const problems: string[] = [];
  const { lift, count } = surface;
  // The world's lift keeps the limits every shape keeps. A drum kicker is in its ribbon's shape,
  // checked with it.
  for (let i = 1; i < count; i++) {
    const step = (lift[i] ?? 0) - (lift[i - 1] ?? 0);
    if (Math.abs(step) > tuning.slopeMax * SURFACE_STEP + 1e-4) {
      problems.push(`the world lifts steeper than ${tuning.slopeMax} at ${when(surface, i)}`);
      break;
    }
  }
  const bendMost = tuning.curveMax * SURFACE_STEP * SURFACE_STEP * 1.02;
  for (let i = 1; i < count - 1; i++) {
    const bend = (lift[i - 1] ?? 0) - 2 * (lift[i] ?? 0) + (lift[i + 1] ?? 0);
    if (Math.abs(bend) > bendMost) {
      problems.push(
        `the world's lift bends more sharply than ${tuning.curveMax} at ${when(surface, i)}`,
      );
      break;
    }
  }
  const [least, most] = CHECK.launchGravity;
  const [soonest, latest] = CHECK.launchLanding;
  const air = tuning.launchAir[course.intensity] ?? tuning.launchAir[1] ?? 3.5;
  for (const one of course.lifts ?? []) {
    const name = `the ${one.kind === 'drum' ? 'drum kicker' : one.kind} at ${one.t.toFixed(1)} s`;
    if (one.t < CHECK.sightTime) problems.push(`${name} comes before it can be seen coming`);
    if (one.kind === 'ledge') {
      const rise = course.ribbons[one.ribbon ?? -1]?.rise;
      if (!rise) problems.push(`${name} has no ribbon`);
      else {
        for (let k = Math.floor(one.s0 / RIBBON_STEP); k <= Math.ceil(one.s1 / RIBBON_STEP); k++) {
          if ((rise[k] ?? 0) < 0.99) {
            problems.push(`${name} stands on a ribbon that is not all there`);
            break;
          }
        }
      }
    }
    if (one.kind !== 'launch') continue;
    // The ride's gravity at the lip, as `rideGravity` works it out.
    const pop = course.jumpBeats * beatLengthAt(course.beats, one.t);
    const ride = (8 * tuning.weight) / (pop * pop);
    const g = one.gravity ?? ride;
    if (g < least * ride || g > most * ride) {
      problems.push(
        `${name} falls at ${g.toFixed(2)} m/s², outside ${least} to ${most} of the ride's ${ride.toFixed(2)}`,
      );
    }
    // A rider who does nothing, on the middle line at the lip: thrown at the slope there (the lip's
    // and any shape's on it), falling under the launch's gravity, until the world meets them.
    const dt = 1 / 60;
    const point = sampleSurface(surface, one.lip, 0, one.t, createPoint());
    const y0 = point.y;
    const vy = speedAt(surface.dist, one.t) * point.slopeS;
    let landed = -1;
    for (let k = 1; one.t + k * dt < course.durationSec; k++) {
      const tau = k * dt;
      const y = y0 + vy * tau - (g * tau * tau) / 2;
      const t = one.t + tau;
      // A graze in the first moment, as the slope measured round the lip eases, is not a landing.
      if (y < heightAt(surface, distanceAt(surface.dist, t), 0, t) - 0.02) {
        landed = tau;
        break;
      }
    }
    if (landed < soonest * air || landed > latest * air) {
      problems.push(
        landed < 0
          ? `a rider off ${name} does not land before the song ends`
          : `a rider off ${name} lands after ${landed.toFixed(1)} s, not within reach of ${air} s`,
      );
    }
  }
  return problems;
}

/** How far a ribbon has risen at `s` metres along, read without the breathing. */
function riseAtSample(surface: Surface, r: number, s: number): number {
  return surface.ribbons[r]?.rise[Math.round(s / SURFACE_STEP)] ?? 0;
}

/**
 * From a place `k` on the floor, outward on `side`: along the floor (level, or down the stairs)
 * to where it ends. 0 when it ends in a ramp, which a rider carves up; otherwise the height of
 * the side that rises there, from its foot to the first place a rider can stand on it. Infinity
 * when the floor runs on to the end of the row.
 */
function climbFrom(
  ys: Float64Array,
  floor: Uint8Array,
  flat: Uint8Array,
  k: number,
  side: number,
): number {
  const inRow = (j: number) => j >= 0 && j < ys.length;
  let j = k + side;
  while (inRow(j) && floor[j] && (flat[j] || (ys[j] ?? 0) <= (ys[j - side] ?? 0))) j += side;
  if (!inRow(j)) return Infinity;
  if (flat[j]) return 0;
  const foot = ys[j - side] ?? 0;
  while (inRow(j) && !flat[j]) j += side;
  if (!inRow(j)) return Infinity;
  return (ys[j] ?? 0) - foot;
}
