import { describe, expect, it } from 'vitest';
import { renderSong } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import { distanceAt, speedAt } from '../clock';
import { RIDE } from '../rideTuning';
import { RIBBON_STEP, type Intensity, type RideCourse } from '../types';
import { compile } from './index';
import { launchGravity, liftsOf } from './lifts';
import { dropLeapsOf, intensityOf } from './shape';

const rides: { ride: RideCourse; leaps: { t: number; leap: number }[] }[] = SYNTH_SONGS.flatMap(
  (song) => {
    const analysis = analysisOfSong(renderSong(song));
    const leaps = (ride: RideCourse) => dropLeapsOf(ride.sections, intensityOf(analysis));
    return ([0, 1, 2] as Intensity[]).map((intensity) => {
      const ride = compile(analysis, {
        id: song.id,
        title: song.title,
        artist: 'Synthetic',
        seed: song.seed,
        intensity,
      });
      return { ride, leaps: leaps(ride) };
    });
  },
);
const barOf = (ride: RideCourse) => {
  const starts = ride.bars.map((b) => ride.beats[b] ?? 0);
  return (starts.at(-1)! - starts[0]!) / (starts.length - 1);
};

describe('launchGravity', () => {
  it('lands an untouched air the given drop below its lip after the given time', () => {
    const g = launchGravity(9, 3.5, 3);
    expect(9 * 3.5 - (g * 3.5 * 3.5) / 2).toBeCloseTo(-3, 9);
  });
});

describe.each(
  rides.map(({ ride, leaps }) => ({ id: `${ride.id} ${ride.intensity}`, ride, leaps })),
)('the lifts of $id', ({ ride, leaps }) => {
  const lifts = ride.lifts ?? [];
  const launches = lifts.filter((l) => l.kind === 'launch');
  const bar = barOf(ride);

  it('are in order, each rising to its lip and falling back after it', () => {
    expect(lifts.map((l) => l.lip)).toEqual(lifts.map((l) => l.lip).toSorted((a, b) => a - b));
    for (const lift of lifts) {
      expect(lift.t).toBeGreaterThanOrEqual(2 * bar - 0.05);
      expect(lift.s0).toBeLessThan(lift.lip);
      expect(lift.lip).toBeLessThan(lift.s1);
      expect(lift.lip).toBeCloseTo(distanceAt(ride.dist, lift.t), 1);
    }
  });

  it('launch at the biggest drops, at most two, apart and not at the start', () => {
    // Both synthetic songs have two drops; rush's are 20.6 s apart, so it keeps the bigger.
    expect(launches.length).toBe(ride.id === 'synth-02-rush' ? 1 : 2);
    const biggest = leaps.toSorted((a, b) => b.leap - a.leap)[0]!;
    expect(launches.map((l) => l.t)).toContain(biggest.t);
    for (const launch of launches) {
      expect(leaps.map((d) => d.t)).toContain(launch.t);
      expect(launch.t).toBeGreaterThanOrEqual(RIDE.launchNotBefore);
      expect(launch.lip - launch.s0).toBeCloseTo(
        distanceAt(ride.dist, launch.t) - distanceAt(ride.dist, launch.t - bar),
        0,
      );
    }
    for (let i = 1; i < launches.length; i++) {
      expect(launches[i]!.t - launches[i - 1]!.t).toBeGreaterThanOrEqual(RIDE.launchApart);
    }
  });

  it("give a launch the gravity under which an untouched air lasts the intensity's time", () => {
    const air = RIDE.launchAir[ride.intensity]!;
    for (const launch of launches) {
      const vy = speedAt(ride.dist, launch.t) * RIDE.slopeMax;
      const g = launch.gravity!;
      expect(vy * air - (g * air * air) / 2).toBeCloseTo(-RIDE.launchHeight, 1);
      expect(g).toBeGreaterThan(4);
      expect(g).toBeLessThan(8);
    }
  });

  it('kick where a section lifts, clear of a launch', () => {
    const kickers = lifts.filter((l) => l.kind === 'kicker');
    const lifted = ride.sections.filter(
      (s, i) => i > 0 && s.tier > (ride.sections[i - 1]?.tier ?? 4),
    );
    for (const kicker of kickers) expect(lifted.map((s) => s.t0)).toContain(kicker.t);
    for (const section of lifted) {
      const nearLaunch = launches.some(
        (l) => section.t0 > l.t - 2 * bar && section.t0 < l.t + Math.max(2 * bar, 5),
      );
      expect(kickers.some((k) => k.t === section.t0)).toBe(!nearLaunch);
    }
  });

  it("kick on the drums' strongest hits, one a phrase at most, clear of other lifts", () => {
    const drums = ride.layers.find((l) => l.role === 'drums')!.onsets;
    const hits = new Map<number, number>();
    for (let i = 0; i < drums.length; i += 2) hits.set(drums[i]!, drums[i + 1]!);
    const strongest = Math.max(...hits.values());
    const drumLifts = lifts.filter((l) => l.kind === 'drum');
    expect(drumLifts.length).toBeGreaterThan(0);
    for (const lift of drumLifts) {
      expect(hits.get(lift.t)).toBeGreaterThanOrEqual(RIDE.drumShare * strongest);
      for (const other of lifts.filter((l) => l.kind !== 'drum')) {
        expect(Math.abs(other.t - lift.t)).toBeGreaterThanOrEqual(2 * bar - 0.05);
      }
    }
    const gaps = drumLifts.slice(1).map((l, i) => l.t - drumLifts[i]!.t);
    // Phrases are up to four bars; two in one phrase would sit closer than a bar.
    for (const gap of gaps) expect(gap).toBeGreaterThan(bar);
  });
});

