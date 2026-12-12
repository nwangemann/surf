import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import sunrise from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { BOT, createBot } from './bot';
import { beatLengthAt, distanceAt } from './clock';
import { compile } from './compile/index';
import {
  copyRideState,
  createRide,
  createRideLog,
  createRideState,
  hashRideState,
  RIDE_INTENT,
  RIDE_MODE,
  RIDE_RATE,
  stepRide,
  type RideLog,
} from './ride';
import { createRng } from './rng';
import { RIDE, wallRun } from './rideTuning';
import { buildSurface, floorAt, liftAt, ribbonSpanAt, riseAt } from './surface';
import type { RideCourse } from './types';

/** The fixture ride and the generator's ride of each synthetic song, at the middle intensity. */
const RIDES: [string, RideCourse][] = [
  ['the fixture', sunrise as unknown as RideCourse],
  ...SYNTH_SONGS.map((song): [string, RideCourse] => [
    song.id,
    compile(analysisOfSong(renderSong(song)), {
      id: song.id,
      title: song.title,
      artist: 'Synthetic',
      seed: song.seed,
      intensity: 1,
    }),
  ]),
];

interface Ridden {
  hash: number;
  log: RideLog;
  /** Shares of the song spent in the air, on the sea and on each ribbon. */
  air: number;
  sea: number;
  ribbons: number[];
  /** The longest the rider stood on a shelf or a step of the stairs at a stretch, in seconds. */
  floorStay: number;
  /** The farthest from the middle it rode on a surface, in metres. */
  farthest: number;
}

/** The autopilot rides `course` to its end, drawn every `frame()` seconds. */
function rideIt(course: RideCourse, frame: () => number, seed = course.seed): Ridden {
  const ride = createRide(course, buildSurface(course));
  const state = createRideState(ride);
  const log = createRideLog();
  const bot = createBot(ride, seed);
  const ribbons = course.ribbons.map(() => 0);
  let air = 0;
  let sea = 0;
  let frames = 0;
  let stay = 0;
  let floorStay = 0;
  let last = 0;
  const span = new Float32Array(2);
  let farthest = 0;
  for (let t = 0; !state.done; t += frame()) {
    bot.run(ride, state, log, t);
    frames++;
    const s = distanceAt(ride.surface.dist, t);
    // As the song ends the ribbons sink into the sea: with none left worth climbing onto by the
    // autopilot's own rule, a rider on the floor is not held there.
    const ahead = distanceAt(ride.surface.dist, t + BOT.staySec);
    const standing = course.ribbons.some((_, i) => riseAt(ride.surface, i, ahead) >= BOT.risen);
    // Waiting over a ribbon about to come up under them is the autopilot's own rule, not being
    // held: on the bowl's outer shelf (ADR 19) as once on the sea.
    let coming = false;
    for (let r = 0; r < course.ribbons.length && !coming; r++) {
      if (riseAt(ride.surface, r, s) >= BOT.risen) continue;
      if (riseAt(ride.surface, r, distanceAt(ride.surface.dist, t + BOT.comingSec)) < BOT.risen)
        continue;
      ribbonSpanAt(ride.surface, r, s, span);
      coming = Math.abs(state.x - (span[0] ?? 0)) <= (span[1] ?? 0);
    }
    const onFloor =
      standing &&
      !coming &&
      state.mode === RIDE_MODE.surf &&
      state.ribbon < 0 &&
      floorAt(ride.surface, s, state.x, t) - liftAt(ride.surface, s) > 0.05;
    stay = onFloor ? stay + (t - last) : 0;
    if (stay > floorStay) floorStay = stay;
    last = t;
    if (state.mode === RIDE_MODE.surf) farthest = Math.max(farthest, Math.abs(state.x));
    if (state.mode === RIDE_MODE.air) air++;
    else if (state.ribbon < 0) sea++;
    else ribbons[state.ribbon] = (ribbons[state.ribbon] ?? 0) + 1;
  }
  return {
    hash: hashRideState(state),
    log,
    air: air / frames,
    sea: sea / frames,
    ribbons: ribbons.map((n) => n / frames),
    floorStay,
    farthest,
  };
}

const steady = () => 1 / 60;
const times = (log: RideLog, kind: number) =>
  Array.from(log.t.subarray(0, log.n)).filter((_, i) => log.k[i] === kind);

