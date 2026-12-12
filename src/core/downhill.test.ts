import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { createBot } from './bot';
import { compile } from './compile/index';
import { DOWNHILL, DOWNHILL_TUNING, ENHANCED_TUNING, toDownhill, upperGapOf } from './downhill';
import { distanceAt, speedAt } from './clock';
import { createRide, createRideLog, createRideState, RIDE_MODE } from './ride';
import { buildSpine } from './spine';
import { buildSurface } from './surface';
import { RIDE, type RideTuning } from './rideTuning';
import { RIBBON_STEP, SPINE_STEP, type RideCourse } from './types';

const song = SYNTH_SONGS[1] ?? SYNTH_SONGS[0];
if (!song) throw new Error('no synthetic song');
const course: RideCourse = compile(analysisOfSong(renderSong(song)), {
  id: song.id,
  title: song.title,
  artist: 'Synthetic',
  seed: song.seed,
  intensity: 2,
});
const downhill = toDownhill(course);

/** The autopilot rides `ride` to the end; the share of frames in the air, and the state's numbers. */
function airOf(one: RideCourse, tuning: RideTuning = RIDE): { air: number; finite: boolean } {
  const ride = createRide(one, buildSurface(one, tuning), tuning);
  const state = createRideState(ride);
  const log = createRideLog();
  const bot = createBot(ride, one.seed);
  let air = 0;
  let frames = 0;
  let finite = true;
  for (let t = 0; !state.done && t < one.durationSec + 5; t += 1 / 60) {
    bot.run(ride, state, log, t);
    frames++;
    // Up on an upper rail (ADR 31) is aloft too: the grind takes the place of the fall.
    if (state.mode === RIDE_MODE.air || state.upper >= 0) air++;
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) finite = false;
  }
  return { air: air / frames, finite };
}

describe('the downhill ride', () => {
  it('is the same ride every time', () => {
    expect(toDownhill(course)).toEqual(downhill);
  });

  it('goes downhill all the way, never steeper than about 25 degrees', () => {
    const path = buildSpine(downhill.spine);
    for (let i = 1; i < path.pitch.length; i++) {
      expect(path.pitch[i]).toBeLessThan(0);
      expect(path.pitch[i]).toBeGreaterThan(-0.45);
    }
    const drop = (path.points[1] ?? 0) - (path.points[path.points.length - 2] ?? 0);
    expect(drop).toBeGreaterThan(0.15 * path.length);
    expect(downhill.spine.length).toBe(course.spine.length);
    expect(path.length).toBeCloseTo(course.spine.length * (SPINE_STEP / 2), 5);
  });

  it('has more lifts than the normal ride, in order, each clear of the last landing', () => {
    const lifts = downhill.lifts ?? [];
    expect(lifts.length).toBeGreaterThan(course.lifts?.length ?? 0);
    const launches = lifts.filter((lift) => lift.kind === 'launch');
    expect(launches.length).toBeGreaterThan(
      5 * (course.lifts ?? []).filter((l) => l.kind === 'launch').length,
    );
    for (let i = 1; i < lifts.length; i++) {
      const lift = lifts[i];
      const before = lifts[i - 1];
      if (!lift || !before) continue;
      expect(lift.t).toBeGreaterThan(before.t);
      expect(lift.s0).toBeGreaterThanOrEqual(before.lip - 0.05);
    }
    for (const lift of launches) expect(lift.gravity).toBeGreaterThan(0);
  });

  it('is ridden to the end by the autopilot, with more time aloft than the normal ride', () => {
    const normal = airOf(course);
    const wild = airOf(downhill, DOWNHILL_TUNING);
    expect(wild.finite).toBe(true);
    expect(wild.air).toBeGreaterThan(Math.max(0.5, normal.air));
  });

  describe('upper rails (ADR 31)', () => {
    const lifts = downhill.lifts ?? [];
    const uppers = downhill.uppers ?? [];
    const launches = lifts.filter((lift) => lift.kind === 'launch');
    const barSec =
      ((downhill.beats[downhill.bars.at(-1) ?? 0] ?? 0) -
        (downhill.beats[downhill.bars[0] ?? 0] ?? 0)) /
      (downhill.bars.length - 1);
    const tierAt = (t: number) =>
      downhill.sections.find((section) => t >= section.t0 && t < section.t1)?.tier ?? 0;
    const launchBefore = (t0: number) => launches.findLast((lift) => lift.t < t0);

    it('follow launches: every one in a louder section, every second one in a quiet one', () => {
      expect(uppers.length).toBeGreaterThan(launches.length / 2);
      const railed = new Set(uppers.map((upper) => launchBefore(upper.t0)));
      expect(railed.size).toBe(uppers.length);
      let quiet = 0;
      for (const [i, launch] of launches.entries()) {
        // The song's last launch has no phrase after it to end a rail in.
        if (i === launches.length - 1) continue;
        const loud = tierAt(launch.t) >= DOWNHILL.upperTier;
        const wanted = loud || quiet++ % DOWNHILL.upperEvery === 0;
        expect(railed.has(launch), `launch at ${launch.t}`).toBe(wanted);
      }
    });

    it('start where the launch has come down, and climb the next run-up to just before its lip', () => {
      for (const upper of uppers) {
        const launch = launchBefore(upper.t0);
        const next = launches.find((lift) => lift.t > upper.t0);
        if (!launch || !next) throw new Error('a rail with no launch round it');
        expect(upper.s0).toBe(launch.s1);
        expect(upper.s1).toBeCloseTo(
          distanceAt(downhill.dist, next.t - DOWNHILL.upperClear * barSec),
          1,
        );
        expect(upper.t1 - upper.t0).toBeGreaterThanOrEqual(barSec - 1e-6);
        expect(upper.s1).toBeLessThan(next.lip);
        // A rider who does nothing in the launch's air comes down through rail height on it.
        const vy = speedAt(downhill.dist, launch.t) * DOWNHILL_TUNING.slopeMax;
        const g = launch.gravity ?? 0;
        const gap = DOWNHILL_TUNING.upperGap;
        const tau = (vy + Math.sqrt(vy * vy + 2 * g * (launch.height - gap))) / g;
        expect(launch.t + tau).toBeGreaterThan(upper.t0);
        expect(launch.t + tau).toBeLessThan(upper.t1 - barSec / 4);
      }
    });

    it('have no kicker or jump under them, and are in order', () => {
      for (const [i, upper] of uppers.entries()) {
        expect(upper.s1).toBeGreaterThan(upper.s0);
        expect(upper.s0).toBeGreaterThan(uppers[i - 1]?.s1 ?? -1);
        for (const lift of lifts) {
          // Only the next launch's run-up is under it, and its lip is beyond.
          const clear =
            lift.s1 <= upper.s0 + 0.01 ||
            lift.s0 >= upper.s1 ||
            (lift.kind === 'launch' && lift.lip > upper.s1);
          expect(clear, `${lift.kind} at ${lift.t} under the rail at ${upper.t0}`).toBe(true);
        }
      }
    });
  });
});

