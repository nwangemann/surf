import { chordPitchClasses } from '../analysis/chord.ts';
import { createRng } from '../core/rng.ts';
import { bassNote, voiceChord, type Arrangement, type DrumHit, type Note } from './arrange.ts';
import { expandPiece, type GroundTruth, type TimedChord } from './score.ts';
import { arrangeStyled, renderStyled, type SongStyle } from './styled.ts';
import { DEFAULT_SAMPLE_RATE, renderRaw } from './synth.ts';

/**
 * The instrument parts a synthetic song can be made of. Each is rendered as its own stem. The old
 * four come first, in their old order: the mix adds stems in this order, and float addition
 * depends on it.
 */
export const STEM_ROLES = ['drums', 'bass', 'keys', 'vocals', 'guitar', 'synth'] as const;
export type StemRole = (typeof STEM_ROLES)[number];

/** One part of a song's form: its chords, which instruments play, and how hard. */
export interface SongSection {
  /** Sections with the same label are the same music. */
  readonly label: string;
  /** Key as written, e.g. "C major". */
  readonly key: string;
  /** Space-separated Roman numerals, one bar each. */
  readonly chords: string;
  readonly repeat?: number;
  /** The parts that play here. A part that is not listed is silent for the whole section. */
  readonly roles: readonly StemRole[];
  /** How busy the parts are: 0 calm, 1 groove, 2 build, 3 peak. */
  readonly level: 0 | 1 | 2 | 3;
}

/** A synthetic song in 4/4: an arrangement written as data, with exact answers. */
export interface Song {
  readonly id: string;
  readonly title: string;
  readonly bpm: number;
  readonly seed: number;
  readonly sections: readonly SongSection[];
  /** Absent: today's arrangement and synth, unchanged. Present: the voice engine (ADR 23). */
  readonly style?: SongStyle;
}

/** The parts a song uses: those named in any of its sections, in `STEM_ROLES` order. */
export function rolesOf(song: Song): StemRole[] {
  return STEM_ROLES.filter((role) => song.sections.some((section) => section.roles.includes(role)));
}

export interface StemTruth {
  /** When each note or drum hit of this part starts, in seconds. */
  readonly onsets: readonly number[];
  /** The spans in which this part plays. */
  readonly active: readonly (readonly [number, number])[];
}

/** The exact answers for a rendered song: the usual ground truth plus each part's own. */
export interface SongTruth extends GroundTruth {
  /** The parts this song uses. A part it does not use has no onsets and no spans. */
  readonly roles: readonly StemRole[];
  readonly stems: Readonly<Record<StemRole, StemTruth>>;
  /** The level of each section, in time order. */
  readonly levels: readonly { readonly start: number; readonly end: number; readonly level: number }[];
}

export interface ArrangedSong {
  readonly truth: SongTruth;
  readonly parts: Readonly<Record<StemRole, Arrangement>>;
}

const BEATS_PER_BAR = 4;
/** The lead line sits in C4–G5. */
const LEAD_FLOOR = 60;
const LEAD_CEILING = 79;

/**
 * Rhythms for one bar of the lead line, as eighth-note slots (0–7). The last ends on a held
 * note, which is what a phrase ending sounds like.
 */
const LEAD_CELLS: readonly (readonly number[])[] = [
  [0, 2, 3, 4, 6],
  [0, 3, 4, 6, 7],
  [1, 2, 4, 5, 6],
  [0, 2, 4],
];

