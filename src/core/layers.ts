/**
 * Instrument layers: what the game knows about each instrument in a song (ADR 12). The landscape,
 * the colours and the events are all driven from these, never from the audio itself.
 */

/** The instrument roles a layer can have. Each owns a region of the world and a colour. */
export const ROLES = ['drums', 'bass', 'vocals', 'guitar', 'keys', 'synth'] as const;
export type Role = (typeof ROLES)[number];

/** Envelope values per second. */
export const ENV_RATE = 30;

export interface LayerOnset {
  /** Seconds from the start of the song. */
  readonly t: number;
  /** 0–1: how hard the note or hit lands, against the layer's own strongest. */
  readonly strength: number;
}

export interface Layer {
  readonly role: Role;
  /** Loudness of this layer alone, `ENV_RATE` values a second, 0–255 against its own loud level. */
  readonly env: Uint8Array;
  readonly onsets: readonly LayerOnset[];
  /** The spans, in seconds, in which the layer is playing. */
  readonly active: readonly (readonly [number, number])[];
  /** Its part of the song's total energy, 0–1. The shares of a song's layers add up to 1. */
  readonly share: number;
}

/** Where a song's layers came from: real or separated stems, or the mix's spectrum alone. */
export type LayerSource = 'stems' | 'spectral';

/** The layer's envelope at a time, 0–1, interpolated; 0 outside the song. */
export function envAt(layer: Pick<Layer, 'env'>, t: number): number {
  const x = t * ENV_RATE;
  const i = Math.floor(x);
  if (i < 0 || i >= layer.env.length) return 0;
  const a = layer.env[i] ?? 0;
  const b = layer.env[i + 1] ?? a;
  return (a + (b - a) * (x - i)) / 255;
}

/** Whether the layer is playing at a time. */
export function isActive(layer: Pick<Layer, 'active'>, t: number): boolean {
  for (const [start, end] of layer.active) if (t >= start && t < end) return true;
  return false;
}
