/**
 * The rider's colours (ADR 13, the rider's colours): the player picks one in the settings. The
 * world's colours mean instruments and the drums are its hottest (ADR 12), so a coloured rider
 * never takes the drums' hue or outshines them: every solid keeps `DRUM_CLEAR` degrees from the
 * world's drum hue and is softer than the drums, and a coloured rider is drawn with a thin dark
 * outline that keeps it apart from the ribbon under it.
 */
import { inGamut, oklchToLinearSrgb, type Oklch, type SongPalette } from './palette.ts';

/** The six solids, by name, at their hues in degrees. */
export const RIDER_SOLIDS = {
  coral: 25,
  amber: 75,
  lime: 130,
  teal: 190,
  blue: 250,
  violet: 310,
} as const;

export type RiderSolid = keyof typeof RIDER_SOLIDS;

/**
 * `paper`, the paper and ink the rider has always worn; a solid; `world`, the world's own colours
 * between its instruments'; `tie-dye`, swirls of soft colour; `psychedelic`, a shirt and deck whose
 * hues drift slowly with song time.
 */
export type RiderColour = 'paper' | RiderSolid | 'world' | 'tie-dye' | 'psychedelic';

export const RIDER_COLOURS: readonly RiderColour[] = [
  'paper',
  'coral',
  'amber',
  'lime',
  'teal',
  'blue',
  'violet',
  'world',
  'tie-dye',
  'psychedelic',
];

export const isRiderColour = (value: unknown): value is RiderColour =>
  RIDER_COLOURS.includes(value as RiderColour);

/**
 * The board the rider stands on (ADR 13, the boards): `quaver`, an eighth note laid flat, the
 * default; `disc`, a vinyl record; `waveform`, a sound's waveform seen from above.
 */
export type RiderBoard = 'quaver' | 'disc' | 'waveform';

export const RIDER_BOARDS: readonly RiderBoard[] = ['quaver', 'disc', 'waveform'];

export const isRiderBoard = (value: unknown): value is RiderBoard =>
  RIDER_BOARDS.includes(value as RiderBoard);

/** How many degrees a rider's colour keeps from the world's drum hue. */
export const DRUM_CLEAR = 40;
/** The solids' lightness and chroma, and the most of the drums' chroma a rider's colour takes. */
const SOLID = { l: 0.66, c: 0.13 } as const;
const DRUM_SHARE = 0.8;
/** The board's deck in a solid: the same hue, darker. */
const DECK = { l: 0.42, c: 0.1 } as const;

export interface RiderLook {
  /** The figure's shirt (chest and arms). */
  readonly shirt: Oklch;
  /** The board's stem and flag. */
  readonly deck: Oklch;
  /** Whether a thin dark outline is drawn round the rider. */
  readonly outline: boolean;
  /** Tie-dye's colours, swirled over the shirt and the deck; empty for a plain look. */
  readonly dye: readonly Oklch[];
  /**
   * Whether the shirt and deck drift through `riderDrift`'s colours with song time (psychedelic);
   * `shirt` and `deck` are then where the drift rests under less motion.
   */
  readonly drifts: boolean;
}

const wrap = (degrees: number) => ((degrees % 360) + 360) % 360;

/** The signed angle from `b` to `a`, −180 to 180. */
const apart = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

/** `hue`, moved the shorter way out to `DRUM_CLEAR` from `drums` if it is nearer. */
export function clearOfDrums(hue: number, drums: number): number {
  const d = apart(hue, drums);
  if (Math.abs(d) >= DRUM_CLEAR) return wrap(hue);
  return wrap(drums + (d < 0 ? -DRUM_CLEAR : DRUM_CLEAR));
}

/** The look for `colour` in the world `palette` paints. */
/** A colour at `l`, `c` and `h`, kept clear of the drums' hue and softer than them. */
function softIn(palette: SongPalette) {
  const drums = palette.roles.drums.body;
  const most = drums.c * DRUM_SHARE;
  return (l: number, c: number, h: number): Oklch =>
    inGamut({ l, c: Math.min(c, most), h: clearOfDrums(h, drums.h) });
}

/**
 * The psychedelic drift (ADR 13, the rider's colours): how many seconds one sweep out and back
 * takes, how far behind the shirt the deck is, as a share of a sweep, and where the drift rests
 * under less motion (the hue opposite the drums).
 */