/** Turn a song into notes and drum hits for each part, with the exact answers. */
export function arrangeSong(song: Song): ArrangedSong {
  if (song.style) return arrangeStyled(song);
  const base = expandPiece({
    id: song.id,
    title: song.title,
    style: 'form',
    bpm: song.bpm,
    beatsPerBar: BEATS_PER_BAR,
    texture: 'pulse',
    drums: true,
    sections: song.sections.map(({ key, label, chords, repeat }) => ({
      key,
      label,
      chords,
      ...(repeat !== undefined && { repeat }),
    })),
  });
  const spans = base.sections ?? [];
  const beat = 60 / song.bpm;
  const eighth = beat / 2;
  const rng = createRng(song.seed);

  const notes: Record<'bass' | 'keys' | 'vocals', Note[]> = { bass: [], keys: [], vocals: [] };
  const drums: DrumHit[] = [];
  const active: Record<StemRole, [number, number][]> = {
    drums: [],
    bass: [],
    keys: [],
    vocals: [],
    guitar: [],
    synth: [],
  };

  song.sections.forEach((section, index) => {
    const span = spans[index];
    if (!span) throw new RangeError(`Section ${index} of ${song.id} has no span`);
    const chords = base.chords.filter((c) => c.start >= span.start - 1e-9 && c.start < span.end - 1e-9);
    for (const role of section.roles) {
      const last = active[role].at(-1);
      if (last && Math.abs(last[1] - span.start) < 1e-9) last[1] = span.end;
      else active[role].push([span.start, span.end]);
    }
    const plays = (role: StemRole) => section.roles.includes(role);

    if (plays('drums')) addDrums(drums, span.start, span.end, beat, section.level);
    if (plays('bass')) for (const chord of chords) addBass(notes.bass, chord, beat, section.level);
    if (plays('keys')) addKeys(notes.keys, chords, beat, section.level);
    if (plays('vocals')) {
      // The same label gives the same line, whatever came between: a chorus is a chorus.
      addLead(notes.vocals, chords, eighth, rng.fork(section.label));
    }
  });

  const starts = (list: readonly Note[]) => list.map((n) => n.start);
  const truth: SongTruth = {
    ...base,
    roles: rolesOf(song),
    stems: {
      // A kick and a hat on the same beat are one moment to hear.
      drums: {
        onsets: uniqueTimes(drums.map((h) => h.time).toSorted((x, y) => x - y)),
        active: active.drums,
      },
      bass: { onsets: starts(notes.bass), active: active.bass },
      keys: { onsets: uniqueTimes(starts(notes.keys)), active: active.keys },
      vocals: { onsets: starts(notes.vocals), active: active.vocals },
      // Today's path writes no guitar or synth part: those come from a song's style.
      guitar: { onsets: [], active: [] },
      synth: { onsets: [], active: [] },
    },
    levels: song.sections.map((section, index) => ({
      start: spans[index]?.start ?? 0,
      end: spans[index]?.end ?? 0,
      level: section.level,
    })),
  };
  return {
    truth,
    parts: {
      drums: { notes: [], drums },
      bass: { notes: notes.bass, drums: [] },
      keys: { notes: notes.keys, drums: [] },
      vocals: { notes: notes.vocals, drums: [] },
      guitar: { notes: [], drums: [] },
      synth: { notes: [], drums: [] },
    },
  };
}

function uniqueTimes(times: readonly number[]): number[] {
  const out: number[] = [];
  for (const t of times) if (out.length === 0 || t - (out.at(-1) ?? 0) > 1e-6) out.push(t);
  return out;
}

/** Hats only when calm; kick and snare from the groove up; four on the floor at the peak. */
function addDrums(hits: DrumHit[], start: number, end: number, beat: number, level: number): void {
  const count = Math.round((end - start) / beat);
  for (let i = 0; i < count; i++) {
    const time = start + i * beat;
    const position = i % BEATS_PER_BAR;
    if (level >= 3 || (level >= 1 && position % 2 === 0)) {
      hits.push({ time, kind: 'kick', velocity: position === 0 ? 1 : 0.85 });
    }
    if (level >= 1 && position % 2 === 1) hits.push({ time, kind: 'snare', velocity: 0.8 });
    if (level === 2 && position === 2) {
      hits.push({ time: time + beat / 2, kind: 'kick', velocity: 0.7 });
    }
    hits.push({ time, kind: 'hat', velocity: 0.5 });
    if (level >= 1) hits.push({ time: time + beat / 2, kind: 'hat', velocity: 0.3 });
    if (level >= 3) {
      hits.push({ time: time + beat / 4, kind: 'hat', velocity: 0.2 });
      hits.push({ time: time + (3 * beat) / 4, kind: 'hat', velocity: 0.2 });
    }
  }
}

/** Held roots when calm, half notes in the groove, driving eighths with an octave above. */
function addBass(notes: Note[], chord: TimedChord, beat: number, level: number): void {
  const root = bassNote(chord.root);
  const step = level >= 2 ? beat / 2 : level === 1 ? 2 * beat : chord.end - chord.start;
  const count = Math.round((chord.end - chord.start) / step);
  for (let i = 0; i < count; i++) {
    const start = chord.start + i * step;
    const offbeat = level >= 2 && i % 2 === 1;
    notes.push({
      start,
      duration: Math.min(step * 0.9, chord.end - start),
      midi: offbeat && level >= 3 ? root + 12 : root,
      velocity: offbeat ? 0.6 : 0.9,
    });
  }
}

