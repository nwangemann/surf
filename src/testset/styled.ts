/**
 * Styled songs (ADR 23): a song whose parts are written as grids and motifs, played on
 * the voice engine's patches and kits, with effects, a tail gate and matched loudness. A song
 * without a `style` never comes here.
 */
import { chordPitchClasses } from '../analysis/chord.ts';
import { modeScale, parseKey } from '../analysis/mode.ts';
import { voiceChord, type DrumHit, type DrumKind, type Note } from './arrange.ts';
import { loudnessGain } from './loudness.ts';
import {
  COMP_SYMBOLS,
  FIGURE_SYMBOLS,
  parseDrumGrid,
  parseMotif,
  parsePitchedGrid,
  stepBeats,
} from './patterns.ts';
import { expandPiece, type TimedChord } from './score.ts';
import {
  rolesOf,
  STEM_ROLES,
  type ArrangedSong,
  type RenderedSong,
  type Song,
  type SongTruth,
  type StemRole,
} from './song.ts';
import { createRng } from '../core/rng.ts';
import { applyEffects, tailGate, type Effect } from './voices/effects.ts';
import { createFilter } from './voices/filter.ts';
import { KITS, renderKit } from './voices/kit.ts';
import { PATCHES } from './voices/patches.ts';
import { renderPart } from './voices/render.ts';

/** Styled songs render at this rate; the old songs keep 22,050 Hz. */
export const STYLED_SAMPLE_RATE = 32000;

export type PitchedRole = Exclude<StemRole, 'drums'>;

export interface SongStyle {
  readonly theme: string;
  /** Place in the library; old songs count as 0. */
  readonly order: number;
  readonly artist: string;
  /** 0 to 1/6: the share of a beat the off-beat eighth is late. */
  readonly swing?: number;
  readonly kit: keyof typeof KITS;
  /** Ids in `PATCHES`. */
  readonly patches: Partial<Record<PitchedRole, string>>;
  /** The octave a part's root or tonic sits in; default bass 2, the others 4. */
  readonly octaves?: Partial<Record<PitchedRole, number>>;
  readonly gains: Partial<Record<StemRole, number>>;
  readonly effects?: Partial<Record<StemRole, readonly Effect[]>>;
  /** Each section label's parts. */
  readonly parts: Readonly<Record<string, SectionParts>>;
  readonly brief: RideBrief;
}

export interface SectionParts {
  readonly drums?: DrumGrids;
  readonly bass?: PitchedPart;
  readonly keys?: PitchedPart;
  readonly guitar?: PitchedPart;
  readonly synth?: PitchedPart;
  readonly vocals?: PitchedPart;
  /** Noise swept up through a band-pass across the section, added into the drums. */
  readonly riser?: Riser;
}

/**
 * A riser: white noise through a band-pass whose centre sweeps from `from` to `to` Hz across the
 * section, ending `stopBeats` beats (default 0) before its end, its level rising as the square of
 * the way through to `level`. Needs drums in the section (it rides in their stem).
 */
export interface Riser {
  readonly from: number;
  readonly to: number;
  readonly level: number;
  /** Default 2. */
  readonly q?: number;
  readonly stopBeats?: number;
}

/**
 * A filter opening across a section: the part's sound through a 24 dB an octave low-pass whose
 * cutoff runs from `from` to `to` Hz (`to` under `from` closes it). Default q 0.9 and 0.7.
 */
export interface FilterOpening {
  readonly from: number;
  readonly to: number;
  readonly q?: number;
}

/** One grid per drum; `fill` replaces the drums it names in the section's last bar. */
export type DrumGrids = Partial<Record<DrumKind, string>> & {
  readonly fill?: Partial<Record<DrumKind, string>>;
};

