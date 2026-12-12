/**
 * The voice engine's data (ADR 23): a patch is a sound source shaped by an amplitude envelope,
 * an optional filter, vibrato and drive. Times are seconds, pitches semitones.
 */

/** Attack, decay and release in seconds; sustain 0–1. */
export interface Envelope {
  readonly a: number;
  readonly d: number;
  readonly s: number;
  readonly r: number;
}

export type Source =
  | {
      readonly kind: 'osc';
      readonly wave: 'sine' | 'triangle' | 'saw' | 'square';
      /** Square only, 0.05–0.95; default 0.5. */
      readonly pulseWidth?: number;
      /** Unison count; default 1. */
      readonly voices?: number;
      /** Cents of the outermost voice; voices spread evenly from −detune to +detune. */
      readonly detune?: number;
      /** Level of a sine one octave down; default 0. */
      readonly sub?: number;
      /** Level of white noise mixed in; default 0. */
      readonly noise?: number;
    }
  | {
      readonly kind: 'fm';
      readonly ratio: number;
      readonly index: number;
      /** Seconds for the index to fall by e towards a quarter of itself. */
      readonly indexDecay: number;
    }
  | {
      readonly kind: 'organ';
      /** Levels of harmonics 1, 2, 3, 4, 6 and 8. */
      readonly drawbars: readonly number[];
    }
  | {
      readonly kind: 'pluck';
      /** 0–1. */
      readonly brightness: number;
      /** Seconds to −60 dB. */
      readonly decay: number;
    };

export interface FilterSpec {
  readonly type: 'lp' | 'bp' | 'hp';
  /** Hz. */
  readonly cutoff: number;
  /** 0.5–8. */
  readonly q: number;
  /** Octaves added at the note's start, decaying. */
  readonly envAmount?: number;
  readonly envDecay?: number;
  /** 0–1: share of the note's pitch (against A3 = 220 Hz) added to the cutoff, in octaves. */
  readonly keyTrack?: number;
  /** Hz, on song time, so a sweep runs across notes. */
  readonly lfoRate?: number;
  /** Octaves. */
  readonly lfoDepth?: number;
}

export interface Patch {
  readonly source: Source;
  readonly amp: Envelope;
  readonly filter?: FilterSpec;
  /** Hz, semitones, seconds before it starts (it then fades in over 0.1 s). */
  readonly vibrato?: { readonly rate: number; readonly depth: number; readonly delay: number };
  /** 0 = none; out = tanh(x · (1 + 4·drive)) / tanh(1 + 4·drive). */
  readonly drive?: number;
  /** Every note starts `semitones` above its pitch and falls onto it as exp(−t / time): an 808's thump. */
  readonly drop?: { readonly semitones: number; readonly time: number };
  /** After the filter, the note becomes the sum of these band-passes (fixed, not key-tracked): a vowel. */
  readonly formants?: readonly Formant[];
  readonly gain: number;
}

export interface Formant {
  readonly hz: number;
  readonly q: number;
  readonly gain: number;
}
