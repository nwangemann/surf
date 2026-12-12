/**
 * What the rider feels in the hand (ADR 13): a tap of the phone's haptic engine when they pop and
 * when they come down, by how hard. This file decides which tap a happening of the ride earns;
 * what makes the tap is behind the `Haptics` interface. On the web nothing does (`noHaptics`): the
 * native shell supplies its own. Like the glow and the tone it answers the rider, never the music.
 */
import { RIDE_FX } from './ride.ts';

/** How strong a tap is. They match the three impact styles phones offer. */
export const HAPTIC = { none: 0, light: 1, medium: 2, heavy: 3 } as const;
export type HapticLevel = (typeof HAPTIC)[keyof typeof HAPTIC];

export const HAPTICS = {
  /** A landing softer than this, in m/s, is not felt: a hop off a ripple. */
  quiet: 1.5,
  /** From this meeting speed a landing is a medium tap, and from `heavy` a heavy one. */
  medium: 4,
  heavy: 7.5,
} as const;

/** Something that can tap the hand. `impact` is called from the frame loop: it must not block. */
export interface Haptics {
  impact(level: Exclude<HapticLevel, 0>): void;
}

/** The web's: nothing. */
export const noHaptics: Haptics = { impact() {} };

/**
 * The tap for a happening of the ride (a `RIDE_FX` and its strength: for a landing, the speed of
 * meeting the surface in m/s). A pop is a light tap, in the air too, and so are the catch of an edge
 * slide and a swell taking the rider up to carry them back (ADR 18); the bowl's lip throwing the
 * rider up (ADR 19) is a light tap, or a medium one from `HAPTICS.medium` m/s; a landing, on a
 * ribbon or the sea, is light, medium or heavy by how hard; a crooked landing adds nothing, since
 * nothing is judged.
 */
export function hapticFor(kind: number, strength: number): HapticLevel {
  if (kind === RIDE_FX.pop || kind === RIDE_FX.airPop || kind === RIDE_FX.slide)
    return HAPTIC.light;
  if (kind === RIDE_FX.lip) return strength >= HAPTICS.medium ? HAPTIC.medium : HAPTIC.light;
  if (kind !== RIDE_FX.land || strength < HAPTICS.quiet) return HAPTIC.none;
  if (strength >= HAPTICS.heavy) return HAPTIC.heavy;
  return strength >= HAPTICS.medium ? HAPTIC.medium : HAPTIC.light;
}
