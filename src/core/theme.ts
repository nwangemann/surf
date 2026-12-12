/**
 * A song's theme (ADR 23): what its world looks like beyond the colours its key gives. A theme
 * can fix the base hue and each role's hue, scale the palette's strength and lightness, give the
 * sky its own colours that move through the song, change the mood of each tier and the strengths
 * of the watercolour pass (ADR 9), and give the landing tone its own scale and voices. `open-sea`
 * is today's look, and every ride without a theme has it.
 */
import type { Role } from './layers.ts';
import type { Mood } from './mood.ts';
import type { Oklch } from './palette.ts';
import type { ToneVoice } from './touch.ts';
import type { Tier } from './types.ts';

/** The sky at one moment of the song. */
export interface SkyKey {
  /** 0–1 through the song. */
  readonly at: number;
  /** The day colours; dusk is each one's lightness × 0.5 and chroma × 0.6. */
  readonly zenith: Oklch;
  readonly horizon: Oklch;
  /** The height of the sun's direction before normalising; the open sea's is 0.2. */
  readonly sunHeight: number;
}

/** A sky key being written into: `skyAt` fills it in place. */
export interface SkyNow {
  zenith: { l: number; c: number; h: number };
  horizon: { l: number; c: number; h: number };
  sunHeight: number;
}

/** The strengths of the watercolour pass; 1 is the open sea's. */
export interface PaintLook {
  readonly wobble: number;
  readonly bleed: number;
  readonly edge: number;
  readonly grain: number;
}

export interface Theme {
  readonly id: string;
  /** The base hue (the sea, the bass); `null` takes it from the key. */
  readonly hue: number | null;
  /** Absolute hues; a role not named keeps the base plus its offset (ADR 12). */
  readonly roleHues?: Partial<Readonly<Record<Role, number>>>;
  /** Scales every role's chroma. */
  readonly chroma: number;
  /** Scales every role's lightness (capped at 0.97). */
  readonly lightness: number;
  /** Absent: the open sea's sky, from the palette. */
  readonly sky?: readonly SkyKey[];
  /** The height at which the sky's gradient reaches its zenith colour; absent: 0.3. Lower shows more zenith. */
  readonly skyReach?: number;
  /** Scales the sun's wide halo, which lifts and greys the sky; absent: 1. */
  readonly skyHalo?: number;
  /** The sun's disc; absent: the voice's glow. */
  readonly sun?: Oklch;
  /**
   * Scales the lightness and chroma of the sea and the shelves, whose colours are otherwise fixed
   * in the renderer at the base hue; absent: 1 and 1, the open sea's. `hue` replaces the base hue for
   * them.
   */
  readonly sea?: { readonly light: number; readonly chroma: number; readonly hue?: number };
  /** Absent: `TIER_MOOD`. */
  readonly mood?: Readonly<Record<Tier, Readonly<Mood>>>;
  readonly paint: PaintLook;
  readonly tone: {
    /** Semitones above the tonic the landing tone picks from. */
    readonly scale: readonly number[];
    readonly voices?: Partial<Readonly<Record<Role, ToneVoice>>>;
  };
}

export const OPEN_SEA: Theme = {
  id: 'open-sea',
  hue: null,
  chroma: 1,
  lightness: 1,
  paint: { wobble: 1, bleed: 1, edge: 1, grain: 1 },
  tone: { scale: [0, 2, 4, 7, 9] },
};

const oklch = (l: number, c: number, h: number): Oklch => ({ l, c, h });
const key = (at: number, zenith: Oklch, horizon: Oklch, sunHeight: number): SkyKey => ({
  at,
  zenith,
  horizon,
  sunHeight,
});
const moods = (...pairs: [number, number][]): Readonly<Record<Tier, Readonly<Mood>>> => ({
  0: { light: pairs[0]![0], saturation: pairs[0]![1] },
  1: { light: pairs[1]![0], saturation: pairs[1]![1] },
  2: { light: pairs[2]![0], saturation: pairs[2]![1] },
  3: { light: pairs[3]![0], saturation: pairs[3]![1] },
});

