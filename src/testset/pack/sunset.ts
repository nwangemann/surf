import type { Song } from '../song.ts';

const KEY = 'Db major';
const CHORUS = 'IVmaj7 V7 iii7 vi7 ii7 V7 Imaj7 Imaj7';
const FULL = ['drums', 'bass', 'keys', 'synth', 'vocals'] as const;

/** The sample pack's calm song: electric piano, a round bass, a whistled hook. */
export const SUNSET: Song = {
  id: 'pack-01-sunset',
  title: 'Sunset',
  bpm: 104,
  seed: 1001,
  sections: [
    { label: 'intro', key: KEY, chords: 'Imaj7 vi7 IVmaj7 V7', repeat: 2, roles: ['keys'], level: 0 },
    { label: 'verse-a', key: KEY, chords: 'Imaj7 vi7 IVmaj7 V7', repeat: 2, roles: ['drums', 'bass', 'keys'], level: 1 },
    { label: 'lift', key: KEY, chords: 'ii7 V7 iii7 vi7', roles: ['drums', 'bass', 'keys', 'synth'], level: 2 },
    { label: 'chorus', key: KEY, chords: CHORUS, roles: FULL, level: 3 },
    { label: 'drift', key: KEY, chords: 'IVmaj7 Imaj7 IVmaj7 Imaj7', repeat: 2, roles: ['synth', 'vocals'], level: 0 },
    { label: 'verse-b', key: KEY, chords: 'Imaj7 vi7 IVmaj7 V7', repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 2 },
    { label: 'build', key: KEY, chords: 'ii7 iii7 IVmaj7 V7', roles: FULL, level: 2 },
    { label: 'chorus', key: KEY, chords: CHORUS, repeat: 2, roles: FULL, level: 3 },
    { label: 'outro', key: KEY, chords: 'IVmaj7 Imaj7 IVmaj7 Imaj7', repeat: 2, roles: ['keys', 'vocals'], level: 0 },
  ],
  style: {
    theme: 'sunset',
    order: 4,
    artist: 'Surf a Song',
    kit: 'soft',
    patches: { bass: 'round-bass', keys: 'epiano', synth: 'warm-pad', vocals: 'whistle' },
    octaves: { vocals: 5 },
    gains: { drums: 0.9, bass: 1, keys: 0.7, synth: 0.5, vocals: 0.8 },
    effects: {
      keys: [{ kind: 'reverb', size: 1, decay: 1.6, mix: 0.18 }],
      synth: [
        { kind: 'duck', depth: 0.5, release: 0.25 },
        { kind: 'reverb', size: 1.2, decay: 2.2, mix: 0.25 },
      ],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.2 },
        { kind: 'reverb', size: 1, decay: 1.8, mix: 0.2 },
      ],
    },
    parts: {
      intro: { keys: { kind: 'comp', grid: 'x---------x-----' } },
      'verse-a': {
        drums: { kick: 'X-------x-x-----', clap: '----x-------x---', shaker: 'o-o-o-o-o-o-o-o-' },
        bass: { kind: 'figure', grid: '1-------1-----5-' },
        keys: { kind: 'comp', grid: 'x-----x---x-----' },
      },
      lift: {
        drums: { kick: 'X-------x-x-----', clap: '----x-------x---', shaker: 'ogogogogogogogog' },
        bass: { kind: 'figure', grid: '1-----1-5-----1-' },
        keys: { kind: 'comp', grid: 'x--x--x---x--x--' },
        synth: { kind: 'pad' },
      },
      chorus: {
        drums: {
          kick: 'X---x---X---x---',
          clap: '----X-------X---',
          shaker: 'ogogogogogogogog',
          openhat: '--o---o---o---o-',
        },
        bass: { kind: 'figure', grid: '1--1--5-1--1--8-' },
        keys: { kind: 'comp', grid: 'x--x--x-x--x--x-' },
        synth: { kind: 'pad' },
        vocals: {
          kind: 'line',
          motif:
            "6:6 5:2 4:4 6:4 | 5:6 7:2 2':8 | 7:6 5:2 3:8 | 3:4 5:4 6:8 | 6:6 4:2 2:4 4:4 | 5:6 4:2 2:8 | 3:4 2:4 1:8 | 1:8 r:8",
        },
      },
      drift: {
        synth: { kind: 'pad' },
        vocals: {
          kind: 'line',
          motif: "6:8 5:8 | 5:12 3:4 | 4:8 6:8 | 5:16 | 6:8 1':8 | 7:12 5:4 | 6:8 4:8 | 3:16",
        },
      },
      'verse-b': {
        drums: { kick: 'X-----x-x-------', clap: '----x-------x---', shaker: 'o-o-o-o-o-o-o-o-' },
        bass: { kind: 'figure', grid: '1-------1---5-3-' },
        keys: { kind: 'comp', grid: 'x-----x---x-----' },
        vocals: {
          kind: 'line',
          motif:
            "r:4 3:4 5:4 3:4 | 1:8 r:4 6,:4 | 1:4 4:4 6:8 | 5:12 r:4 | r:4 3:4 5:4 1':4 | 6:8 r:4 3:4 | 4:4 6:4 1':8 | 7:8 2':8",
        },
      },
      build: {
        drums: {
          kick: 'X---x---X---x---',
          clap: '----x-------x---|----x-------x-x-|----x---x---x-x-|x-x-x-x-xxxxxxxx',
          shaker: 'ogogogogogogogog',
        },
        bass: { kind: 'figure', grid: '1-1-1-1-1-1-1-1-' },
        keys: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-' },
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: "5:16 | 5:16 | 6:16 | 7:8 2':8" },
      },
      outro: {
        keys: { kind: 'comp', grid: 'x---------------' },
        vocals: {
          kind: 'line',
          motif: '6:8 5:8 | 3:16 | 4:8 3:8 | 1:16 | 6:8 5:8 | 3:16 | 2:8 3:8 | 1:16',
        },
      },
    },
    brief: { launches: [1, 2], ribbons: [1, 5], loneSeconds: 15 },
  },
};
