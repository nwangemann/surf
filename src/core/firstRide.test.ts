import { describe, expect, it } from 'vitest';
import { createLessons, FIRST_RIDE, learn, lessonFor, taught } from './firstRide';
import { RIDE_INTENT } from './ride';

describe('the first ride', () => {
  it('shows the carve first, and only on the surface', () => {
    const lessons = createLessons();
    expect(lessonFor(lessons, false)).toBe('carve');
    expect(lessonFor(lessons, true)).toBeNull();
    learn(lessons, RIDE_INTENT.carve, 0.1, false);
    expect(lessonFor(lessons, false)).toBe('carve');
    learn(lessons, RIDE_INTENT.carve, -0.4, false);
    expect(lessonFor(lessons, false)).toBe('pop');
  });

  it('shows the pop next, then the spin in the air and the pop between', () => {
    const lessons = createLessons();
    learn(lessons, RIDE_INTENT.carve, 1, false);
    expect(lessonFor(lessons, true)).toBeNull();
    learn(lessons, RIDE_INTENT.popDown, 0, false);
    expect(lessonFor(lessons, true)).toBe('spin');
    expect(lessonFor(lessons, false)).toBe('pop');
    expect(taught(lessons)).toBe(false);
  });

  it('counts a spin by the drag made in one stay in the air', () => {
    const lessons = createLessons();
    learn(lessons, RIDE_INTENT.carve, 1, false);
    learn(lessons, RIDE_INTENT.popDown, 0, false);
    // The thumb's travel is sent all the time: on the surface it teaches nothing.
    learn(lessons, RIDE_INTENT.spin, 0.5, false);
    learn(lessons, RIDE_INTENT.spin, 0.9, false);
    expect(lessons.spun).toBe(false);
    learn(lessons, RIDE_INTENT.spin, 0.9, true);
    learn(lessons, RIDE_INTENT.spin, 0.98, true);
    expect(lessons.spun).toBe(false);
    // Landing forgets where the drag stood.
    learn(lessons, RIDE_INTENT.release, 0, false);
    learn(lessons, RIDE_INTENT.spin, 1.0, true);
    learn(lessons, RIDE_INTENT.spin, 1.0 - FIRST_RIDE.spin, true);
    expect(lessons.spun).toBe(true);
    expect(taught(lessons)).toBe(true);
    expect(lessonFor(lessons, true)).toBeNull();
    expect(lessonFor(lessons, false)).toBeNull();
  });

  it('leaves the spin to be found after enough pops without one', () => {
    const lessons = createLessons();
    learn(lessons, RIDE_INTENT.carve, 1, false);
    for (let i = 1; i < FIRST_RIDE.popsBeforeGivingUp; i++) {
      learn(lessons, RIDE_INTENT.popDown, 0, false);
    }
    expect(taught(lessons)).toBe(false);
    learn(lessons, RIDE_INTENT.popDown, 0, false);
    expect(taught(lessons)).toBe(true);
  });

  it('is not taught by pops alone', () => {
    const lessons = createLessons();
    for (let i = 0; i < 10; i++) learn(lessons, RIDE_INTENT.popDown, 0, false);
    expect(taught(lessons)).toBe(false);
    expect(lessonFor(lessons, false)).toBe('carve');
  });
});
