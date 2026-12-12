import { describe, expect, it } from 'vitest';
import { renderSong } from '../../testset/song';
import { SYNTH_SONGS } from '../../testset/songs';
import { analysisOfSong } from '../../testset/truthAnalysis';
import { speedAt } from '../clock';
import { ENV_RATE } from '../layers';
import { buildSpine } from '../spine';
import { TUNING } from '../tuning';
import { DIST_RATE, SPINE_STEP, type Analysis, type Intensity } from '../types';
import {
  distanceOf,
  dropsOf,
  intensityAt,
  intensityOf,
  phrasesOf,
  sectionsOf,
  SHAPE,
  spineOf,
  tierOf,
} from './shape';

/** Everything the shape functions make of one analysis. */
function shapeOf(analysis: Analysis, difficulty: Intensity, seed: number) {
  const intensity = intensityOf(analysis);
  const sections = sectionsOf(analysis, intensity);
  const drops = dropsOf(sections, intensity);
  const phrases = phrasesOf(analysis, sections);
  const dist = distanceOf(analysis.durationSec, intensity, difficulty);
  const spine = spineOf(analysis.durationSec, dist, intensity, phrases, drops, seed);
  return { intensity, sections, drops, phrases, dist, spine };
}

const songs = SYNTH_SONGS.map((song) => {
  const rendered = renderSong(song);
  return { song, truth: rendered.truth, analysis: analysisOfSong(rendered) };
});

const flat = (value: number, seconds: number) => Array.from({ length: seconds }, () => value);
const middle = (s: { t0: number; t1: number }) => (s.t0 + s.t1) / 2;

/** A bare analysis: a steady beat in 4/4 and the given loudness, one value a second. */
function analysisOf(loudness: readonly number[], sections: Analysis['sections'] = []): Analysis {
  const durationSec = loudness.length;
  const beats = Array.from({ length: durationSec * 2 - 1 }, (_, i) => 0.5 + i * 0.5);
  return {
    v: 1,
    durationSec,
    beats,
    downbeats: beats.flatMap((_, i) => (i % 4 === 0 ? [i] : [])),
    beatsPerBar: 4,
    tempo: 120,
    beatConfidence: 1,
    key: null,
    sections,
    energy: Uint8Array.from({ length: durationSec * ENV_RATE }, (_, i) =>
      Math.round(255 * (loudness[Math.floor(i / ENV_RATE)] ?? 0)),
    ),
    layers: [],
    layerSource: 'spectral',
  };
}

describe('intensity', () => {
  it('is the loudness smoothed, from 0 to 1 against the loud parts of the song', () => {
    const quiet = Array.from({ length: 20 }, () => 0.2);
    const loud = Array.from({ length: 20 }, () => 0.8);
    const intensity = intensityOf(analysisOf([...quiet, ...loud]));
    expect(intensity).toHaveLength(40 * ENV_RATE);
    expect(intensityAt(intensity, 10)).toBeCloseTo(0.25, 2);
    expect(intensityAt(intensity, 30)).toBeCloseTo(1, 2);
    // The step from quiet to loud is spread over the smoothing time.
    expect(intensityAt(intensity, 20)).toBeGreaterThan(0.5);
    expect(intensityAt(intensity, 20)).toBeLessThan(0.75);
    expect(intensityAt(intensity, 20 - SHAPE.smoothSec)).toBeCloseTo(0.25, 1);
    expect(Math.max(...intensity)).toBe(1);
    expect(intensityAt(intensity, -5)).toBe(intensityAt(intensity, 0));
    expect(intensityAt(intensity, 99)).toBe(intensityAt(intensity, 39.99));
  });

  it('is zero for silence', () => {
    expect(Math.max(...intensityOf(analysisOf([0, 0, 0, 0])))).toBe(0);
  });
});