export type PitchedPart = (
  /** One voice, chord-relative. */
  | { readonly kind: 'figure'; readonly grid: string; readonly gate?: number }
  /** The chord, struck; a `shell` voicing drops a four-note chord's fifth. */
  | {
      readonly kind: 'comp';
      readonly grid: string;
      readonly gate?: number;
      readonly voicing?: 'shell';
    }
  /** The chord, held for its length. */
  | { readonly kind: 'pad' }
  /** A written melody, key-relative; `glide` is the seconds a `~` note takes to arrive (0.09). */
  | { readonly kind: 'line'; readonly motif: string; readonly glide?: number }
) & { readonly open?: FilterOpening };

/** What the song's ride should be like, checked against its built ride. */
export interface RideBrief {
  /** Fewest and most launches at intensity 1. */
  readonly launches: readonly [number, number];
  /** Fewest and most ribbons standing at once. */
  readonly ribbons: readonly [number, number];
  /** At least this long with one ribbon. */
  readonly loneSeconds: number;
}

const BEATS_PER_BAR = 4;
const DEFAULT_GATE = 0.9;
const MOTIF_GATE = 0.92;
const PAD_VELOCITY = 0.7;
const DEFAULT_GLIDE = 0.09;
/** A riser's or an opening's filter moves every this many samples. */
const SWEEP_STEP = 16;
/** Seconds a riser fades out over, and an opening crosses back to the dry sound over. */
const SWEEP_FADE = 0.01;
const DRUM_KINDS: readonly DrumKind[] = [
  'kick',
  'snare',
  'hat',
  'clap',
  'shaker',
  'ride',
  'ghost',
  'openhat',
];

/**
 * A shell voicing's pitch classes: a four-note chord keeps its root, third and seventh and drops
 * its fifth; a triad is left whole.
 */
export function shellOf(pitchClasses: readonly number[]): number[] {
  return pitchClasses.length === 4 ? pitchClasses.filter((_, i) => i !== 2) : [...pitchClasses];
}

/** Semitones above a chord's root for a figure character. */
function figureSemitones(symbol: string, chord: TimedChord): number {
  const minorThird = ['min', 'min7', 'dim', 'dim7', 'hdim7'].includes(chord.quality);
  const flatFifth = ['dim', 'dim7', 'hdim7'].includes(chord.quality);
  switch (symbol) {
    case '1':
      return 0;
    case '2':
      return 2;
    case '3':
      return minorThird ? 3 : 4;
    case '4':
      return 5;
    case '5':
      return flatFifth ? 6 : 7;
    case '6':
      return 9;
    case '7':
      return chord.quality === 'maj7' ? 11 : 10;
    case '8':
      return 12;
    default:
      throw new RangeError(`Not a figure degree: "${symbol}"`);
  }
}

