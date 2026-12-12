/**
 * Interaction points (ADR 26): everything in a ride the rider can use, which is every lift (a
 * launch, a kicker, a drum kicker, a jump) and every ledge. Counted a minute so rides of any
 * length compare.
 */
import type { Lift } from './types.ts';

/** Points in the ride: one for each lift, ledges included. */
export function interactionCount(lifts: readonly Lift[] | undefined): number {
  return lifts?.length ?? 0;
}

/** Points a minute over `durationSec` of song. */
export function interactionsPerMinute(
  lifts: readonly Lift[] | undefined,
  durationSec: number,
): number {
  return durationSec > 0 ? (interactionCount(lifts) * 60) / durationSec : 0;
}

/**
 * The longest stretch of song, in seconds, with no point in it: from the start to the first, between
 * neighbours, and from the last to the end.
 */
export function longestBareSeconds(
  lifts: readonly Lift[] | undefined,
  durationSec: number,
): number {
  const times = (lifts ?? []).map((lift) => lift.t).toSorted((a, b) => a - b);
  let last = 0;
  let longest = 0;
  for (const t of [...times, durationSec]) {
    longest = Math.max(longest, t - last);
    last = t;
  }
  return longest;
}
