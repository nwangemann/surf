import { describe, expect, it } from 'vitest';
import { lengthProblem, openedFileName, ownEntry, ownIdOf, ownSongList, titleOf } from './ownSongs';

describe('a recording offered as an own song', () => {
  it('is taken from 45 seconds to 8 minutes, and refused outside with a plain reason', () => {
    expect(lengthProblem(44.9)).toMatch(/too short.*45 seconds/);
    expect(lengthProblem(45)).toBeNull();
    expect(lengthProblem(480)).toBeNull();
    expect(lengthProblem(480.5)).toMatch(/too long.*8 minutes/);
    expect(lengthProblem(Number.NaN)).toMatch(/too short/);
  });

  it('is called after its file', () => {
    expect(titleOf('Dark_Star  (live).flac')).toBe('Dark Star (live)');
    expect(titleOf('.mp3')).toBe('My song');
    expect(titleOf('no ending')).toBe('no ending');
  });

  it('gets an id of its own', () => {
    expect(ownIdOf('Dark Star.mp3', [])).toBe('own-dark-star');
    expect(ownIdOf('Dark Star.mp3', ['own-dark-star', 'own-dark-star-2'])).toBe('own-dark-star-3');
    expect(ownIdOf('é'.repeat(200) + '.wav', []).length).toBeLessThanOrEqual(60);
  });
});

describe('the own songs the device kept', () => {
  it('are read as untrusted data', () => {
    const kept = [
      ownEntry('own-a', 'A', 100),
      { id: 'synth-01-sunrise', title: 'Not own', durationSec: 98 },
      { id: 'own-b', title: '', durationSec: 98 },
      { id: 'own-c', title: 'C', durationSec: 0 },
      ownEntry('own-a', 'Again', 100),
      null,
    ];
    expect(ownSongList(kept)).toEqual([ownEntry('own-a', 'A', 100)]);
    expect(ownSongList('nothing')).toEqual([]);
  });
});

describe('a file the phone hands the app by its address', () => {
  it('is named after the last part of the address, unescaped', () => {
    expect(openedFileName('file:///private/var/Documents/Inbox/My%20Tune.mp3')).toBe('My Tune.mp3');
    expect(openedFileName('content://media/external/audio/media/42')).toBe('42');
    expect(
      openedFileName(
        'content://com.android.providers.downloads.documents/document/raw%3A%2Fstorage%2Femulated%2F0%2FDownload%2Fsong.m4a',
      ),
    ).toBe('song.m4a');
    expect(openedFileName('file:///a/b/bad%ZZname.wav?x=1')).toBe('bad%ZZname.wav');
    expect(openedFileName('file:///a/b/')).toBe('My song');
  });

  it('is not taken from any other kind of address', () => {
    expect(openedFileName('https://example.com/song.mp3')).toBeNull();
    expect(openedFileName('surfasong://open?x=1')).toBeNull();
    expect(openedFileName('')).toBeNull();
  });
});
