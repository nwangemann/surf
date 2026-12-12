import { BLUES } from './pack/blues.ts';
import { DNB } from './pack/dnb.ts';
import { EUPHORIC } from './pack/euphoric.ts';
import { HYPERPOP } from './pack/hyperpop.ts';
import { SLOWJAM } from './pack/slowjam.ts';
import { LIQUID } from './pack/liquid.ts';
import { PETAL } from './pack/petal.ts';
import { SUNSET } from './pack/sunset.ts';
import { WESTERN } from './pack/western.ts';
import { WATERCOLOR } from './pack/watercolor.ts';
import type { Song } from './song.ts';

/**
 * The synthetic songs the game is developed against until real ones are chosen: two tempos, a
 * clear form, and parts that come and go so that every instrument layer has spans where it is
 * silent. The unit tests that ride or analyse every song use these two.
 */
export const SYNTH_SONGS: readonly Song[] = [
  {
    id: 'synth-01-sunrise',
    title: 'Sunrise (synthetic, 100 BPM)',
    bpm: 100,
    seed: 101,
    sections: [
      { label: 'intro', key: 'C major', chords: 'I IV I IV', roles: ['keys'], level: 0 },
      { label: 'verse', key: 'C major', chords: 'I vi IV V', repeat: 2, roles: ['drums', 'bass', 'keys'], level: 1 },
      { label: 'chorus', key: 'C major', chords: 'IV V iii vi ii V I I', roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
      { label: 'verse', key: 'C major', chords: 'I vi IV V', repeat: 2, roles: ['drums', 'bass', 'vocals'], level: 2 },
      { label: 'chorus', key: 'C major', chords: 'IV V iii vi ii V I I', roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
      { label: 'outro', key: 'C major', chords: 'IV I IV I', roles: ['keys', 'vocals'], level: 0 },
    ],
  },
  {
    id: 'synth-02-rush',
    title: 'Rush (synthetic, 140 BPM)',
    bpm: 140,
    seed: 202,
    sections: [
      { label: 'intro', key: 'A minor', chords: 'i i i i', roles: ['drums'], level: 1 },
      { label: 'verse', key: 'A minor', chords: 'i VI III VII', repeat: 2, roles: ['drums', 'bass'], level: 2 },
      { label: 'build', key: 'A minor', chords: 'iv iv V7 V7', roles: ['drums', 'bass', 'keys'], level: 2 },
      { label: 'drop', key: 'A minor', chords: 'i VI III VII', repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
      { label: 'break', key: 'A minor', chords: 'VI VII i i', roles: ['keys', 'vocals'], level: 0 },
      { label: 'drop', key: 'A minor', chords: 'i VI III VII', repeat: 2, roles: ['drums', 'bass', 'keys', 'vocals'], level: 3 },
      { label: 'outro', key: 'A minor', chords: 'i i i i', roles: ['bass', 'keys'], level: 1 },
    ],
  },
];

/** The sample pack's styled songs (ADR 23), in library order. */
export const PACK_SONGS: readonly Song[] = [EUPHORIC, DNB, WATERCOLOR, SUNSET, PETAL, WESTERN, BLUES, SLOWJAM, HYPERPOP, LIQUID];

/** Every song the repository makes: the two synthetic ones first, then the pack. */
export const SONGS: readonly Song[] = [...SYNTH_SONGS, ...PACK_SONGS];
