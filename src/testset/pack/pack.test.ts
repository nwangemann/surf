import { describe, expect, it } from 'vitest';
import { arrangeSong } from '../song';
import { PACK_SONGS } from '../songs';
import { BLUES } from './blues';
import { DNB } from './dnb';
import { EUPHORIC } from './euphoric';
import { HYPERPOP } from './hyperpop';
import { SLOWJAM } from './slowjam';
import { LIQUID } from './liquid';
import { PETAL } from './petal';
import { WESTERN } from './western';
import { SUNSET } from './sunset';
import { WATERCOLOR } from './watercolor';

describe.each([SUNSET, DNB, BLUES, HYPERPOP, WATERCOLOR, LIQUID, PETAL, WESTERN, SLOWJAM, EUPHORIC])('$id', (song) => {
  it('arranges, with every part inside its spans', () => {
    const { truth } = arrangeSong(song);
    for (const role of truth.roles) {
      const { onsets, active } = truth.stems[role];
      expect(onsets.length, role).toBeGreaterThan(0);
      for (const t of onsets) expect(active.some(([a, b]) => t >= a - 1e-9 && t < b), role).toBe(true);
    }
  });
});

describe('library order', () => {
  it('puts Euphoric, Drum and bass and Watercolor first, then the rest in their old order', () => {
    const titles = PACK_SONGS.map((song) => song.title);
    expect(titles.slice(0, 3)).toEqual(['Euphoric', 'Drum and bass', 'Watercolor']);
    const orders = PACK_SONGS.map((song) => song.style?.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
