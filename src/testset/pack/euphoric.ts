import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'A minor';
/** One progression all through: Am F C G. */
const PROG = 'i VI III VII';

/** A one-bar grid written out `n` times, as a grid of `n` bars. */
function bars(n: number, bar: string): string {
  return Array.from({ length: n }, () => bar).join('|');
}

/** The lead over the drop, chord tones on the strong steps, gliding up into each long note. */
const LEAD = "5:3 1':3 5:2 3'~:6 2':2 | 1':3 6:3 1':2 3'~:8 | 5:3 3:3 5:2 7~:6 1':2 | 7:4 5:4 2'~:8";
/** `LEAD` an octave up, for drop-b. */
const LEAD_HIGH =
  "5':3 1'':3 5':2 3''~:6 2'':2 | 1'':3 6':3 1'':2 3''~:8 | 5':3 3':3 5':2 7'~:6 1'':2 | 7':4 5':4 2''~:8";
/** The lead's first, slow statement over the piano in the breakdown. */
const BREAK_LEAD = "5:8 1'~:8 | 6:8 1':8 | 5:8 3'~:8 | 2':8 7~:8";

const DROP_DRUMS = {
  kick: 'X---X---X---X---',
  clap: '----X-------X---',
  openhat: '--o---o---o---o-',
  hat: '-g-g-g-g-g-g-g-g',
};
/** The bass rolls three sixteenths after every kick, ducked under it. */
const ROLL = { kind: 'figure', grid: '-118-118-118-118', gate: 0.7 } as const;
const STABS = { kind: 'comp', grid: '--X---X---X---X-|--X---X---X-X-X-', gate: 0.7 } as const;
const PIANO = { kind: 'comp', grid: 'X-------x---x---', gate: 0.95 } as const;

const DROP: SectionParts = {
  drums: DROP_DRUMS,
  bass: ROLL,
  synth: STABS,
  vocals: { kind: 'line', motif: LEAD, glide: 0.12 },
};

/**
 * The sample pack's festival EDM, "Euphoric": a night that ends in sunrise. Four on
 * the floor, a bass rolling off the beat, a supersaw stab with the deepest duck in the pack, a
 * piano alone in a long breakdown and a soaring saw lead. The builds lose their kick, roll their
 * snares faster, open the stabs' filter and lift a riser, written quieter than the drops they lead
 * into and ending on an empty beat; the second build is the longest in the pack, and its drop the
 * biggest, with the piano under it and the lead an octave up.
 */
export const EUPHORIC: Song = {
  id: 'pack-07-euphoric',
  title: 'Euphoric',
  bpm: 128,
  seed: 1007,
  sections: [
    { label: 'intro', key: KEY, chords: PROG, repeat: 2, roles: ['drums', 'synth'], level: 1 },
    { label: 'build', key: KEY, chords: PROG, repeat: 2, roles: ['drums', 'synth'], level: 2 },
    { label: 'drop', key: KEY, chords: PROG, repeat: 4, roles: ['drums', 'bass', 'synth', 'vocals'], level: 3 },
    { label: 'break', key: KEY, chords: PROG, repeat: 2, roles: ['keys'], level: 0 },
    { label: 'break-b', key: KEY, chords: PROG, repeat: 2, roles: ['keys', 'vocals'], level: 1 },
    { label: 'build-b', key: KEY, chords: PROG, repeat: 4, roles: ['drums', 'synth'], level: 2 },
    {
      label: 'drop-b',
      key: KEY,
      chords: PROG,
      repeat: 4,
      roles: ['drums', 'bass', 'keys', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'outro', key: KEY, chords: PROG, repeat: 2, roles: ['drums', 'synth'], level: 1 },
  ],
  style: {
    theme: 'daybreak',
    order: 1,
    artist: 'Surf a Song',
    kit: 'edm',
    patches: { bass: 'roll-bass', keys: 'soft-piano', synth: 'supersaw', vocals: 'lead-saw' },
    octaves: { bass: 2, keys: 4, synth: 4, vocals: 3 },
    gains: { drums: 0.96, bass: 1.6, keys: 1.43, synth: 3.16, vocals: 2.6 },
    effects: {
      bass: [{ kind: 'duck', depth: 0.8, release: 0.12 }],
      keys: [{ kind: 'reverb', size: 1.3, decay: 2.4, mix: 0.3 }],
      synth: [
        { kind: 'duck', depth: 0.9, release: 0.28 },
        { kind: 'reverb', size: 1.2, decay: 2, mix: 0.22 },
      ],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.35, mix: 0.22 },
        { kind: 'reverb', size: 1.3, decay: 2.2, mix: 0.25 },
      ],
    },
    parts: {
      intro: {
        drums: { kick: 'X---X---X---X---', hat: '--x---x---x---x-' },
        synth: { kind: 'pad', open: { from: 250, to: 2500 } },
      },
      build: {
        drums: {
          kick: `${bars(4, 'X---X---X---X---')}|${bars(4, '----------------')}`,
          snare: [
            bars(2, 'g---g---g---g---'),
            bars(2, 'o-o-o-o-o-o-o-o-'),
            bars(2, 'oooooooooooooooo'),
            'rrrrrrrrrrrrrrrr',
            'tttttttttttt----',
          ].join('|'),
          hat: `${bars(6, '--x---x---x---x-')}|${bars(2, '----------------')}`,
        },
        riser: { from: 400, to: 7000, level: 0.12, stopBeats: 1 },
        synth: {
          kind: 'comp',
          grid: `${bars(7, 'x-x-x-x-x-x-x-x-')}|x-x-x-x-x-x-----`,
          gate: 0.45,
          open: { from: 300, to: 7000 },
        },
      },
      drop: DROP,
      break: { keys: PIANO },
      'break-b': { keys: PIANO, vocals: { kind: 'line', motif: BREAK_LEAD, glide: 0.2, open: { from: 600, to: 5000 } } },
      'build-b': {
        drums: {
          kick: `${bars(8, 'X---X---X---X---')}|${bars(8, '----------------')}`,
          snare: [
            bars(4, 'g-------g-------'),
            bars(4, 'g---g---g---g---'),
            bars(4, 'o-o-o-o-o-o-o-o-'),
            bars(2, 'oooooooooooooooo'),
            'rrrrrrrrrrrrrrrr',
            'tttttttttttt----',
          ].join('|'),
          hat: `${bars(12, '--x---x---x---x-')}|${bars(4, '----------------')}`,
        },
        riser: { from: 250, to: 9000, level: 0.15, stopBeats: 1 },
        synth: {
          kind: 'comp',
          grid: [
            bars(4, 'x-------x-------'),
            bars(4, 'x---x---x---x---'),
            bars(7, 'x-x-x-x-x-x-x-x-'),
            'x-x-x-x-x-x-----',
          ].join('|'),
          gate: 0.45,
          open: { from: 250, to: 9000 },
        },
      },
      'drop-b': {
        ...DROP,
        drums: { ...DROP_DRUMS, hat: '-x-x-x-x-x-x-x-x', ride: 'X-------x-------' },
        // The piano under the drop: the fifth role.
        keys: { kind: 'comp', grid: 'X-------X-------', gate: 0.9 },
        vocals: { kind: 'line', motif: LEAD_HIGH, glide: 0.12 },
      },
      outro: {
        drums: { kick: `${bars(7, 'X---X---X---X---')}|X---------------`, hat: '--x---x---x---x-' },
        // The filter closing as the song ends.
        synth: { kind: 'pad', open: { from: 5000, to: 250 } },
      },
    },
    brief: { launches: [2, 3], ribbons: [1, 5], loneSeconds: 8 },
  },
};
