/** The patches of the sample pack's songs (ADR 23). */
import type { Patch } from './types.ts';

export const PATCHES: Readonly<Record<string, Patch>> = {
  epiano: {
    source: { kind: 'fm', ratio: 1, index: 1.8, indexDecay: 0.35 },
    amp: { a: 0.004, d: 1.2, s: 0.25, r: 0.25 },
    filter: { type: 'lp', cutoff: 3200, q: 0.7, keyTrack: 0.5 },
    gain: 1,
  },
  'liquid-keys': {
    source: { kind: 'fm', ratio: 2, index: 1.2, indexDecay: 0.5 },
    amp: { a: 0.004, d: 1.5, s: 0.2, r: 0.35 },
    filter: { type: 'lp', cutoff: 4200, q: 0.7, keyTrack: 0.5 },
    gain: 0.9,
  },
  organ: {
    source: { kind: 'organ', drawbars: [1, 0.8, 0.6, 0.3, 0.2, 0.15] },
    amp: { a: 0.008, d: 0.1, s: 0.95, r: 0.06 },
    filter: { type: 'lp', cutoff: 3500, q: 0.7 },
    vibrato: { rate: 6, depth: 0.08, delay: 0 },
    drive: 0.15,
    gain: 0.8,
  },
  'round-bass': {
    source: { kind: 'osc', wave: 'saw', sub: 0.8 },
    amp: { a: 0.006, d: 0.3, s: 0.7, r: 0.08 },
    filter: { type: 'lp', cutoff: 420, q: 1, envAmount: 1.5, envDecay: 0.15 },
    gain: 1.2,
  },
  reese: {
    source: { kind: 'osc', wave: 'saw', voices: 3, detune: 22, sub: 0.9 },
    amp: { a: 0.01, d: 0.2, s: 0.9, r: 0.1 },
    filter: { type: 'lp', cutoff: 380, q: 2.2, lfoRate: 0.18, lfoDepth: 1.3 },
    drive: 0.5,
    gain: 1.1,
  },
  upright: {
    source: { kind: 'pluck', brightness: 0.22, decay: 1.1 },
    amp: { a: 0.002, d: 0.1, s: 1, r: 0.05 },
    filter: { type: 'lp', cutoff: 900, q: 0.7 },
    gain: 1.5,
  },
  'steel-pluck': {
    source: { kind: 'pluck', brightness: 0.7, decay: 2.4 },
    amp: { a: 0.002, d: 0.1, s: 1, r: 0.08 },
    gain: 1,
  },
  'warm-pad': {
    source: { kind: 'osc', wave: 'saw', voices: 3, detune: 12 },
    amp: { a: 0.4, d: 0.5, s: 0.85, r: 0.8 },
    filter: { type: 'lp', cutoff: 1300, q: 0.8, lfoRate: 0.07, lfoDepth: 0.5 },
    gain: 0.7,
  },
  'night-pad': {
    source: { kind: 'osc', wave: 'square', pulseWidth: 0.35, voices: 3, detune: 9 },
    amp: { a: 0.6, d: 0.5, s: 0.9, r: 1.0 },
    filter: { type: 'lp', cutoff: 1700, q: 1, lfoRate: 0.05, lfoDepth: 0.8 },
    gain: 0.6,
  },
  whistle: {
    source: { kind: 'osc', wave: 'sine', noise: 0.04 },
    amp: { a: 0.06, d: 0.2, s: 0.85, r: 0.12 },
    filter: { type: 'bp', cutoff: 220, q: 1.2, keyTrack: 1 },
    vibrato: { rate: 5.5, depth: 0.25, delay: 0.25 },
    gain: 0.9,
  },
  'soft-lead': {
    source: { kind: 'osc', wave: 'triangle', voices: 2, detune: 6 },
    amp: { a: 0.02, d: 0.3, s: 0.7, r: 0.2 },
    filter: { type: 'lp', cutoff: 3000, q: 0.9, keyTrack: 0.6 },
    vibrato: { rate: 5, depth: 0.15, delay: 0.3 },
    gain: 0.9,
  },
  reed: {
    source: { kind: 'osc', wave: 'square', pulseWidth: 0.3 },
    amp: { a: 0.03, d: 0.15, s: 0.85, r: 0.08 },
    filter: { type: 'bp', cutoff: 1400, q: 1.6, keyTrack: 0.5 },
    vibrato: { rate: 5, depth: 0.3, delay: 0.15 },
    drive: 0.35,
    gain: 0.9,
  },
  808: {
    source: { kind: 'osc', wave: 'sine' },
    amp: { a: 0.002, d: 0.6, s: 0.75, r: 0.12 },
    filter: { type: 'lp', cutoff: 900, q: 0.7 },
    drop: { semitones: 12, time: 0.03 },
    drive: 0.55,
    gain: 1.4,
  },
  supersaw: {
    source: { kind: 'osc', wave: 'saw', voices: 7, detune: 38 },
    amp: { a: 0.005, d: 0.3, s: 0.8, r: 0.25 },
    filter: { type: 'lp', cutoff: 5200, q: 0.8, envAmount: 1, envDecay: 0.2 },
    gain: 0.55,
  },
  bells: {
    source: { kind: 'fm', ratio: 3.5, index: 2.5, indexDecay: 0.25 },
    amp: { a: 0.002, d: 0.6, s: 0, r: 0.4 },
    gain: 0.7,
  },
  'vox-ah': {
    source: { kind: 'osc', wave: 'saw', noise: 0.03 },
    amp: { a: 0.02, d: 0.2, s: 0.85, r: 0.12 },
    filter: { type: 'lp', cutoff: 4500, q: 0.7 },
    formants: [
      { hz: 800, q: 6, gain: 1 },
      { hz: 1150, q: 7, gain: 0.6 },
      { hz: 2900, q: 9, gain: 0.25 },
    ],
    vibrato: { rate: 5.5, depth: 0.2, delay: 0.2 },
    gain: 1.6,
  },
  'soft-piano': {
    source: { kind: 'fm', ratio: 1, index: 0.9, indexDecay: 0.25 },
    amp: { a: 0.006, d: 2.2, s: 0.1, r: 0.6 },
    filter: { type: 'lp', cutoff: 1800, q: 0.6, keyTrack: 0.4 },
    gain: 1,
  },
  'mist-pad': {
    source: { kind: 'osc', wave: 'triangle', voices: 4, detune: 10 },
    amp: { a: 1.2, d: 1, s: 0.9, r: 2 },
    filter: { type: 'lp', cutoff: 1100, q: 0.7, lfoRate: 0.04, lfoDepth: 0.6 },
    gain: 0.8,
  },
  'soft-bass': {
    source: { kind: 'osc', wave: 'triangle', sub: 0.5 },
    amp: { a: 0.02, d: 0.6, s: 0.8, r: 0.3 },
    filter: { type: 'lp', cutoff: 600, q: 0.7 },
    gain: 1.3,
  },
  // Three times the whistle's breath; centred just above the note (key tracking counts from A3).
  flute: {
    source: { kind: 'osc', wave: 'sine', noise: 0.12 },
    amp: { a: 0.08, d: 0.3, s: 0.85, r: 0.25 },
    filter: { type: 'bp', cutoff: 300, q: 0.7, keyTrack: 1 },
    vibrato: { rate: 4.8, depth: 0.18, delay: 0.35 },
    gain: 1,
  },
  // A sine sub with overtones from its drive, so a phone can hear it.
  sub: {
    source: { kind: 'osc', wave: 'sine' },
    amp: { a: 0.01, d: 0.4, s: 0.95, r: 0.25 },
    filter: { type: 'lp', cutoff: 300, q: 0.7 },
    drive: 0.3,
    gain: 1.5,
  },
  stab: {
    source: { kind: 'osc', wave: 'saw', voices: 2, detune: 14 },
    amp: { a: 0.003, d: 0.18, s: 0, r: 0.1 },
    filter: { type: 'lp', cutoff: 1400, q: 2, envAmount: 2, envDecay: 0.06 },
    gain: 0.8,
  },
  marimba: {
    source: { kind: 'fm', ratio: 4, index: 1.6, indexDecay: 0.04 },
    amp: { a: 0.002, d: 0.35, s: 0, r: 0.15 },
    filter: { type: 'lp', cutoff: 3500, q: 0.7, keyTrack: 0.3 },
    gain: 1.1,
  },
  // The siren's sweep is written as glides in its line; the vibrato stays small.
  siren: {
    source: { kind: 'osc', wave: 'square', pulseWidth: 0.4 },
    amp: { a: 0.01, d: 0.1, s: 0.9, r: 0.3 },
    filter: { type: 'lp', cutoff: 2400, q: 1, keyTrack: 0.3 },
    vibrato: { rate: 6, depth: 0.3, delay: 0.15 },
    gain: 0.6,
  },
  // Petal Parade's plucked and struck voices: every note short, nothing held.
  // The tine's clank: an inharmonic ratio, so it stays apart from Jungle's marimba.
  kalimba: {
    source: { kind: 'fm', ratio: 5.4, index: 0.7, indexDecay: 0.03 },
    amp: { a: 0.001, d: 0.9, s: 0, r: 0.35 },
    filter: { type: 'lp', cutoff: 4000, q: 0.7, keyTrack: 0.4 },
    gain: 1,
  },
  'music-box': {
    source: { kind: 'fm', ratio: 7, index: 0.9, indexDecay: 0.15 },
    amp: { a: 0.001, d: 1.4, s: 0, r: 0.6 },
    filter: { type: 'hp', cutoff: 400, q: 0.7 },
    gain: 0.8,
  },
  'bright-marimba': {
    source: { kind: 'fm', ratio: 10, index: 0.5, indexDecay: 0.02 },
    amp: { a: 0.002, d: 0.45, s: 0, r: 0.2 },
    filter: { type: 'lp', cutoff: 6000, q: 0.7, keyTrack: 0.5 },
    gain: 1,
  },
  nylon: {
    source: { kind: 'pluck', brightness: 0.4, decay: 1.3 },
    amp: { a: 0.002, d: 0.1, s: 1, r: 0.06 },
    filter: { type: 'lp', cutoff: 2600, q: 0.7 },
    gain: 1.2,
  },
  tuba: {
    source: { kind: 'osc', wave: 'saw', sub: 0.3 },
    amp: { a: 0.03, d: 0.25, s: 0.7, r: 0.1 },
    filter: { type: 'lp', cutoff: 350, q: 1, envAmount: 1.2, envDecay: 0.07 },
    drive: 0.1,
    gain: 1.3,
  },
  // Western Waltz: a bright, short twang cut below the bass, short brass stabs, and a whistle with
  // a wider, quicker vibrato and more breath than Sunset's.
  twang: {
    source: { kind: 'pluck', brightness: 0.85, decay: 1.6 },
    amp: { a: 0.002, d: 0.1, s: 1, r: 0.06 },
    filter: { type: 'hp', cutoff: 180, q: 0.7 },
    gain: 1,
  },
  brass: {
    source: { kind: 'osc', wave: 'saw', voices: 2, detune: 8 },
    amp: { a: 0.025, d: 0.2, s: 0.5, r: 0.08 },
    filter: { type: 'lp', cutoff: 900, q: 1, envAmount: 1.8, envDecay: 0.08, keyTrack: 0.3 },
    drive: 0.2,
    gain: 0.8,
  },
  'prairie-whistle': {
    source: { kind: 'osc', wave: 'sine', noise: 0.06 },
    amp: { a: 0.04, d: 0.2, s: 0.85, r: 0.15 },
    filter: { type: 'bp', cutoff: 260, q: 1, keyTrack: 1 },
    vibrato: { rate: 6, depth: 0.35, delay: 0.2 },
    gain: 0.9,
  },
  // Jazzy Jacuzzi: a muted trumpet (thin below 500 Hz, a nasal peak near 1.4 kHz, far above
  // vox-ah's vowel) and a vibraphone, Jungle's marimba ratio ringing ten times as long; its motor
  // is a tremolo on the stem.
  harmon: {
    source: { kind: 'osc', wave: 'saw', noise: 0.02 },
    amp: { a: 0.03, d: 0.15, s: 0.8, r: 0.08 },
    filter: { type: 'hp', cutoff: 500, q: 0.7 },
    formants: [
      { hz: 1400, q: 4, gain: 1 },
      { hz: 2400, q: 6, gain: 0.6 },
      { hz: 3600, q: 8, gain: 0.25 },
    ],
    vibrato: { rate: 5, depth: 0.12, delay: 0.35 },
    drive: 0.15,
    gain: 1.2,
  },
  vibes: {
    source: { kind: 'fm', ratio: 4, index: 0.8, indexDecay: 0.2 },
    amp: { a: 0.002, d: 2.2, s: 0, r: 0.5 },
    filter: { type: 'lp', cutoff: 5000, q: 0.7, keyTrack: 0.3 },
    gain: 1,
  },
  // Euphoric: a bass rolling off the beat (a saw with a sub, its filter blipping open on each
  // note) and a soaring lead (three detuned saws, vibrato once a note has held).
  'roll-bass': {
    source: { kind: 'osc', wave: 'saw', sub: 0.6 },
    amp: { a: 0.003, d: 0.15, s: 0.55, r: 0.05 },
    filter: { type: 'lp', cutoff: 650, q: 1.1, envAmount: 1.2, envDecay: 0.08 },
    drive: 0.25,
    gain: 1,
  },
  'lead-saw': {
    source: { kind: 'osc', wave: 'saw', voices: 3, detune: 14 },
    amp: { a: 0.01, d: 0.25, s: 0.85, r: 0.22 },
    filter: { type: 'lp', cutoff: 4200, q: 0.9, keyTrack: 0.4 },
    vibrato: { rate: 5.5, depth: 0.18, delay: 0.3 },
    gain: 0.8,
  },
};
