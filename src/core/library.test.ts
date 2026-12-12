import { describe, expect, it } from 'vitest';
import {
  BUILT_IN,
  byOrder,
  intensityFor,
  lengthLabel,
  mergeIndex,
  removedSongs,
  songIdOf,
  songList,
  type SongEntry,
} from './library';

const rush: SongEntry = {
  id: 'synth-02-rush',
  title: 'Rush',
  artist: 'Synthetic',
  durationSec: 71,
  intensities: [0, 1, 2],
};

describe('the library', () => {
  it('is the built-in ride alone when no list was written', () => {
    expect(songList(null)).toEqual([BUILT_IN]);
    expect(songList('<!doctype html>')).toEqual([BUILT_IN]);
    expect(songList([])).toEqual([BUILT_IN]);
  });

  it('takes the songs of a list in order and leaves out what is not a song', () => {
    const list = songList([
      rush,
      { id: '../etc', title: 'x', durationSec: 3, intensities: [1] },
      { id: 'no-rides', title: 'x', durationSec: 3, intensities: [] },
      { id: 'no-length', title: 'x', intensities: [1] },
      { ...rush, title: 'Rush again' },
      { id: 'odd', title: 'Odd', durationSec: 10, intensities: [2, 7, 0] },
      null,
    ]);
    expect(list.map((song) => song.id)).toEqual(['synth-02-rush', 'odd']);
    expect(list[1]?.intensities).toEqual([0, 2]);
    expect(list[1]?.artist).toBe('');
  });

  it('rides a song at the nearest intensity it was built at', () => {
    expect(intensityFor(rush, 2)).toBe(2);
    expect(intensityFor(BUILT_IN, 0)).toBe(1);
    expect(intensityFor(BUILT_IN, 2)).toBe(1);
    expect(intensityFor({ ...rush, intensities: [0, 2] }, 1)).toBe(0);
  });

  it('writes a length as minutes and seconds', () => {
    expect(lengthLabel(98)).toBe('1:38');
    expect(lengthLabel(60.4)).toBe('1:00');
    expect(lengthLabel(5)).toBe('0:05');
  });

  it('puts newly built songs into a list, replacing a song where it stood', () => {
    const merged = mergeIndex([BUILT_IN, rush, 'junk'], [{ ...rush, title: 'Rush 2' }]);
    expect(merged.map((song) => song.title)).toEqual(['Sunrise', 'Rush 2']);
    expect(mergeIndex(undefined, [rush])).toEqual([rush]);
  });

  it('finds the listed songs the repository no longer has, and keeps recordings', () => {
    const jazz = { ...rush, id: 'pack-06-jazz' };
    const jungle = { ...rush, id: 'pack-09-jungle' };
    const live = { ...rush, id: 'gd1977-05-08d01t02' };
    const old = { ...rush, id: 'my-old-song' };
    const removed = removedSongs(
      [BUILT_IN, rush, jazz, jungle, live, old],
      [BUILT_IN.id, rush.id],
      ['pack-06-jazz', 'my-old-song'],
    );
    expect(removed.map((song) => song.id)).toEqual([
      'pack-06-jazz',
      'pack-09-jungle',
      'my-old-song',
    ]);
  });

  it("reads a song's theme and place, and orders the library by place, then id, with the unplaced songs last", () => {
    const blues = { ...rush, id: 'pack-05-blues', theme: 'blue-hour', order: 5 };
    const sunset = { ...rush, id: 'pack-01-sunset', theme: 'sunset', order: 1 };
    const merged = mergeIndex([{ ...blues, order: 'x' }], [sunset]);
    expect(merged[0]).toEqual({ ...rush, id: 'pack-05-blues', theme: 'blue-hour' });
    expect(byOrder([blues, sunset, rush, BUILT_IN]).map((song) => song.id)).toEqual([
      'pack-01-sunset',
      'pack-05-blues',
      BUILT_IN.id,
      'synth-02-rush',
    ]);
  });
});

describe('a song\u2019s id from its file name', () => {
  it('is plain: lower case, hyphens, nothing else', () => {
    expect(songIdOf('01 Scarlet Begonias (Live)')).toBe('01-scarlet-begonias-live');
    expect(songIdOf('Café_del_Mar')).toBe('cafe-del-mar');
    expect(songIdOf('synth-01-sunrise')).toBe('synth-01-sunrise');
    expect(songIdOf('***')).toBe('song');
  });
});
