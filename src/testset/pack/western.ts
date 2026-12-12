import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'E minor';
const TRAIL = 'i VI VII i';
const THEME = 'i VII VI V';
const RIDE_CHORDS = 'iv iv V V';
/** The theme twice, so the whistle's tune sits on the chords it was written over. */
const STAMPEDE_CHORDS = `${THEME} ${THEME}`;

/** The twang's boom-chicka pick. */
const TWANG = { kind: 'figure', grid: '1-58-5-81-58-5-8', gate: 0.6 } as const;
/** The guitar strummed on the 3-3-2 in the first stampede. */
const STRUM = { kind: 'comp', grid: 'X--x--x-X--x--x-', gate: 0.35 } as const;
/** The upright's two-beat walk: root and fifth. */
const WALK_BASS = { kind: 'figure', grid: '1-------5-------', gate: 0.6 } as const;
/** The gallop's rhythm on root and fifth. */
const GALLOP_BASS = { kind: 'figure', grid: '1-115-551-115-55', gate: 0.5 } as const;
/** Brass stabs on the accents, two bars. */
const STAB = { kind: 'comp', grid: 'X------x--X-----|X-------x-x-X---', gate: 0.3 } as const;

/** The whistled tune: octave leaps, a glide, and the leading tone over the major `V`. */
const HOOK =
  "1:4 5:4 1':8 | 7:4 6:4 7:8 | 6~:8 5:4 3:4 | 5:4 #7:4 5:8 | " +
  "1':4 5:4 3:4 1:4 | 2:4 4:4 7,:8 | 3:6 1:2 6,:8 | 5,:4 #7,:4 2:4 r:4";

/** A horse at a walk: clip on the beat, clop off it. */
const WALK = {
  kick: 'o-------o-------',
  hat: 'X---x---X---x---',
  shaker: '--x---x---x---x-',
};

const TROT = {
  kick: 'X-------x-------',
  snare: '----x-------x---',
  hat: 'X---x---X---x---',
  shaker: '--x---x---x---x-',
};

const GALLOP = {
  kick: 'X-------X-------',
  clap: 'X-xxX-xxX-xxX-xx',
  snare: '----X-------X---',
  hat: 'x---x---x---x---',
  shaker: '--x---x---x---x-',
  ride: 'X---------------|----------------|----------------|----------------',
};

/**
 * Four bars of ride-up into a stampede, kept softer than the stampede: soft hooves, the kick on
 * one and then one and three, the tom only from the third bar and soft, the bass in quarters, no
 * whistle and no brass. The stampede's first beat brings them all at once, a clear leap.
 */
const RIDE: SectionParts = {
  drums: {
    kick: 'X---------------|X---------------|X-------X-------|X-------X-------',
    clap: '----------------|----------------|o-oo----o-oo----|o-ooo-ooo-ooo-oo',
    hat: 'o---o---o---o---',
    shaker: '--o---o---o---o-',
  },
  bass: { kind: 'figure', grid: '1---1---1---1---', gate: 0.4 },
  guitar: { kind: 'comp', grid: 'x-------x-------', gate: 0.6 },
};

const STAMPEDE: SectionParts = {
  drums: GALLOP,
  bass: GALLOP_BASS,
  guitar: STRUM,
  synth: STAB,
  vocals: { kind: 'line', motif: HOOK },
};

/**
 * The sample pack's western, "Western Waltz" (a 4/4 gallop, whatever the title says):
 * a ride across open plains. A twangy guitar with tremolo, slapback and a spring's splash, an
 * upright bass, woodblocks for the hooves, a whistled tune off canyon walls and short brass stabs
 * on the accents. The horse walks in, trots under the tune and gallops in each stampede. Five
 * roles and no keys, minor triads, straight time.
 */
