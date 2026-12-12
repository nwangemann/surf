import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  codeHash,
  readAnalysis,
  readCache,
  songHash,
  writeAnalysis,
  writeCache,
} from './song-cache.ts';

it('changes a song hash with the song or the code, and only then', () => {
  const song = { id: 'a', bpm: 100 };
  expect(songHash(song, 'code')).toBe(songHash({ id: 'a', bpm: 100 }, 'code'));
  expect(songHash({ id: 'a', bpm: 101 }, 'code')).not.toBe(songHash(song, 'code'));
  expect(songHash(song, 'other code')).not.toBe(songHash(song, 'code'));
});

it('hashes the code but not the tests', () => {
  const dir = mkdtempSync(join(tmpdir(), 'surf-cache-'));
  writeFileSync(join(dir, 'a.ts'), 'export const a = 1;');
  const before = codeHash([dir]);
  writeFileSync(join(dir, 'a.test.ts'), 'it();');
  expect(codeHash([dir])).toBe(before);
  writeFileSync(join(dir, 'a.ts'), 'export const a = 2;');
  expect(codeHash([dir])).not.toBe(before);
});

it('keeps the cache between runs, and starts empty without one', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'surf-cache-')), 'deep', 'cache.json');
  expect(readCache(path)).toEqual({});
  writeCache({ a: { sound: 'x', rides: 'y' } }, path);
  expect(readCache(path)).toEqual({ a: { sound: 'x', rides: 'y' } });
});

it('ignores a cache of the old shape', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'surf-cache-')), 'cache.json');
  writeFileSync(path, JSON.stringify({ a: 'hash' }));
  expect(readCache(path)).toEqual({});
});

it('hashes a single file named as a root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'surf-cache-'));
  writeFileSync(join(dir, 'a.ts'), 'export const a = 1;');
  writeFileSync(join(dir, 'b.ts'), 'export const b = 1;');
  const before = codeHash([join(dir, 'a.ts')]);
  writeFileSync(join(dir, 'b.ts'), 'export const b = 2;');
  expect(codeHash([join(dir, 'a.ts')])).toBe(before);
});

it('keeps an analysis, and has none for an unknown song', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'surf-cache-')), 'analysis');
  expect(readAnalysis('a', dir)).toBeNull();
  const analysis = { tempo: 120, energy: new Uint8Array([0, 7, 255]) };
  writeAnalysis('a', analysis, dir);
  expect(readAnalysis('a', dir)).toEqual(analysis);
});
