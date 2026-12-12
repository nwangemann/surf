/**
 * A ride seen from above over its whole length, for the creator's review (ADR 11): where each
 * instrument's ribbon lies across the path at each moment of the song, over the song's loudness
 * and its sections. Song time runs along the strip; nothing here draws.
 */
import { timeAtDistance } from './clock.ts';
import { base64ToBytes } from './course.ts';
import { ENV_RATE, type Role } from './layers.ts';
import { RIBBON_STEP, type RideCourse } from './types.ts';

/** A ribbon counts as there from this much of its rise. */
const RISEN = 0.05;

/** One unbroken stretch of a ribbon: its two edges, in metres across the path, at each time. */
export interface StripSpan {
  readonly times: readonly number[];
  readonly low: readonly number[];
  readonly high: readonly number[];
}

export interface StripRibbon {
  readonly role: Role;
  readonly spans: readonly StripSpan[];
}

export interface ReviewStrip {
  readonly durationSec: number;
  /** The furthest any ribbon's edge lies from the middle of the path, in metres; at least 1. */
  readonly reach: number;
  readonly ribbons: readonly StripRibbon[];
  /** The sections, with how full each is: 0 for the calmest tier the ride has, 1 for the fullest. */
  readonly sections: readonly { readonly t0: number; readonly t1: number; readonly full: number }[];
  /** The whole song's loudness, 0–1, `ENV_RATE` values a second. */
  readonly loudness: readonly number[];
}

export function reviewStrip(course: RideCourse): ReviewStrip {
  let reach = 1;
  const ribbons = course.ribbons.map((track): StripRibbon => {
    const spans: StripSpan[] = [];
    let open: { times: number[]; low: number[]; high: number[] } | null = null;
    for (let i = 0; i < track.rise.length; i++) {
      const rise = track.rise[i] ?? 0;
      if (rise < RISEN) {
        open = null;
        continue;
      }
      if (!open) {
        open = { times: [], low: [], high: [] };
        spans.push(open);
      }
      // A ribbon coming out of the sea is drawn narrower, as it looks on the ride.
      const half = (track.half[i] ?? 0) * rise;
      const centre = track.centre[i] ?? 0;
      open.times.push(Math.min(course.durationSec, timeAtDistance(course.dist, i * RIBBON_STEP)));
      open.low.push(centre - half);
      open.high.push(centre + half);
      reach = Math.max(reach, Math.abs(centre - half), Math.abs(centre + half));
    }
    return { role: track.role, spans: spans.filter((span) => span.times.length > 1) };
  });
  const tiers = course.sections.map((section) => section.tier);
  const calmest = Math.min(...tiers, 3);
  const fullest = Math.max(...tiers, calmest + 1);
  return {
    durationSec: course.durationSec,
    reach,
    ribbons,
    sections: course.sections.map(({ t0, t1, tier }) => ({
      t0,
      t1,
      full: (tier - calmest) / (fullest - calmest),
    })),
    loudness: Array.from(base64ToBytes(course.energy), (byte) => byte / 255),
  };
}

/** How many of the strip's loudness values make a second. */
export const STRIP_RATE = ENV_RATE;