describe.each(RIDES)('the autopilot on %s', (_name, course) => {
  const ridden = rideIt(course, steady);

  it('rides the whole song, mostly on the ribbons and on more than one', () => {
    expect(ridden.sea).toBeLessThan(0.25);
    expect(ridden.ribbons.filter((share) => share > 0.02).length).toBeGreaterThanOrEqual(2);
  });

  it('carves, pops and spins', () => {
    const { log } = ridden;
    expect(times(log, RIDE_INTENT.carve).length).toBeGreaterThan(course.durationSec);
    expect(times(log, RIDE_INTENT.popDown).length).toBeGreaterThan(5);
    expect(times(log, RIDE_INTENT.spin).length).toBeGreaterThan(0);
    expect(ridden.air).toBeGreaterThan(0.05);
    for (let i = 0; i < log.n; i++) {
      if (log.k[i] === RIDE_INTENT.carve) expect(Math.abs(log.x[i] ?? 0)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps to human limits', () => {
    const { log } = ridden;
    // Every pop is let go, and no two come closer than half a beat.
    const pops = times(log, RIDE_INTENT.popDown);
    expect(times(log, RIDE_INTENT.popUp).length).toBe(pops.length);
    for (let i = 1; i < pops.length; i++) {
      const gap = (pops[i] ?? 0) - (pops[i - 1] ?? 0);
      expect(gap).toBeGreaterThanOrEqual(
        beatLengthAt(course.beats, pops[i] ?? 0) / BOT.popsPerBeat - 1e-9,
      );
    }
    // It changes its carve no more often than it thinks, and its intents are in time order.
    const thoughts = (course.durationSec * RIDE_RATE) / BOT.thinkTicks + 1;
    expect(times(log, RIDE_INTENT.carve).length).toBeLessThanOrEqual(thoughts);
    for (let i = 1; i < log.n; i++) expect(log.t[i]).toBeGreaterThanOrEqual(log.t[i - 1] ?? 0);
  });

  it('rides the same ride at any frame rate, and its log replays it', () => {
    const rng = createRng(7);
    const uneven = rideIt(course, () => 0.004 + 0.05 * rng.next());
    expect(uneven.hash).toBe(ridden.hash);
    expect(uneven.log.n).toBe(ridden.log.n);

    const ride = createRide(course, buildSurface(course));
    const state = createRideState(ride);
    stepRide(ride, state, ridden.log, course.durationSec + 1);
    expect(hashRideState(state)).toBe(ridden.hash);
  });

  it('is never held on the floor: it climbs out of a gap or up the stairs a pop at a time', () => {
    // 7919 and 7 × 7919 once stood on the stairs for 2.4 and 2.8 s on the rush; 13 stood 1.95 s
    // in a narrow gap of the fixture, under a ribbon breathing just over a pop's reach.
    for (const seed of [course.seed, 13, 7919, 7 * 7919]) {
      expect(rideIt(course, steady, seed).floorStay).toBeLessThan(1.5);
    }
  });

  it('keeps off the bowl’s walls (ADR 19): it rides inside their foot', () => {
    expect(ridden.farthest).toBeLessThan(RIDE.acrossLimit - wallRun(RIDE));
  });

  it('rides another ride from another seed', () => {
    expect(rideIt(course, steady, course.seed + 1).hash).not.toBe(ridden.hash);
  });
});

it('carries on after the ride is put back to an earlier time', () => {
  const course = RIDES[0]?.[1] as RideCourse;
  const ride = createRide(course, buildSurface(course));
  const state = createRideState(ride);
  const saved = createRideState(ride);
  const log = createRideLog();
  const bot = createBot(ride, course.seed);
  bot.run(ride, state, log, 20);
  copyRideState(saved, state);
  const intents = log.n;
  bot.run(ride, state, log, 26);
  copyRideState(state, saved);
  log.n = intents;
  bot.reset(state);
  for (let t = 20; !state.done; t += 1 / 60) bot.run(ride, state, log, t);
  expect(state.tick).toBeGreaterThanOrEqual(Math.floor(course.durationSec * RIDE_RATE));
  for (let i = 1; i < log.n; i++) expect(log.t[i]).toBeGreaterThanOrEqual(log.t[i - 1] ?? 0);
});
