/**
 * What answers the rider (ADR 13): a ribbon glows where it is touched, and a landing on a ribbon
 * sounds a soft tone in the song's key. Both are functions of the ride's state, so a frozen frame
 * and a replay give the same answers. Neither is driven by the music, and neither is a number
 * shown to the player.
 */
import type { Role } from './layers.ts';
import { hueForKey } from './palette.ts';
import { OPEN_SEA, type Theme } from './theme.ts';
import {
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_FX_SLOTS,
  RIDE_MODE,
  RIDE_RATE,
  type RideState,
} from './ride.ts';

export const TOUCH = {
  /** The glow under a rider on a ribbon: how strong (0–1) and how far it reaches, in metres. */
  glow: 0.55,
  reach: 3.2,
  /**
   * A carve presses more light out of it: this much more glow and this many more metres of reach
   * at a sideways speed of `carveFull` m/s or more.
   */
  pressed: 0.25,
  pressedReach: 1.2,
  carveFull: 9,
  /** It is gone by the time the rider is this far above the surface. */
  lift: 1.2,
  /** On an edge slide (ADR 17) it glows as under a full carve, and reaches this many times as far along the path. */
  slideStretch: 3,
  /**
   * A landing adds a ring of glow that spreads from where the rider came down at this many metres
   * a second and is gone after this many seconds; a landing at `hard` m/s or more gives the most.
   */
  ringSpeed: 9,
  ringLife: 0.9,
  ringWidth: 1.6,
  hard: 9,
  ring: 0.6,
  /** A landing softer than this, in m/s, sounds no tone: it is a hop off a ripple. */
  quiet: 1.5,
  /** The loudest a landing tone is, as a gain, and how long it rings, in seconds. */
  toneLevel: 0.16,
  toneSeconds: 0.7,
  /**
   * A landing splashes from `splashFrom` m/s on a ribbon and from `quiet` on the sea; the loudest
   * splash, at `hard` m/s, has this gain, and the sea's are this much of a ribbon's again.
   */
  splashFrom: 3,
  splashLevel: 0.1,
  seaSplash: 1.3,
  /**
   * A carve hisses from this sideways speed, in m/s, and the most at `carveFull`, at this gain.
   */
  hissFrom: 2,
  hissLevel: 0.04,
  /**
   * Tricks (ADR 16). A pop in the air sounds one soft high note, at this gain. A clean landing of
   * a trick runs up the scale after the landing's own note, one note for each move, this many
   * seconds apart and at most this many, at this gain, each this long.
   */
  airPopLevel: 0.07,
  trickGap: 0.075,
  trickMost: 6,
  trickLevel: 0.09,
  trickSeconds: 0.45,
  /** A grab that counts (ADR 17) sounds one soft note, a different one for each way, at this gain. */
  grabLevel: 0.06,
  /**
   * The heightened moment of free rotation (ADR 20): past `overspinFrom` of the way to the ceiling
   * a high note is held, rising to this gain at the ceiling, and following the moment within about
   * `overspinEase` seconds, so it fades as the settle brings the rider down.
   */
  overspinFrom: 0.55,
  overspinLevel: 0.032,
  overspinEase: 0.15,
  /** The held note is always a plain sine with at most this much of its octave: soft, never a buzz. */
  overspinUpper: 0.12,
  /**
   * A launch's air (ADR 21). Each move made sounds one note at `moveLevel`, `moveSeconds` long,
   * climbing the scale up to `moveMost` steps and staying there. The landing resolves on the
   * root, at `resolveLevel` for an air of no moves up to `resolveFull` for one of `trickMost` or
   * more, ringing `resolveSeconds`. Each move brightens the streamer a step of `streamerStep`, up
   * to `trickMost` steps, fading over `ringLife` after the landing; and the landing's ring spreads
   * `ringPerMove` faster for each, so it is that much wider.
   */
  moveLevel: 0.08,
  moveSeconds: 0.5,
  moveMost: 12,
  resolveLevel: 0.1,
  resolveFull: 0.18,
  resolveSeconds: 1.4,
  streamerStep: 1 / 6,
  ringPerMove: 0.25,
  /**
   * An upper rail (ADR 31). Its catch clinks in place of a splash, from `clinkLevel` × 0.4 at a
   * soft catch to `clinkLevel` at `hard` m/s. While it is ground, a metallic hiss plays at
   * `grindLevel` in place of the edge's, and the rail's root is held in its instrument's voice at
   * `railLevel`, with at most `railUpper` of its octave, coming and going over `railEase` seconds.
   */
  clinkLevel: 0.07,
  grindLevel: 0.035,
  railLevel: 0.03,
  railUpper: 0.2,
  railEase: 0.12,
} as const;