describe('sections and tiers', () => {
  it('names the tier of a mean intensity', () => {
    expect([0, 0.34, 0.35, 0.6, 0.84, 0.85, 1].map(tierOf)).toEqual([0, 0, 1, 2, 2, 3, 3]);
  });

  it.each(songs)('finds $song.id tiers within one of the truth', ({ analysis, truth }) => {
    const { sections } = shapeOf(analysis, 1, 1);
    expect(sections).toHaveLength(truth.levels.length);
    sections.forEach((section, i) => {
      const level = truth.levels[i]?.level ?? 0;
      expect(Math.abs(section.tier - level), `${section.label} at ${section.t0}`).toBeLessThan(2);
      // What is written as a peak is found as one, and nothing else is.
      expect(section.tier === 3).toBe(level === 3);
    });
  });

  it('makes one section of a song with none', () => {
    const analysis = analysisOf([0.5, 0.5, 0.5, 0.5]);
    expect(sectionsOf(analysis, intensityOf(analysis))).toEqual([
      { t0: 0, t1: 4, label: 'song', tier: 3 },
    ]);
  });

  it('finds a drop where a peak section leaps in, and only there', () => {
    const analysis = analysisOf(
      [...flat(0.2, 10), ...flat(0.5, 10), ...flat(1, 10), ...flat(1, 10), ...flat(0.3, 10)],
      [
        { t0: 0, t1: 10, label: 'a' },
        { t0: 10, t1: 20, label: 'b' },
        { t0: 20, t1: 30, label: 'c' },
        { t0: 30, t1: 40, label: 'c' },
        { t0: 40, t1: 50, label: 'd' },
      ],
    );
    const intensity = intensityOf(analysis);
    const sections = sectionsOf(analysis, intensity);
    expect(sections.map((s) => s.tier)).toEqual([0, 1, 3, 3, 0]);
    // Not at 10 (a leap, but not into a peak) and not at 30 (a peak, but no leap).
    expect(dropsOf(sections, intensity)).toEqual([20]);
  });

  it.each(songs)('finds a drop at the start of each peak of $song.id', ({ analysis, truth }) => {
    const { drops } = shapeOf(analysis, 1, 1);
    const peaks = truth.levels.filter((l) => l.level === 3).map((l) => l.start);
    expect(drops).toHaveLength(peaks.length);
    drops.forEach((at, i) => expect(at).toBeCloseTo(peaks[i] ?? 0, 2));
  });
});

describe('phrases', () => {
  it.each(songs)('groups every bar of $song.id once, by four, inside sections', ({ analysis }) => {
    const { phrases, sections } = shapeOf(analysis, 1, 1);
    let next = 0;
    for (const phrase of phrases) {
      expect(phrase.bar).toBe(next);
      expect(phrase.bars).toBeGreaterThanOrEqual(1);
      expect(phrase.bars).toBeLessThanOrEqual(SHAPE.phraseBars);
      next += phrase.bars;
      const section = sections[phrase.section];
      const last = analysis.beats[analysis.downbeats[next - 1] ?? 0] ?? 0;
      expect(phrase.t0).toBeGreaterThanOrEqual((section?.t0 ?? 0) - 1e-3);
      expect(last).toBeLessThan((section?.t1 ?? 0) + 1e-3);
    }
    expect(next).toBe(analysis.downbeats.length);
    // A section's phrases count from 0.
    phrases.forEach((phrase, i) => {
      const before = phrases[i - 1];
      expect(phrase.index).toBe(before?.section === phrase.section ? before.index + 1 : 0);
    });
  });

  it('starts a new phrase at a section even when the last was short', () => {
    const analysis = analysisOf(
      Array.from({ length: 24 }, () => 0.5),
      [
        { t0: 0, t1: 12.5, label: 'a' },
        { t0: 12.5, t1: 24, label: 'b' },
      ],
    );
    const sections = sectionsOf(analysis, intensityOf(analysis));
    // Bars are 2 s long from 0.5 s: six in the first section, the rest in the second.
    expect(phrasesOf(analysis, sections).map((p) => [p.section, p.bars])).toEqual([
      [0, 4],
      [0, 2],
      [1, 4],
      [1, 2],
    ]);
  });
});

