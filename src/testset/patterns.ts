/**
 * The grammars a styled song's parts are written in (ADR 23): drum grids, pitched
 * grids and motifs. A bar is 16 sixteenth steps; bars are separated by `|`. Each parser throws
 * on a string it cannot read.
 */

export const STEPS_PER_BAR = 16;

const DRUM_VELOCITY: Readonly<Record<string, number>> = { X: 1, x: 0.8, o: 0.5, g: 0.25 };
/** Rolls: hits in one step, and their velocity. */
const DRUM_ROLL: Readonly<Record<string, { count: number; velocity: number }>> = {
  r: { count: 2, velocity: 0.7 },
  t: { count: 3, velocity: 0.6 },
};

/** A drum hit in a bar: its step and velocity. A roll's hits fall between steps (1.5). */
export interface GridHit {
  readonly step: number;
  readonly velocity: number;
}

/** A pitched grid's note in a bar: its symbol, first step and the step it ends at (≤ 16). */
export interface GridNote {
  readonly symbol: string;
  readonly step: number;
  readonly end: number;
}

/** A motif's note in a bar, or a rest (`degree` null). */
export interface MotifNote {
  readonly step: number;
  readonly steps: number;
  /** Semitones above the key's tonic at the part's octave, or null for a rest. */
  readonly semitones: number | null;
  /** The note starts a semitone flat and bends up. */
  readonly bend: boolean;
  /** The note glides in from the part's previous note. */
  readonly glide: boolean;
}

function bars(text: string, what: string, spaces: boolean): string[] {
  const out = text.split('|').map((bar) => (spaces ? bar.trim() : bar.replace(/\s+/g, '')));
  if (out.some((bar) => bar.length === 0)) throw new RangeError(`Empty bar in ${what} "${text}"`);
  return out;
}

function checkLength(bar: string, text: string, what: string): void {
  if (bar.length !== STEPS_PER_BAR) {
    throw new RangeError(`A ${what} bar must be ${STEPS_PER_BAR} steps, got "${bar}" in "${text}"`);
  }
}

/**
 * `X` 1, `x` 0.8, `o` 0.5, `g` 0.25, `-` nothing; `r` two hits in the step (0.7), `t` three
 * (0.6). One array of hits per bar.
 */
export function parseDrumGrid(text: string): GridHit[][] {
  return bars(text, 'drum grid', false).map((bar) => {
    checkLength(bar, text, 'drum grid');
    const hits: GridHit[] = [];
    [...bar].forEach((c, step) => {
      if (c === '-') return;
      const roll = DRUM_ROLL[c];
      if (roll) {
        for (let i = 0; i < roll.count; i++) {
          hits.push({ step: step + i / roll.count, velocity: roll.velocity });
        }
        return;
      }
      const velocity = DRUM_VELOCITY[c];
      if (velocity === undefined) throw new RangeError(`Bad drum step "${c}" in "${text}"`);
      hits.push({ step, velocity });
    });
    return hits;
  });
}

/**
 * A note character starts a note, `-` holds it, `.` ends it. `symbols` are the note characters
 * this kind of grid allows.
 */
export function parsePitchedGrid(text: string, symbols: string): GridNote[][] {
  return bars(text, 'pitched grid', false).map((bar) => {
    checkLength(bar, text, 'pitched grid');
    const notes: { symbol: string; step: number; end: number }[] = [];
    [...bar].forEach((c, step) => {
      const open = notes.at(-1);
      if (c === '-') return;
      if (open && open.end === STEPS_PER_BAR) open.end = step;
      if (c === '.') return;
      if (!symbols.includes(c)) throw new RangeError(`Bad grid step "${c}" in "${text}"`);
      notes.push({ symbol: c, step, end: STEPS_PER_BAR });
    });
    return notes;
  });
}

/** The figure characters: chord-relative degrees, and `a`/`u` leading to the next bar's root. */
export const FIGURE_SYMBOLS = '12345678au';
/** The comp characters: `x` strikes the chord, `X` strikes it hard. */
export const COMP_SYMBOLS = 'xX';

const MOTIF_TOKEN = /^(b|#)?([1-7])([',]*)(~)?(\^)?:(\d+)$/;
const REST_TOKEN = /^r:(\d+)$/;

/**
 * `degree:steps` tokens in a key's scale (`scale`: semitones of degrees 1–7): an optional `b`
 * or `#`, the degree, `'` an octave up or `,` down, an optional `~` (glide in from the part's
 * previous note), an optional `^` (bend up from a semitone flat). `r:steps` rests. Each bar must add up to 16 steps.
 */
export function parseMotif(text: string, scale: readonly number[]): MotifNote[][] {
  return bars(text, 'motif', true).map((bar) => {
    const notes: MotifNote[] = [];
    let step = 0;
    for (const token of bar.split(/\s+/)) {
      const rest = REST_TOKEN.exec(token);
      const match = MOTIF_TOKEN.exec(token);
      let steps: number;
      if (rest) {
        steps = Number(rest[1]);
        notes.push({ step, steps, semitones: null, bend: false, glide: false });
      } else if (match) {
        const [, accidental, degree, marks = '', glide, bend, count] = match;
        steps = Number(count);
        const octaves = [...marks].reduce((sum, m) => sum + (m === ',' ? -1 : 1), 0);
        const shift = accidental === 'b' ? -1 : accidental === '#' ? 1 : 0;
        const semitones = (scale[Number(degree) - 1] ?? 0) + shift + 12 * octaves;
        notes.push({ step, steps, semitones, bend: bend === '^', glide: glide === '~' });
      } else throw new RangeError(`Bad motif token "${token}" in "${text}"`);
      if (!(steps > 0)) throw new RangeError(`A motif token needs steps: "${token}" in "${text}"`);
      step += steps;
    }
    if (step !== STEPS_PER_BAR) {
      throw new RangeError(`A motif bar must add up to ${STEPS_PER_BAR} steps, got ${step}: "${bar}"`);
    }
    return notes;
  });
}

/**
 * When step `k` (0–16) of a bar falls, as a share of a beat from the bar's start, in beats:
 * the off-beat eighth is late by `swing` of a beat, and the sixteenths either side follow.
 */
export function stepBeats(k: number, swing: number): number {
  const beat = Math.floor(k / 4);
  const p = (k % 4) / 4;
  const warped = p < 0.5 ? (p * (0.5 + swing)) / 0.5 : 0.5 + swing + ((p - 0.5) * (0.5 - swing)) / 0.5;
  return beat + warped;
}