/** The glow at a place on the touched ribbon. */
export interface TouchGlow {
  /** The ribbon that glows, or −1. */
  ribbon: number;
  /** How strong the glow under the rider is, 0–1. */
  under: number;
  /** How far that glow reaches from the rider, in metres. */
  reach: number;
  /** How many times further it reaches along the path than across: 1 but on an edge slide. */
  stretch: number;
  /** The ring a landing left: its radius in metres and its strength, 0–1 (0 when there is none). */
  ringRadius: number;
  ring: number;
}

export const createTouchGlow = (): TouchGlow => ({
  ribbon: -1,
  under: 0,
  reach: TOUCH.reach,
  stretch: 1,
  ringRadius: 0,
  ring: 0,
});

const smooth = (x: number) => {
  const k = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return k * k * (3 - 2 * k);
};

/**
 * Writes what glows at song time `t` into `out`: the ribbon under the rider, by how near they are
 * to it and how hard they carve across it, and the ring of their last landing if it was on that ribbon. Allocates nothing.
 */
export function touchGlowAt(state: RideState, t: number, out: TouchGlow): TouchGlow {
  out.ribbon = state.ribbon;
  out.under = 0;
  out.ring = 0;
  out.ringRadius = 0;
  out.reach = TOUCH.reach;
  out.stretch = state.slide !== 0 ? TOUCH.slideStretch : 1;
  if (state.ribbon < 0) return out;
  const above = state.mode === RIDE_MODE.air ? state.y - state.floor : 0;
  // Sideways speed changes smoothly (the carve's grip), so the glow swells and never steps. An
  // edge slide presses as hard as a full carve.
  const carve =
    state.slide !== 0 ? 1 : smooth((state.vx < 0 ? -state.vx : state.vx) / TOUCH.carveFull);
  out.under = (TOUCH.glow + TOUCH.pressed * carve) * (1 - smooth(above / TOUCH.lift));
  out.reach = TOUCH.reach + TOUCH.pressedReach * carve;

  // The last landing among the happenings the state remembers; a launch's (ADR 21) is followed
  // by its resolve, whose moves widen the ring.
  const kept = Math.min(state.fxCount, RIDE_FX_SLOTS);
  let moves = 0;
  for (let back = 1; back <= kept; back++) {
    const at = ((state.fxCount - back) % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    const age = t - (state.fx[at] ?? 0) / RIDE_RATE;
    if (age >= TOUCH.ringLife) break;
    if (state.fx[at + 1] === RIDE_FX.resolve) moves = (state.fx[at + 3] ?? 0) / 1000;
    if (state.fx[at + 1] !== RIDE_FX.land) continue;
    if (state.fx[at + 2] === state.ribbon && age >= 0) {
      const impact = (state.fx[at + 3] ?? 0) / 1000;
      const wider = 1 + TOUCH.ringPerMove * Math.min(moves, TOUCH.trickMost);
      out.ringRadius = TOUCH.ringSpeed * wider * age;
      out.ring = TOUCH.ring * smooth(impact / TOUCH.hard) * (1 - smooth(age / TOUCH.ringLife));
    }
    break;
  }
  return out;
}

/**
 * How much brighter the rider's streamer is at song time `t`, 0–1 (ADR 21): a step for each move
 * made in a launch's air so far, and after its landing the air's count, fading over `ringLife`.
 * 0 in any other air. Allocates nothing.
 */
export function streamerGlowAt(state: RideState, t: number): number {
  if (state.mode === RIDE_MODE.air && state.airVoice >= 0) {
    return Math.min(1, state.airMoves * TOUCH.streamerStep);
  }
  const kept = Math.min(state.fxCount, RIDE_FX_SLOTS);
  for (let back = 1; back <= kept; back++) {
    const at = ((state.fxCount - back) % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    const age = t - (state.fx[at] ?? 0) / RIDE_RATE;
    if (age >= TOUCH.ringLife) return 0;
    if (state.fx[at + 1] !== RIDE_FX.resolve) continue;
    const moves = (state.fx[at + 3] ?? 0) / 1000;
    const level = Math.min(1, moves * TOUCH.streamerStep);
    return age <= 0 ? level : level * (1 - smooth(age / TOUCH.ringLife));
  }
  return 0;
}

/**
 * The note of the `moves`th move made in a launch's air (ADR 21), in hertz: up the song's
 * pentatonic scale from the trick run's first note, in the voice's register, and no higher than
 * `moveMost` steps.
 */
export const moveNote = (
  hue: number,
  register: number,
  moves: number,
  scale: readonly number[] = PENTATONIC,
): number =>
  trickNote(hue, register, Math.min(TOUCH.moveMost, Math.max(1, Math.round(moves))) - 1, scale);

/** The root a launch's landing resolves on (ADR 21): the scale's tonic in the ribbon's register. */
export const resolveNote = (
  hue: number,
  register: number,
  scale: readonly number[] = PENTATONIC,
): number => landingNote(hue, register, 0, scale);

/** How loud a launch's landing resolves, as a gain, for an air of `moves` moves. */
export const resolveLevel = (moves: number): number =>
  TOUCH.resolveLevel +
  (TOUCH.resolveFull - TOUCH.resolveLevel) * Math.min(1, Math.max(0, moves) / TOUCH.trickMost);

/**
 * How much a point of the touched ribbon glows, 0–1: `along` and `across` are its distances from
 * the rider in metres.
 */
export function glowAtPoint(glow: TouchGlow, along: number, across: number): number {
  const d2 = along * along + across * across;
  let level = 0;
  if (glow.under > 0) {
    const long = along / glow.stretch;
    const q = (long * long + across * across) / (glow.reach * glow.reach);
    if (q < 1) level = glow.under * (1 - q) * (1 - q);
  }
  if (glow.ring > 0) {
    const off = (Math.sqrt(d2) - glow.ringRadius) / TOUCH.ringWidth;
    if (off > -1 && off < 1) level += glow.ring * (1 - off * off) * (1 - off * off);
  }
  return level > 1 ? 1 : level;
}

// ---------------------------------------------------------------------------------------------
// The landing tone

/**
 * The major pentatonic scale, in semitones above its tonic: no note of it clashes with the key.
 * A theme can give its own scale (ADR 23); every note function takes one as its last argument.
 */
export const PENTATONIC: readonly number[] = [0, 2, 4, 7, 9];

/**
 * The pitch class (0 = C) of the major key a song's base hue stands for: the inverse of
 * `hueForKey`. A minor key's hue is its relative major's, and the two share one pentatonic scale.
 */
export function tonicForHue(hue: number): number {
  const fifths = (((Math.round((hue - 280) / 30) % 12) + 12) % 12) as number;
  return (fifths * 7) % 12;
}

/**
 * The hue the landing tone finds its key from (ADR 23). A ride that carries its key's tonic is
 * tuned from that, since a theme can set the hue to anything; one that does not (older rides)
 * from its hue. With the open sea's scale a minor key plays its relative major's pentatonic, as
 * the hue gives it; a theme's own scale is built on the key's own tonic.
 */
export function toneHueFor(
  course: { readonly hue: number; readonly tonic?: number; readonly minor?: boolean },
  theme: Theme,
): number {
  if (course.tonic === undefined) return course.hue;
  const tonic =
    theme === OPEN_SEA && course.minor === true ? (course.tonic + 3) % 12 : course.tonic;
  return hueForKey({ tonic, minor: false });
}

/**
 * The tone for a landing, in hertz: a note of the song's pentatonic scale. `register` is how high
 * the ribbon's instrument sits among those of the song (0 the lowest), which sets the octave;
 * `count` is which landing this is, which walks the scale, so that a run of landings is a little
 * tune and never the same note twice running.
 */
export function landingNote(
  hue: number,
  register: number,
  count: number,
  scale: readonly number[] = PENTATONIC,
): number {
  // Up three, down one: a walk that covers the scale without sounding like one.
  const step = (((count * 3) % scale.length) + scale.length) % scale.length;
  const octave = Math.min(2, Math.max(0, Math.floor(register / 2)));
  const midi = 60 + tonicForHue(hue) + (scale[step] ?? 0) + 12 * octave;
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * The `step`th note of a trick's run, in hertz: up the song's pentatonic scale from the octave
 * above the ribbon's landing tones, so it sits over them and climbs with each move.
 */
export function trickNote(
  hue: number,
  register: number,
  step: number,
  scale: readonly number[] = PENTATONIC,
): number {
  const at = step < 0 ? 0 : step;
  const size = scale.length;
  const octave = Math.min(2, Math.max(0, Math.floor(register / 2))) + 1 + Math.floor(at / size);
  const midi = 60 + tonicForHue(hue) + (scale[at % size] ?? 0) + 12 * octave;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** The note for the `jump`th pop of an air (2 for a double): higher for each. */
export const airPopNote = (
  hue: number,
  register: number,
  jump: number,
  scale: readonly number[] = PENTATONIC,
): number => trickNote(hue, register, 2 * (jump - 1), scale);

/**
 * The note for a grab of `way` (a `GRAB` way, ADR 17): the middle grab sits between the notes of
 * the air pops, and each named grab a step of the scale above it, so each sounds its own.
 */
export const grabNote = (
  hue: number,
  register: number,
  way: number,
  scale: readonly number[] = PENTATONIC,
): number => trickNote(hue, register, 1 + way, scale);

/** The held note of the heightened moment (ADR 20): just above the top of a trick's run. */
export const overspinNote = (
  hue: number,
  register: number,
  scale: readonly number[] = PENTATONIC,
): number => trickNote(hue, register, TOUCH.trickMost, scale);

/** The voice the held note sings in: the instrument's level, but a soft sine with little octave. */
export const overspinVoice = (voice: ToneVoice): ToneVoice => ({
  ...voice,
  wave: 'sine',
  upper: Math.min(voice.upper, TOUCH.overspinUpper),
});

/**
 * How near the top of the heightened moment an overspin of `over` (0–1) is, 0–1: nothing until
 * `overspinFrom`, then smoothly to 1 at the ceiling. The held note and the halo follow it.
 */
export const nearTop = (over: number): number =>
  smooth((over - TOUCH.overspinFrom) / (1 - TOUCH.overspinFrom));

/** How loud the held note is, as a gain, at an overspin of `over` (0–1): none until near the top. */
export const overspinLevel = (over: number): number => TOUCH.overspinLevel * nearTop(over);

/** How loud a landing at `impact` m/s sounds, as a gain: 0 for one too soft to tell of. */
export function landingLevel(impact: number): number {
  if (impact < TOUCH.quiet) return 0;
  return (
    TOUCH.toneLevel * (0.45 + 0.55 * smooth((impact - TOUCH.quiet) / (TOUCH.hard - TOUCH.quiet)))
  );
}

/** How a ribbon's instrument colours the landing tone: every one the same note, each its own voice. */
export interface ToneVoice {
  /** The oscillator's shape. */
  readonly wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  /** The gain of the octave above the note, beside the note's own of 1. */
  readonly upper: number;
  /** Seconds the note takes to come in, and its length as a share of `TOUCH.toneSeconds`. */
  readonly attack: number;
  readonly length: number;
  /** Its loudness as a share of `landingLevel`: brighter shapes are heard louder, so they get less. */
  readonly level: number;
}

/**
 * The bass is round and long, the drums a short knock, the keys a bell, the voice comes in slowly
 * and sings on, the guitar is plucked and the synth buzzes a little.
 */
export const TONE_VOICES: Readonly<Record<Role, ToneVoice>> = {
  bass: { wave: 'sine', upper: 0.1, attack: 0.02, length: 1.2, level: 1 },
  drums: { wave: 'triangle', upper: 0.15, attack: 0.004, length: 0.4, level: 1 },
  keys: { wave: 'sine', upper: 0.45, attack: 0.008, length: 1, level: 0.9 },
  vocals: { wave: 'sine', upper: 0.2, attack: 0.06, length: 1.4, level: 0.9 },
  guitar: { wave: 'triangle', upper: 0.35, attack: 0.005, length: 0.8, level: 0.8 },
  synth: { wave: 'sawtooth', upper: 0.1, attack: 0.012, length: 0.9, level: 0.4 },
};

/**
 * How loud the splash of a landing at `impact` m/s is, as a gain. The sea splashes at any landing
 * that is more than a hop, a ribbon only at a firm one.
 */
export function splashLevel(impact: number, sea: boolean): number {
  const from = sea ? TOUCH.quiet : TOUCH.splashFrom;
  if (impact < from) return 0;
  const level = TOUCH.splashLevel * (0.3 + 0.7 * smooth((impact - from) / (TOUCH.hard - from)));
  return sea ? level * TOUCH.seaSplash : level;
}

/**
 * How loud the hiss of the board's edge is, as a gain, for a rider moving across at `vx` m/s:
 * nothing in the air or when nearly straight, and it follows the carve, which never steps.
 */
export function hissLevel(vx: number, onSurface: boolean, sliding = false): number {
  if (!onSurface) return 0;
  // An edge slide hisses as loudly as a full carve (ADR 17).
  const speed = sliding ? TOUCH.carveFull : vx < 0 ? -vx : vx;
  return TOUCH.hissLevel * smooth((speed - TOUCH.hissFrom) / (TOUCH.carveFull - TOUCH.hissFrom));
}

/** Whether the rider is grinding an upper rail (ADR 31), not an edge or a surface. */
export const onRail = (state: RideState): boolean => state.slide !== 0 && state.upper >= 0;

/**
 * Whether the landing told at happening `i` of `state` was the catch of an upper rail (ADR 31): a
 * `slide` told in the same step with a strength of ±2.
 */
export function railCatchAt(state: RideState, i: number): boolean {
  const step = state.fx[(i % RIDE_FX_SLOTS) * RIDE_FX_SIZE];
  for (let ahead = i + 1; ahead < state.fxCount && ahead <= i + 4; ahead++) {
    const at = (ahead % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
    if (state.fx[at] !== step) return false;
    if (state.fx[at + 1] !== RIDE_FX.slide) continue;
    const side = state.fx[at + 3] ?? 0;
    return side >= 2000 || side <= -2000;
  }
  return false;
}

/** How loud the clink of a rail's catch at `impact` m/s is, as a gain: never silent. */
export const clinkLevel = (impact: number): number =>
  TOUCH.clinkLevel * (0.4 + 0.6 * smooth((impact - TOUCH.quiet) / (TOUCH.hard - TOUCH.quiet)));

/** How loud the rail's metallic hiss is, as a gain: all the while it is ground, none otherwise. */
export const grindLevel = (state: RideState): number => (onRail(state) ? TOUCH.grindLevel : 0);

/** The note held while a rail is ground, in hertz: the song's root in its instrument's register. */
export const railNote = (
  hue: number,
  register: number,
  scale: readonly number[] = PENTATONIC,
): number => landingNote(hue, register, 0, scale);

/** The voice the rail's note is held in: its instrument's shape, with little of the octave. */
export const railVoice = (voice: ToneVoice): ToneVoice => ({
  ...voice,
  upper: Math.min(voice.upper, TOUCH.railUpper),
});
