/**
 * The mood of a moment (ADR 9): how light and how saturated the scene is, from the tier of the
 * section the song is in. Sections change the light and the saturation; the role colours stay put
 * for the whole song. A new section's mood fades in over one bar, so nothing snaps.
 */
import type { CourseSection, Tier } from './types.ts';

export interface Mood {
  /** 0–1: how much light there is. Calm is dusk, a peak is full day. */
  light: number;
  /** 0–1: how strong the colours of the sky and the water are. */
  saturation: number;
}

/** The mood of each tier, calm to peak. */
export const TIER_MOOD: Readonly<Record<Tier, Readonly<Mood>>> = {
  0: { light: 0.35, saturation: 0.55 },
  1: { light: 0.6, saturation: 0.75 },
  2: { light: 0.8, saturation: 0.9 },
  3: { light: 1, saturation: 1 },
};

export const createMood = (): Mood => ({ ...TIER_MOOD[0] });

/**
 * Writes the mood at song time `t` into `out`: that of the section `t` is in, cross-faded from
 * the section before over the first `fade` seconds. Before the first section and after the last
 * it is that section's own. `table` is each tier's mood: a theme can give its own (ADR 23).
 * Allocates nothing.
 */
export function moodAt(
  sections: readonly CourseSection[],
  t: number,
  fade: number,
  out: Mood,
  table: Readonly<Record<Tier, Readonly<Mood>>> = TIER_MOOD,
): Mood {
  let index = 0;
  for (let i = 0; i < sections.length; i++) {
    if ((sections[i]?.t0 ?? 0) <= t) index = i;
  }
  const now = table[sections[index]?.tier ?? 0];
  const before = table[sections[index - 1]?.tier ?? sections[index]?.tier ?? 0];
  const x = fade > 0 ? Math.min(1, Math.max(0, (t - (sections[index]?.t0 ?? 0)) / fade)) : 1;
  const k = x * x * (3 - 2 * x);
  out.light = before.light + (now.light - before.light) * k;
  out.saturation = before.saturation + (now.saturation - before.saturation) * k;
  return out;
}