it('makes no launch in a song with no drop', () => {
  const { ride } = rides[0]!;
  const lifts = liftsOf(
    {
      sections: ride.sections,
      drops: [],
      phrases: [],
      dist: ride.dist,
      layers: [],
      bars: [],
      barSec: 2.4,
      durationSec: ride.durationSec,
      intensity: 1,
    },
    RIDE,
  );
  expect(lifts.some((l) => l.kind === 'launch')).toBe(false);
});

describe.each(rides.map(({ ride }) => ({ id: `${ride.id} ${ride.intensity}`, ride })))(
  'the jumps of $id',
  ({ ride }) => {
    const lifts = ride.lifts ?? [];
    const jumps = lifts.filter((l) => l.kind === 'jump');
    const bar = barOf(ride);
    const barTimes = ride.bars.map((b) => ride.beats[b] ?? 0);
    const gap = RIDE.fillGap[ride.intensity]!;

    it('stand on bar lines, at the jump height, clear of the song lifts', () => {
      for (const jump of jumps) {
        expect(barTimes.some((t) => Math.abs(t - jump.t) < 0.01)).toBe(true);
        expect(jump.height).toBe(RIDE.jumpHeight);
        for (const other of lifts.filter((l) => l.kind !== 'jump' && l.kind !== 'ledge')) {
          expect(Math.abs(other.t - jump.t)).toBeGreaterThanOrEqual(RIDE.liftClear * bar - 0.05);
        }
      }
    });

    it('leave no stretch of more than the gap and a bar or two with no lift', () => {
      const times = [0, ...lifts.map((l) => l.t), ride.durationSec];
      for (let i = 1; i < times.length; i++) {
        const bare = times[i]! - times[i - 1]!;
        // A stretch may be longer where a song lift's clearance, the song's start or its end bars
        // keep a jump out.
        expect(bare).toBeLessThanOrEqual(gap + 2 * RIDE.liftClear * bar + 2 * bar);
      }
    });
  },
);

describe.each(rides.map(({ ride }) => ({ id: `${ride.id} ${ride.intensity}`, ride })))(
  'the ledges of $id',
  ({ ride }) => {
    const lifts = ride.lifts ?? [];
    const ledges = lifts.filter((l) => l.kind === 'ledge');
    const barTimes = ride.bars.map((b) => ride.beats[b] ?? 0);

    it('start on a bar line, on a ribbon that stands the whole way, clear of other lifts', () => {
      for (const ledge of ledges) {
        expect(barTimes.some((t) => Math.abs(t - ledge.t) < 0.01)).toBe(true);
        expect(ledge.height).toBe(RIDE.ledgeHeight);
        const rise = ride.ribbons[ledge.ribbon!]!.rise;
        for (
          let k = Math.floor(ledge.s0 / RIBBON_STEP);
          k <= Math.ceil(ledge.s1 / RIBBON_STEP);
          k++
        ) {
          expect(rise[k]).toBeGreaterThanOrEqual(0.99);
        }
        for (const other of lifts.filter((l) => l !== ledge)) {
          expect(other.s0 > ledge.s1 || other.s1 < ledge.s0).toBe(true);
        }
      }
    });
  },
);

it('lays a ledge a few bars after a jump, on the loudest ribbon that stands', () => {
  const { ride } = rides[0]!;
  const bars = Array.from({ length: 60 }, (_, i) => i * 2);
  const lifts = liftsOf(
    {
      sections: ride.sections,
      drops: [],
      phrases: [],
      dist: ride.dist,
      layers: ride.layers,
      ribbons: ride.ribbons.map((r) => ({ ...r, rise: r.rise.map(() => 1) })),
      bars,
      barSec: 2,
      durationSec: ride.durationSec,
      intensity: 1,
    },
    RIDE,
  );
  const ledges = lifts.filter((l) => l.kind === 'ledge');
  expect(ledges.length).toBeGreaterThan(0);
  for (const ledge of ledges) {
    const jump = lifts.findLast((l) => l.kind === 'jump' && l.t < ledge.t)!;
    expect(ledge.t - jump.t).toBeCloseTo(RIDE.ledgeAfter * 2, 5);
    expect(ledge.lip - ledge.s0).toBeCloseTo(RIDE.ledgeRun, 5);
    expect(ledge.ribbon).toBeGreaterThanOrEqual(0);
  }
});

it('lays jumps in a song with no lifts of its own, a gap apart, and none in the first or last bar', () => {
  const { ride } = rides[0]!;
  const bars = Array.from({ length: 60 }, (_, i) => i * 2);
  const lifts = liftsOf(
    {
      sections: [],
      drops: [],
      phrases: [],
      dist: ride.dist,
      layers: [],
      bars,
      barSec: 2,
      durationSec: 118,
      intensity: 1,
    },
    RIDE,
  );
  expect(lifts.length).toBeGreaterThan(0);
  expect(lifts.every((l) => l.kind === 'jump')).toBe(true);
  expect(lifts[0]!.t).toBeGreaterThan(RIDE.fillGap[1]!);
  for (const lift of lifts) {
    expect(lift.t).toBeGreaterThanOrEqual(2);
    expect(lift.t).toBeLessThanOrEqual(116);
  }
  for (let i = 1; i < lifts.length; i++) {
    expect(lifts[i]!.t - lifts[i - 1]!.t).toBeGreaterThan(RIDE.fillGap[1]!);
  }
});
