import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { dropUnlisted, dropWavs } from './songs-plugin.ts';

it('leaves the WAVs out of the built tracks and keeps everything else', () => {
  const dist = mkdtempSync(join(tmpdir(), 'surf-dist-'));
  mkdirSync(join(dist, 'tracks'));
  for (const name of ['a.wav', 'a.m4a', 'a.1.json', 'B.WAV', 'index.json'])
    writeFileSync(join(dist, 'tracks', name), 'x');
  writeFileSync(join(dist, 'index.html'), 'x');

  expect(dropWavs(dist)).toEqual(['B.WAV', 'a.wav']);
  expect(readdirSync(join(dist, 'tracks')).toSorted()).toEqual(['a.1.json', 'a.m4a', 'index.json']);
  expect(existsSync(join(dist, 'index.html'))).toBe(true);
});

it('does nothing when the build has no tracks', () => {
  expect(dropWavs(mkdtempSync(join(tmpdir(), 'surf-dist-')))).toEqual([]);
});

it('leaves out the tracks of songs the index does not list', () => {
  const dist = mkdtempSync(join(tmpdir(), 'surf-dist-'));
  mkdirSync(join(dist, 'tracks'));
  for (const name of ['a.m4a', 'a.1.json', 'b.m4a', 'b.1.json'])
    writeFileSync(join(dist, 'tracks', name), 'x');
  writeFileSync(join(dist, 'tracks', 'index.json'), JSON.stringify([{ id: 'a' }]));

  expect(dropUnlisted(dist)).toEqual(['b.1.json', 'b.m4a']);
  expect(readdirSync(join(dist, 'tracks')).toSorted()).toEqual(['a.1.json', 'a.m4a', 'index.json']);
});

it('removes nothing when the build has no index', () => {
  const dist = mkdtempSync(join(tmpdir(), 'surf-dist-'));
  mkdirSync(join(dist, 'tracks'));
  writeFileSync(join(dist, 'tracks', 'a.m4a'), 'x');
  expect(dropUnlisted(dist)).toEqual([]);
});