/** Turn a styled song into notes and drum hits for each part, with the exact answers. */
export function arrangeStyled(song: Song): ArrangedSong {
  const style = song.style;
  if (!style) throw new RangeError(`${song.id} has no style`);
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
  const bar = BEATS_PER_BAR * beat;
  const swing = style.swing ?? 0;
  const timeOf = (barStart: number, step: number) => barStart + stepBeats(step, swing) * beat;
  const chordAt = (t: number): TimedChord => {
    const found = base.chords.find((c) => t >= c.start - 1e-9 && t < c.end - 1e-9);
    const chord = found ?? base.chords.at(-1);
    if (!chord) throw new RangeError(`${song.id} has no chords`);
    return chord;
  };
  const octaveOf = (role: PitchedRole) => style.octaves?.[role] ?? (role === 'bass' ? 2 : 4);

  const notes: Record<PitchedRole, Note[]> = {
    bass: [],
    keys: [],
    vocals: [],
    guitar: [],
    synth: [],
  };
  const drums: DrumHit[] = [];
  const active: Record<StemRole, [number, number][]> = {
    drums: [],
    bass: [],
    keys: [],
    vocals: [],
    guitar: [],
    synth: [],
  };
  const voicings: Partial<Record<PitchedRole, number[]>> = {};

  song.sections.forEach((section, index) => {
    const span = spans[index];
    if (!span) throw new RangeError(`Section ${index} of ${song.id} has no span`);
    const parts = style.parts[section.label];
    const bars = Math.round((span.end - span.start) / bar);
    for (const role of section.roles) {
      if (!parts?.[role]) {
        throw new RangeError(`${song.id}: section "${section.label}" lists ${role} but has no part for it`);
      }
      const last = active[role].at(-1);
      if (last && Math.abs(last[1] - span.start) < 1e-9) last[1] = span.end;
      else active[role].push([span.start, span.end]);
    }
    if (!parts) return;

    for (const role of section.roles) {
      if (role === 'drums') {
        const grids = parts.drums ?? {};
        for (const kind of DRUM_KINDS) {
          const main = grids[kind];
          const fill = grids.fill?.[kind];
          if (main === undefined && fill === undefined) continue;
          const mainBars = main === undefined ? [[]] : parseDrumGrid(main);
          const fillBars = fill === undefined ? undefined : parseDrumGrid(fill);
          for (let b = 0; b < bars; b++) {
            const barStart = span.start + b * bar;
            const hits =
              fillBars && b === bars - 1
                ? (fillBars[b % fillBars.length] ?? [])
                : (mainBars[b % mainBars.length] ?? []);
            for (const { step, velocity } of hits) {
              drums.push({ time: timeOf(barStart, step), kind, velocity });
            }
          }
        }
        continue;
      }
      const part = parts[role];
      if (!part) continue;
      const out = notes[role];
      const octave = octaveOf(role);
      switch (part.kind) {
        case 'pad': {
          const chords = base.chords.filter(
            (c) => c.start >= span.start - 1e-9 && c.start < span.end - 1e-9,
          );
          for (const chord of chords) {
            const voicing = voiceChord(chordPitchClasses(chord), voicings[role]);
            voicings[role] = voicing;
            for (const midi of voicing) {
              out.push({
                start: chord.start,
                duration: chord.end - chord.start,
                midi: midi + 12 * (octave - 4),
                velocity: PAD_VELOCITY,
              });
            }
          }
          break;
        }
        case 'line': {
          const key = parseKey(section.key);
          const tonic = 12 * (octave + 1) + key.tonic;
          const motif = parseMotif(part.motif, modeScale(key.mode));
          const glideTime = part.glide ?? DEFAULT_GLIDE;
          // The note a `~` glides from: the part's last note, across bars; a rest clears it.
          let previous: number | null = null;
          for (let b = 0; b < bars; b++) {
            const barStart = span.start + b * bar;
            let first = true;
            for (const note of motif[b % motif.length] ?? []) {
              if (note.semitones === null) {
                previous = null;
                continue;
              }
              const start = timeOf(barStart, note.step);
              const end = timeOf(barStart, note.step + note.steps);
              const midi = tonic + note.semitones;
              const glide = note.glide && previous !== null && previous !== midi;
              out.push({
                start,
                duration: (end - start) * MOTIF_GATE,
                midi,
                velocity: first ? 0.95 : 0.8,
                ...(glide
                  ? { bendFrom: (previous ?? midi) - midi, bendTime: glideTime }
                  : note.bend && { bendFrom: -1 }),
              });
              previous = midi;
              first = false;
            }
          }
          break;
        }
        case 'figure':
        case 'comp': {
          const gate = part.gate ?? DEFAULT_GATE;
          const grid = parsePitchedGrid(
            part.grid,
            part.kind === 'figure' ? FIGURE_SYMBOLS : COMP_SYMBOLS,
          );
          for (let b = 0; b < bars; b++) {
            const barStart = span.start + b * bar;
            for (const note of grid[b % grid.length] ?? []) {
              const start = timeOf(barStart, note.step);
              const end = timeOf(barStart, note.end);
              const duration = (end - start) * gate;
              const chord = chordAt(start);
              const velocity =
                note.symbol === 'X' ? 1 : note.step === 0 || note.step === 8 ? 0.9 : 0.75;
              if (part.kind === 'comp') {
                const classes = chordPitchClasses(chord);
                const voicing = voiceChord(
                  part.voicing === 'shell' ? shellOf(classes) : classes,
                  voicings[role],
                );
                voicings[role] = voicing;
                for (const midi of voicing) {
                  out.push({ start, duration, midi: midi + 12 * (octave - 4), velocity });
                }
                continue;
              }
              const root = 12 * (octave + 1) + chord.root;
              let midi: number;
              if (note.symbol === 'a' || note.symbol === 'u') {
                const next = chordAt(barStart + bar);
                midi = 12 * (octave + 1) + next.root + (note.symbol === 'a' ? -1 : 1);
              } else midi = root + figureSemitones(note.symbol, chord);
              out.push({ start, duration, midi, velocity });
            }
          }
          break;
        }
      }
    }
  });

  const sorted = (list: readonly number[]) => uniqueTimes(list.toSorted((x, y) => x - y));
  for (const role of Object.keys(notes) as PitchedRole[]) {
    notes[role].sort((x, y) => x.start - y.start || x.midi - y.midi);
  }
  drums.sort((x, y) => x.time - y.time);
  const pitched = (role: PitchedRole) => ({
    onsets: sorted(notes[role].map((n) => n.start)),
    active: active[role],
  });
  const truth: SongTruth = {
    ...base,
    roles: rolesOf(song),
    stems: {
      drums: { onsets: sorted(drums.map((h) => h.time)), active: active.drums },
      bass: pitched('bass'),
      keys: pitched('keys'),
      vocals: pitched('vocals'),
      guitar: pitched('guitar'),
      synth: pitched('synth'),
    },
    levels: song.sections.map((section, index) => ({
      start: spans[index]?.start ?? 0,
      end: spans[index]?.end ?? 0,
      level: section.level,
    })),
  };
  const empty = { notes: [], drums: [] };
  return {
    truth,
    parts: {
      drums: { ...empty, drums },
      bass: { ...empty, notes: notes.bass },
      keys: { ...empty, notes: notes.keys },
      vocals: { ...empty, notes: notes.vocals },
      guitar: { ...empty, notes: notes.guitar },
      synth: { ...empty, notes: notes.synth },
    },
  };
}

