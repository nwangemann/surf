import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'E major';
const TWELVE = 'I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7';
const BOOGIE = '1-3-5-6-7-6-5-3-';
const CALL =
  "r:16 | r:16 | 5:2 b7:2 1':6 b7:2 5:4 | 3^:4 1:12 | r:16 | r:16 | 1':4 b7:2 5:2 3^:4 5:4 | 1:12 r:4 | 2':6 1':2 b7:8 | 1':4 b7:2 5:2 4:8 | 5:2 b5:2 4:2 3^:2 1:8 | r:4 5:4 b7:4 2':4";
const FULL = ['drums', 'bass', 'guitar', 'keys', 'vocals'] as const;

const HEAD_B: SectionParts = {
  drums: {
    kick: 'X-----o-x-------',
    snare: '----X-------X---',
    hat: 'x-o-x-o-x-o-x-o-',
    fill: { snare: '----x-----x-x-x-' },
  },
  bass: { kind: 'figure', grid: BOOGIE },
  guitar: { kind: 'comp', grid: '--x---x---x---x-', gate: 0.5 },
  keys: { kind: 'comp', grid: 'x-----x-x-----x-', gate: 0.8 },
  vocals: { kind: 'line', motif: CALL },
};

/** The sample pack's acoustic, swung song: a shuffle, a boogie bass, a harmonica. */
export const BLUES: Song = {
  id: 'pack-05-blues',
  title: 'Blues',
  bpm: 96,
  seed: 1005,
  sections: [
    { label: 'intro', key: KEY, chords: 'I7 IV7 I7 V7', roles: ['guitar'], level: 0 },
    { label: 'head', key: KEY, chords: TWELVE, roles: ['drums', 'bass', 'guitar'], level: 1 },
    { label: 'head-b', key: KEY, chords: TWELVE, roles: FULL, level: 2 },
    { label: 'solo', key: KEY, chords: TWELVE, roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
    { label: 'stop', key: KEY, chords: 'I7 IV7 I7 I7', roles: ['vocals'], level: 0 },
    { label: 'stop-b', key: KEY, chords: 'IV7 IV7 I7 I7 V7 IV7 I7 V7', roles: ['bass', 'guitar', 'vocals'], level: 1 },
    { label: 'out-head', key: KEY, chords: TWELVE, roles: FULL, level: 3 },
    { label: 'tag', key: KEY, chords: 'I7 IV7 I7 I7', roles: ['guitar', 'keys'], level: 0 },
  ],
  style: {
    theme: 'blue-hour',
    order: 7,
    artist: 'Surf a Song',
    swing: 0.15,
    kit: 'shuffle',
    patches: { bass: 'upright', keys: 'organ', guitar: 'steel-pluck', vocals: 'reed' },
    gains: { drums: 1.35, bass: 3, keys: 0.8, guitar: 1.1, vocals: 0.25 },
    effects: {
      guitar: [
        { kind: 'drive', amount: 0.25 },
        { kind: 'reverb', size: 0.8, decay: 1.2, mix: 0.25 },
      ],
      vocals: [
        { kind: 'drive', amount: 0.2 },
        { kind: 'drive', amount: 0.2 }, // held down by its peak: its one added drive
        { kind: 'reverb', size: 0.9, decay: 1.4, mix: 0.2 },
      ],
      keys: [{ kind: 'reverb', size: 1, decay: 1.5, mix: 0.15 }],
    },
    parts: {
      intro: {
        guitar: {
          kind: 'line',
          motif: "r:4 5:2 b7:2 1':4 b7:2 5:2 | 4:4 3^:4 1:8 | r:2 1:2 3^:4 5:4 b7:4 | 5:4 b5:2 4:2 2:8",
        },
      },
      head: {
        drums: { kick: 'X-------x-------', snare: '----x-------x---', hat: 'x-o-x-o-x-o-x-o-' },
        bass: { kind: 'figure', grid: BOOGIE },
        guitar: { kind: 'comp', grid: '--x---x---x---x-', gate: 0.5 },
      },
      'head-b': HEAD_B,
      'out-head': HEAD_B,
      solo: {
        drums: {
          kick: 'X-----o-x-----o-',
          snare: '----X-------X---',
          ride: 'x-o-x-o-x-o-x-o-',
          fill: { snare: '----x-----x-x-x-' },
        },
        bass: { kind: 'figure', grid: BOOGIE },
        keys: { kind: 'pad' },
        vocals: {
          kind: 'line',
          motif:
            "5:2 b7:2 1':4 3'^:4 1':4 | 4':6 3'^:2 1':8 | b7:2 1':2 b7:2 5:2 3^:4 5:4 | 1':12 r:4 | 4':2 4':2 3'^:2 1':2 b7:4 1':4 | 6:4 4:4 b7:8 | 5:2 b7:2 1':2 3'^:2 5':4 3'^:4 | 1':8 r:4 5:4 | 2':4 5':4 2':4 b7:4 | 1':4 6:4 4:8 | 5:2 b5:2 4:2 3^:2 1:4 3^:4 | 5:8 2:8",
        },
      },
      stop: {
        vocals: {
          kind: 'line',
          motif: "1:4 3^:4 5:4 b7:4 | 1':6 b7:2 6:4 4:4 | 5:2 b5:2 4:2 3^:2 1:8 | r:8 5,:4 b7,:4",
        },
      },
      'stop-b': {
        bass: { kind: 'figure', grid: '1-------5-------' },
        guitar: { kind: 'comp', grid: 'x-------x-------' },
        vocals: {
          kind: 'line',
          motif:
            "1:8 4:8 | 6:4 4:4 b3:8 | r:4 3^:4 5:8 | 1':12 r:4 | 2':8 b7:8 | 1':4 6:4 4:8 | 5:2 b5:2 4:2 3^:2 1:8 | r:4 5:4 b7:4 2':4",
        },
      },
      tag: {
        guitar: {
          kind: 'line',
          motif: "1':4 b7:2 5:2 3^:4 1:4 | 4:4 6:4 4:8 | 5:2 b5:2 4:2 3^:2 1:8 | 1:16",
        },
        keys: { kind: 'pad' },
      },
    },
    brief: { launches: [1, 2], ribbons: [1, 5], loneSeconds: 8 },
  },
};
