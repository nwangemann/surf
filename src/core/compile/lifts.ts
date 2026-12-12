/**
 * Where the ramps go (ADR 21): a launch at each of the song's biggest drops, a kicker where a
 * section's tier rises, and a kicker on the drums at the strongest hit of a phrase. Pure, from the
 * course's own sections, drops, phrases, distance and drum notes; no random numbers.
 */
import { distanceAt, speedAt } from '../clock.ts';
import type { RideTuning } from '../rideTuning.ts';
import { base64ToBytes } from '../course.ts';
import { ENV_RATE } from '../layers.ts';
import {
  RIBBON_STEP,
  type CourseSection,
  type Intensity,
  type Lift,
  type RibbonTrack,
  type RideLayer,
} from '../types.ts';
import type { Phrase } from './shape.ts';

export interface LiftInput {
  readonly sections: readonly CourseSection[];
  /** The drops, with how far the intensity leaps at each (`dropLeapsOf`). */
  readonly drops: readonly { readonly t: number; readonly leap: number }[];
  readonly phrases: readonly Phrase[];
  readonly dist: readonly number[];
  readonly layers: readonly RideLayer[];
  /** The ribbons, one for each layer, for placing ledges. */
  readonly ribbons?: readonly RibbonTrack[];
  /** The song's bar lines, in seconds. */
  readonly bars: readonly number[];
  readonly barSec: number;
  readonly durationSec: number;
  readonly intensity: Intensity;
}

const round = (v: number, places: number) => Number(v.toFixed(places));

/**
 * The gravity under which an air thrown up at `vy` m/s lands `drop` metres below where it left,
 * `air` seconds later: from `−drop = vy·air − g·air²/2`.
 */
export function launchGravity(vy: number, air: number, drop: number): number {
  return (2 * (vy * air + drop)) / (air * air);
}

/**
 * The ribbon loudest from song time `t0` to `t1` among those standing fully risen from `s0` to `s1`
 * metres along, leaving out `skip`: the ribbon a ledge goes on (ADR 26, 32). −1 if none stands.
 * `envs` are the layers' envelopes, decoded, one for each ribbon.
 */
export function loudestStanding(
  ribbons: readonly RibbonTrack[],
  envs: readonly Uint8Array[],
  s0: number,
  s1: number,
  t0: number,
  t1: number,
  skip = -1,
): number {
  let best = -1;
  let bestLoud = 0;
  for (let r = 0; r < ribbons.length; r++) {
    if (r === skip) continue;
    const rise = ribbons[r]?.rise ?? [];
    let whole = true;
    for (let k = Math.floor(s0 / RIBBON_STEP); k <= Math.ceil(s1 / RIBBON_STEP); k++) {
      if ((rise[k] ?? 0) < 0.99) whole = false;
    }
    if (!whole) continue;
    const env = envs[r] ?? new Uint8Array(0);
    let sum = 0;
    let n = 0;
    for (
      let k = Math.floor(t0 * ENV_RATE);
      k < Math.min(env.length, Math.ceil(t1 * ENV_RATE));
      k++
    ) {
      sum += env[k] ?? 0;
      n++;
    }
    const loud = n > 0 ? sum / n : 0;
    if (loud > bestLoud) {
      best = r;
      bestLoud = loud;
    }
  }
  return best;
}

