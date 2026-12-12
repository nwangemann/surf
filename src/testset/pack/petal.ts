import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'F major';
const STROLL = 'I IV I V';
const TUNE = 'I V vi IV';
const PARADE_CHORDS = 'I V vi IV I V IV I';
const ROLL_CHORDS = 'ii V ii V';

/** The kalimba's broken triad in eighths. */
const KALIMBA = { kind: 'figure', grid: '1-5-8-5-3-5-8-5-', gate: 0.5 } as const;
/** The nylon guitar, fingerpicked. */
const NYLON = { kind: 'figure', grid: '1-35-35-1-35-35-', gate: 0.6 } as const;
/** The guitar's chords on two and four. */
const PAH = { kind: 'comp', grid: '----x-------x---', gate: 0.3 } as const;
/** The tuba's oom-pah: root and fifth. */
const OOM = { kind: 'figure', grid: '1-------5-------', gate: 0.5 } as const;
const OOM_PARADE = { kind: 'figure', grid: '1---5---1---5---', gate: 0.5 } as const;

const HOOK =
  "1:2 3:2 5:4 3:2 5:2 1':4 | 7:2 6:2 5:4 r:8 | 6:2 5:2 4:4 2:2 4:2 6:4 | 5:12 r:4 | " +
  "1:2 3:2 5:4 3:2 5:2 1':4 | 2':2 1':2 7:4 6:4 7:4 | 1':4 5:4 3:4 2:4 | 1:12 r:4";

const MARCH = {
  kick: 'X-------x-------',
  snare: '----X-------X--x',
  shaker: 'x-x-x-x-x-x-x-x-',
};

const PARADE_DRUMS = {
  kick: 'X-------X-------',
  snare: '----X--x----X-xx|----X--x----X---|----X--x----X-xx|----X---rrrrX---',
  shaker: 'x-xxx-xxx-xxx-xx',
  ride: 'X---------------|----------------|----------------|----------------',
};

/**
 * Four bars of build into a parade: the snare swells from ghost strokes to a soft buzz and the
 * marimba climbs to the octave. Kept softer than the parade (kick on one and three, nothing in
 * sixteenths but the last bar's snare), so the parade's first beat is a clear leap.
 */
const ROLL: SectionParts = {
  drums: {
    kick: 'X---------------|X-------X-------|X-------X-------|X-------X-------',
    snare: 'g---g---g---g---|o-o-o-o-o-o-o-o-|o-o-o-o-o-o-o-o-|oooooooooooooooo',
  },
  bass: { kind: 'figure', grid: '1---1---1---1---', gate: 0.5 },
  synth: {
    kind: 'figure',
    grid: '5-5-5-5-5-5-5-5-|5-5-5-5-5-5-5-5-|5-5-5-5-5-5-5-5-|8-8-8-8-8-8-8-8-',
    gate: 0.5,
  },
};

const PARADE: SectionParts = {
  drums: PARADE_DRUMS,
  bass: OOM_PARADE,
  keys: KALIMBA,
  guitar: NYLON,
  synth: { kind: 'comp', grid: '--x---x---x---x-', gate: 0.25 },
  vocals: { kind: 'line', motif: HOOK },
};

/**
 * The sample pack's flower-petal song, "Petal Parade": a small parade through a spring
 * meadow. Plucked and struck instruments only (kalimba, nylon guitar, a bright marimba, a music
 * box) over an oom-pah tuba and a light marching kit, every part in short notes, triads only. The
 * instruments join one at a time, all six march together in the two parades, and they leave one
 * at a time.
 */
