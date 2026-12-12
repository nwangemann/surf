/** A plucked string by Karplus–Strong, with a fractional delay so that bends work. */
import type { Rng } from '../../core/rng.ts';
import type { Voice } from './osc.ts';

/** The lowest pitch the string's buffer holds, in Hz. */
const LOWEST = 30;

export function pluckVoice(
  brightness: number,
  decay: number,
  f0: number,
  sampleRate: number,
  rng: Rng,
): Voice {
  const size = Math.ceil(sampleRate / LOWEST);
  const ring = new Float32Array(size);
  const length = Math.min(size - 1, Math.max(2, Math.round(sampleRate / f0)));
  const b = 0.15 + 0.85 * brightness;
  let y = 0;
  let mean = 0;
  for (let i = 0; i < length; i++) {
    y += b * (rng.next() * 2 - 1 - y);
    ring[i] = y;
    mean += y;
  }
  // The excitation's own mean would ring on as an offset: take it out.
  mean /= length;
  for (let i = 0; i < length; i++) ring[i] = (ring[i] ?? 0) - mean;
  const g = 10 ** (-3 / (decay * f0));
  let write = length;
  let previous = 0;
  return (f) => {
    const delay = Math.min(size - 2, Math.max(1, sampleRate / f));
    let read = write - delay;
    if (read < 0) read += size;
    const i0 = Math.floor(read);
    const frac = read - i0;
    const a = ring[i0 % size] ?? 0;
    const c = ring[(i0 + 1) % size] ?? 0;
    const out = a + (c - a) * frac;
    ring[write] = g * 0.5 * (out + previous);
    previous = out;
    write = (write + 1) % size;
    return out;
  };
}