function uniqueTimes(times: readonly number[]): number[] {
  const out: number[] = [];
  for (const t of times) if (out.length === 0 || t - (out.at(-1) ?? 0) > 1e-6) out.push(t);
  return out;
}

/**
 * Render a styled song at `STYLED_SAMPLE_RATE`: each part through its patch or kit, its gain,
 * its effects and the tail gate; then one loudness gain on the mix and every stem alike (a
 * scalar, with the soft limiter's curve where a peak would pass the ceiling), so the mix stays the
 * exact sum of its stems.
 */
export function renderStyled(song: Song): RenderedSong {
  const style = song.style;
  if (!style) throw new RangeError(`${song.id} has no style`);
  const sr = STYLED_SAMPLE_RATE;
  const { truth, parts } = arrangeStyled(song);
  const { roles } = truth;
  const beatSeconds = 60 / song.bpm;
  const barSeconds = BEATS_PER_BAR * beatSeconds;
  const kicks = parts.drums.drums.filter((h) => h.kind === 'kick').map((h) => h.time);
  const stems = {} as Record<StemRole, Float32Array>;
  for (const role of STEM_ROLES) stems[role] = new Float32Array(0);
  const mix = new Float32Array(Math.ceil(truth.duration * sr));
  for (const section of song.sections) {
    if (style.parts[section.label]?.riser && !section.roles.includes('drums')) {
      throw new RangeError(`${song.id}: section "${section.label}" has a riser but no drums to carry it`);
    }
  }

  for (const role of roles) {
    const seed = song.seed + STEM_ROLES.indexOf(role);
    let stem: Float32Array;
    if (role === 'drums') {
      stem = renderKit(parts.drums.drums, KITS[style.kit], truth.duration, sr, seed);
      song.sections.forEach((section, i) => {
        const riser = style.parts[section.label]?.riser;
        const span = truth.levels[i];
        if (riser && span) addRiser(stem, riser, span, beatSeconds, sr, song.seed + 100 + i);
      });
    } else {
      const id = style.patches[role];
      const patch = id === undefined ? undefined : PATCHES[id];
      if (!patch) throw new RangeError(`${song.id}: no patch for ${role} ("${id ?? ''}")`);
      stem = renderPart(parts[role].notes, patch, truth.duration, sr, seed);
      song.sections.forEach((section, i) => {
        const open = style.parts[section.label]?.[role]?.open;
        const span = truth.levels[i];
        if (open && span && section.roles.includes(role)) openFilter(stem, open, span, sr);
      });
    }
    const gain = style.gains[role] ?? 1;
    for (let i = 0; i < stem.length; i++) stem[i] = (stem[i] ?? 0) * gain;
    applyEffects(stem, style.effects?.[role] ?? [], { sampleRate: sr, beatSeconds, kicks });
    tailGate(stem, truth.stems[role].active, barSeconds, sr);
    for (let i = 0; i < stem.length; i++) mix[i] = (mix[i] ?? 0) + (stem[i] ?? 0);
    stems[role] = stem;
  }

  const gain = loudnessGain(mix, sr);
  for (const samples of [mix, ...roles.map((role) => stems[role])]) {
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * (gain[i] ?? 1);
  }
  return { truth, roles, sampleRate: sr, stems, mix };
}