export const PETAL: Song = {
  id: 'pack-03-petal',
  title: 'Petal Parade',
  bpm: 118,
  seed: 1003,
  sections: [
    { label: 'intro', key: KEY, chords: STROLL, roles: ['keys'], level: 0 },
    { label: 'gather', key: KEY, chords: STROLL, roles: ['keys', 'guitar'], level: 1 },
    { label: 'march', key: KEY, chords: TUNE, roles: ['drums', 'bass', 'keys', 'guitar'], level: 1 },
    { label: 'tune', key: KEY, chords: TUNE, repeat: 2, roles: ['drums', 'bass', 'keys', 'guitar', 'vocals'], level: 2 },
    { label: 'roll', key: KEY, chords: ROLL_CHORDS, roles: ['drums', 'bass', 'synth'], level: 2 },
    {
      label: 'parade',
      key: KEY,
      chords: PARADE_CHORDS,
      repeat: 2,
      roles: ['drums', 'bass', 'keys', 'guitar', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'garden', key: KEY, chords: 'IV I IV V', repeat: 2, roles: ['keys', 'vocals'], level: 0 },
    { label: 'bloom', key: KEY, chords: 'vi IV I V', roles: ['synth'], level: 0 },
    { label: 'roll-b', key: KEY, chords: ROLL_CHORDS, roles: ['drums', 'bass', 'guitar', 'synth'], level: 2 },
    {
      label: 'parade-b',
      key: KEY,
      chords: PARADE_CHORDS,
      repeat: 2,
      roles: ['drums', 'bass', 'keys', 'guitar', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'leave', key: KEY, chords: 'I IV V I', roles: ['bass', 'keys', 'guitar', 'vocals'], level: 1 },
    { label: 'outro', key: KEY, chords: 'I IV I I', roles: ['keys'], level: 0 },
  ],
  style: {
    theme: 'meadow',
    order: 5,
    artist: 'Surf a Song',
    kit: 'parade',
    patches: { bass: 'tuba', keys: 'kalimba', guitar: 'nylon', synth: 'bright-marimba', vocals: 'music-box' },
    octaves: { keys: 5, vocals: 6, guitar: 3 },
    gains: { drums: 1.6, bass: 1, keys: 1.5, guitar: 3.8, synth: 2, vocals: 1.2 },
    effects: {
      drums: [{ kind: 'reverb', size: 0.9, decay: 1, mix: 0.12 }],
      keys: [
        { kind: 'delay', beats: 0.75, feedback: 0.25, mix: 0.15 },
        { kind: 'reverb', size: 1, decay: 1.4, mix: 0.18 },
      ],
      guitar: [{ kind: 'reverb', size: 0.9, decay: 1.2, mix: 0.15 }],
      synth: [{ kind: 'reverb', size: 1, decay: 1.4, mix: 0.2 }],
      vocals: [{ kind: 'reverb', size: 1, decay: 1.6, mix: 0.25 }],
    },
    parts: {
      intro: { keys: KALIMBA },
      gather: { keys: KALIMBA, guitar: NYLON },
      march: { drums: MARCH, bass: OOM, keys: KALIMBA, guitar: PAH },
      tune: { drums: MARCH, bass: OOM, keys: KALIMBA, guitar: PAH, vocals: { kind: 'line', motif: HOOK } },
      roll: ROLL,
      parade: PARADE,
      garden: {
        keys: { kind: 'figure', grid: '1---5---8---5---', gate: 0.8 },
        vocals: { kind: 'line', motif: '3:8 2:8 | 1:16 | 3:8 4:8 | 5:16 | 6:8 5:8 | 4:8 3:8 | 2:8 3:8 | 2:16' },
      },
      bloom: { synth: { kind: 'figure', grid: '1-3-5-8-5-3-1---', gate: 0.6 } },
      'roll-b': { ...ROLL, guitar: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-', gate: 0.3 } },
      'parade-b': {
        ...PARADE,
        drums: {
          ...PARADE_DRUMS,
          snare: '----X--x----X-xx|----X--x--x-X---|----X--x----X-xx|rrrrrrrrttttX---',
        },
        keys: { kind: 'figure', grid: '8-5-3-5-1-5-3-5-', gate: 0.5 },
      },
      leave: {
        bass: OOM,
        keys: KALIMBA,
        guitar: NYLON,
        vocals: { kind: 'line', motif: "5:8 3:8 | 4:8 6:8 | 7:8 2':8 | 1':16" },
      },
      outro: { keys: { kind: 'figure', grid: '1---5---8-------', gate: 0.8 } },
    },
    brief: { launches: [1, 3], ribbons: [1, 6], loneSeconds: 12 },
  },
};
