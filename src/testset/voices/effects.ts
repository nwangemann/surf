/**
 * Effects on a styled song's stems (ADR 23): drive, a feedback delay, a small reverb, a
 * duck on the kick, a bit crusher, a tremolo, and the tail gate that stops an effect's tail
 * holding a ribbon up.
 */

export type Effect =
  | { readonly kind: 'drive'; readonly amount: number }
  | { readonly kind: 'delay'; readonly beats: number; readonly feedback: number; readonly mix: number }
  /** Size 0.5–1.5; decay in seconds to −60 dB. */
  | { readonly kind: 'reverb'; readonly size: number; readonly decay: number; readonly mix: number }
  /** Depth 0–1; release in seconds. */
  | { readonly kind: 'duck'; readonly depth: number; readonly release: number }
  /** Bit depth and sample-hold: every `hold` samples the input, quantised to `bits`, is held. */
  | { readonly kind: 'crush'; readonly bits: number; readonly hold: number; readonly mix: number }
  /** A swell in level every `beats`, on song time: at the period's middle the level is 1 − depth. */
  | { readonly kind: 'tremolo'; readonly beats: number; readonly depth: number };

export interface EffectContext {
  readonly sampleRate: number;
  readonly beatSeconds: number;
  /** The song's kick times, sorted. */
  readonly kicks: readonly number[];
}

/** How much of the last sample a damping low-pass keeps: y = (1 − c)·x + c·y. */
const DELAY_DAMP = 0.35;
const REVERB_DAMP = 0.3;
const COMBS = [1116, 1188, 1277, 1356] as const;
const ALLPASSES = [556, 441] as const;
const ALLPASS_GAIN = 0.5;
const DUCK_RAMP = 0.005;

/** Runs the effects in order on the stem, in place. */
export function applyEffects(
  stem: Float32Array,
  effects: readonly Effect[],
  context: EffectContext,
): void {
  for (const effect of effects) {
    switch (effect.kind) {
      case 'drive':
        drive(stem, effect.amount);
        break;
      case 'delay':
        delay(stem, effect, context);
        break;
      case 'reverb':
        reverb(stem, effect, context.sampleRate);
        break;
      case 'duck':
        duck(stem, effect, context);
        break;
      case 'crush':
        crush(stem, effect);
        break;
      case 'tremolo':
        tremolo(stem, effect, context);
        break;
    }
  }
}

function tremolo(
  x: Float32Array,
  { beats, depth }: { beats: number; depth: number },
  { sampleRate, beatSeconds }: EffectContext,
): void {
  const step = (2 * Math.PI) / (beats * beatSeconds * sampleRate);
  for (let i = 0; i < x.length; i++) x[i] = (x[i] ?? 0) * (1 - depth * (0.5 - 0.5 * Math.cos(step * i)));
}

function crush(x: Float32Array, { bits, hold, mix }: { bits: number; hold: number; mix: number }): void {
  const steps = 2 ** (bits - 1);
  let held = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] ?? 0;
    if (i % hold === 0) held = Math.round(v * steps) / steps;
    x[i] = (1 - mix) * v + mix * held;
  }
}

function drive(x: Float32Array, amount: number): void {
  const gain = 1 + 4 * amount;
  const norm = 1 / Math.tanh(gain);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh((x[i] ?? 0) * gain) * norm;
}

function delay(
  x: Float32Array,
  { beats, feedback, mix }: { beats: number; feedback: number; mix: number },
  { sampleRate, beatSeconds }: EffectContext,
): void {
  const size = Math.max(1, Math.round(beats * beatSeconds * sampleRate));
  const ring = new Float32Array(size);
  let lp = 0;
  for (let i = 0; i < x.length; i++) {
    const at = i % size;
    const wet = ring[at] ?? 0;
    lp = (1 - DELAY_DAMP) * wet + DELAY_DAMP * lp;
    const dry = x[i] ?? 0;
    ring[at] = dry + feedback * lp;
    x[i] = dry + mix * wet;
  }
}

function reverb(
  x: Float32Array,
  { size, decay, mix }: { size: number; decay: number; mix: number },
  sampleRate: number,
): void {
  const combs = COMBS.map((n) => {
    const length = Math.max(1, Math.round((n * size * sampleRate) / 44100));
    return {
      ring: new Float32Array(length),
      feedback: 10 ** ((-3 * length) / sampleRate / decay),
      lp: 0,
    };
  });
  const allpasses = ALLPASSES.map(
    (n) => new Float32Array(Math.max(1, Math.round((n * sampleRate) / 44100))),
  );
  for (let i = 0; i < x.length; i++) {
    const dry = x[i] ?? 0;
    let wet = 0;
    for (const comb of combs) {
      const at = i % comb.ring.length;
      const y = comb.ring[at] ?? 0;
      comb.lp = (1 - REVERB_DAMP) * y + REVERB_DAMP * comb.lp;
      comb.ring[at] = dry + comb.feedback * comb.lp;
      wet += y;
    }
    wet *= 0.25;
    for (const ring of allpasses) {
      const at = i % ring.length;
      const held = ring[at] ?? 0;
      ring[at] = wet + held * ALLPASS_GAIN;
      wet = held - wet;
    }
    x[i] = dry + mix * wet;
  }
}

function duck(
  x: Float32Array,
  { depth, release }: { depth: number; release: number },
  { sampleRate, kicks }: EffectContext,
): void {
  const ramp = DUCK_RAMP * sampleRate;
  const settled = (since: number) => 1 - depth * Math.exp(-since / release);
  let next = 0;
  let kick = -Infinity;
  let from = 1;
  for (let i = 0; i < x.length; i++) {
    const t = i / sampleRate;
    while (next < kicks.length && (kicks[next] ?? Infinity) <= t) {
      const at = kicks[next] ?? 0;
      from = kick === -Infinity ? 1 : settled(at - kick);
      kick = at;
      next++;
    }
    let gain = 1;
    if (kick !== -Infinity) {
      const since = t - kick;
      const target = settled(since);
      const n = since * sampleRate;
      gain = n < ramp ? from + (target - from) * (n / ramp) : target;
    }
    x[i] = (x[i] ?? 0) * gain;
  }
}

/**
 * Silences a stem outside its role's active spans: the gain falls from 1 to 0 over the bar after
 * a span ends and comes back 5 ms before the next. So a tail holds a ribbon up for a bar at most.
 */
export function tailGate(
  x: Float32Array,
  active: readonly (readonly [number, number])[],
  barSeconds: number,
  sampleRate: number,
): void {
  const lead = Math.round(DUCK_RAMP * sampleRate);
  const fade = barSeconds * sampleRate;
  let span = 0;
  for (let i = 0; i < x.length; i++) {
    while (span < active.length && (active[span]?.[1] ?? 0) * sampleRate <= i) {
      const next = active[span + 1];
      if (next && next[0] * sampleRate - lead <= i) span++;
      else break;
    }
    const current = active[span];
    let gain = 0;
    if (current) {
      const start = current[0] * sampleRate - lead;
      const end = current[1] * sampleRate;
      if (i >= start && i < end) gain = 1;
      else if (i >= end) gain = Math.max(0, 1 - (i - end) / fade);
    }
    x[i] = (x[i] ?? 0) * gain;
  }
}