/** A warm evening going down: Sunset. */
const SUNSET: Theme = {
  id: 'sunset',
  hue: 285,
  // First values guitar 15, keys 350, synth 320 sat too close to a neighbour; each was moved 15°
  // away, up to three times (guitar once, keys twice, synth three times).
  roleHues: { bass: 285, drums: 45, vocals: 80, guitar: 0, keys: 320, synth: 5 },
  chroma: 1,
  lightness: 1,
  sky: [
    key(0, oklch(0.45, 0.12, 265), oklch(0.86, 0.12, 80), 0.34),
    key(0.5, oklch(0.38, 0.13, 290), oklch(0.8, 0.15, 55), 0.2),
    key(0.85, oklch(0.3, 0.12, 300), oklch(0.72, 0.17, 30), 0.06),
    key(1, oklch(0.18, 0.1, 285), oklch(0.45, 0.14, 10), -0.08),
  ],
  sun: oklch(0.93, 0.12, 70),
  mood: moods([0.6, 0.75], [0.75, 0.85], [0.9, 0.95], [1, 1]),
  paint: { wobble: 1, bleed: 1.3, edge: 0.9, grain: 1 },
  tone: {
    scale: [0, 2, 4, 7, 9],
    voices: { vocals: { wave: 'sine', upper: 0.1, attack: 0.05, length: 1.4, level: 0.9 } },
  },
};

/** Dusk after the sun, one warm lamp: Blues. */
const BLUE_HOUR: Theme = {
  id: 'blue-hour',
  hue: 255,
  // First values guitar 30 and synth 190 sat too close to the drums and the voice: each moved 15°.
  roleHues: { bass: 255, drums: 60, vocals: 215, guitar: 15, keys: 285, synth: 175 },
  chroma: 0.85,
  lightness: 1,
  sky: [
    // Blue at both ends: the calm tiers' dusk greys a sky this dim, so its chroma is high.
    key(0, oklch(0.3, 0.13, 262), oklch(0.6, 0.14, 245), 0.12),
    key(0.5, oklch(0.27, 0.13, 265), oklch(0.56, 0.13, 255), 0.11),
    key(1, oklch(0.24, 0.13, 272), oklch(0.5, 0.14, 268), 0.1),
  ],
  // A pale, cool moon: the sun's wide halo mixes its colour over most of a sky this dim, so a warm one greys it.
  sun: oklch(0.74, 0.05, 225),
  mood: moods([0.4, 0.8], [0.55, 0.9], [0.7, 0.92], [0.85, 0.97]),
  paint: { wobble: 0.8, bleed: 1, edge: 1.1, grain: 1.4 },
  tone: {
    scale: [0, 3, 5, 6, 7, 10],
    voices: {
      guitar: { wave: 'triangle', upper: 0.5, attack: 0.004, length: 0.7, level: 0.8 },
      vocals: { wave: 'square', upper: 0.2, attack: 0.03, length: 0.9, level: 0.35 },
    },
  },
};

/** A city at night, neon on dark water: Drum and bass. */
const NIGHT_DRIVE: Theme = {
  id: 'night-drive',
  hue: 255,
  roleHues: { bass: 270, drums: 350, vocals: 200, guitar: 140, keys: 230, synth: 310 },
  chroma: 1.1,
  lightness: 0.95,
  sky: [
    key(0, oklch(0.11, 0.06, 265), oklch(0.27, 0.1, 275), 0.1),
    key(1, oklch(0.1, 0.06, 255), oklch(0.3, 0.11, 230), 0.08),
  ],
  // A dim, cool moon: a bright magenta sun's wide halo lifted the night sky to a purple dusk.
  sun: oklch(0.6, 0.04, 250),
  // Dark water under the night sky: at the renderer's fixed lightness the shelves read mid-grey.
  sea: { light: 0.55, chroma: 1.3 },
  mood: moods([0.15, 0.7], [0.3, 0.85], [0.45, 0.95], [0.6, 1]),
  paint: { wobble: 0.5, bleed: 0.7, edge: 1.2, grain: 0.5 },
  tone: {
    scale: [0, 3, 5, 7, 10],
    voices: { synth: { wave: 'sawtooth', upper: 0.15, attack: 0.01, length: 0.7, level: 0.35 } },
  },
};

