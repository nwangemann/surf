// Every ride the library holds is good to ride. The golden test (src/core/compile/golden.test.ts)
// covers what the generator makes of the synthetic songs today; this one covers what is on disk,
// which is what the game serves: the rides built into public/tracks (also from recordings, which
// no other test sees) and the overrides kept in courses/. It catches a ride built before a change
// to the rules of the world, a song listed without its files, and an overrides file for no song.
// public/tracks is git-ignored, so in a fresh checkout there is nothing to check until
// npm run courses has run.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkRide } from '../src/core/compile/check.ts';
import { readOverrides } from '../src/core/compile/overrides.ts';
import { songList } from '../src/core/library.ts';
import { unpackRide } from '../src/core/packRide.ts';
import type { RideCourse } from '../src/core/types.ts';
import { SONGS } from '../src/testset/songs.ts';
import { decodeWav } from '../src/testset/wav.ts';

const TRACKS = 'public/tracks';
const INDEX = `${TRACKS}/index.json`;

const index: unknown = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, 'utf8')) : null;
const songs = index === null ? [] : songList(index);
const overrides = existsSync('courses')
  ? readdirSync('courses').filter((name) => name.endsWith('.json'))
  : [];

describe.skipIf(index === null)('the built library', () => {
  it('lists only songs the game can read, each once', () => {
    expect(Array.isArray(index)).toBe(true);
    expect(songs.map((song) => song.id)).toEqual((index as { id: unknown }[]).map((e) => e.id));
  });

  it.each(songs)('holds $id with its sound and rides that are good to ride', (song) => {
    const wav = `${TRACKS}/${song.id}.wav`;
    expect(existsSync(wav), `${wav} is missing`).toBe(true);
    const sound = decodeWav(readFileSync(wav));
    const seconds = (sound.channels[0]?.length ?? 0) / sound.sampleRate;
    expect(Math.abs(seconds - song.durationSec)).toBeLessThan(1);

    for (const intensity of song.intensities) {
      const path = `${TRACKS}/${song.id}.${intensity}.json`;
      expect(existsSync(path), `${path} is missing`).toBe(true);
      const ride = unpackRide(JSON.parse(readFileSync(path, 'utf8'))) as RideCourse;
      expect(checkRide(ride), path).toEqual([]);
      expect(ride.id).toBe(song.id);
      expect(ride.intensity).toBe(intensity);
      expect(ride.title).toBe(song.title);
      // The ride is the length of the sound it is played to.
      expect(Math.abs(ride.durationSec - seconds)).toBeLessThan(0.5);
    }
  });
});

describe.skipIf(overrides.length === 0)('the overrides kept in courses/', () => {
  it.each(overrides)('%s can be read and is for a song there is', (name) => {
    expect(() => readOverrides(JSON.parse(readFileSync(`courses/${name}`, 'utf8')))).not.toThrow();
    const id = name.replace(/\.json$/, '');
    const known = [...SONGS.map((song) => song.id), ...songs.map((song) => song.id)];
    // With nothing built the library's own songs are not known: only a built library can say.
    if (index !== null) expect(known).toContain(id);
  });
});
