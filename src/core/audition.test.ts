import { describe, expect, it } from 'vitest';
import {
  audition,
  AUDITION,
  AUDITION_HEADING,
  auditionLine,
  layerAudition,
  ranked,
  tempoStability,
} from './audition';
import { ENV_RATE, type Layer, type Role } from './layers';
import type { Analysis } from './types';

const grid = (gap: number, count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => from + i * gap);

/** A layer at one level in the spans given, silent between them. */
function layer(role: Role, seconds: number, active: [number, number][], level = 200): Layer {
  const env = new Uint8Array(seconds * ENV_RATE);
  for (const [start, end] of active) env.fill(level, start * ENV_RATE, end * ENV_RATE);
  return { role, env, onsets: [], active, share: 0.25 };
}

function analysis(over: Partial<Analysis> = {}): Analysis {
  const durationSec = 160;
  return {
    v: 1,
    durationSec,
    beats: grid(0.5, 320),
    downbeats: [],
    beatsPerBar: 4,
    tempo: 120,
    beatConfidence: 1,
    key: null,
    sections: [0, 40, 80, 120].map((t0, i) => ({ t0, t1: t0 + 40, label: 'ABAB'[i] ?? 'A' })),
    energy: new Uint8Array(0),
    layers: [
      layer('drums', durationSec, [[16, 144]]),
      layer('bass', durationSec, [[32, 160]]),
      layer('vocals', durationSec, [
        [40, 80],
        [120, 160],
      ]),
      layer('keys', durationSec, [
        [0, 40],
        [80, 120],
      ]),
    ],
    layerSource: 'stems',
    ...over,
  };
}

describe('how well the tempo holds', () => {
  it('is 1 for a steady beat and for one that only jitters', () => {
    expect(tempoStability(grid(0.5, 200))).toBe(1);
    const jittered = grid(0.5, 200).map((t, i) => t + (i % 2 === 0 ? 0.01 : -0.01));
    expect(tempoStability(jittered)).toBeGreaterThan(0.95);
  });

  it('falls by the share the beat length changes over the song', () => {
    // 64 beats at 0.5 s, then 64 at 0.55 s: a tenth slower.
    const slowing = [...grid(0.5, 64), ...grid(0.55, 64, 32)];
    expect(tempoStability(slowing)).toBeCloseTo(0.9, 1);
  });

  it('is 0 with too few beats to tell', () => {
    expect(tempoStability([])).toBe(0);
    expect(tempoStability([0, 0.5])).toBe(0);
  });
});

describe('a layer in the arrangement', () => {
  it('changes when it comes and goes, and does not when it plays throughout', () => {
    const coming = layerAudition(
      layer('vocals', 160, [
        [40, 80],
        [120, 160],
      ]),
      160,
    );
    expect(coming.presence).toBeCloseTo(0.5);
    expect(coming.entries).toBe(2);
    expect(coming.change).toBe(1);

    const throughout = layerAudition(layer('drums', 160, [[0, 160]]), 160);
    expect(throughout.presence).toBe(1);
    expect(throughout.change).toBeCloseTo(0);
  });

  it('is nothing when it never plays', () => {
    expect(layerAudition(layer('synth', 160, []), 160)).toEqual({
      role: 'synth',
      presence: 0,
      entries: 0,
      change: 0,
    });
  });
});

describe('a candidate’s score', () => {
  const good = [[], [], []];
  const best = audition('best', analysis(), good).score;

  it('has weights that add up to 1', () => {
    const total = Object.values(AUDITION.weights).reduce((sum, weight) => sum + weight, 0);
    expect(total).toBeCloseTo(1);
  });

  it('stays within 0 and 1', () => {
    expect(best).toBeGreaterThan(0.7);
    expect(best).toBeLessThanOrEqual(1);
    const worst = audition(
      'worst',
      analysis({ beats: [], beatConfidence: 0, sections: [], layers: [], durationSec: 900 }),
      [['bad'], ['bad'], ['bad']],
    );
    expect(worst.score).toBe(0);
  });

  it('is lower for each thing a song lacks', () => {
    const lower = (over: Partial<Analysis>, rides: string[][] = good) =>
      expect(audition('other', analysis(over), rides).score).toBeLessThan(best);
    lower({ beatConfidence: 0.6 });
    lower({ beats: [...grid(0.5, 160), ...grid(0.6, 134, 80)] });
    lower({ sections: [{ t0: 0, t1: 160, label: 'A' }] });
    lower({ layers: analysis().layers.slice(0, 2) });
    lower({
      layers: ['drums', 'bass', 'vocals', 'keys'].map((r) => layer(r as Role, 160, [[0, 160]])),
    });
    lower({ durationSec: 400 });
    lower({}, [[], ['the bass ribbon is steeper than 0.5 at 3.0 s'], []]);
  });

  it('counts the good rides and lists each complaint once', () => {
    const a = audition('song', analysis(), [[], ['one', 'two'], ['one']]);
    expect(a.rides).toBe(3);
    expect(a.goodRides).toBe(1);
    expect(a.complaints).toEqual(['one', 'two']);
  });

  it('does not count a layer that hardly plays', () => {
    const layers = [...analysis().layers.slice(0, 3), layer('synth', 160, [[0, 8]])];
    const three = audition('three', analysis({ layers: layers.slice(0, 3) }), good);
    expect(audition('brief', analysis({ layers }), good).score).toBeCloseTo(three.score);
  });
});

describe('the report', () => {
  it('ranks best first, equal scores by name', () => {
    const a = audition('b-song', analysis(), [[]]);
    const b = audition('a-song', analysis(), [[]]);
    const c = audition('poor', analysis({ beatConfidence: 0.2 }), [[]]);
    expect(ranked([c, a, b]).map((x) => x.name)).toEqual(['a-song', 'b-song', 'poor']);
  });

  it('gives a song a line under the heading', () => {
    const line = auditionLine(audition('my-song', analysis({ layerSource: 'spectral' }), [[], []]));
    expect(line).not.toContain('\n');
    expect(line).toContain('2:40');
    expect(line).toContain('2/2');
    expect(line).toContain('my-song: drums 80% ');
    expect(line).toContain('(heard in the spectrum)');
    expect(AUDITION_HEADING.startsWith('score')).toBe(true);
  });
});