export const DRIFT = { period: 36, deckLag: 0.25 } as const;
const DRIFT_REST = 0.5;

/**
 * The hue at `share` (0 to 1) of the drift's way: from `DRUM_CLEAR` past the drums' hue round
 * to `DRUM_CLEAR` before it, so it never crosses the drums' own.
 */
function driftHue(share: number, drums: number): number {
  return wrap(drums + DRUM_CLEAR + (360 - 2 * DRUM_CLEAR) * share);
}

/**
 * How far along its way the drift is at song time `t`, 0 to 1: out and back once a `period`,
 * eased at each end like a pendulum, so it never jumps and is slowest where it turns. `lag` is a
 * share of a period behind. Allocates nothing.
 */
export function driftAt(t: number, lag = 0): number {
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * (t / DRIFT.period - lag));
}

/** The drift's colours, `steps` along its way, as linear sRGB (three numbers a step). */
export interface RiderDrift {
  readonly steps: number;
  readonly shirt: Float32Array;
  readonly deck: Float32Array;
}

/** The drift's table in the world `palette` paints, made once for a ride. */
export function riderDrift(palette: SongPalette, steps = 64): RiderDrift {
  const soft = softIn(palette);
  const shirt = new Float32Array(steps * 3);
  const deck = new Float32Array(steps * 3);
  for (let i = 0; i < steps; i++) {
    const h = driftHue(i / (steps - 1), palette.roles.drums.body.h);
    shirt.set(
      oklchToLinearSrgb(soft(SOLID.l, SOLID.c, h)).map((v) => Math.max(0, v)),
      i * 3,
    );
    deck.set(
      oklchToLinearSrgb(soft(DECK.l, DECK.c, h)).map((v) => Math.max(0, v)),
      i * 3,
    );
  }
  return { steps, shirt, deck };
}

/**
 * Writes the colour at `share` (0 to 1) along a drift `table` into `out` (three numbers), each
 * channel eased between the two nearest steps. Allocates nothing.
 */
export function driftColourInto(
  table: Float32Array,
  steps: number,
  share: number,
  out: number[],
): void {
  const at = Math.min(1, Math.max(0, share)) * (steps - 1);
  const i = Math.min(steps - 2, Math.floor(at));
  const f = at - i;
  for (let k = 0; k < 3; k++) {
    const a = table[i * 3 + k] ?? 0;
    const b = table[(i + 1) * 3 + k] ?? 0;
    out[k] = a + (b - a) * f;
  }
}

export function riderLook(colour: RiderColour, palette: SongPalette): RiderLook {
  const drums = palette.roles.drums.body;
  const soft = softIn(palette);
  if (colour === 'paper')
    return { shirt: palette.paper, deck: palette.ink, outline: false, dye: [], drifts: false };
  if (colour === 'psychedelic') {
    const h = driftHue(DRIFT_REST, drums.h);
    return {
      shirt: soft(SOLID.l, SOLID.c, h),
      deck: soft(DECK.l, DECK.c, h),
      outline: true,
      dye: [],
      drifts: true,
    };
  }
  if (colour === 'world') {
    // Between the bass and the voice, and between the synth and the bass: hues no instrument
    // owns, muted, so the rider belongs to the world without claiming a part of the song.
    return {
      shirt: soft(0.62, 0.09, palette.hue + 30),
      deck: soft(0.4, 0.07, palette.hue + 330),
      outline: true,
      dye: [],
      drifts: false,
    };
  }
  if (colour === 'tie-dye') {
    const dye = [
      RIDER_SOLIDS.coral,
      RIDER_SOLIDS.amber,
      RIDER_SOLIDS.teal,
      RIDER_SOLIDS.violet,
    ].map((h) => soft(SOLID.l, SOLID.c * 0.85, h));
    return { shirt: palette.paper, deck: palette.ink, outline: true, dye, drifts: false };
  }
  const h = RIDER_SOLIDS[colour];
  return {
    shirt: soft(SOLID.l, SOLID.c, h),
    deck: soft(DECK.l, DECK.c, h),
    outline: true,
    dye: [],
    drifts: false,
  };
}
