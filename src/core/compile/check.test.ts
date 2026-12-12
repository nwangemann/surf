import { describe, expect, it } from 'vitest';
import { layersFromSpectrum } from '../../analysis/spectral';
import { renderSong } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import fixture from '../__fixtures__/sunrise.ride.json' with { type: 'json' };
import { distanceAt } from '../clock';
import { layoutRoom, RIDE, wallRun, withRideTuning } from '../rideTuning';
import {
  RIBBON_STEP,
  type Analysis,
  type Intensity,
  type RibbonTrack,
  type RideCourse,
} from '../types';
import { checkRide } from './check';
import { compile } from './index';
import { layoutRibbons } from './ribbons';

const songs = SYNTH_SONGS.map((song) => {
  const rendered = renderSong(song);
  const analysis = analysisOfSong(rendered);
  const spectral: Analysis = {
    ...analysis,
    layers: layersFromSpectrum({ left: rendered.mix, sampleRate: rendered.sampleRate }),
    layerSource: 'spectral',
  };
  return { song, analysis, spectral };
});
const options = { id: 'x', title: 'x', artist: 'x', seed: 5, intensity: 1 as Intensity };

const problemsOf = (course: RideCourse) => checkRide(course).join('\n');

describe('checkRide', () => {
  it('finds nothing wrong with the fixture ride', () => {
    expect(checkRide(fixture as unknown as RideCourse)).toEqual([]);
  });

  it.each(songs)(
    'finds nothing wrong with $song.id at any intensity, from stems or from the mix',
    ({ analysis, spectral }) => {
      for (const intensity of [0, 1, 2] as Intensity[]) {
        for (const seed of [1, 2, 3]) {
          expect(checkRide(compile(analysis, { ...options, intensity, seed }))).toEqual([]);
          expect(checkRide(compile(spectral, { ...options, intensity, seed }))).toEqual([]);
        }
      }
    },
  );
});

describe('checkRide, on a ride broken on purpose', () => {
  const analysis = songs[0]?.analysis;
  if (!analysis) throw new Error('no song');
  const ride = compile(analysis, options);
  const at = (t: number) => Math.round(distanceAt(ride.dist, t) / RIBBON_STEP);
  const bass = ride.ribbons.findIndex((ribbon) => ribbon.role === 'bass');
  /** The ride with one ribbon's track changed. */
  const withRibbon = (index: number, change: (track: RibbonTrack) => Partial<RibbonTrack>) => ({
    ...ride,
    ribbons: ride.ribbons.map((track, i) => (i === index ? { ...track, ...change(track) } : track)),
  });

  it('says what is wrong with the data before anything else', () => {
    const problems = checkRide({ ...ride, beats: [] });
    expect(problems).toContain('fewer than two beats');
    expect(problems.join()).not.toContain('ribbon');
  });

  it('finds a ribbon that jumps sideways', () => {
    const broken = withRibbon(bass, (track) => ({
      centre: track.centre.map((c, i) => (i >= at(40) ? c + 3 : c)),
    }));
    expect(problemsOf(broken)).toMatch(
      /the bass ribbon slides across faster than \d+\.\d m\/s at (39|40)\.\d s/,
    );
  });

  it('finds a ribbon that steps up', () => {
    const broken = withRibbon(bass, (track) => ({
      base: track.base.map((b, i) => (i >= at(40) ? b + 4 : b)),
    }));
    expect(problemsOf(broken)).toContain('the bass ribbon lifts faster than');
    expect(problemsOf(broken)).toContain('the bass ribbon stands as a face steeper than');
  });

  it('finds two ribbons sharing water', () => {
    const other = ride.ribbons.findIndex((ribbon) => ribbon.role === 'drums');
    const broken = withRibbon(other, (track) => ({ centre: track.centre.map(() => 1) }));
    expect(problemsOf(broken)).toContain('the drums and bass ribbons share water at');
  });

  it('finds a ribbon too far out to reach', () => {
    const broken = withRibbon(bass, (track) => ({ centre: track.centre.map((c) => c + 30) }));
    expect(problemsOf(broken)).toContain(
      `the bass ribbon lies beyond ${(layoutRoom(RIDE) + 0.01).toFixed(1)} m`,
    );
  });

  it('finds a ribbon that starts all at once, with no ramp onto it', () => {
    const broken = withRibbon(bass, (track) => ({
      rise: track.rise.map((rise) => (rise > 0.9 ? 1 : 0)),
    }));
    expect(problemsOf(broken)).toMatch(/the bass ribbon rises in 0\.\d s at/);
  });

  it('finds a ribbon that rises too quickly to be seen coming', () => {
    const quick = withRideTuning({ riseBars: 0.25, riseSeconds: 0 });
    const bar = (60 / analysis.tempo) * analysis.beatsPerBar;
    const broken = { ...ride, ribbons: layoutRibbons(ride.layers, ride.dist, bar, quick, 5) };
    expect(problemsOf(broken)).toMatch(
      /ribbon rises in 0\.\d s at .*: too quick to be seen coming/,
    );
  });

  it('finds an opening with no ribbon under the rider', () => {
    const broken = {
      ...ride,
      ribbons: ride.ribbons.map((track) => ({
        ...track,
        centre: track.centre.map((c, i) => (i < at(6) ? c + 12 : c)),
      })),
    };
    expect(problemsOf(broken)).toContain('no ribbon is under the rider as the first rises');
  });

  it('finds a path that turns or falls away out of sight', () => {
    const turning = { ...ride, spine: ride.spine.map((v, i) => (i % 2 === 0 ? 0.08 : v)) };
    expect(problemsOf(turning)).toContain('the path turns out of sight at');
    const falling = {
      ...ride,
      spine: ride.spine.map((v, i) => (i % 2 === 1 && i > 200 && i < 240 ? -0.06 : v)),
    };
    expect(problemsOf(falling)).toContain('the path falls out of sight at');
  });

  it('finds a floor with no way up within one pop', () => {
    const deep = withRideTuning({ shelfBelow: 3.2 });
    expect(checkRide(ride, deep).join('\n')).toMatch(
      /a rider on (a shelf|the sea) -?\d+\.\d m across at \d+\.\d s has no way up within one pop/,
    );
  });

  it('finds nothing wrong with a bowl wall twice as tall: it is a ramp from its foot, not a side', () => {
    // A wall twice the radius, its foot where it was: about 7.9 m from the shelf to the lip.
    const foot = RIDE.acrossLimit - wallRun(RIDE);
    const tall = withRideTuning({ wallRadius: 12, acrossLimit: foot + 12 * RIDE.wallLip });
    expect(checkRide(ride, tall)).toEqual([]);
  });

  it('names each kind of fault in a ribbon once', () => {
    const broken = withRibbon(bass, (track) => ({ centre: track.centre.map((c) => c + 30) }));
    const far = checkRide(broken).filter((problem) => problem.includes('lies beyond'));
    expect(far).toHaveLength(1);
  });
});
