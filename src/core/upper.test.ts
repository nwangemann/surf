import { describe, expect, it } from 'vitest';
import { renderSong } from '../testset/song';
import { SYNTH_SONGS } from '../testset/songs';
import { analysisOfSong } from '../testset/truthAnalysis';
import { compile } from './compile/index';
import { DOWNHILL_TUNING, ENHANCED_TUNING, toDownhill } from './downhill';
import { timeAtDistance } from './clock';
import { buildSurface, ribbonHeightAt, riseAt } from './surface';
import { upperAt, upperIndexAt, upperRiseAt, uppersOf } from './upper';

const song = SYNTH_SONGS[1] ?? SYNTH_SONGS[0];
if (!song) throw new Error('no synthetic song');
const built = compile(analysisOfSong(renderSong(song)), {
  id: song.id,
  title: song.title,
  artist: 'Synthetic',
  seed: song.seed,
  intensity: 2,
});
const downhill = toDownhill(built);
const surface = buildSurface(downhill, DOWNHILL_TUNING);
const rails = uppersOf(surface, downhill.uppers);
const out = new Float32Array(2);

describe('upper rails (ADR 31)', () => {
  it('are the same every time, one on most stretches', () => {
    expect(uppersOf(buildSurface(downhill, DOWNHILL_TUNING), downhill.uppers)).toEqual(rails);
    expect(rails.length).toBeGreaterThanOrEqual(0.75 * (downhill.uppers?.length ?? 0));
  });

  it('each lie on a ribbon risen all along, and move between instruments', () => {
    for (const rail of rails) {
      for (let s = rail.s0; s <= rail.s1; s += 1) {
        expect(riseAt(surface, rail.ribbon, s)).toBeGreaterThanOrEqual(0.99);
      }
    }
    // The same ribbon twice running only where no other stands risen along the later stretch.
    for (let i = 1; i < rails.length; i++) {
      const rail = rails[i];
      if (!rail || rail.ribbon !== rails[i - 1]?.ribbon) continue;
      const others = surface.ribbons.filter((_, r) => {
        if (r === rail.ribbon) return false;
        for (let s = rail.s0; s <= rail.s1; s += 2) if (riseAt(surface, r, s) < 0.99) return false;
        return true;
      });
      expect(others).toEqual([]);
    }
    expect(new Set(rails.map((rail) => rail.ribbon)).size).toBeGreaterThan(1);
  });

  it('stand upperGap above their ribbon as the rider meets it, rising out of it and sinking back at the ends', () => {
    const gap = DOWNHILL_TUNING.upperGap;
    for (const rail of rails) {
      // Where the rider is, at every moment they ride over it: the planned gap, give or take the
      // ribbon's breathing under it, and never into the ribbon.
      for (let s = rail.s0; s <= rail.s1; s += 0.5) {
        const t = timeAtDistance(surface.dist, s);
        const rise = upperRiseAt(rail, s);
        expect(rise).toBeGreaterThanOrEqual(0);
        expect(rise).toBeLessThanOrEqual(1);
        upperAt(surface, rail, s, s, t, out);
        const top = ribbonHeightAt(surface, rail.ribbon, s, out[0] ?? 0, s, t);
        expect((out[1] ?? 0) - top).toBeGreaterThanOrEqual(-1e-4);
        if (rise >= 1) expect(Math.abs((out[1] ?? 0) - (top + gap))).toBeLessThan(1);
      }
      // At its ends it lies on its ribbon as the ribbon is then.
      for (const s of [rail.s0, rail.s1]) {
        expect(upperRiseAt(rail, s)).toBe(0);
        const t = timeAtDistance(surface.dist, s);
        upperAt(surface, rail, s, s, t, out);
        expect(out[1]).toBeCloseTo(ribbonHeightAt(surface, rail.ribbon, s, out[0] ?? 0, s, t), 4);
      }
    }
  });

  it('hold still as their ribbon breathes, wherever the rider is (ADR 31)', () => {
    const steady = new Float32Array(2);
    let held = 0;
    for (const rail of rails) {
      for (let s = rail.s0; s <= rail.s1; s += 1.5) {
        if (upperRiseAt(rail, s) < 1) continue;
        held++;
        upperAt(surface, rail, s, s, rail.t0, steady);
        for (const t of [(rail.t0 + rail.t1) / 2, rail.t1, rail.t1 + 3]) {
          for (const near of [s, s - 20, s + 1e6]) {
            upperAt(surface, rail, s, near, t, out);
            expect(out[1]).toBe(steady[1]);
          }
        }
      }
    }
    expect(held).toBeGreaterThan(100);
  });

  it('stand at their stretch’s height in Enhanced, easing over upperEase for each upperGap (ADR 33)', () => {
    const enhanced = toDownhill(built, undefined, 'enhanced');
    const tall = uppersOf(buildSurface(enhanced, ENHANCED_TUNING), enhanced.uppers);
    const { upperGap, upperEase } = ENHANCED_TUNING;
    expect(tall.length).toBe(rails.length);
    for (const [i, rail] of tall.entries()) {
      expect(rail.gap).toBe(enhanced.uppers?.[i]?.gap);
      expect(rail.ease).toBeCloseTo((upperEase * rail.gap) / upperGap, 9);
      // Halfway up its rise exactly halfway: the rise stretches with the height.
      expect(upperRiseAt(rail, rail.s0 + rail.ease / 2)).toBeCloseTo(0.5, 6);
    }
    expect(tall.some((rail) => rail.gap > 2 * upperGap)).toBe(true);
    for (const rail of rails) expect([rail.gap, rail.ease]).toEqual([upperGap, upperEase]);
  });

  it('are found by where along they run', () => {
    const first = rails[0];
    const second = rails[1];
    if (!first || !second) throw new Error('too few rails');
    expect(upperIndexAt(rails, first.s0 - 1)).toBe(-1);
    expect(upperIndexAt(rails, (first.s0 + first.s1) / 2)).toBe(0);
    expect(upperIndexAt(rails, (first.s1 + second.s0) / 2)).toBe(-1);
    expect(upperIndexAt(rails, second.s0 + 1, 0)).toBe(1);
    expect(upperIndexAt(rails, second.s0 + 1, 1)).toBe(1);
    expect(upperIndexAt(rails, first.s0 + 1, 1)).toBe(0);
    expect(upperIndexAt(rails, (rails.at(-1)?.s1 ?? 0) + 1)).toBe(-1);
  });
});
