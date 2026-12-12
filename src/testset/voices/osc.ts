/** Band-limited oscillators, FM and a drawbar organ: one sample at a time, at a given pitch. */
import type { Rng } from '../../core/rng.ts';
import type { Source } from './types.ts';

const TAU = 2 * Math.PI;
const ORGAN_HARMONICS = [1, 2, 3, 4, 6, 8] as const;

/** The polynomial correction that takes the alias out of a step in a waveform. */
export function polyBlep(p: number, dt: number): number {
  if (p < dt) {
    const x = p / dt;
    return x + x - x * x - 1;
  }
  if (p > 1 - dt) {
    const x = (p - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** One sample of a band-limited wave at phase `p` (0–1) advancing by `dt` a sample. */
export function waveAt(wave: 'sine' | 'triangle' | 'saw' | 'square', p: number, dt: number, w = 0.5): number {
  switch (wave) {
    case 'sine':
      return Math.sin(TAU * p);
    case 'triangle':
      return 1 - 4 * Math.abs(p - 0.5);
    case 'saw':
      return 2 * p - 1 - polyBlep(p, dt);
    case 'square':
      // A pulse narrower or wider than half spends longer on one side: take that offset (2w − 1) out.
      return (p < w ? 1 : -1) + polyBlep(p, dt) - polyBlep((p + 1 - w) % 1, dt) - (2 * w - 1);
  }
}

/** A sound source for one note: called once a sample with the note's frequency now, in Hz. */
export type Voice = (f: number) => number;

/** Makes the source of one note. `rng` gives the unison phases and the noise. */
export function oscVoice(
  source: Exclude<Source, { kind: 'pluck' }>,
  f0: number,
  sampleRate: number,
  rng: Rng,
): Voice {
  const sr = sampleRate;
  if (source.kind === 'fm') {
    let pc = 0;
    let pm = 0;
    let e = 1;
    const ke = Math.exp(-1 / (source.indexDecay * sr));
    return (f) => {
      const dt = f / sr;
      const index = source.index * (0.25 + 0.75 * e);
      e *= ke;
      const out = Math.sin(TAU * pc + index * Math.sin(TAU * pm));
      pc = (pc + dt) % 1;
      pm = (pm + source.ratio * dt) % 1;
      return out;
    };
  }
  if (source.kind === 'organ') {
    const used = ORGAN_HARMONICS.map((h, i) => ({ h, level: source.drawbars[i] ?? 0 })).filter(
      ({ h, level }) => level > 0 && h * f0 < 0.45 * sr,
    );
    const total = used.reduce((sum, { level }) => sum + level, 0) || 1;
    const hs = used.map(({ h }) => h);
    const levels = used.map(({ level }) => level / total);
    let p = 0;
    return (f) => {
      let out = 0;
      for (let i = 0; i < hs.length; i++) out += (levels[i] ?? 0) * Math.sin(TAU * (hs[i] ?? 1) * p);
      p = (p + f / sr) % 1;
      return out;
    };
  }
  const voices = Math.max(1, source.voices ?? 1);
  const detune = source.detune ?? 0;
  const ratios = Float64Array.from({ length: voices }, (_, i) =>
    voices === 1 ? 1 : 2 ** ((detune * ((2 * i) / (voices - 1) - 1)) / 1200),
  );
  const phases = Float64Array.from({ length: voices }, () => (voices === 1 ? 0 : rng.next()));
  const norm = 1 / Math.sqrt(voices);
  const w = source.pulseWidth ?? 0.5;
  const sub = source.sub ?? 0;
  const noise = source.noise ?? 0;
  const { wave } = source;
  let ps = 0;
  return (f) => {
    const dt = f / sr;
    let out = 0;
    for (let i = 0; i < voices; i++) {
      const d = dt * (ratios[i] ?? 1);
      const p = phases[i] ?? 0;
      out += waveAt(wave, p, d, w);
      phases[i] = (p + d) % 1;
    }
    out *= norm;
    if (sub > 0) {
      out += sub * Math.sin(TAU * ps);
      ps = (ps + dt / 2) % 1;
    }
    if (noise > 0) out += noise * (rng.next() * 2 - 1);
    return out;
  };
}
