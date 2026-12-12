import { describe, expect, it } from 'vitest';
import { renderSong } from './song';
import { SONGS } from './songs';

/** FNV-1a over bytes: a cheap fingerprint of a rendered mix. */
function fnv1a(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const b of bytes) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
  return hash;
}

/**
 * The guard for the sample pack: the two old songs render to exactly the bytes they did before
 * it. The fixture ride, the golden rides and many tests depend on them.
 */
const RECORDED: Readonly<Record<string, number>> = {
  'synth-01-sunrise': 3757075463,
  'synth-02-rush': 170524478,
};

describe('the old synthetic songs', () => {
  for (const id of Object.keys(RECORDED)) {
    it(`${id} renders exactly as before`, () => {
      const song = SONGS.find((s) => s.id === id);
      expect(song).toBeDefined();
      if (!song) return;
      const { mix } = renderSong(song);
      expect(fnv1a(new Uint8Array(mix.buffer))).toBe(RECORDED[id]);
    });
  }
});
