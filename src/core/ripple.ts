/**
 * Travelling ripples (ADR 15): a hard drum hit starts a ring that spreads over the sea from the
 * foot of the drums' ribbon. It appears faintly, moves smoothly and fades; it never flashes or
 * grows in place. A ripple is a function of the hit's time and its age alone, so a frozen frame
 * is exact.
 */

export const RIPPLE = {
  /** Seconds a ripple lives. */
  life: 1.8,
  /** Seconds it takes to appear. No shorter than a music-driven value may take (ADR 15). */
  fadeIn: 0.45,
  /** Metres a second its ring spreads, and how far beyond the ribbon's edge it starts. */
  speed: 6,
  start: 0.8,
  /**
   * A ripple is born this far ahead of where the rider is as its hit sounds, so that it lives in
   * front of them: they reach its middle as it fades out.
   */
  ahead: 30,
  /** The strongest a ripple shows, 0–1, for the hardest hit. */
  level: 0.5,
  /** How many are drawn at once at most: the newest. */
  max: 12,
  /**
   * Where a ring passes over a ribbon it shows as a soft band of that ribbon's lighter tint, this
   * many metres to each side of the ring's line and this strong against the ring on the sea.
   */
  band: 2.4,
  onRibbon: 1,
} as const;

export interface Ripple {
  /** How far the ring has spread from where it started, in metres. */
  spread: number;
  /** How strongly it shows, 0–`RIPPLE.level`. */
  alpha: number;
}

export const createRipple = (): Ripple => ({ spread: 0, alpha: 0 });

/** Numbers kept for each ring being drawn: its middle along and across, its radius, its alpha. */
export const RING_SIZE = 4;

/**
 * How much the rings in `rings` (`count` of them, `RING_SIZE` numbers each) light a point of a
 * ribbon `s` metres along and `x` across, 0–1. Allocates nothing.
 */
export function ringLightAt(rings: Float32Array, count: number, s: number, x: number): number {
  let light = 0;
  for (let n = 0; n < count; n++) {
    const k = n * RING_SIZE;
    const along = s - (rings[k] ?? 0);
    const radius = rings[k + 2] ?? 0;
    if (along > radius + RIPPLE.band || along < -radius - RIPPLE.band) continue;
    const across = x - (rings[k + 1] ?? 0);
    const off = (Math.sqrt(along * along + across * across) - radius) / RIPPLE.band;
    if (off <= -1 || off >= 1) continue;
    light += RIPPLE.onRibbon * (rings[k + 3] ?? 0) * (1 - off * off) * (1 - off * off);
  }
  return light > 1 ? 1 : light;
}

const smooth = (x: number) => {
  const k = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return k * k * (3 - 2 * k);
};

/**
 * Writes the ripple of a hit of `strength` (0–1), `age` seconds after it, into `out`. Returns
 * whether there is anything to draw. Allocates nothing.
 */
export function rippleAt(age: number, strength: number, out: Ripple): boolean {
  if (age <= 0 || age >= RIPPLE.life) {
    out.spread = 0;
    out.alpha = 0;
    return false;
  }
  out.spread = RIPPLE.start + RIPPLE.speed * age;
  out.alpha =
    RIPPLE.level *
    strength *
    smooth(age / RIPPLE.fadeIn) *
    (1 - smooth((age - RIPPLE.fadeIn) / (RIPPLE.life - RIPPLE.fadeIn)));
  return out.alpha > 0;
}
