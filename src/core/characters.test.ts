import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { distanceAt } from './clock';
import { compile } from './compile/index';
import type { Role } from './layers';
import { airborne, createRide, createRideLog, createRideState, RIDE_RATE, stepRide } from './ride';
import { buildSurface, SURFACE_STEP } from './surface';
import type { Analysis, RideCourse } from './types';

/** The song with its keys heard again as a guitar and its voice as a synth: all six instruments. */
function sixLayers(analysis: Analysis): Analysis {
  const again = (from: Role, role: Role) =>
    analysis.layers.filter((layer) => layer.role === from).map((layer) => ({ ...layer, role }));
  const layers = [...analysis.layers, ...again('keys', 'guitar'), ...again('vocals', 'synth')];
  const total = layers.reduce((sum, layer) => sum + layer.share, 0);
  return { ...analysis, layers: layers.map((layer) => ({ ...layer, share: layer.share / total })) };
}

/**
 * A rider kept on the middle line of ribbon `r` for the whole song, doing nothing: the share of
 * the ribbon's time they are clear of it, and the highest they get above it. The ramps (ADR 21)
 * throw a rider on purpose, so from each rise to a little past its landing is left out, and the
 * airs that start on a drum kicker are counted on their own.
 */
function keptOn(course: RideCourse, r: number) {
  const surface = buildSurface(course);
  // Held on the line by hand, so the return (ADR 18) is left out.
  const ride = createRide(course, surface, surface.tuning);
  const state = createRideState(ride);
  const log = createRideLog();
  const ribbon = surface.ribbons[r];
  let there = 0;
  let air = 0;
  let top = 0;
  const kicked = new Set<number>();
  const lifts = course.lifts ?? [];
  for (let tick = 1; !state.done; tick++) {
    const t = tick / RIDE_RATE;
    const s = distanceAt(surface.dist, t);
    const i = Math.round(s / SURFACE_STEP);
    state.x = ribbon?.centre[i] ?? 0;
    state.vx = 0;
    stepRide(ride, state, log, t);
    if ((ribbon?.rise[i] ?? 0) < 1) continue;
    const over = lifts.findIndex(
      (one) =>
        (one.kind !== 'drum' || ribbon?.role === 'drums') &&
        s >= one.s0 &&
        t <= one.t + (one.kind === 'launch' ? 6 : 2),
    );
    if (over >= 0) {
      if (airborne(ride, state) && lifts[over]?.kind === 'drum') kicked.add(over);
      continue;
    }
    there++;
    if (airborne(ride, state)) {
      air++;
      top = Math.max(top, state.y - state.floor);
    }
  }
  return { air: air / there, top, kicked: kicked.size };
}

// The two synthetic songs are at 100 and at 140 beats a minute.
describe.each(SYNTH_SONGS.map((song) => [song.id, song] as const))(
  'the six characters on %s',
  (_, song) => {
    const course = compile(sixLayers(analysisOfSong(renderSong(song))), {
      id: song.id,
      title: song.title,
      artist: 'Synthetic',
      seed: song.seed,
      intensity: 1,
    });
    const kept = new Map(course.ribbons.map((track, r) => [track.role, keptOn(course, r)]));

    it('carry a rider who does nothing: swells, arcs, steps and plateaus never throw them', () => {
      for (const role of ['bass', 'vocals', 'keys', 'synth'] as const) {
        expect(kept.get(role)?.air, role).toBeLessThan(0.02);
      }
    });

    it('chatter under the board on the drums and kick on the guitar, without a washboard', () => {
      for (const role of ['drums', 'guitar'] as const) {
        expect(kept.get(role)?.air, role).toBeLessThan(0.3);
        expect(kept.get(role)?.top, role).toBeLessThan(0.5);
      }
    });

    it('throw a rider who does nothing off every drum kicker (ADR 21)', () => {
      const kickers = (course.lifts ?? []).filter((one) => one.kind === 'drum').length;
      expect(kickers).toBeGreaterThan(0);
      expect(kept.get('drums')?.kicked).toBe(kickers);
    });
  },
);
