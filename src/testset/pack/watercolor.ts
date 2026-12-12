import type { Song } from '../song.ts';

const KEY = 'G lydian';
/** The lydian sway: G major seven to A major, the raised fourth in the second chord. */
const SWAY = 'Imaj7 II Imaj7 II';
const VERSE = 'Imaj7 II vii iii7';
const FULL = ['drums', 'bass', 'keys', 'synth', 'vocals'] as const;

/**
 * The sample pack's drifting song: a soft piano, a slow triangle pad, a sine-and-
 * triangle bass and a breathy flute, no drums for its first 36 bars, then brushes into one build
 * and the single peak. The drumless part changes section every four or eight bars.
 */
export const WATERCOLOR: Song = {
  id: 'pack-02-watercolor',
  title: 'Watercolor',
  bpm: 92,
  seed: 1002,
  sections: [
    { label: 'intro', key: KEY, chords: SWAY, roles: ['keys'], level: 0 },
    { label: 'bloom', key: KEY, chords: SWAY, repeat: 2, roles: ['keys', 'synth'], level: 1 },
    { label: 'verse', key: KEY, chords: VERSE, repeat: 2, roles: ['bass', 'keys', 'synth', 'vocals'], level: 1 },
    { label: 'clearing', key: KEY, chords: 'Imaj7 II', repeat: 2, roles: ['vocals'], level: 0 },
    { label: 'verse-b', key: KEY, chords: VERSE, repeat: 2, roles: ['bass', 'keys', 'vocals'], level: 2 },
    { label: 'still', key: KEY, chords: SWAY, roles: ['keys', 'synth'], level: 0 },
    { label: 'swell', key: KEY, chords: 'vi7 Vmaj7 vi7 II', repeat: 2, roles: FULL, level: 2 },
    { label: 'crest', key: KEY, chords: 'Imaj7 II iii7 Vmaj7', repeat: 2, roles: FULL, level: 3 },
    { label: 'after', key: KEY, chords: SWAY, roles: ['drums', 'keys', 'synth'], level: 1 },
    { label: 'outro', key: KEY, chords: 'Imaj7 II Imaj7 Imaj7', roles: ['keys', 'vocals'], level: 0 },
  ],
  style: {
    theme: 'dawn-mist',
    order: 3,
    artist: 'Surf a Song',
    kit: 'brush',
    patches: { bass: 'soft-bass', keys: 'soft-piano', synth: 'mist-pad', vocals: 'flute' },
    octaves: { vocals: 5 },
    // Tuned by the mix shares in one move from a first guess (drums 1.2, keys 0.9), under
    // which the brushes took 2.9 % and the piano 55 %.
    gains: { drums: 1.7, bass: 1, keys: 0.75, synth: 0.6, vocals: 1 },
    effects: {
      keys: [{ kind: 'reverb', size: 1.4, decay: 2.8, mix: 0.3 }],
      synth: [{ kind: 'reverb', size: 1.6, decay: 3.5, mix: 0.4 }],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.35, mix: 0.25 },
        { kind: 'reverb', size: 1.5, decay: 3.2, mix: 0.35 },
      ],
      drums: [{ kind: 'reverb', size: 1.2, decay: 2, mix: 0.2 }],
    },
    parts: {
      intro: { keys: { kind: 'comp', grid: 'x-------x---x---' } },
      bloom: { keys: { kind: 'comp', grid: 'x-------x-------' }, synth: { kind: 'pad' } },
      verse: {
        bass: { kind: 'figure', grid: '1-------5-------' },
        keys: { kind: 'figure', grid: '1---5---8---5---', gate: 0.9 },
        synth: { kind: 'pad' },
        vocals: {
          kind: 'line',
          motif: '5:8 4:4 3:4 | 2:12 3:4 | 4:8 3:4 2:4 | 3:16 | 5:4 6:4 7:8 | 6:8 4:8 | 4:6 5:2 4:4 2:4 | 3:16',
        },
      },
      clearing: { vocals: { kind: 'line', motif: "1':8 7:8 | 6:12 4:4 | 5:8 3:8 | 2:16" } },
      'verse-b': {
        bass: { kind: 'figure', grid: '1-------1---5---' },
        keys: { kind: 'comp', grid: 'x---x---x-------' },
        vocals: {
          kind: 'line',
          motif:
            "r:4 3:4 4:4 5:4 | 6:12 r:4 | r:4 4:4 3:4 2:4 | 3:16 | r:4 5:4 6:4 7:4 | 1':8 6:8 | 4:12 2:4 | 3:16",
        },
      },
      still: { keys: { kind: 'comp', grid: 'x---------------' }, synth: { kind: 'pad' } },
      swell: {
        drums: {
          kick: 'X-------x-------',
          snare: '----x-------x---|----x-------x---|----x-------x-x-|----x---x---x-xx',
          shaker: 'o-o-o-o-o-o-o-o-|o-o-o-o-o-o-o-o-|ogogogogogogogog|ogogogogogogogog',
        },
        bass: { kind: 'figure', grid: '1---1---5---1---' },
        keys: { kind: 'figure', grid: '1-3-5-8-5-3-1-3-', gate: 0.7 },
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: "5:16 | 6:16 | 7:16 | 2':8 3':8" },
      },
      crest: {
        drums: {
          kick: 'X-----x-X-------',
          snare: '----X-------X---',
          shaker: 'ogogogogogogogog',
          ride: 'x---x---x---x---',
        },
        bass: { kind: 'figure', grid: '1--1--5-1---5---' },
        keys: { kind: 'comp', grid: 'x--x--x-x--x--x-' },
        synth: { kind: 'pad' },
        vocals: {
          kind: 'line',
          motif:
            "3:6 4:2 5:8 | 6:6 5:2 4:8 | 3:4 5:4 7:8 | 6:8 5:8 | 3:6 4:2 5:4 1':4 | 2':8 6:8 | 7:4 5:4 3:8 | 5:16",
        },
      },
      after: {
        drums: { kick: 'X---------------', shaker: 'o---o---o---o---' },
        keys: { kind: 'comp', grid: 'x-------x-------' },
        synth: { kind: 'pad' },
      },
      outro: {
        keys: { kind: 'comp', grid: 'x---------------' },
        vocals: { kind: 'line', motif: '5:8 4:8 | 2:16 | 3:8 2:8 | 1:16' },
      },
    },
    brief: { launches: [1, 2], ribbons: [1, 5], loneSeconds: 12 },
  },
};