/** Pink to cyan in full day, the strongest colour in the pack, crisp edges: Hyperpop. */
const CANDY: Theme = {
  id: 'candy',
  hue: 330,
  // A first value guitar 150 kept more chroma than the drums' coral, which the screen clips at this
  // lightness: it moved 15° twice. Hyperpop has no guitar.
  roleHues: { bass: 330, drums: 20, vocals: 95, guitar: 180, keys: 270, synth: 200 },
  chroma: 1.2,
  lightness: 1.05,
  sky: [
    key(0, oklch(0.85, 0.11, 205), oklch(0.85, 0.12, 345), 0.3),
    key(0.5, oklch(0.82, 0.12, 215), oklch(0.82, 0.15, 330), 0.25),
    key(1, oklch(0.78, 0.13, 225), oklch(0.78, 0.17, 320), 0.18),
  ],
  // Nearly white and faintly pink, so its wide halo does not grey the bright sky.
  sun: oklch(0.97, 0.06, 330),
  skyReach: 0.16,
  skyHalo: 0.5,
  sea: { light: 1.5, chroma: 1.4 },
  mood: moods([0.75, 0.9], [0.85, 1], [0.95, 1], [1, 1]),
  paint: { wobble: 0.6, bleed: 0.6, edge: 1.6, grain: 0.5 },
  tone: {
    scale: [0, 2, 4, 7, 9],
    voices: {
      keys: { wave: 'sine', upper: 0.6, attack: 0.003, length: 0.9, level: 0.8 },
      synth: { wave: 'sawtooth', upper: 0.3, attack: 0.005, length: 0.6, level: 0.3 },
      vocals: { wave: 'square', upper: 0.25, attack: 0.02, length: 0.8, level: 0.3 },
    },
  },
};

/**
 * Pale blues and greens under a rising, washed-out sun, the wettest paint in the pack: Watercolor.
 * The colour comes up with the sun and the song, low at tier 0 and full at the crest.
 */
const DAWN_MIST: Theme = {
  id: 'dawn-mist',
  hue: 210,
  roleHues: { bass: 210, drums: 20, vocals: 60, guitar: 120, keys: 250, synth: 175 },
  chroma: 0.8,
  // A first value 1.08 let the screen clip the drums' rose below the synth's green: lowered by 0.02
  // three times, until the drums lead again.
  lightness: 1.02,
  sky: [
    key(0, oklch(0.62, 0.04, 250), oklch(0.8, 0.05, 40), 0.02),
    key(0.6, oklch(0.7, 0.06, 235), oklch(0.88, 0.07, 60), 0.14),
    key(0.8, oklch(0.74, 0.08, 225), oklch(0.92, 0.09, 75), 0.22),
    key(1, oklch(0.76, 0.07, 220), oklch(0.93, 0.06, 80), 0.28),
  ],
  // Pale and low in chroma, so its halo lightens the mist without tinting it.
  sun: oklch(0.96, 0.05, 75),
  skyReach: 0.16,
  skyHalo: 0.5,
  // Pale water under the mist.
  sea: { light: 1.6, chroma: 0.7 },
  mood: moods([0.7, 0.6], [0.78, 0.7], [0.88, 0.85], [1, 1]),
  paint: { wobble: 1.5, bleed: 1.8, edge: 1.3, grain: 1.7 },
  tone: {
    // Lydian without its seventh: the raised fourth is the colour.
    scale: [0, 2, 4, 6, 7, 9],
    voices: {
      keys: { wave: 'sine', upper: 0.15, attack: 0.01, length: 1.6, level: 0.7 },
      vocals: { wave: 'sine', upper: 0.05, attack: 0.08, length: 1.8, level: 0.8 },
    },
  },
};

/**
 * Green light under leaves, gold where the sun gets through: Liquid. A high sun seen through the
 * canopy, dark green overhead and a yellow-green haze low down, with no dawn or dusk turn.
 */
