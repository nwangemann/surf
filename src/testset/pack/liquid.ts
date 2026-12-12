import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'C minor';
/** The drop's chords: Cm7, Abmaj7, Eb, Bb. */
const DROP_CHORDS = 'i7 VImaj7 III VII';
/** The calmer turn used under the intro and the break: Cm7, Fm7, Abmaj7, G7. */
const SOFT_CHORDS = 'i7 iv7 VImaj7 V7';

/** A one-bar grid written out `n` times, as a grid of `n` bars. */
function bars(n: number, bar: string): string {
  return Array.from({ length: n }, () => bar).join('|');
}

/** A rolling break: the kick and snare of two-step, with ghost snares and a shuffle of hats. */
const ROLLING = {
  kick: 'X---------x-----|X-----x---x-----',
  snare: '----X-------X---|----X--x----X---',
  ghost: '-------g-g--g--g|-g-----g-g------',
  hat: 'x-xxx-xxx-xxx-xx',
  ride: 'X-------X-------',
};
/** The second drop's variation: the kick walks, the last bar rolls. */
const ROLLING_B = {
  kick: 'X---------x-----|X--x------x-----|X---------x--x--|X-----x---x-----',
  snare: '----X-------X---|----X--x----X---|----X-------X---|----X-----x-X-rr',
  ghost: '-------g-g--g--g|-g-----g-g------|-------g-g--g--g|-g-------g------',
  hat: 'x-xxx-xxx-xxx-xx',
  ride: 'X-------X-------',
};

/** The sub: one long note a chord, gliding to the next. */
const SUB = '1~:16 | 6,~:12 1~:4 | 3~:16 | 7,~:12 5,~:4';
/** The glassy lead over the drop, long breathing notes that lift into each chord. */
const LEAD = "5:6 3':2 1':8 | r:4 3':4 2':4 1':4 | 5':6 3':2 1':8 | 7:4 2':4 5:8";
const LEAD_HIGH = "5':6 3'':2 1'':8 | r:4 3'':4 2'':4 1'':4 | 5'':6 3'':2 1'':8 | 7':4 2'':4 5':8";
const BREAK_LEAD = "5:8 1'~:8 | 6:8 3'~:8 | 5:8 1'~:8 | 7~:8 2':8";

const KEYS_DROP = { kind: 'comp', grid: 'x--x--x---x--x--', gate: 0.8 } as const;

const DROP: SectionParts = {
  drums: ROLLING,
  bass: { kind: 'line', motif: SUB, glide: 0.2 },
  keys: KEYS_DROP,
  vocals: { kind: 'line', motif: LEAD, glide: 0.15 },
};

/**
 * The sample pack's liquid drum and bass, "Liquid": a rolling break with ghost snares
 * and a swung hat shuffle, a sub bass in long gliding swells, Rhodes-like keys and a warm pad, and
 * a glassy lead that breathes over the top. The builds thin the kick and roll the snare into the
 * drops, which are the only places the full break plays.
 */
export const LIQUID: Song = {
  id: 'pack-09-liquid',
  title: 'Liquid',
  bpm: 172,
  seed: 1009,
  sections: [
    { label: 'intro', key: KEY, chords: SOFT_CHORDS, repeat: 3, roles: ['keys', 'synth'], level: 0 },
    { label: 'build', key: KEY, chords: SOFT_CHORDS, repeat: 2, roles: ['drums', 'keys', 'synth'], level: 2 },
    { label: 'drop', key: KEY, chords: DROP_CHORDS, repeat: 6, roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
    { label: 'break', key: KEY, chords: SOFT_CHORDS, repeat: 4, roles: ['keys', 'synth', 'vocals'], level: 0 },
    { label: 'build-b', key: KEY, chords: SOFT_CHORDS, repeat: 2, roles: ['drums', 'bass', 'keys', 'synth'], level: 2 },
    {
      label: 'drop-b',
      key: KEY,
      chords: DROP_CHORDS,
      repeat: 6,
      roles: ['drums', 'bass', 'keys', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'outro', key: KEY, chords: SOFT_CHORDS, repeat: 3, roles: ['keys', 'synth', 'drums'], level: 1 },
  ],
  style: {
    theme: 'canopy',
    order: 10,
    artist: 'Surf a Song',
    kit: 'jungle',
    swing: 0.03,
    patches: { bass: 'sub', keys: 'liquid-keys', synth: 'warm-pad', vocals: 'soft-lead' },
    octaves: { vocals: 4 },
    gains: { drums: 2.2, bass: 0.7, keys: 1.2, synth: 1.6, vocals: 3 },
    effects: {
      drums: [{ kind: 'reverb', size: 0.8, decay: 0.8, mix: 0.1 }],
      bass: [{ kind: 'drive', amount: 0.25 }],
      keys: [
        { kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.18 },
        { kind: 'reverb', size: 1.1, decay: 1.8, mix: 0.25 },
      ],
      synth: [
        { kind: 'duck', depth: 0.5, release: 0.18 },
        { kind: 'reverb', size: 1.4, decay: 2.6, mix: 0.3 },
      ],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.4, mix: 0.3 },
        { kind: 'reverb', size: 1.3, decay: 2.4, mix: 0.3 },
      ],
    },
    parts: {
      intro: {
        keys: { kind: 'comp', grid: 'x-----x-----x---', gate: 0.9 },
        synth: { kind: 'pad' },
      },
      build: {
        drums: {
          hat: 'x-x-x-x-x-x-x-x-',
          ghost: '-------g-g-----g',
          snare: [bars(2, '----g-------g---'), bars(1, '----g-------g---'), 'g-g-g-g-gggggggg'].join('|') + '|----------------|----------------|----g-g-g-g-g-g-|rrrrrrrrtttttttt',
          kick: `${bars(6, '----------------')}|X-x-------x-----|X---------------`,
        },
        keys: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-', gate: 0.5 },
        synth: { kind: 'pad' },
      },
      drop: DROP,
      break: {
        keys: { kind: 'comp', grid: 'x---------------', gate: 0.95 },
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: BREAK_LEAD, glide: 0.25 },
      },
      'build-b': {
        drums: {
          hat: 'x-x-x-x-x-x-x-x-',
          ghost: '-------g-g-----g',
          snare: `${bars(4, '----g-------g---')}|${bars(2, 'g-g-g-g-g-g-g-g-')}|----g-g-g-g-g-g-|rrrrrrrrtttttttt`,
          kick: `${bars(6, '----------------')}|X-x-------x-----|X---------------`,
        },
        bass: { kind: 'line', motif: '1~:16 | 1~:16', glide: 0.3 },
        keys: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-', gate: 0.5 },
        synth: { kind: 'pad' },
      },
      'drop-b': {
        ...DROP,
        drums: ROLLING_B,
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: LEAD_HIGH, glide: 0.15 },
      },
      outro: {
        drums: { kick: 'X---------x-----', snare: '----x-------x---', hat: 'x-x-x-x-x-x-x-x-' },
        keys: { kind: 'comp', grid: 'x-----x-----x---', gate: 0.9 },
        synth: { kind: 'pad' },
      },
    },
    brief: { launches: [2, 3], ribbons: [1, 5], loneSeconds: 0 },
  },
};
