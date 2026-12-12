/**
 * A song's colours (ADR 12). One palette per song: its base hue comes from its key, and every
 * instrument role sits at a fixed angle from that base, at its own fixed lightness and strength.
 * So each song has its own colour world, and in every song the hot accent is the drums.
 *
 * Colours are in OKLCH (lightness 0–1, chroma, hue in degrees), where equal steps look equal.
 */
import { ROLES, type Role } from './layers.ts';
import { OPEN_SEA, type Theme } from './theme.ts';
import type { SongKey } from './types.ts';

export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

/** Where each role sits: hue as an angle from the song's base, and its lightness and chroma. */
export const ROLE_COLOUR: Readonly<Record<Role, { offset: number; l: number; c: number }>> = {
  /** The ground and the body of the wave: deep and quiet, so everything else reads against it. */
  bass: { offset: 0, l: 0.36, c: 0.11 },
  /** The hot accent, opposite the bass. */
  drums: { offset: 180, l: 0.72, c: 0.2 },
  /** The sky: warm and light. */
  vocals: { offset: 60, l: 0.84, c: 0.12 },
  guitar: { offset: 120, l: 0.7, c: 0.16 },
  keys: { offset: 240, l: 0.76, c: 0.13 },
  /** The neon. */
  synth: { offset: 300, l: 0.8, c: 0.19 },
};

/** A role's three tints. */
export interface RoleTints {
  readonly shadow: Oklch;
  readonly body: Oklch;
  readonly glow: Oklch;
}

export interface SongPalette {
  /** The base hue in degrees, 0–360. */
  readonly hue: number;
  readonly roles: Readonly<Record<Role, RoleTints>>;
  /** The page the scene is painted on: a pale tint of the base. */
  readonly paper: Oklch;
  /** The darkest line colour: a near-black tint of the base. */
  readonly ink: Oklch;
}

const wrap = (degrees: number) => ((degrees % 360) + 360) % 360;

/**
 * The base hue for a key: keys a fifth apart are neighbours in colour, as they are in sound, and
 * a minor key shares the hue of its relative major. No key gives a fixed blue-violet.
 */
export function hueForKey(key: SongKey | null): number {
  if (!key) return 280;
  const major = key.minor ? (key.tonic + 3) % 12 : key.tonic;
  const fifths = ((((major % 12) + 12) % 12) * 7) % 12;
  return wrap(280 + fifths * 30);
}

/** The palette for a base hue, in the open sea's look. Every colour in it can be shown on screen. */
export function songPalette(hue: number): SongPalette {
  return themePalette(OPEN_SEA, hue);
}

/**
 * The palette for a theme and the hue the song's key gives. The theme's own hue, if it has one,
 * replaces the key's; a role's hue is the theme's for it, or the base plus the role's offset; its
 * lightness and chroma are the role's own times the theme's scales. Every colour fits the screen.
 */
export function themePalette(theme: Theme, hue: number): SongPalette {
  const base = wrap(theme.hue ?? hue);
  const roles = {} as Record<Role, RoleTints>;
  for (const role of ROLES) {
    const { offset } = ROLE_COLOUR[role];
    const l = Math.min(0.97, ROLE_COLOUR[role].l * theme.lightness);
    const c = ROLE_COLOUR[role].c * theme.chroma;
    const own = theme.roleHues?.[role];
    const h = own === undefined ? wrap(base + offset) : wrap(own);
    roles[role] = {
      shadow: inGamut({ l: l * 0.6, c: c * 0.8, h }),
      body: inGamut({ l, c, h }),
      glow: inGamut({ l: Math.min(0.97, l + 0.14), c: c * 0.75, h }),
    };
  }
  return {
    hue: base,
    roles,
    paper: inGamut({ l: 0.95, c: 0.03, h: wrap(base + 60) }),
    ink: inGamut({ l: 0.18, c: 0.05, h: base }),
  };
}

/** Linear-light sRGB, each channel 0–1 when the colour is in gamut. */
export function oklchToLinearSrgb(colour: Oklch): [number, number, number] {
  return oklchToLinearSrgbInto(colour, [0, 0, 0]);
}

/** `oklchToLinearSrgb` written into `out`, for a frame loop that allocates nothing. */
export function oklchToLinearSrgbInto<T extends number[]>(colour: Oklch, out: T): T {
  const a = colour.c * Math.cos((colour.h * Math.PI) / 180);
  const b = colour.c * Math.sin((colour.h * Math.PI) / 180);
  const l = (colour.l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (colour.l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (colour.l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return out;
}

function fits(colour: Oklch): boolean {
  return oklchToLinearSrgb(colour).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
}

/** The same lightness and hue with as much of the chroma as an sRGB screen can show. */
export function inGamut(colour: Oklch): Oklch {
  if (fits(colour)) return colour;
  let lo = 0;
  let hi = colour.c;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (fits({ ...colour, c: mid })) lo = mid;
    else hi = mid;
  }
  return { ...colour, c: lo };
}

/** `#rrggbb` for a colour, gamma-encoded. */
export function toHex(colour: Oklch): string {
  return `#${oklchToLinearSrgb(inGamut(colour))
    .map((v) => {
      const x = Math.min(1, Math.max(0, v));
      const encoded = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      return Math.round(encoded * 255)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}

/** How different two colours look: distance in OKLab. About 0.02 is just noticeable. */
export function colourDistance(a: Oklch, b: Oklch): number {
  const ax = a.c * Math.cos((a.h * Math.PI) / 180);
  const ay = a.c * Math.sin((a.h * Math.PI) / 180);
  const bx = b.c * Math.cos((b.h * Math.PI) / 180);
  const by = b.c * Math.sin((b.h * Math.PI) / 180);
  return Math.hypot(a.l - b.l, ax - bx, ay - by);
}

/**
 * What breaks ADR 12's rules in a palette, in words (none when it keeps them): every colour on
 * screen, every pair of roles clearly apart, every role at least 0.3 lighter than the wave (the
 * bass), and no role losing more than half its chroma to the screen. `chroma` is the theme's scale.
 */
export function paletteProblems(palette: SongPalette, chroma = 1): string[] {
  const problems: string[] = [];
  const { roles } = palette;
  const all = [palette.paper, palette.ink, ...ROLES.flatMap((r) => Object.values(roles[r]))];
  if (!all.every(fits)) problems.push('a colour is off screen');
  for (const a of ROLES) {
    for (const b of ROLES) {
      if (a < b && colourDistance(roles[a].body, roles[b].body) <= 0.1) {
        problems.push(`${a} and ${b} are too close`);
      }
    }
    if (a !== 'bass' && roles[a].body.l - roles.bass.body.l <= 0.3) {
      problems.push(`${a} is too dark against the bass`);
    }
    if (roles[a].body.c <= ROLE_COLOUR[a].c * chroma * 0.5) problems.push(`${a} lost its colour`);
  }
  return problems;
}
