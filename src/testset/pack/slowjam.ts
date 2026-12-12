import type { Song } from '../song.ts';
import type { SectionParts } from '../styled.ts';

const KEY = 'F minor';
/** The verse's turn: Fm7, Dbmaj7, Bbm7, C7. */
const VERSE_CHORDS = 'i7 VImaj7 iv7 V7';
/** The hook's turn, lifting to the relative major: Fm7, Abmaj7, Dbmaj7, C7. */
const HOOK_CHORDS = 'i7 IIImaj7 VImaj7 V7';

/** A one-bar grid written out `n` times, as a grid of `n` bars. */
function bars(n: number, bar: string): string {
  return Array.from({ length: n }, () => bar).join('|');
}

/** The slow jam's beat: a late snare on two and four, a lazy kick, brushed hats under it. */
const SLINK = {
  kick: 'X---------x-----|X-----x---x-----',
  snare: '----X-------X---|----X-----g-X---',
  ghost: '-g----g---g--g--|-g--g-----g-----',
  hat: 'x-x-x-x-x-x-x-x-',
  shaker: '--x---x---x---x-',
  clap: '----x-------x---',
};
/** The hook's lift: an open hat, rim-like ghosts and the shaker doubled. */
const HOOK_BEAT = {
  ...SLINK,
  hat: 'x-x-x-x-x-x-x-xo',
  shaker: 'x-x-x-x-x-x-x-x-',
};

/**
 * The bass: the busiest part, a fingered 90s R&B line in sixteenths. Octave pops, ghosted
 * repeats, little runs up the chord, and a chromatic step into every next root (B into C, A into
 * B♭, G♭ into F), with a slide now and then. Written out over eight bars, so it never loops one.
 */
const VERSE_BASS = [
  "1:3 1:1 1':3 7:1 5:2 3:1 4:1 #4:2 5:2",
  "6:2 6,:2 r:1 6,:1 3:2 5:1 6:1 r:1 1':1 5~:2 3:1 #3:1",
  "4:3 4,:1 r:1 4,:1 4:2 6:2 1':1 6:1 3:1 4:1 #4:2",
  '5,:2 #7,:1 2:1 4:2 5:2 5:1 4:1 #7,:1 2:1 r:1 2:1 b2:2',
  "1~:3 1:1 1':2 1:1 7:2 5:1 3:2 1:1 3:1 4:1 5:1",
  '6,:3 6:1 6,:2 1:2 3:1 5:2 6:1 5:1 3:1 2:1 #3:1',
  '4,:2 4:1 r:1 4,:1 5,:1 6,:1 1:1 3:2 4:2 6:1 4:1 6,:1 #4,:1',
  '5,:2 5:2 #7,:1 2:1 4:1 5:1 #7:2 5:1 4:1 2:1 b2:1 #7,:2',
].join(' | ');
/** The hook's line: more octave pops and runs up through the relative major. */
const HOOK_BARS = [
  "1:2 1':1 1:1 r:1 1:1 1':1 7:1 5:2 1':1 5:1 7:1 r:1 1:1 2:1",
  "3:2 3':1 3:1 r:1 5:1 7:1 2':1 3':2 2':1 7:1 5:1 r:1 3:1 5:1",
  "6:2 6,:1 6:1 r:1 6,:1 1:1 3:1 5:2 6:1 1':1 r:1 6:1 5:1 #4:1",
  '5,:2 5:1 5,:1 #7,:1 2:1 4:1 5:1 #7:2 5:1 4:1 2:1 #7,:1 2:1 b2:1',
  "1~:3 1':1 r:1 1:1 7:1 1':1 r:1 1:1 5:1 7:1 1':1 7:1 5:1 2:1",
  "3:3 3:1 5:1 7:1 r:1 3':1 2':1 7:1 5:2 3:1 2:1 1:1 5,:1",
  '6,:2 6:1 r:1 6,:1 1:1 3:1 5:1 6:2 r:1 5:1 3:1 1:1 6,:1 #4,:1',
  '5,:1 5:1 5,:1 5:1 r:1 #7,:1 2:1 4:1 5:1 r:1 #7:1 5:1 4:1 #7,:1 2:1 b2:1',
];
const HOOK_BASS = HOOK_BARS.join(' | ');
/** The last hook's line: the hook's second half first, then its first, then four bars of runs. */
const HOOK_B_BASS = [
  ...HOOK_BARS.slice(4),
  ...HOOK_BARS.slice(0, 4),
  "1:1 1':1 r:1 1:1 1':1 r:1 7:1 1':1 5:1 7:1 r:1 5:1 4:1 3:1 #1:1 2:1",
  "3:2 3':1 r:1 7:1 3':1 5:1 3:1 r:1 3:1 5:1 7:1 2':1 7:1 5:1 5,:1",
  "6,:1 6:1 r:1 6,:1 6:1 1':1 5:1 3:1 1:1 5,:1 6,:1 r:1 1:1 3:1 6:1 #4:1",
  '5,:2 5:1 #7,:1 2:1 4:1 5:1 #7:1 r:1 5:1 4:1 2:1 b2:1 1~:3',
].join(' | ');
/** Seconds a `~` slide takes: quick, so a sixteenth still lands on its note. */
const BASS_GLIDE = 0.07;

