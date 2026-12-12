import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { packNumbers, packRide, unpackNumbers, unpackRide } from './packRide';
import type { RideCourse } from './types';

const course = ride as unknown as RideCourse;
/** As a file would hold it and give it back. */
const throughFile = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('a ride’s file form', () => {
  it('gives back every number exactly', () => {
    const back = unpackRide(throughFile(packRide(course)));
    expect(back).toEqual(throughFile(course));
  });

  it('is much smaller than the plain ride', () => {
    const plain = JSON.stringify(course).length;
    expect(JSON.stringify(packRide(course)).length).toBeLessThan(plain * 0.8);
  });

  it('reads a plain ride as it is', () => {
    expect(unpackRide(throughFile(course))).toEqual(throughFile(course));
  });

  it('packs at the fewest places, a lane at a time', () => {
    expect(packNumbers([0.5, 0.75, 1])).toEqual({ places: 2, steps: [50, 25, 25] });
    expect(packNumbers([1, 0.1, 2, 0.2], 2)).toEqual({
      places: 1,
      stride: 2,
      steps: [10, 1, 10, 1],
    });
    expect(unpackNumbers({ places: 1, stride: 2, steps: [10, 1, 10, 1] })).toEqual([
      1, 0.1, 2, 0.2,
    ]);
  });

  it('leaves alone a list it could not give back exactly', () => {
    const fine = [Math.PI, 1e-9];
    expect(packNumbers(fine)).toBe(fine);
  });

  it('passes what is not a ride through for the checks to judge', () => {
    expect(unpackRide(null)).toBeNull();
    expect(unpackRide('ride')).toBe('ride');
  });
});