const launchesOf = (c: RideCourse) => (c.lifts ?? []).filter((l) => l.kind === 'launch');
/** Interaction points: every lift and every rail. */
const points = (c: RideCourse) => (c.lifts?.length ?? 0) + (c.uppers?.length ?? 0);

describe('the Enhanced ride (ADR 32)', () => {
  const songs = SYNTH_SONGS.map((one) =>
    compile(analysisOfSong(renderSong(one)), {
      id: one.id,
      title: one.title,
      artist: 'Synthetic',
      seed: one.seed,
      intensity: 2,
    }),
  );

  it('leaves the Normal ride as it was: no ledges, no ribbon kept from a rail', () => {
    for (const one of songs) {
      const normal = toDownhill(one);
      expect(toDownhill(one, undefined, 'normal')).toEqual(normal);
      expect((normal.lifts ?? []).some((lift) => lift.kind === 'ledge')).toBe(false);
      expect((normal.uppers ?? []).some((upper) => upper.skip !== undefined)).toBe(false);
    }
  });

  it.each(SYNTH_SONGS.map((one, i) => [one.id, i] as const))(
    '%s: the same launches and rails as Normal, taller, with a ledge under most rails',
    (_, i) => {
      const one = songs[i];
      if (!one) throw new Error('no song');
      const normal = toDownhill(one);
      const enhanced = toDownhill(one, undefined, 'enhanced');
      expect(toDownhill(one, undefined, 'enhanced')).toEqual(enhanced);
      expect(launchesOf(enhanced).map((l) => l.t)).toEqual(launchesOf(normal).map((l) => l.t));
      for (const [k, launch] of launchesOf(enhanced).entries()) {
        expect(launch.height).toBeGreaterThan(launchesOf(normal)[k]?.height ?? Infinity);
      }
      expect(enhanced.uppers?.length).toBe(normal.uppers?.length);
      const ledges = (enhanced.lifts ?? []).filter((l) => l.kind === 'ledge');
      expect(ledges.length).toBeGreaterThanOrEqual((enhanced.uppers?.length ?? 0) / 2);
      expect(points(enhanced)).toBeGreaterThan(points(normal));
    },
  );

  it('picks an Enhanced rail height from the tier, alternating, the tallest that fits (ADR 33)', () => {
    const long = 1000;
    const heights = (tier: number) =>
      [0, 1].map((k) => upperGapOf(ENHANCED_TUNING, tier, k, 0, long));
    expect(heights(0)).toEqual([2, 4]);
    expect(heights(1)).toEqual([4, 6]);
    expect(heights(2)).toEqual([6, 10]);
    expect(heights(3)).toEqual([6, 10]);
    // 50 m leaves 40 m for the rise and sink: 20 m each, room for 4 m but not 6.
    expect(upperGapOf(ENHANCED_TUNING, 3, 1, 100, 150)).toBe(4);
    expect(upperGapOf(ENHANCED_TUNING, 3, 1, 100, 110)).toBe(2);
  });

  it.each(SYNTH_SONGS.map((one, i) => [one.id, i] as const))(
    '%s: Enhanced rails stand at 2, 4, 6 or 10 m, each fitting its rise and sink; Normal’s at 2',
    (_, i) => {
      const one = songs[i];
      if (!one) throw new Error('no song');
      expect((toDownhill(one).uppers ?? []).every((upper) => upper.gap === undefined)).toBe(true);
      const uppers = toDownhill(one, undefined, 'enhanced').uppers ?? [];
      const { upperGap, upperEase, upperEaseShare } = ENHANCED_TUNING;
      for (const upper of uppers) {
        const gap = upper.gap ?? 0;
        expect([2, 4, 6, 10]).toContain(gap);
        const ease = (upperEase * gap) / upperGap;
        if (gap > upperGap)
          expect(2 * ease).toBeLessThanOrEqual(upperEaseShare * (upper.s1 - upper.s0));
      }
      expect(new Set(uppers.map((upper) => upper.gap)).size).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(SYNTH_SONGS.map((one, i) => [one.id, i] as const))(
    '%s: each ledge stands on a bar line, on a standing ribbon the rail above does not take, between the landing and the next run-in',
    (_, i) => {
      const one = songs[i];
      if (!one) throw new Error('no song');
      const enhanced = toDownhill(one, undefined, 'enhanced');
      const lifts = enhanced.lifts ?? [];
      const bars = enhanced.bars.map((beat) => enhanced.beats[beat] ?? 0);
      const ride = createRide(enhanced, buildSurface(enhanced, ENHANCED_TUNING), ENHANCED_TUNING);
      for (const [k, ledge] of lifts.entries()) {
        if (ledge.kind !== 'ledge') continue;
        const ribbon = ledge.ribbon ?? -1;
        expect(bars.some((bar) => Math.abs(bar - ledge.t) < 1e-6)).toBe(true);
        expect(ledge.height).toBe(ENHANCED_TUNING.ledgeHeight);
        expect(ledge.s1 - ledge.lip - ENHANCED_TUNING.ledgeRun).toBeGreaterThanOrEqual(
          DOWNHILL.ledgeHoldLeast,
        );
        const rise = enhanced.ribbons[ribbon]?.rise ?? [];
        for (
          let r = Math.floor(ledge.s0 / RIBBON_STEP);
          r <= Math.ceil(ledge.s1 / RIBBON_STEP);
          r++
        ) {
          expect(rise[r] ?? 0).toBeGreaterThanOrEqual(0.99);
        }
        const launch = lifts[k - 1];
        const next = lifts[k + 1];
        expect(launch?.kind).toBe('launch');
        expect(ledge.s0).toBeGreaterThanOrEqual(launch?.s1 ?? Infinity);
        if (next) expect(ledge.s1).toBeLessThanOrEqual((next.s0 ?? 0) + 0.01);
        const rail = ride.uppers.find((upper) => upper.s0 <= ledge.s1 && upper.s1 >= ledge.s0);
        if (rail) expect(rail.ribbon).not.toBe(ribbon);
      }
    },
  );

  it('is ridden to the end by the autopilot, as much aloft as Normal', () => {
    const enhanced = toDownhill(course, undefined, 'enhanced');
    const big = airOf(enhanced, ENHANCED_TUNING);
    expect(big.finite).toBe(true);
    expect(big.air).toBeGreaterThan(0.5);
  });
});
