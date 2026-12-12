import { describe, expect, it } from 'vitest';
import { HAPTIC, HAPTICS, hapticFor, noHaptics } from './haptics';
import { RIDE_FX } from './ride';

describe('what the hand feels', () => {
  it('is a light tap for a pop and for the catch of an edge slide', () => {
    expect(hapticFor(RIDE_FX.pop, 0)).toBe(HAPTIC.light);
    expect(hapticFor(RIDE_FX.airPop, 2)).toBe(HAPTIC.light);
    expect(hapticFor(RIDE_FX.slide, 1)).toBe(HAPTIC.light);
    expect(hapticFor(RIDE_FX.trick, 4)).toBe(HAPTIC.none);
  });

  it('grows with how hard a landing is, and a hop is not felt', () => {
    expect(hapticFor(RIDE_FX.land, HAPTICS.quiet - 0.1)).toBe(HAPTIC.none);
    expect(hapticFor(RIDE_FX.land, 2)).toBe(HAPTIC.light);
    // A pop on the flat comes down at about 5.3 m/s.
    expect(hapticFor(RIDE_FX.land, 5.3)).toBe(HAPTIC.medium);
    expect(hapticFor(RIDE_FX.land, 9)).toBe(HAPTIC.heavy);
    let last: number = HAPTIC.none;
    for (let impact = 0; impact < 12; impact += 0.25) {
      const level = hapticFor(RIDE_FX.land, impact);
      expect(level).toBeGreaterThanOrEqual(last);
      last = level;
    }
  });

  it('gives the lip a light tap, or a medium one when it throws the rider fast', () => {
    expect(hapticFor(RIDE_FX.lip, 2)).toBe(HAPTIC.light);
    expect(hapticFor(RIDE_FX.lip, HAPTICS.medium)).toBe(HAPTIC.medium);
    expect(hapticFor(RIDE_FX.lip, 12)).toBe(HAPTIC.medium);
  });

  it('adds nothing for a crooked landing or an unknown happening', () => {
    expect(hapticFor(RIDE_FX.crooked, 0.2)).toBe(HAPTIC.none);
    expect(hapticFor(99, 9)).toBe(HAPTIC.none);
  });

  it('does nothing on the web', () => {
    expect(noHaptics.impact(HAPTIC.heavy)).toBeUndefined();
  });
});
