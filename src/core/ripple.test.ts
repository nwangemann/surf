import { describe, expect, it } from 'vitest';
import { createRipple, ringLightAt, RIPPLE, rippleAt } from './ripple';

describe('a ripple', () => {
  const out = createRipple();

  it('is nothing before its hit and after its life', () => {
    expect(rippleAt(-0.1, 1, out)).toBe(false);
    expect(rippleAt(0, 1, out)).toBe(false);
    expect(rippleAt(RIPPLE.life, 1, out)).toBe(false);
    expect(out.alpha).toBe(0);
  });

  it('appears faintly, never shows more than its level, and fades out', () => {
    expect(rippleAt(0.02, 1, out)).toBe(true);
    expect(out.alpha).toBeLessThan(0.01);
    let most = 0;
    for (let age = 0; age < RIPPLE.life; age += 1 / 120) {
      rippleAt(age, 1, out);
      most = Math.max(most, out.alpha);
    }
    expect(most).toBeLessThanOrEqual(RIPPLE.level);
    expect(most).toBeGreaterThan(RIPPLE.level * 0.9);
    rippleAt(RIPPLE.life - 0.02, 1, out);
    expect(out.alpha).toBeLessThan(0.01);
  });

  it('spreads steadily, and a softer hit shows less', () => {
    rippleAt(0.5, 1, out);
    const { spread, alpha } = out;
    rippleAt(1, 0.6, out);
    expect(out.spread - spread).toBeCloseTo(RIPPLE.speed * 0.5, 6);
    rippleAt(0.5, 0.6, out);
    expect(out.alpha).toBeCloseTo(alpha * 0.6, 6);
  });
});

describe('a ring passing over a ribbon', () => {
  // One ring 10 m in radius round (100, 2), at alpha 0.5; a second slot that is not in use.
  const rings = Float32Array.from([100, 2, 10, 0.5, 100, 2, 10, 0.5]);

  it('lights the ribbon along its line and nowhere else', () => {
    const on = ringLightAt(rings, 1, 110, 2);
    expect(on).toBeCloseTo(RIPPLE.onRibbon * 0.5, 6);
    expect(ringLightAt(rings, 1, 100, 12)).toBeCloseTo(on, 6);
    expect(ringLightAt(rings, 1, 100, 2)).toBe(0);
    expect(ringLightAt(rings, 1, 110 + RIPPLE.band, 2)).toBe(0);
    expect(ringLightAt(rings, 1, 111, 2)).toBeLessThan(on);
    expect(ringLightAt(rings, 1, 111, 2)).toBeGreaterThan(0);
    expect(ringLightAt(rings, 0, 110, 2)).toBe(0);
    expect(ringLightAt(rings, 2, 110, 2)).toBeCloseTo(2 * on, 6);
  });
});
