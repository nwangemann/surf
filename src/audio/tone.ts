/**
 * The sounds that answer the rider (ADR 13), all under the music: one soft note for a landing on
 * a ribbon, in that instrument's voice; a splash of water for a firm landing and for any on the
 * sea; the hiss of the board's edge through a carve; and on an upper rail (ADR 31) a metallic
 * clink at the catch and a metallic hiss while it is ground. Which note, which voice and how loud are
 * decided in `src/core/touch.ts`; this file only makes the sound, on the audio clock.
 */
import { createRng } from '../core/rng.ts';
import type { ToneVoice } from '../core/touch.ts';
import type { AudioEngine } from './engine.ts';

type Sounding = Pick<AudioEngine, 'context' | 'output' | 'whenAt'>;

/** The plain voice: a sine with a quieter octave above it, heard on a phone's small speaker. */
const PLAIN: ToneVoice = { wave: 'sine', upper: 0.25, attack: 0.012, length: 1, level: 1 };

/**
 * Sounds `frequency` hertz at `level` (a gain) for `seconds`, at song time `t` or now if that has
 * passed, in `voice`: its shape, how much of the octave above is in it, and how it comes in.
 */
export function playTone(
  engine: Sounding,
  t: number,
  frequency: number,
  level: number,
  seconds: number,
  voice: ToneVoice = PLAIN,
): void {
  const loud = level * voice.level;
  if (loud <= 0) return;
  const { context } = engine;
  const when = Math.max(context.currentTime, engine.whenAt(t));
  const end = when + seconds * voice.length;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(loud, when + voice.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  gain.connect(engine.output);
  const upper = context.createGain();
  upper.gain.value = voice.upper;
  upper.connect(gain);
  const tones = [context.createOscillator(), context.createOscillator()] as const;
  tones[0].type = voice.wave;
  tones[0].frequency.value = frequency;
  tones[0].connect(gain);
  tones[1].frequency.value = frequency * 2;
  tones[1].connect(upper);
  for (const tone of tones) {
    tone.start(when);
    tone.stop(end);
  }
  tones[0].addEventListener('ended', () => {
    gain.disconnect();
    upper.disconnect();
  });
}

/** Seconds a splash lasts, and of noise kept to make water sounds from. */
const SPLASH_SECONDS = 0.38;
const NOISE_SECONDS = 1.5;
/** The hiss follows its level over about this many seconds, so it never clicks. */
const HISS_EASE = 0.05;
/** A change in the hiss's level smaller than this is not worth telling the audio clock. */
const HISS_STEP = 0.001;

/** Seconds a rail's clink rings. */
const CLINK_SECONDS = 0.16;
/**
 * The ringing bands of a metal bar, in hertz, with their sharpness (Q) and gain: spaced unevenly,
 * as a struck bar's are, so the noise through them rings like metal and not like a note.
 */
const METAL = [
  { at: 2350, q: 14, gain: 5 },
  { at: 3790, q: 16, gain: 5 },
  { at: 6120, q: 12, gain: 3.5 },
] as const;

/** The water sounds of one ride, and the rails'. */
export interface WaterSounds {
  /** A splash at song time `t` (or now if that has passed) at `level`, a gain. */
  splash(t: number, level: number): void;
  /** Sets how loud the carve's hiss is from now on, as a gain. Cheap to call every frame. */
  hiss(level: number): void;
  /** A rail's catch (ADR 31): a short metallic clink at song time `t` at `level`, a gain. */
  clink(t: number, level: number): void;
  /** Sets how loud the metallic hiss of a rail's grind is from now on, as a gain. Cheap per frame. */
  grind(level: number): void;
  dispose(): void;
}

/**
 * Makes the splash and the hiss for `engine`: both are one stretch of noise, the same every time,
 * through filters. The hiss runs all the while at a gain of nothing until `hiss` raises it.
 */
export function createWaterSounds(engine: Sounding): WaterSounds {
  const { context } = engine;
  const length = Math.floor(context.sampleRate * NOISE_SECONDS);
  const noise = context.createBuffer(1, length, context.sampleRate);
  const samples = noise.getChannelData(0);
  const rng = createRng(0x5eaf0a11);
  for (let i = 0; i < length; i++) samples[i] = rng.next() * 2 - 1;

  // The hiss: the top of the noise, looping.
  const hissSource = context.createBufferSource();
  hissSource.buffer = noise;
  hissSource.loop = true;
  const hissFilter = context.createBiquadFilter();
  hissFilter.type = 'highpass';
  hissFilter.frequency.value = 3200;
  const hissGain = context.createGain();
  hissGain.gain.value = 0;
  hissSource.connect(hissFilter).connect(hissGain).connect(engine.output);
  hissSource.start();
  let hissAt = 0;
  let splashes = 0;

  /** Sends `from` through the metal's ringing bands into `to`; returns the band filters. */
  const ring = (from: AudioNode, to: AudioNode): BiquadFilterNode[] =>
    METAL.map((band) => {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = band.at;
      filter.Q.value = band.q;
      const gain = context.createGain();
      gain.gain.value = band.gain;
      from.connect(filter).connect(gain).connect(to);
      return filter;
    });

  // The grind: the same noise, at another place in it, through the metal's bands, looping.
  const grindSource = context.createBufferSource();
  grindSource.buffer = noise;
  grindSource.loop = true;
  const grindGain = context.createGain();
  grindGain.gain.value = 0;
  ring(grindSource, grindGain);
  grindGain.connect(engine.output);
  grindSource.start(0, NOISE_SECONDS / 2);
  let grindAt = 0;

  return {
    splash(t, level) {
      if (level <= 0) return;
      const when = Math.max(context.currentTime, engine.whenAt(t));
      const source = context.createBufferSource();
      source.buffer = noise;
      // A band of the noise that falls as the water does.
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
      filter.frequency.setValueAtTime(2600, when);
      filter.frequency.exponentialRampToValueAtTime(700, when + SPLASH_SECONDS);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(level, when + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + SPLASH_SECONDS);
      source.connect(filter).connect(gain).connect(engine.output);
      // Each splash starts somewhere else in the noise, so two never sound the same.
      source.start(when, (splashes++ * 0.137) % (NOISE_SECONDS - SPLASH_SECONDS), SPLASH_SECONDS);
      source.addEventListener('ended', () => gain.disconnect());
    },
    hiss(level) {
      const change = level - hissAt;
      if (change < HISS_STEP && change > -HISS_STEP && (level > 0 || hissAt === 0)) return;
      hissAt = level;
      hissGain.gain.setTargetAtTime(level, context.currentTime, HISS_EASE);
    },
    clink(t, level) {
      if (level <= 0) return;
      const when = Math.max(context.currentTime, engine.whenAt(t));
      const source = context.createBufferSource();
      source.buffer = noise;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(level, when + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + CLINK_SECONDS);
      const bands = ring(source, gain);
      gain.connect(engine.output);
      source.start(when, (splashes++ * 0.137) % (NOISE_SECONDS - CLINK_SECONDS), CLINK_SECONDS);
      source.addEventListener('ended', () => {
        for (const band of bands) band.disconnect();
        gain.disconnect();
      });
    },
    grind(level) {
      const change = level - grindAt;
      if (change < HISS_STEP && change > -HISS_STEP && (level > 0 || grindAt === 0)) return;
      grindAt = level;
      grindGain.gain.setTargetAtTime(level, context.currentTime, HISS_EASE);
    },
    dispose() {
      hissSource.stop();
      hissGain.disconnect();
      grindSource.stop();
      grindGain.disconnect();
    },
  };
}

/** A note held for as long as something lasts, its level followed like the hiss's. */
export interface HeldNote {
  /**
   * Sets how loud the note is from now on, as a gain, and at `frequency` hertz in `voice`'s shape.
   * The pitch is taken only as the note comes in from silence, so it never slides. Cheap to call
   * every frame.
   */
  hold(level: number, frequency: number, voice?: ToneVoice): void;
  /** Cuts the note to nothing at once (a pause), not over `ease`, so no tail is left to resume into. */
  silence(): void;
  dispose(): void;
}

/**
 * Makes a held note for `engine`, following its level over `ease` seconds: a tone and its octave
 * that run all the while at a gain of nothing until `hold` raises it.
 */
export function createHeldNote(engine: Sounding, ease: number): HeldNote {
  const { context } = engine;
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(engine.output);
  const upper = context.createGain();
  upper.gain.value = PLAIN.upper;
  upper.connect(gain);
  const tones = [context.createOscillator(), context.createOscillator()] as const;
  tones[0].connect(gain);
  tones[1].connect(upper);
  for (const tone of tones) tone.start();
  let heldAt = 0;
  return {
    hold(level, frequency, voice = PLAIN) {
      const loud = level * voice.level;
      const change = loud - heldAt;
      if (change < HISS_STEP && change > -HISS_STEP && (loud > 0 || heldAt === 0)) return;
      if (heldAt === 0) {
        tones[0].type = voice.wave;
        tones[0].frequency.setValueAtTime(frequency, context.currentTime);
        tones[1].frequency.setValueAtTime(frequency * 2, context.currentTime);
        upper.gain.setValueAtTime(voice.upper, context.currentTime);
      }
      heldAt = loud;
      gain.gain.setTargetAtTime(loud, context.currentTime, ease);
    },
    silence() {
      heldAt = 0;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(0, context.currentTime);
    },
    dispose() {
      for (const tone of tones) tone.stop();
      gain.disconnect();
      upper.disconnect();
    },
  };
}
