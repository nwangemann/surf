/**
 * The data contracts (ADR 5). Three layers, each a pure function of the one before:
 * audio → `Analysis` → `RideCourse` → the running game. A change to a shape raises its `v`.
 * A ride has no events, score or par: it is the song's layers, each made into a ribbon of surface
 * (ADR 13, ADR 14). Version 1, the lane game's course, is retired.
 */
import type { Layer, LayerSource, Role } from './layers.ts';

export type { Layer, LayerOnset, LayerSource, Role } from './layers.ts';

/** What the music is. Nothing here is about gameplay. */
export interface Analysis {
  readonly v: 1;
  readonly durationSec: number;
  /** Beat times in seconds. */
  readonly beats: readonly number[];
  /** Indices into `beats` of the first beat of each bar. */
  readonly downbeats: readonly number[];
  readonly beatsPerBar: number;
  /** Beats per minute. */
  readonly tempo: number;
  /** 0–1: how far the beat grid can be trusted. */
  readonly beatConfidence: number;
  /** The key, when one was found: tonic as a pitch class (0 = C) and whether it is minor. */
  readonly key: SongKey | null;
  /** The form. Sections with the same label are the same material. */
  readonly sections: readonly {
    readonly t0: number;
    readonly t1: number;
    readonly label: string;
  }[];
  /** Loudness of the whole mix, `ENV_RATE` values a second, 0–255. */
  readonly energy: Uint8Array;
  /** One per instrument role present in the song (ADR 12). */
  readonly layers: readonly Layer[];
  readonly layerSource: LayerSource;
}

export interface SongKey {
  readonly tonic: number;
  readonly minor: boolean;
}

/** How intense a section is: 0 calm, 1 groove, 2 build, 3 peak. */
export type Tier = 0 | 1 | 2 | 3;

export interface CourseSection {
  readonly t0: number;
  readonly t1: number;
  readonly label: string;
  readonly tier: Tier;
}

/** A layer as a course carries it, before its onsets: bytes as base64. */
export interface CourseLayer {
  readonly role: Role;
  /** Base64 of the layer's envelope bytes. */
  readonly env: string;
  readonly active: readonly (readonly [number, number])[];
  readonly share: number;
}

/** Samples of a course's `dist` per second. */
export const DIST_RATE = 10;
/** Metres between the points of a course's `spine`. */
export const SPINE_STEP = 4;

/** How wild the ride is: forward speed, and how tall and steep the shapes are. */
export type Intensity = 0 | 1 | 2;

/** A layer as a ride carries it: with its onsets, because each one is a crest in its ribbon. */
export interface RideLayer extends CourseLayer {
  /** [time, strength 0–1, time, strength, …], in time order. */
  readonly onsets: readonly number[];
}

/**
 * Where one instrument's ribbon lies, sampled every `RIBBON_STEP` metres along the path. Its
 * heights are not stored: `src/core/surface.ts` builds them from the layer's sound.
 */
export interface RibbonTrack {
  readonly role: Role;
  /** Metres across the path to the ribbon's middle, and half its width. */
  readonly centre: readonly number[];
  readonly half: readonly number[];
  /** Its height above the sea, before its shapes. */
  readonly base: readonly number[];
  /** 0–1: 0 where the ribbon does not exist, rising to 1 as it comes out of the sea. */
  readonly rise: readonly number[];
}

/**
 * A ramp from the music (ADR 21), or a jump the generator lays where the song leaves none (ADR 26). A launch or a section's kicker lifts every surface across the
 * path; a drum kicker stands on the drums' ribbon. Distances are metres along the path.
 */
export interface Lift {
  readonly kind: 'launch' | 'kicker' | 'drum' | 'jump' | 'ledge';
  /** The song time the rider reaches the lip: the drop, the section's start or the hit. */
  readonly t: number;
  /** Where the rise starts, where the lip is, and where the lift has fallen back to nothing. */
  readonly s0: number;
  readonly lip: number;
  readonly s1: number;
  /** Its height at the lip. */
  readonly height: number;
  /** A ledge's ribbon: the index of the one ribbon that rises (ADR 26). `s0` to `lip` is its rise, `lip` to `s1` less one rise its hold, then it falls. */
  readonly ribbon?: number;
  /** A launch's own gravity in m/s², so that an untouched air lasts the launch's time. */
  readonly gravity?: number;
}

/** Everything the game needs to ride one song at one intensity. Plain JSON. */
export interface RideCourse {
  readonly v: 2;
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly durationSec: number;
  readonly seed: number;
  readonly intensity: Intensity;
  /** Beat times in seconds. */
  readonly beats: readonly number[];
  /** Indices into `beats` of the first beat of each bar. */
  readonly bars: readonly number[];
  /** How many beats a pop on the flat lasts (not a whole number; ADR 24). */
  readonly jumpBeats: number;
  readonly sections: readonly CourseSection[];
  /** Distance along the path in metres at each `1 / DIST_RATE` s of song time; never decreasing. */
  readonly dist: readonly number[];
  /**
   * The path: for each `SPINE_STEP` metres, the change in heading and in slope, in radians, as
   * [yaw, pitch, yaw, pitch, …].
   */
  readonly spine: readonly number[];
  /** The song's base hue in degrees, from its key (ADR 12) or its theme's own (ADR 23). */
  readonly hue: number;
  /** The look of its world (`src/core/theme.ts`); absent: the open sea. */
  readonly theme?: string;
  /** The key's tonic pitch class and whether it is minor, for the landing tone; absent: no key. */
  readonly tonic?: number;
  readonly minor?: boolean;
  /** Base64 of the whole mix's loudness bytes. */
  readonly energy: string;
  readonly layers: readonly RideLayer[];
  /** One for each layer, in the same order. */
  readonly ribbons: readonly RibbonTrack[];
  /** Its ramps, in order of their lips (ADR 21). A ride built before them has none. */
  readonly lifts?: readonly Lift[];
  /**
   * Where the downhill ride lays its upper rails (ADR 31), in order: derived on load from the
   * lifts, never stored in a built ride.
   */
  readonly uppers?: readonly UpperStretch[];
}

/** A stretch of the path that carries an upper rail (ADR 31): song times and metres along. */
export interface UpperStretch {
  readonly t0: number;
  readonly t1: number;
  readonly s0: number;
  readonly s1: number;
  /** A ribbon the rail may not take: one that carries a ledge under it (ADR 32). */
  readonly skip?: number;
  /** Metres the rail stands above its ribbon (ADR 33, Enhanced); `upperGap` when left out. */
  readonly gap?: number;
}

/** Metres between the samples of a `RibbonTrack`. */
export const RIBBON_STEP = 4;