const CANOPY: Theme = {
  id: 'canopy',
  hue: 150,
  roleHues: { bass: 150, drums: 30, vocals: 60, guitar: 250, keys: 195, synth: 320 },
  chroma: 1,
  lightness: 0.95,
  sky: [
    key(0, oklch(0.32, 0.07, 155), oklch(0.68, 0.1, 150), 0.45),
    key(0.5, oklch(0.36, 0.08, 150), oklch(0.74, 0.12, 145), 0.5),
    key(1, oklch(0.28, 0.07, 160), oklch(0.62, 0.11, 140), 0.38),
  ],
  // Green-gold and dimmer than Candy's or Dawn mist's, so its halo warms the haze, not greys it.
  // First hues (horizon 115, 105, 95; sun 105) drew khaki on screen (hue about 105): the horizon
  // and the sun moved 35 to 45 degrees greener, until the visible sky samples hue 140 or more.
  sun: oklch(0.85, 0.07, 140),
  // A dark, green jungle river.
  sea: { light: 0.8, chroma: 1.2 },
  mood: moods([0.5, 0.75], [0.65, 0.85], [0.8, 0.95], [0.95, 1]),
  paint: { wobble: 0.9, bleed: 1.1, edge: 1, grain: 1.2 },
  tone: {
    // Minor pentatonic with dorian's major sixth in place of the seventh.
    scale: [0, 3, 5, 7, 9],
    voices: {
      keys: { wave: 'triangle', upper: 0.3, attack: 0.002, length: 0.5, level: 0.8 },
      vocals: { wave: 'square', upper: 0.15, attack: 0.03, length: 1.2, level: 0.3 },
    },
  },
};

/**
 * A clear spring morning over a meadow: Petal Parade. Sky blue overhead over a butter-yellow haze,
 * ribbons in petal colours with clean inked edges; the sun climbs a little, with no dawn or dusk,
 * low in the haze, so the blue overhead is clear of its glow.
 */
const MEADOW: Theme = {
  id: 'meadow',
  hue: 300,
  roleHues: { bass: 300, drums: 25, vocals: 95, guitar: 145, keys: 350, synth: 220 },
  chroma: 1.05,
  // A first value 1.04 clipped the drums' poppy under the guitar's leaf and too close to the keys'
  // rose: lowered by 0.02 twice, until the drums lead.
  lightness: 1,
  sky: [
    key(0, oklch(0.66, 0.11, 240), oklch(0.9, 0.07, 95), 0.08),
    key(0.5, oklch(0.62, 0.13, 245), oklch(0.88, 0.09, 100), 0.13),
    key(1, oklch(0.6, 0.13, 250), oklch(0.86, 0.1, 90), 0.18),
  ],
  // Pale butter and low in chroma. First values (sun L 0.97, zenith C 0.09 to 0.11) drew a grey
  // zenith under the halo: the sun's L lowered by 0.04 and the zenith's C raised by 0.02.
  sun: oklch(0.93, 0.05, 95),
  // A clear pond: blue-green, not the bass's violet.
  sea: { light: 1.5, chroma: 1.6, hue: 200 },
  mood: moods([0.75, 0.8], [0.85, 0.9], [0.95, 1], [1, 1]),
  paint: { wobble: 0.9, bleed: 1, edge: 1.2, grain: 0.8 },
  tone: {
    // Major without its seventh.
    scale: [0, 2, 4, 5, 7, 9],
    voices: {
      keys: { wave: 'sine', upper: 0.5, attack: 0.002, length: 0.7, level: 0.8 },
      vocals: { wave: 'sine', upper: 0.9, attack: 0.001, length: 1.1, level: 0.5 },
    },
  },
};

/**
 * Open plains from high noon to long shadows: Western Waltz. A bleached, dusty sky over sand,
 * ribbons in desert colours, the heaviest grain in the pack; the sun sinks to late afternoon but
 * never to dusk.
 */
const HIGH_NOON: Theme = {
  id: 'high-noon',
  hue: 60,
  roleHues: { bass: 45, drums: 20, vocals: 250, guitar: 185, synth: 80 },
  chroma: 0.9,
  lightness: 1,
  sky: [
    key(0, oklch(0.7, 0.06, 225), oklch(0.9, 0.05, 85), 0.6),
    key(0.5, oklch(0.66, 0.07, 230), oklch(0.86, 0.08, 75), 0.35),
    key(1, oklch(0.58, 0.07, 240), oklch(0.8, 0.11, 60), 0.12),
  ],
  // White-hot and low in chroma. A first L 0.95 drew a grey zenith under the halo: lowered by 0.05.
  sun: oklch(0.9, 0.04, 85),
  // Pale, dry sand rather than water: at the renderer's own lightness it drew dark brown.
  sea: { light: 1.7, chroma: 0.8 },
  mood: moods([0.8, 0.7], [0.85, 0.8], [0.92, 0.9], [1, 1]),
  paint: { wobble: 0.8, bleed: 0.9, edge: 1.1, grain: 1.9 },
  tone: {
    // Natural minor without its sixth.
    scale: [0, 2, 3, 5, 7, 10],
    voices: {
      vocals: { wave: 'sine', upper: 0.05, attack: 0.04, length: 1.2, level: 0.8 },
      guitar: { wave: 'triangle', upper: 0.6, attack: 0.002, length: 0.9, level: 0.7 },
    },
  },
};

