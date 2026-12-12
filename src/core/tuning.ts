/**
 * The numbers that shape a course when it is built: how fast the song carries the rider. The length of a
 * pop is `popSecondsFor`. The numbers of the ride itself are in `rideTuning.ts`. Lengths are
 * metres, times seconds.
 */
export const TUNING = {
  /** Forward speed in m/s at each intensity, before the music's own intensity is added. */
  baseSpeed: [14, 17, 20],
  /** Extra speed at peak intensity, as a fraction of the base. */
  speedSwing: 0.45,
} as const;

export type Tuning = {
  readonly [K in keyof typeof TUNING]: (typeof TUNING)[K] extends readonly number[]
    ? readonly number[]
    : number;
};

/**
 * How long a pop on the flat lasts, in seconds: half a second at 120 BPM, a little shorter for a
 * faster song and longer for a slower one, with no steps between tempos (ADR 24).
 */
export function popSecondsFor(beatSeconds: number): number {
  return 0.5 * (beatSeconds / 0.5) ** 0.35;
}

/** How many beats a pop on the flat lasts at a tempo: `popSecondsFor` in beats, not a whole number. */
export function jumpBeatsFor(beatSeconds: number): number {
  return Number((popSecondsFor(beatSeconds) / beatSeconds).toFixed(4));
}
