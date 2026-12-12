import { describe, expect, it } from 'vitest';
import { createMood, moodAt, TIER_MOOD } from './mood';
import type { CourseSection } from './types';

const sections: CourseSection[] = [
  { t0: 0, t1: 10, label: 'intro', tier: 0 },
  { t0: 10, t1: 20, label: 'chorus', tier: 3 },
  { t0: 20, t1: 30, label: 'verse', tier: 1 },
];

const at = (t: number) => moodAt(sections, t, 2, createMood()).light;

describe('the mood of a moment', () => {
  it('is its section’s, once the fade is over', () => {
    expect(moodAt(sections, 5, 2, createMood())).toEqual(TIER_MOOD[0]);
    expect(moodAt(sections, 12, 2, createMood())).toEqual(TIER_MOOD[3]);
    expect(moodAt(sections, 29, 2, createMood())).toEqual(TIER_MOOD[1]);
    // Outside the song it is the nearest section's.
    expect(moodAt(sections, -1, 2, createMood())).toEqual(TIER_MOOD[0]);
    expect(moodAt(sections, 99, 2, createMood())).toEqual(TIER_MOOD[1]);
  });

  it('fades from the section before over the fade, without a jump', () => {
    expect(at(10)).toBeCloseTo(TIER_MOOD[0].light, 6);
    expect(at(11)).toBeCloseTo((TIER_MOOD[0].light + TIER_MOOD[3].light) / 2, 6);
    expect(at(9.999)).toBeCloseTo(at(10), 3);
    let last = at(10);
    for (let t = 10; t <= 12; t += 0.05) {
      expect(at(t)).toBeGreaterThanOrEqual(last - 1e-9);
      expect(at(t) - last).toBeLessThan(0.06);
      last = at(t);
    }
    // Downward too.
    expect(at(21)).toBeCloseTo((TIER_MOOD[3].light + TIER_MOOD[1].light) / 2, 6);
  });

  it('gets lighter and stronger with the tier, writes into what it is given', () => {
    for (const tier of [1, 2, 3] as const) {
      expect(TIER_MOOD[tier].light).toBeGreaterThan(TIER_MOOD[(tier - 1) as 0 | 1 | 2].light);
      expect(TIER_MOOD[tier].saturation).toBeGreaterThan(
        TIER_MOOD[(tier - 1) as 0 | 1 | 2].saturation,
      );
    }
    const out = createMood();
    expect(moodAt(sections, 15, 0, out)).toBe(out);
    expect(moodAt([], 3, 2, out)).toEqual(TIER_MOOD[0]);
  });

  it('reads a theme’s own table when given one', () => {
    const table = {
      0: { light: 0.1, saturation: 0.2 },
      1: { light: 0.3, saturation: 0.4 },
      2: { light: 0.5, saturation: 0.6 },
      3: { light: 0.7, saturation: 0.8 },
    } as const;
    expect(moodAt(sections, 15, 2, createMood(), table)).toEqual(table[3]);
    expect(moodAt(sections, 11, 2, createMood(), table).light).toBeCloseTo(0.4, 6);
    expect(moodAt(sections, 15, 2, createMood(), TIER_MOOD)).toEqual(
      moodAt(sections, 15, 2, createMood()),
    );
  });
});
