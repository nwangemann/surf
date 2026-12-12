/**
 * How far the painting of the wave has got while a song is listened to (ADR 11). The work
 * reports only as each of its steps ends, seconds apart; the painting must move all the while
 * and never jump (ADR 15). So between reports it goes on at the pace the work has kept so far,
 * slowing as it nears the place the next report will come at and never reaching it, and a
 * report that finds the painting behind is caught up with over a moment, not at once.
 */
export const PAINTING = {
  /** Milliseconds a whole job is taken to last until its pace has been seen. */
  guessMs: 20_000,
  /** Milliseconds over which the painting catches up with a report it was behind. */
  catchUpMs: 500,
} as const;

export interface Pace {
  /** The share done at the last report, the share the next will come at, and when it came. */
  last: number;
  next: number;
  at: number;
  /** The first report that had anything done, which the pace is measured from. */
  fromShare: number;
  fromAt: number;
  /** Share a millisecond. */
  rate: number;
  /** How far behind the report the painting was when it came. */
  behind: number;
}

export function startPace(now: number): Pace {
  return {
    last: 0,
    next: 0,
    at: now,
    fromShare: -1,
    fromAt: now,
    rate: 1 / PAINTING.guessMs,
    behind: 0,
  };
}

/** The share painted at `now`, 0–1: it never falls, and never passes the next report's share. */
export function paintedShare(pace: Pace, now: number): number {
  const since = Math.max(0, now - pace.at);
  const room = pace.next - pace.last;
  const crept = room > 0 ? room * (1 - Math.exp((-pace.rate * since) / room)) : 0;
  return Math.max(0, pace.last + crept - pace.behind * Math.exp(-since / PAINTING.catchUpMs));
}

/** The work says `share` is done, and that its next word will come at `next`. */
export function reportPace(pace: Pace, share: number, next: number, now: number): void {
  const done = Math.max(pace.last, Math.min(1, share));
  const shown = paintedShare(pace, now);
  if (pace.fromShare < 0) {
    if (done > 0) {
      pace.fromShare = done;
      pace.fromAt = now;
    }
  } else if (now > pace.fromAt && done > pace.fromShare) {
    pace.rate = (done - pace.fromShare) / (now - pace.fromAt);
  }
  pace.last = done;
  pace.next = Math.max(done, Math.min(1, next));
  pace.at = now;
  pace.behind = Math.max(0, done - shown);
}

/** How much of stroke `index` of `count` is painted at `share`: the strokes come one at a time. */
export function strokeShare(share: number, index: number, count: number): number {
  return Math.min(1, Math.max(0, share * count - index));
}
