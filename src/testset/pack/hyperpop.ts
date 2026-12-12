import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'B major';
const POP = 'I V vi IV';

/** Bell arpeggio in sixteenths, the keys' figure through most of the song. */
const ARP = { kind: 'figure', grid: '1358358313583585', gate: 0.5 } as const;
const INTRO_KEYS = { kind: 'figure', grid: '1-5-8-5-3-5-8-5-', gate: 0.5 } as const;
const HOOK = "5:4 5:2 6:2 5:4 3:4 | 2:4 3~:4 5:8 | 6:4 5:2 3:2 5:4 1'~:4 | 7:6 6:2 5:8";
const DROP_BASS =
  "1:6 1:2 r:4 1:2 1'~:2 | 5,:6 5,:2 r:4 5,:2 1~:2 | 6,:6 6,:2 r:4 6,:2 5,~:2 | 4,:8 r:2 4,:2 5,~:2 4,~:2";

const VERSE: SectionParts = {
  drums: {
    kick: 'X-----x---x-----',
    clap: '----X-------X---',
    hat: 'x-x-x-x-x-x-x-x-|x-x-x-x-x-x-xrxr',
  },
  bass: {
    kind: 'line',
    motif: '1:4 r:4 1:2 r:2 1:4 | 5,:4 r:4 5,:2 r:2 5,:4 | 6,:4 r:4 6,:2 r:2 6,:4 | 4,:4 r:4 4,:2 5,~:2 1~:4',
    glide: 0.09,
  },
  keys: ARP,
  vocals: { kind: 'line', motif: 'r:4 3:2 3:2 5:4 3:4 | 2:4 1:4 2:8 | r:4 3:2 3:2 5:4 6:4 | 5:8 3~:8' },
};

/** The drops run at half time: the clap on beat 3 only, the kick sparse, the hats rolling. */
const DROP: SectionParts = {
  drums: {
    kick: 'X------x--x-----|X------x--------',
    clap: '--------X-------',
    hat: 'x-x-x-x-xrx-x-x-|x-x-xrx-x-x-tttt',
    openhat: '------------o---',
  },
  bass: { kind: 'line', motif: DROP_BASS, glide: 0.09 },
  keys: ARP,
  synth: { kind: 'comp', grid: 'X--x--x---x--x--', gate: 0.6 },
  vocals: { kind: 'line', motif: HOOK },
};

/**
 * The sample pack's maximal song: five roles at once, hard one-bar stops, half-time
 * drops with an 808 that glides, a crushed supersaw, bell arpeggios and a formant voice.
 */
export const HYPERPOP: Song = {
  id: 'pack-08-hyperpop',
  title: 'Hyperpop',
  bpm: 160,
  seed: 1008,
  sections: [
    { label: 'intro', key: KEY, chords: POP, repeat: 2, roles: ['keys', 'vocals'], level: 0 },
    { label: 'verse', key: KEY, chords: POP, repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 1 },
    { label: 'pre', key: KEY, chords: 'IV V iii vi', roles: ['drums', 'keys', 'synth', 'vocals'], level: 2 },
    { label: 'stop', key: KEY, chords: 'V', roles: ['vocals'], level: 0 },
    { label: 'drop', key: KEY, chords: POP, repeat: 4, roles: ['drums', 'bass', 'keys', 'synth', 'vocals'], level: 3 },
    { label: 'break', key: KEY, chords: 'vi IV I V', repeat: 2, roles: ['keys', 'synth'], level: 0 },
    { label: 'bridge', key: KEY, chords: 'ii IV vi V', repeat: 2, roles: ['drums', 'bass', 'synth'], level: 2 },
    { label: 'verse-b', key: KEY, chords: POP, repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 2 },
    { label: 'pre', key: KEY, chords: 'IV V iii vi', roles: ['drums', 'keys', 'synth', 'vocals'], level: 2 },
    { label: 'stop', key: KEY, chords: 'V', roles: ['vocals'], level: 0 },
    { label: 'drop-b', key: KEY, chords: POP, repeat: 4, roles: ['drums', 'bass', 'keys', 'synth', 'vocals'], level: 3 },
    { label: 'stop', key: KEY, chords: 'V', roles: ['vocals'], level: 0 },
    { label: 'outro', key: KEY, chords: POP, repeat: 2, roles: ['keys', 'vocals'], level: 0 },
  ],
  style: {
    theme: 'candy',
    order: 9,
    artist: 'Surf a Song',
    kit: 'hyper',
    patches: { bass: '808', keys: 'bells', synth: 'supersaw', vocals: 'vox-ah' },
    octaves: { bass: 1, keys: 5 },
    // Tuned by the mix shares in one pass from a first guess (1.6, 0.7, 0.8, 1, 1.3),
    // under which the formant vocals took 68 % and the bells and supersaw fell under 1 %.
    gains: { drums: 2.7, bass: 0.8, keys: 3.6, synth: 4.5, vocals: 0.8 },
    effects: {
      bass: [{ kind: 'drive', amount: 0.3 }],
      keys: [
        { kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.2 },
        { kind: 'reverb', size: 1, decay: 1.4, mix: 0.15 },
      ],
      synth: [
        { kind: 'duck', depth: 0.7, release: 0.2 },
        { kind: 'crush', bits: 8, hold: 2, mix: 0.3 },
        { kind: 'reverb', size: 1.1, decay: 1.6, mix: 0.2 },
      ],
      vocals: [
        { kind: 'crush', bits: 10, hold: 1, mix: 0.15 },
        { kind: 'delay', beats: 0.5, feedback: 0.25, mix: 0.2 },
        { kind: 'reverb', size: 1, decay: 1.5, mix: 0.2 },
      ],
    },
    parts: {
      intro: {
        keys: INTRO_KEYS,
        vocals: {
          kind: 'line',
          motif: '5:2 r:6 5:2 r:6 | 3:2 r:6 3:2 r:2 2:4 | 1:2 r:6 1:2 r:6 | 2:4 3~:4 5~:8',
        },
      },
      verse: VERSE,
      'verse-b': VERSE,
      pre: {
        drums: {
          kick: 'X---X---X---X---',
          clap: '----x-------x---|----x-------x---|----x---x---x---|x-x-x-x-xxxxrrrr',
          hat: 'xxxxxxxxxxxxxxxx',
        },
        keys: ARP,
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: "5:16 | 5:16 | 6:16 | 7:8 2':8" },
      },
      stop: { vocals: { kind: 'line', motif: "5:2 6~:2 7~:2 1'~:10" } },
      drop: DROP,
      'drop-b': { ...DROP, drums: { ...DROP.drums, hat: 'x-xrx-xrx-xrx-tt' } },
      break: { keys: ARP, synth: { kind: 'pad' } },
      bridge: {
        drums: { kick: 'X-------X-------', clap: '--------X-------', hat: 'xrxrxrxrxrxrxrxr' },
        bass: { kind: 'line', motif: DROP_BASS, glide: 0.09 },
        synth: { kind: 'comp', grid: 'x-x-x-x-x-x-x-x-', gate: 0.4 },
      },
      outro: {
        keys: INTRO_KEYS,
        vocals: { kind: 'line', motif: '5:4 3:4 2:8 | 1:16 | 3:4 2:4 1:8 | 1:16' },
      },
    },
    brief: { launches: [2, 3], ribbons: [1, 5], loneSeconds: 3 },
  },
};