export const WESTERN: Song = {
  id: 'pack-04-western',
  title: 'Western Waltz',
  bpm: 108,
  seed: 1004,
  sections: [
    { label: 'intro', key: KEY, chords: TRAIL, roles: ['guitar'], level: 0 },
    { label: 'trail', key: KEY, chords: TRAIL, repeat: 2, roles: ['drums', 'bass', 'guitar'], level: 1 },
    { label: 'theme', key: KEY, chords: THEME, repeat: 2, roles: ['drums', 'bass', 'guitar', 'vocals'], level: 2 },
    { label: 'ride', key: KEY, chords: RIDE_CHORDS, roles: ['drums', 'bass', 'guitar'], level: 2 },
    {
      label: 'stampede',
      key: KEY,
      chords: STAMPEDE_CHORDS,
      roles: ['drums', 'bass', 'guitar', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'campfire', key: KEY, chords: 'iv i VI V', repeat: 2, roles: ['bass', 'guitar', 'vocals'], level: 1 },
    { label: 'lone', key: KEY, chords: 'i VI iv V', roles: ['vocals'], level: 0 },
    { label: 'ride-b', key: KEY, chords: RIDE_CHORDS, roles: ['drums', 'bass', 'guitar'], level: 2 },
    {
      label: 'stampede-b',
      key: KEY,
      chords: STAMPEDE_CHORDS,
      repeat: 2,
      roles: ['drums', 'bass', 'guitar', 'synth', 'vocals'],
      level: 3,
    },
    { label: 'home', key: KEY, chords: THEME, roles: ['bass', 'guitar', 'vocals'], level: 1 },
    { label: 'outro', key: KEY, chords: 'i VI V i', roles: ['guitar'], level: 0 },
  ],
  style: {
    theme: 'high-noon',
    order: 6,
    artist: 'Surf a Song',
    kit: 'western',
    patches: { bass: 'upright', guitar: 'twang', synth: 'brass', vocals: 'prairie-whistle' },
    octaves: { guitar: 3, vocals: 5, synth: 4 },
    gains: { drums: 1.5, bass: 2.5, guitar: 1.5, synth: 1, vocals: 0.9 },
    effects: {
      drums: [{ kind: 'reverb', size: 0.8, decay: 0.9, mix: 0.1 }],
      guitar: [
        { kind: 'tremolo', beats: 0.5, depth: 0.4 },
        // Slapback, then a small, long reverb for the spring.
        { kind: 'delay', beats: 0.25, feedback: 0.1, mix: 0.2 },
        { kind: 'reverb', size: 0.6, decay: 2.2, mix: 0.3 },
      ],
      synth: [{ kind: 'reverb', size: 1, decay: 1.2, mix: 0.15 }],
      // The canyon.
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.2 },
        { kind: 'reverb', size: 1.3, decay: 2.4, mix: 0.3 },
      ],
    },
    parts: {
      intro: { guitar: TWANG },
      trail: { drums: WALK, bass: WALK_BASS, guitar: TWANG },
      theme: { drums: TROT, bass: WALK_BASS, guitar: TWANG, vocals: { kind: 'line', motif: HOOK } },
      ride: RIDE,
      stampede: STAMPEDE,
      campfire: {
        bass: WALK_BASS,
        guitar: { kind: 'figure', grid: '1---5---8---5---', gate: 0.8 },
        vocals: { kind: 'line', motif: '4:8 3:8 | 1:16 | 3:8 4:8 | 5:16 | 6:8 5:8 | 3:8 1:8 | 4:8 3:8 | 2:16' },
      },
      lone: { vocals: { kind: 'line', motif: "1:4 5~:4 1'~:8 | 7:4 6:4 5:8 | 4:4 6:4 1':8 | 5:12 r:4" } },
      'ride-b': RIDE,
      'stampede-b': {
        ...STAMPEDE,
        drums: {
          ...GALLOP,
          clap: 'X-xxX-xxX-xxX-xx|X-xxX-xxX-xxX-xx|X-xxX-xxX-xxX-xx|X-xxX-xxrrrrX---',
        },
        // The twang doubles the gallop.
        guitar: { kind: 'figure', grid: '1-115-551-115-55', gate: 0.5 },
      },
      home: {
        bass: WALK_BASS,
        guitar: TWANG,
        vocals: { kind: 'line', motif: '5:8 4:8 | 3:8 2:8 | 1:8 3:8 | 5,:16' },
      },
      outro: { guitar: { kind: 'figure', grid: '1-5-8-----------', gate: 0.9 } },
    },
    brief: { launches: [1, 3], ribbons: [1, 5], loneSeconds: 12 },
  },
};