describe('speed and distance', () => {
  it.each(songs)('gives $song.id a distance for every moment', ({ analysis }) => {
    for (const difficulty of [0, 1, 2] as const) {
      const { dist } = shapeOf(analysis, difficulty, 1);
      const base = TUNING.baseSpeed[difficulty] ?? 0;
      expect(dist).toHaveLength(Math.ceil(analysis.durationSec * DIST_RATE) + 1);
      expect(dist[0]).toBe(0);
      let last = 0;
      let lastSpeed = NaN;
      for (let i = 1; i < dist.length; i++) {
        const speed = ((dist[i] ?? 0) - last) * DIST_RATE;
        last = dist[i] ?? 0;
        // Distances are kept to the centimetre, which is 0.1 m/s here.
        expect(speed).toBeGreaterThanOrEqual(base * 0.85 - 0.11);
        expect(speed).toBeLessThanOrEqual(base * (0.85 + TUNING.speedSwing) + 0.11);
        if (i > 1)
          expect(Math.abs(speed - lastSpeed)).toBeLessThan(SHAPE.speedSlew / DIST_RATE + 0.21);
        lastSpeed = speed;
      }
    }
  });

  it('runs faster where the music is more intense, and at a higher difficulty', () => {
    const { analysis } = songs[0]!;
    const easy = shapeOf(analysis, 0, 1);
    const hard = shapeOf(analysis, 2, 1);
    const calm = easy.sections.find((s) => s.tier === 0)!;
    const peak = easy.sections.find((s) => s.tier === 3)!;
    expect(speedAt(easy.dist, middle(peak))).toBeGreaterThan(speedAt(easy.dist, middle(calm)) + 3);
    expect(hard.dist.at(-1)!).toBeGreaterThan(easy.dist.at(-1)! * 1.3);
  });
});

describe('the path', () => {
  it.each(songs)('gives $song.id a path that covers it and never whips', ({ analysis, song }) => {
    for (const difficulty of [0, 2] as const) {
      const { spine, dist, drops } = shapeOf(analysis, difficulty, song.seed);
      const length = dist.at(-1) ?? 0;
      expect(spine.length % 2).toBe(0);
      expect((spine.length / 2) * SPINE_STEP).toBeGreaterThanOrEqual(length);
      const path = buildSpine(spine);
      const slowest = (TUNING.baseSpeed[difficulty] ?? 0) * 0.85;
      for (let i = 0; i < spine.length; i += 2) {
        // Radians a step, at the slowest the wave runs, is at most the turn rate.
        expect((Math.abs(spine[i] ?? 0) / SPINE_STEP) * slowest).toBeLessThan(SHAPE.turnRate);
        expect(Math.abs(spine[i + 1] ?? 0)).toBeLessThan(0.03);
      }
      expect(Math.max(...path.yaw.map(Math.abs))).toBeLessThan(
        SHAPE.headingLimit + SHAPE.phraseTurn + 0.1,
      );
      expect(Math.max(...path.pitch)).toBeLessThan(SHAPE.climb + 0.01);
      expect(Math.min(...path.pitch)).toBeGreaterThan(-SHAPE.plunge - 0.01);
      // It does turn, and it does climb and fall.
      expect(Math.max(...path.yaw) - Math.min(...path.yaw)).toBeGreaterThan(0.5);
      expect(Math.max(...path.pitch)).toBeGreaterThan(0.03);
      // Two seconds after each drop the wave is falling away.
      for (const at of drops) {
        const s = dist[Math.round((at + 2) * DIST_RATE)] ?? 0;
        expect(path.pitch[Math.floor(s / SPINE_STEP)]).toBeLessThan(-0.05);
      }
      // Past the end of the song it straightens out.
      expect(Math.abs(spine.at(-2) ?? 1)).toBeLessThan(0.005);
    }
  });

  it('is the same for the same seed, and different for another', () => {
    const { analysis } = songs[0]!;
    const one = shapeOf(analysis, 1, 7).spine;
    expect(shapeOf(analysis, 1, 7).spine).toEqual(one);
    const other = shapeOf(analysis, 1, 8).spine;
    expect(other).not.toEqual(one);
    // The seed turns the path; the slopes come from the music alone.
    expect(other.filter((_, i) => i % 2 === 1)).toEqual(one.filter((_, i) => i % 2 === 1));
  });

  it('is level and straight for a song that never changes', () => {
    const analysis = analysisOf(Array.from({ length: 30 }, () => 0.6));
    const { spine } = shapeOf(analysis, 1, 3);
    expect(spine.filter((_, i) => i % 2 === 1).every((pitch) => pitch === 0)).toBe(true);
  });
});