/**
 * A rooftop hot tub late at night: Jacuzzi Slow Jam. A warm wine-dark sky with a copper glow low
 * down, a dim moon rising, water lit turquoise from below, and ribbons in club colours under
 * soft, steamy paint. The sky darkens a little and turns from wine to plum overhead.
 */
const HOT_TUB: Theme = {
  id: 'hot-tub',
  hue: 190,
  // A first drums 60 clipped to chroma 0.169 on screen, under the mint synth's 0.19: moved to 50, a
  // deeper brass. The song has no guitar, but its default hue (310) sat on the keys' plum: set apart.
  roleHues: { bass: 190, drums: 50, vocals: 25, guitar: 100, keys: 300, synth: 155 },
  chroma: 1,
  lightness: 1,
  // First horizons (L 0.45 to 0.4, hue 55 to 40, amber) drew the visible sky brown at L 0.5: in
  // portrait the view is mostly the horizon's colour. Darkened and turned to copper-wine.
  sky: [
    key(0, oklch(0.2, 0.05, 20), oklch(0.3, 0.1, 30), 0.25),
    key(0.5, oklch(0.18, 0.05, 10), oklch(0.28, 0.11, 25), 0.32),
    key(1, oklch(0.16, 0.05, 355), oklch(0.26, 0.11, 15), 0.4),
  ],
  // The moon: dim and low in chroma, so its halo does not lift the dark sky. First 0.75, 0.04, 70
  // lifted the sky to L 0.5 under its wide halo; lowered with the horizons until it drew L 0.33.
  sun: oklch(0.5, 0.05, 35),
  // The water glows from below, brighter and more saturated than the sky.
  sea: { light: 1.6, chroma: 1.5 },
  mood: moods([0.35, 0.7], [0.5, 0.8], [0.65, 0.9], [0.8, 1]),
  paint: { wobble: 1.1, bleed: 1.4, edge: 0.9, grain: 0.6 },
  tone: {
    // Major pentatonic with the major seventh.
    scale: [0, 2, 4, 7, 9, 11],
    voices: {
      keys: { wave: 'triangle', upper: 0.4, attack: 0.003, length: 0.9, level: 0.7 },
      synth: { wave: 'sine', upper: 0.3, attack: 0.002, length: 1.4, level: 0.7 },
      vocals: { wave: 'square', upper: 0.15, attack: 0.02, length: 0.8, level: 0.3 },
    },
  },
};

/**
 * Night into dawn, Sunset run backwards: Euphoric. A deep indigo night through violet and rose to
 * a gold sunrise on the last drop's first beat, ending in a warm gold morning. The sun starts under
 * the world; crisp edges, the lightest grain in the pack and festival colours on the ribbons.
 */
const DAYBREAK: Theme = {
  id: 'daybreak',
  hue: 260,
  // The song has no guitar: its hue is set apart so the default does not sit on another role.
  // A first 140 drew stronger than the drums' orange, which clips at hue 30: moved 15 degrees.
  roleHues: { bass: 260, drums: 30, vocals: 85, keys: 200, synth: 320, guitar: 155 },
  chroma: 1.1,
  lightness: 1,
  sky: [
    key(0, oklch(0.12, 0.05, 275), oklch(0.22, 0.09, 280), -0.25),
    key(0.36, oklch(0.14, 0.06, 285), oklch(0.28, 0.12, 300), -0.24),
    key(0.6, oklch(0.2, 0.07, 290), oklch(0.45, 0.13, 350), -0.03),
    key(0.73, oklch(0.3, 0.08, 280), oklch(0.7, 0.15, 65), 0.04),
    key(1, oklch(0.85, 0.1, 240), oklch(0.95, 0.1, 85), 0.14),
  ],
  // Apricot gold, a little warmer and dimmer than Sunset's.
  sun: oklch(0.9, 0.12, 60),
  skyReach: 0.16,
  skyHalo: 0.6,
  sea: { light: 0.85, chroma: 1.2 },
  mood: moods([0.4, 0.75], [0.55, 0.85], [0.75, 0.95], [1, 1]),
  paint: { wobble: 0.7, bleed: 0.7, edge: 1.4, grain: 0.4 },
  tone: {
    // Natural minor without its second.
    scale: [0, 3, 5, 7, 8, 10],
    voices: {
      keys: { wave: 'sine', upper: 0.4, attack: 0.003, length: 1.4, level: 0.7 },
      synth: { wave: 'sawtooth', upper: 0.4, attack: 0.004, length: 0.5, level: 0.3 },
      vocals: { wave: 'sawtooth', upper: 0.2, attack: 0.02, length: 1.2, level: 0.3 },
    },
  },
};