/** The song's ramps, in order of their lips. */
export function liftsOf(input: LiftInput, tuning: RideTuning): Lift[] {
  const { sections, drops, phrases, dist, layers, bars, barSec, durationSec, intensity } = input;
  const at = (t: number) => round(distanceAt(dist, Math.min(durationSec, Math.max(0, t))), 2);
  const clear = tuning.liftClear * barSec;
  const air = tuning.launchAir[intensity] ?? tuning.launchAir[1] ?? 3.5;

  // Launches: the biggest leaps first, kept apart, then in song order.
  const launchTimes: number[] = [];
  for (const drop of drops
    .filter(({ t }) => t >= tuning.launchNotBefore && t - barSec >= 0)
    .toSorted((a, b) => b.leap - a.leap || a.t - b.t)) {
    if (launchTimes.length >= tuning.launchMax) break;
    if (launchTimes.every((t) => Math.abs(t - drop.t) >= tuning.launchApart)) {
      launchTimes.push(drop.t);
    }
  }
  launchTimes.sort((a, b) => a - b);
  const launches: Lift[] = launchTimes.map((t) => {
    const vy = speedAt(dist, t) * tuning.slopeMax;
    return {
      kind: 'launch',
      t,
      s0: at(t - barSec),
      lip: at(t),
      s1: at(t + air / 2),
      height: tuning.launchHeight,
      gravity: round(launchGravity(vy, air, tuning.launchHeight), 3),
    };
  });
  // Song time in which no kicker may stand: the song's first bars, and round each launch's lip
  // through its landing.
  const blocked: [number, number][] = [
    [-Infinity, clear],
    ...launchTimes.map((t): [number, number] => [t - clear, t + Math.max(clear, air + 1)]),
  ];
  const isClear = (t: number) => blocked.every(([a, b]) => t < a || t > b);

  // Kickers where a section's tier rises.
  const kickers: Lift[] = [];
  for (let i = 1; i < sections.length; i++) {
    const section = sections[i];
    const before = sections[i - 1];
    if (!section || !before || section.tier <= before.tier) continue;
    const t = section.t0;
    if (t - barSec / 2 < 0 || !isClear(t)) continue;
    kickers.push({
      kind: 'kicker',
      t,
      s0: at(t - barSec / 2),
      lip: at(t),
      s1: at(t + barSec / 2),
      height: tuning.kickerHeight,
    });
  }
  for (const { t } of kickers) blocked.push([t - clear, t + clear]);

  // Kickers on the drums: a phrase's strongest hit, if strong enough against the song's strongest.
  const drumLifts: Lift[] = [];
  const onsets = layers.find((layer) => layer.role === 'drums')?.onsets ?? [];
  let strongest = 0;
  for (let i = 1; i < onsets.length; i += 2) strongest = Math.max(strongest, onsets[i] ?? 0);
  if (strongest > 0) {
    for (let p = 0; p < phrases.length; p++) {
      const from = phrases[p]?.t0 ?? 0;
      const to = phrases[p + 1]?.t0 ?? durationSec;
      let best = -1;
      let bestStrength = 0;
      for (let i = 0; i < onsets.length; i += 2) {
        const t = onsets[i] ?? 0;
        const strength = onsets[i + 1] ?? 0;
        if (t >= from && t < to && strength > bestStrength) {
          best = t;
          bestStrength = strength;
        }
      }
      if (best < 0 || bestStrength < tuning.drumShare * strongest || !isClear(best)) continue;
      const lip = at(best);
      if (lip - tuning.drumRun < 0) continue;
      drumLifts.push({
        kind: 'drum',
        t: best,
        s0: round(lip - tuning.drumRun, 2),
        lip,
        s1: round(lip + tuning.drumFall, 2),
        height: tuning.drumKicker,
      });
    }
  }

  const song = [...launches, ...kickers, ...drumLifts];

  // Jumps (ADR 26): on a bar line, once the last lift is more than fillGap behind, clear of every
  // song lift and of the song's start and end.
  const gap = tuning.fillGap[intensity] ?? tuning.fillGap[1] ?? 12;
  const fixed = song.map((lift) => lift.t);
  const jumps: Lift[] = [];
  const ledges: Lift[] = [];
  const envs = (input.ribbons ?? []).map((_, i) => {
    const env = layers[i]?.env;
    return env ? base64ToBytes(env) : new Uint8Array(0);
  });
  const beatSec = barSec / 4;
  // A ledge `ledgeAfter` bars after a jump: the loudest ribbon that stands for all of it.
  const ledgeAfter = (jumpT: number): Lift | undefined => {
    const t = bars.find((b) => b >= jumpT + tuning.ledgeAfter * barSec - 0.01);
    if (t === undefined || !isClear(t)) return undefined;
    const s0 = at(t);
    const lip = round(s0 + tuning.ledgeRun, 2);
    const s1 = round(Math.max(at(t + tuning.ledgeBeats * beatSec), lip) + tuning.ledgeRun, 2);
    const tEnd = t + (tuning.ledgeBeats + 2) * beatSec;
    if (tEnd > durationSec - barSec) return undefined;
    if (!isClear(tEnd) || fixed.some((f) => f > t - barSec && f < tEnd + barSec)) return undefined;
    const best = loudestStanding(input.ribbons ?? [], envs, s0, s1, t, tEnd);
    if (best < 0) return undefined;
    return { kind: 'ledge', t, s0, lip, s1, height: tuning.ledgeHeight, ribbon: best };
  };
  let last = 0;
  for (const t of bars) {
    if (t - barSec < 0 || t + barSec > durationSec || !isClear(t)) continue;
    const next = fixed.filter((f) => f > t).reduce((a, b) => Math.min(a, b), Infinity);
    if (next - t < clear) continue;
    const before = fixed.filter((f) => f <= t).reduce((a, b) => Math.max(a, b), last);
    last = Math.max(last, before);
    if (t - last <= gap) continue;
    jumps.push({
      kind: 'jump',
      t,
      s0: at(t - barSec),
      lip: at(t),
      s1: at(t + barSec / 2),
      height: tuning.jumpHeight,
    });
    last = t;
    const ledge = ledgeAfter(t);
    if (ledge) {
      ledges.push(ledge);
      last = ledge.t;
    }
  }

  return [...song, ...jumps, ...ledges].toSorted((a, b) => a.lip - b.lip);
}