/** The vocal-like lead: held notes that bend into each chord, with room to breathe. */
const VERSE_LEAD = "r:4 5:4 b3:4 1:4 | r:2 b6:6 5:4 3:4 | r:4 4:4 b6:4 1':4 | 7:8 r:8";
const HOOK_LEAD = "5:6 1':2 b3':8 | 5:4 b3':4 1':8 | 6:6 1':2 b3':8 | 2':4 7:4 5:8";
const HOOK_LEAD_B = "1':6 b3':2 5':8 | 1':4 b3':4 5':8 | 6:6 1':2 b6':8 | 5':4 2':4 7:8";
const BRIDGE_LEAD = "5:12 r:4 | b6:12 r:4 | 4:12 r:4 | 5:8 7:8";

const KEYS_VERSE = { kind: 'comp', grid: 'x-----x---x-----|--x-----x-----x-', gate: 0.7 } as const;
const KEYS_HOOK = { kind: 'comp', grid: 'x-----x-x-----x-', gate: 0.8 } as const;

const VERSE: SectionParts = {
  drums: SLINK,
  bass: { kind: 'line', motif: VERSE_BASS, glide: BASS_GLIDE },
  keys: KEYS_VERSE,
  vocals: { kind: 'line', motif: VERSE_LEAD, glide: 0.2 },
};

const HOOK: SectionParts = {
  drums: HOOK_BEAT,
  bass: { kind: 'line', motif: HOOK_BASS, glide: BASS_GLIDE },
  keys: KEYS_HOOK,
  synth: { kind: 'pad' },
  vocals: { kind: 'line', motif: HOOK_LEAD, glide: 0.2 },
};

/**
 * The sample pack's slow jam, "Jacuzzi Slow Jam": a sultry 90s R&B groove at 70 BPM,
 * swung and late. A busy fingered bass line in sixteenths, the most active part; a Rhodes and a
 * silky pad on the chords, a smooth lead singing over them, and a jazzy undertone of brushed
 * hats, ghost snares, a shaker and a clap. The bridge drops to keys and the lead alone, so the
 * last hook comes back as a lift.
 */
export const SLOWJAM: Song = {
  id: 'pack-06-slowjam',
  title: 'Jacuzzi Slow Jam',
  bpm: 70,
  seed: 1006,
  sections: [
    { label: 'intro', key: KEY, chords: VERSE_CHORDS, roles: ['keys', 'synth'], level: 0 },
    { label: 'verse', key: KEY, chords: VERSE_CHORDS, repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 1 },
    { label: 'hook', key: KEY, chords: HOOK_CHORDS, repeat: 2, roles: ['drums', 'bass', 'keys', 'synth', 'vocals'], level: 2 },
    { label: 'bridge', key: KEY, chords: VERSE_CHORDS, roles: ['keys', 'synth', 'vocals'], level: 0 },
    { label: 'hook-b', key: KEY, chords: HOOK_CHORDS, repeat: 3, roles: ['drums', 'bass', 'keys', 'synth', 'vocals'], level: 3 },
    { label: 'outro', key: KEY, chords: VERSE_CHORDS, roles: ['keys', 'synth', 'drums'], level: 1 },
  ],
  style: {
    theme: 'hot-tub',
    order: 8,
    artist: 'Surf a Song',
    kit: 'jazz',
    swing: 0.1,
    patches: { bass: 'roll-bass', keys: 'epiano', synth: 'warm-pad', vocals: 'harmon' },
    octaves: { keys: 4, vocals: 4 },
    gains: { drums: 2, bass: 1.6, keys: 1.4, synth: 1.4, vocals: 0.5 },
    effects: {
      drums: [{ kind: 'reverb', size: 0.9, decay: 1, mix: 0.12 }],
      bass: [{ kind: 'drive', amount: 0.15 }],
      keys: [
        { kind: 'tremolo', beats: 1, depth: 0.2 },
        { kind: 'reverb', size: 1, decay: 1.6, mix: 0.2 },
      ],
      synth: [{ kind: 'reverb', size: 1.4, decay: 2.6, mix: 0.3 }],
      vocals: [
        { kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.2 },
        { kind: 'reverb', size: 1.2, decay: 2, mix: 0.25 },
      ],
    },
    parts: {
      intro: {
        keys: { kind: 'comp', grid: 'x-------x-------', gate: 0.95 },
        synth: { kind: 'pad' },
      },
      verse: VERSE,
      hook: HOOK,
      bridge: {
        keys: { kind: 'comp', grid: 'x---------------', gate: 0.95 },
        synth: { kind: 'pad' },
        vocals: { kind: 'line', motif: BRIDGE_LEAD, glide: 0.3 },
      },
      'hook-b': {
        ...HOOK,
        drums: { ...HOOK_BEAT, kick: `${bars(1, 'X---------x-----')}|X-----x---x--x--` },
        bass: { kind: 'line', motif: HOOK_B_BASS, glide: BASS_GLIDE },
        vocals: { kind: 'line', motif: HOOK_LEAD_B, glide: 0.2 },
      },
      outro: {
        drums: { kick: 'X---------x-----', snare: '----x-------x---', hat: 'x-x-x-x-x-x-x-x-' },
        keys: { kind: 'comp', grid: 'x-------x-------', gate: 0.95 },
        synth: { kind: 'pad' },
      },
    },
    brief: { launches: [1, 3], ribbons: [1, 5], loneSeconds: 0 },
  },
};