export const THEMES: Readonly<Record<string, Theme>> = {
  [OPEN_SEA.id]: OPEN_SEA,
  [SUNSET.id]: SUNSET,
  [BLUE_HOUR.id]: BLUE_HOUR,
  [NIGHT_DRIVE.id]: NIGHT_DRIVE,
  [CANDY.id]: CANDY,
  [DAWN_MIST.id]: DAWN_MIST,
  [CANOPY.id]: CANOPY,
  [MEADOW.id]: MEADOW,
  [HIGH_NOON.id]: HIGH_NOON,
  [HOT_TUB.id]: HOT_TUB,
  [DAYBREAK.id]: DAYBREAK,
};

/** The theme a ride names, or the open sea when it names none or one there is not. */
export const themeOf = (id: string | undefined): Theme =>
  (id !== undefined && Object.hasOwn(THEMES, id) ? THEMES[id] : undefined) ?? OPEN_SEA;

/** A sea or shelf colour at the base hue, `l` and `c` scaled by the theme's `sea`. */
export const seaColour = (theme: Theme, l: number, c: number, h: number): Oklch => ({
  l: Math.min(0.97, l * (theme.sea?.light ?? 1)),
  c: c * (theme.sea?.chroma ?? 1),
  h: theme.sea?.hue ?? h,
});

export const createSkyNow = (): SkyNow => ({
  zenith: { l: 0, c: 0, h: 0 },
  horizon: { l: 0, c: 0, h: 0 },
  sunHeight: 0.2,
});

function mixInto(out: SkyNow['zenith'], a: Oklch, b: Oklch, k: number): void {
  out.l = a.l + (b.l - a.l) * k;
  out.c = a.c + (b.c - a.c) * k;
  // Hue the short way round.
  const turn = ((((b.h - a.h) % 360) + 540) % 360) - 180;
  out.h = (((a.h + turn * k) % 360) + 360) % 360;
}

/** How far under the horizon a sun's glow has gone out (in `sunHeight` units). */
const SUN_DARK_DEPTH = 0.3;

/**
 * How much of the sun's colour reaches the sky (its disc and halo), 0–1: all of it at or above the
 * horizon, fading as the sun sinks under the world, so a night before dawn stays dark.
 */
export function sunGlowOf(sunHeight: number): number {
  return Math.min(1, Math.max(0, 1 + sunHeight / SUN_DARK_DEPTH));
}

/**
 * Writes the theme's sky at `progress` (0–1 through the song) into `out`: straight between the
 * keys on either side, held before the first and after the last. A theme with no sky leaves `out`
 * as it was. Allocates nothing.
 */
export function skyAt(theme: Theme, progress: number, out: SkyNow): SkyNow {
  const keys = theme.sky;
  if (!keys || keys.length === 0) return out;
  let after = 0;
  while (after < keys.length && keys[after]!.at <= progress) after++;
  const a = keys[Math.max(0, after - 1)]!;
  const b = keys[Math.min(keys.length - 1, after)]!;
  const k = b.at > a.at ? Math.min(1, Math.max(0, (progress - a.at) / (b.at - a.at))) : 0;
  mixInto(out.zenith, a.zenith, b.zenith, k);
  mixInto(out.horizon, a.horizon, b.horizon, k);
  out.sunHeight = a.sunHeight + (b.sunHeight - a.sunHeight) * k;
  return out;
}
