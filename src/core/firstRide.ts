/**
 * The first ride teaches by showing, with no words: a moving mark shows the thumb what to do
 * until the player has done it. This is what has been done so far and which mark to show next.
 * It only watches the player's intents; the ride knows nothing of it.
 */
import { RIDE_INTENT, type RideIntentKind } from './ride.ts';

export type Lesson = 'carve' | 'pop' | 'spin';

export const FIRST_RIDE = {
  /** A carve this hard (0–1 of a full one) counts as having carved. */
  carve: 0.25,
  /** This much of a turn, dragged in one stay in the air, counts as having spun. */
  spin: 0.15,
  /** After this many pops with no spin the spin is left for the player to find. */
  popsBeforeGivingUp: 6,
} as const;

export interface Lessons {
  carved: boolean;
  pops: number;
  spun: boolean;
  /** The spin intent's value when it was first seen in this stay in the air; NaN on the surface. */
  spinFrom: number;
}

export function createLessons(): Lessons {
  return { carved: false, pops: 0, spun: false, spinFrom: NaN };
}

/** Notes an intent the player gave, with whether the rider was in the air then. */
export function learn(lessons: Lessons, kind: RideIntentKind, x: number, airborne: boolean): void {
  if (!airborne) lessons.spinFrom = NaN;
  if (kind === RIDE_INTENT.carve) {
    if (Math.abs(x) >= FIRST_RIDE.carve) lessons.carved = true;
  } else if (kind === RIDE_INTENT.popDown) {
    lessons.pops++;
  } else if (kind === RIDE_INTENT.spin && airborne) {
    if (Number.isNaN(lessons.spinFrom)) lessons.spinFrom = x;
    else if (Math.abs(x - lessons.spinFrom) >= FIRST_RIDE.spin) lessons.spun = true;
  }
}

/** Whether there is nothing left to show. */
export function taught(lessons: Lessons): boolean {
  return (
    lessons.carved &&
    lessons.pops > 0 &&
    (lessons.spun || lessons.pops >= FIRST_RIDE.popsBeforeGivingUp)
  );
}

/**
 * The mark to show now: the carve first, then the pop, both on the surface; then the spin while
 * the rider is in the air, and the pop again in between, since a pop is the way up.
 */
export function lessonFor(lessons: Lessons, airborne: boolean): Lesson | null {
  if (taught(lessons)) return null;
  if (!lessons.carved) return airborne ? null : 'carve';
  if (lessons.pops === 0) return airborne ? null : 'pop';
  return airborne ? 'spin' : 'pop';
}
