import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'F minor';
const DROP_CHORDS = 'i7 i7 VImaj7 VImaj7 iv7 iv7 VII VII';

const BUILD: SectionParts = {
  drums: {
    hat: 'o-o-o-o-o-o-o-o-',
    snare: '----------------|----------------|----x-------x---|x-x-x-x-xxxxxxxx',
  },
  keys: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-' },
  synth: { kind: 'pad' },
};

const DROP: SectionParts = {
  drums: {
    kick: 'X---------x-----|X---------x--x--',
    snare: '----X-------X---',
    ghost: '-------g-g------',
    hat: 'x-o-x-o-x-o-x-oo',
    ride: 'X-------X-------',
  },
  bass: {
    kind: 'figure',
    grid: '1---------------|1-----------5---|1---------------|1---------3-5---',
    gate: 1,
  },
  keys: { kind: 'comp', grid: 'x--x--x---x--x--' },
  vocals: {
    kind: 'line',
    motif:
      "5:6 3:2 1:8 | r:4 1:4 3:4 5:4 | 6:6 5:2 3:8 | r:8 3:4 5:4 | 4:6 6:2 1':8 | r:4 6:4 4:4 1:4 | 7:6 5:2 2':8 | 2':4 7:4 5:8",
  },
};

/** The sample pack's fast song: a two-step break, a Reese bass, liquid keys. */
export const DNB: Song = {
  id: 'pack-10-dnb',
  title: 'Drum and bass',
  bpm: 174,
  seed: 1010,
  sections: [
    { label: 'intro', key: KEY, chords: 'i7 i7 VImaj7 VImaj7', repeat: 4, roles: ['keys', 'synth'], level: 0 },
    { label: 'build', key: KEY, chords: 'iv7 iv7 V7 V7', repeat: 2, roles: ['drums', 'keys', 'synth'], level: 2 },
    { label: 'drop', key: KEY, chords: DROP_CHORDS, repeat: 4, roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
    { label: 'break', key: KEY, chords: 'VImaj7 VII i7 i7', repeat: 4, roles: ['keys', 'synth', 'vocals'], level: 0 },
    { label: 'build-b', key: KEY, chords: 'iv7 iv7 V7 V7', repeat: 2, roles: ['drums', 'bass', 'keys', 'synth'], level: 2 },
    { label: 'drop-b', key: KEY, chords: DROP_CHORDS, repeat: 4, roles: ['drums', 'bass', 'keys', 'synth', 'vocals'], level: 3 },
    { label: 'outro', key: KEY, chords: 'i7 i7 i7 i7', repeat: 2, roles: ['drums', 'bass', 'keys'], level: 1 },
  ],
  style: {
    theme: 'night-drive',
    order: 2,
    artist: 'Surf a Song',
    kit: 'two-step',
    patches: { bass: 'reese', keys: 'liquid-keys', synth: 'night-pad', vocals: 'soft-lead' },
    gains: { drums: 2, bass: 0.5, keys: 0.8, synth: 1.2, vocals: 1.5 },
    effects: {
      bass: [{ kind: 'drive', amount: 0.4 }],
      keys: [{ kind: 'reverb', size: 1, decay: 1.4, mix: 0.2 }],
      synth: [
        { kind: 'duck', depth: 0.6, release: 0.18 },
        { kind: 'reverb', size: 1.3, decay: 2.4, mix: 0.3 },
      ],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.35, mix: 0.25 },
        { kind: 'reverb', size: 1, decay: 1.8, mix: 0.25 },
      ],
    },
    parts: {
      intro: { keys: { kind: 'comp', grid: 'x-----x-----x---' }, synth: { kind: 'pad' } },
      build: BUILD,
      drop: DROP,
      break: {
        keys: { kind: 'comp', grid: 'x---------------' },
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: "6:16 | 7:12 5:4 | 5:16 | 1':8 5:8" },
      },
      'build-b': { ...BUILD, bass: { kind: 'figure', grid: '1-1-1-1-1-1-1-1-' } },
      'drop-b': { ...DROP, synth: { kind: 'pad' } },
      outro: {
        drums: { kick: 'X---------x-----', snare: '----x-------x---', hat: 'o-o-o-o-o-o-o-o-' },
        bass: { kind: 'figure', grid: '1---------------', gate: 1 },
        keys: { kind: 'comp', grid: 'x-----x-----x---' },
      },
    },
    brief: { launches: [1, 2], ribbons: [2, 5], loneSeconds: 0 },
  },
};