interface Span {
  readonly start: number;
  readonly end: number;
}

/** Adds a riser across `span` into a drums stem (engine addition 1). */
function addRiser(
  stem: Float32Array,
  riser: Riser,
  span: Span,
  beatSeconds: number,
  sampleRate: number,
  seed: number,
): void {
  const first = Math.round(span.start * sampleRate);
  const end = Math.min(
    stem.length,
    Math.round((span.end - (riser.stopBeats ?? 0) * beatSeconds) * sampleRate),
  );
  const n = end - first;
  if (n <= 1) return;
  const rng = createRng(seed);
  const filter = createFilter('bp', sampleRate);
  const q = riser.q ?? 2;
  const ratio = riser.to / riser.from;
  const fade = Math.max(1, Math.round(SWEEP_FADE * sampleRate));
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1);
    if (k % SWEEP_STEP === 0) filter.set(riser.from * ratio ** u, q);
    const tail = Math.min(1, (n - 1 - k) / fade);
    const i = first + k;
    stem[i] = (stem[i] ?? 0) + filter.step(rng.next() * 2 - 1) * riser.level * u * u * tail;
  }
}

/** Runs a part's samples in `span` through an opening low-pass. */
function openFilter(stem: Float32Array, open: FilterOpening, span: Span, sampleRate: number): void {
  const first = Math.round(span.start * sampleRate);
  const end = Math.min(stem.length, Math.round(span.end * sampleRate));
  const n = end - first;
  if (n <= 1) return;
  const a = createFilter('lp', sampleRate);
  const b = createFilter('lp', sampleRate);
  const ratio = open.to / open.from;
  const fade = Math.max(1, Math.round(SWEEP_FADE * sampleRate));
  for (let k = 0; k < n; k++) {
    if (k % SWEEP_STEP === 0) {
      const fc = open.from * ratio ** (k / (n - 1));
      a.set(fc, open.q ?? 0.9);
      b.set(fc, 0.7);
    }
    const i = first + k;
    const dry = stem[i] ?? 0;
    const wet = b.step(a.step(dry));
    const toDry = Math.max(0, 1 - (n - 1 - k) / fade);
    stem[i] = wet + (dry - wet) * toDry;
  }
}