/** Held chords up to the groove, struck on every beat from the build up. */
function addKeys(notes: Note[], chords: readonly TimedChord[], beat: number, level: number): void {
  let previous: number[] | undefined;
  for (const chord of chords) {
    const voicing = voiceChord(chordPitchClasses(chord), previous);
    previous = voicing;
    const step = level >= 2 ? beat : chord.end - chord.start;
    const count = Math.round((chord.end - chord.start) / step);
    for (let i = 0; i < count; i++) {
      const start = chord.start + i * step;
      const duration = Math.min(step * 0.85, chord.end - start);
      for (const midi of voicing) notes.push({ start, duration, midi, velocity: i === 0 ? 0.7 : 0.55 });
    }
  }
}

/**
 * One line of chord tones: a rhythm cell per bar, each note the chord tone nearest the one
 * before, moving by a seeded step now and then. Every fourth bar ends its phrase on a held note.
 */
function addLead(
  notes: Note[],
  chords: readonly TimedChord[],
  eighth: number,
  rng: ReturnType<typeof createRng>,
): void {
  let last = 67;
  chords.forEach((chord, bar) => {
    const phraseEnd = bar % 4 === 3;
    const cell = phraseEnd ? (LEAD_CELLS[3] ?? []) : (LEAD_CELLS[rng.int(3)] ?? []);
    const tones = leadTones(chordPitchClasses(chord));
    cell.forEach((slot, i) => {
      const start = chord.start + slot * eighth;
      const next = cell[i + 1];
      const until = next === undefined ? chord.end : chord.start + next * eighth;
      const target = last + rng.pick([-4, -2, 0, 0, 2, 4]);
      last = tones.reduce((best, t) => (Math.abs(t - target) < Math.abs(best - target) ? t : best));
      notes.push({ start, duration: (until - start) * 0.92, midi: last, velocity: i === 0 ? 0.95 : 0.8 });
    });
  });
}

function leadTones(pitchClasses: readonly number[]): number[] {
  const tones: number[] = [];
  for (let midi = LEAD_FLOOR; midi <= LEAD_CEILING; midi++) {
    if (pitchClasses.includes(midi % 12)) tones.push(midi);
  }
  return tones;
}

/** How loud each part sits in the mix. */
const STEM_GAIN: Readonly<Record<StemRole, number>> = {
  drums: 1,
  bass: 1.1,
  keys: 0.6,
  vocals: 1,
  guitar: 1,
  synth: 1,
};

export interface RenderedSong {
  readonly truth: SongTruth;
  /** The parts this song uses; every other stem is empty. */
  readonly roles: readonly StemRole[];
  readonly sampleRate: number;
  readonly stems: Readonly<Record<StemRole, Float32Array>>;
  /** The sum of the stems, sample for sample, with its peak at 0.9. */
  readonly mix: Float32Array;
}

/** Render a song to one stem per part and their mix. Deterministic. */
export function renderSong(song: Song, sampleRate = DEFAULT_SAMPLE_RATE): RenderedSong {
  if (song.style) return renderStyled(song);
  const { truth, parts } = arrangeSong(song);
  const { roles } = truth;
  const stems = {} as Record<StemRole, Float32Array>;
  for (const role of STEM_ROLES) stems[role] = new Float32Array(0);
  const mix = new Float32Array(Math.ceil(truth.duration * sampleRate));
  for (const role of roles) {
    const stem = renderRaw(parts[role], truth.duration, sampleRate);
    const gain = STEM_GAIN[role];
    for (let i = 0; i < stem.length; i++) {
      const v = (stem[i] ?? 0) * gain;
      stem[i] = v;
      mix[i] = (mix[i] ?? 0) + v;
    }
    stems[role] = stem;
  }
  let peak = 0;
  for (const s of mix) peak = Math.max(peak, Math.abs(s));
  const scale = peak > 0 ? 0.9 / peak : 1;
  for (const samples of [mix, ...roles.map((role) => stems[role])]) {
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * scale;
  }
  return { truth, roles, sampleRate, stems, mix };
}
