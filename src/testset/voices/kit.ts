/**
 * Drum kits for the sample pack (ADR 23). Each drum is a few parts summed: a tone that
 * falls in pitch, filtered noise (in bursts for a clap) and, for the ride, a metallic cluster.
 */
import { createRng } from '../../core/rng.ts';
import type { DrumHit, DrumKind } from '../arrange.ts';
import { createFilter, type FilterType } from './filter.ts';
import { waveAt } from './osc.ts';

const TAU = 2 * Math.PI;
/** A part rings until its envelope is this many time constants down (about −61 dB). */
const RING = 7;
/** A clap's noise restarts at these times, each burst but the last dying this fast. */
const BURSTS = [0, 0.011, 0.023] as const;
const BURST_DECAY = 0.008;
const METAL_HZ = [205.3, 304.4, 369.6, 522.7, 540, 800] as const;

export interface TonePart {
  readonly f0: number;
  readonly sweep: number;
  readonly sweepTime: number;
  readonly decay: number;
  readonly level: number;
}

export interface NoisePart {
  readonly type: FilterType;
  readonly fc: number;
  readonly q: number;
  readonly attack?: number;
  readonly decay: number;
  readonly level: number;
  /** A clap: the envelope restarts at 0, 11 and 23 ms. */
  readonly bursts?: boolean;
}

export interface MetalPart {
  readonly tune: number;
  readonly hp: number;
  readonly decay: number;
  readonly level: number;
}

export interface DrumVoice {
  readonly tone?: TonePart;
  readonly noise?: NoisePart;
  readonly metal?: MetalPart;
  /** Scales the whole voice; a ghost note is the snare at 0.3. Default 1. */
  readonly level?: number;
}

export type Kit = Readonly<Record<DrumKind, DrumVoice>>;

function kit(voices: Omit<Kit, 'ghost'>): Kit {
  return { ...voices, ghost: { ...voices.snare, level: 0.3 * (voices.snare.level ?? 1) } };
}

const softClap: DrumVoice = {
  noise: { type: 'bp', fc: 1300, q: 1.4, decay: 0.11, level: 0.22, bursts: true },
};
const softShaker: DrumVoice = {
  noise: { type: 'hp', fc: 5500, q: 0.7, attack: 0.012, decay: 0.045, level: 0.1 },
};

const twoStepRide: DrumVoice = { metal: { tune: 1.6, hp: 7000, decay: 0.3, level: 0.05 } };

export const KITS: Readonly<Record<'soft' | 'two-step' | 'shuffle' | 'hyper' | 'brush' | 'jungle' | 'parade' | 'western' | 'jazz' | 'edm', Kit>
> = {
  soft: kit({
    kick: { tone: { f0: 48, sweep: 70, sweepTime: 0.035, decay: 0.16, level: 0.5 } },
    clap: softClap,
    shaker: softShaker,
    snare: {
      noise: { type: 'bp', fc: 1900, q: 0.8, decay: 0.09, level: 0.14 },
      tone: { f0: 190, sweep: 0, sweepTime: 0.01, decay: 0.05, level: 0.07 },
    },
    hat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.02, level: 0.09 } },
    openhat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.2, level: 0.09 } },
    ride: { metal: { tune: 1.5, hp: 6000, decay: 0.45, level: 0.05 } },
  }),
  'two-step': kit({
    kick: {
      tone: { f0: 52, sweep: 140, sweepTime: 0.02, decay: 0.11, level: 0.6 },
      noise: { type: 'lp', fc: 3000, q: 0.7, decay: 0.006, level: 0.1 },
    },
    snare: {
      noise: { type: 'bp', fc: 2300, q: 0.9, decay: 0.1, level: 0.3 },
      tone: { f0: 210, sweep: 60, sweepTime: 0.02, decay: 0.07, level: 0.22 },
    },
    hat: { noise: { type: 'hp', fc: 8500, q: 0.7, decay: 0.018, level: 0.1 } },
    openhat: { noise: { type: 'hp', fc: 8500, q: 0.7, decay: 0.16, level: 0.1 } },
    ride: twoStepRide,
    clap: softClap,
    shaker: softShaker,
  }),
  shuffle: kit({
    kick: { tone: { f0: 60, sweep: 50, sweepTime: 0.03, decay: 0.13, level: 0.42 } },
    snare: {
      noise: { type: 'bp', fc: 1700, q: 0.7, decay: 0.12, level: 0.2 },
      tone: { f0: 175, sweep: 20, sweepTime: 0.02, decay: 0.06, level: 0.1 },
    },
    hat: { noise: { type: 'hp', fc: 6500, q: 0.7, decay: 0.03, level: 0.08 } },
    openhat: { noise: { type: 'hp', fc: 6500, q: 0.7, decay: 0.22, level: 0.08 } },
    ride: { metal: { tune: 1.4, hp: 5000, decay: 0.55, level: 0.06 } },
    clap: softClap,
    shaker: softShaker,
  }),
  // Tight and bright: the 808 bass carries the low end, so the kick is short.
  hyper: kit({
    kick: {
      tone: { f0: 55, sweep: 160, sweepTime: 0.015, decay: 0.09, level: 0.65 },
      noise: { type: 'lp', fc: 4000, q: 0.7, decay: 0.004, level: 0.15 },
    },
    clap: { noise: { type: 'bp', fc: 1500, q: 1.1, decay: 0.13, level: 0.35, bursts: true } },
    snare: {
      noise: { type: 'bp', fc: 2600, q: 0.9, decay: 0.08, level: 0.3 },
      tone: { f0: 230, sweep: 80, sweepTime: 0.015, decay: 0.05, level: 0.2 },
    },
    hat: { noise: { type: 'hp', fc: 9500, q: 0.8, decay: 0.012, level: 0.12 } },
    openhat: { noise: { type: 'hp', fc: 9500, q: 0.8, decay: 0.12, level: 0.12 } },
    ride: twoStepRide,
    shaker: softShaker,
  }),
  // Brushes: a felt kick under the bass, a slap with a slow attack and no tone, a swish.
  brush: kit({
    kick: { tone: { f0: 50, sweep: 25, sweepTime: 0.04, decay: 0.18, level: 0.3 } },
    snare: { noise: { type: 'bp', fc: 2800, q: 0.6, attack: 0.02, decay: 0.16, level: 0.16 } },
    shaker: { noise: { type: 'bp', fc: 4200, q: 0.5, attack: 0.05, decay: 0.1, level: 0.06 } },
    ride: { metal: { tune: 1.5, hp: 6500, decay: 0.7, level: 0.035 } },
    hat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.02, level: 0.09 } },
    openhat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.2, level: 0.09 } },
    clap: softClap,
  }),
  // A break sampled off a record: a round kick, a snare that cracks and rings, a crash-ride wash.
  jungle: kit({
    kick: {
      tone: { f0: 58, sweep: 90, sweepTime: 0.025, decay: 0.13, level: 0.55 },
      noise: { type: 'lp', fc: 2500, q: 0.7, decay: 0.008, level: 0.12 },
    },
    snare: {
      noise: { type: 'bp', fc: 3200, q: 0.8, decay: 0.14, level: 0.34 },
      tone: { f0: 240, sweep: 40, sweepTime: 0.02, decay: 0.08, level: 0.18 },
    },
    hat: { noise: { type: 'hp', fc: 7000, q: 0.7, decay: 0.03, level: 0.09 } },
    openhat: { noise: { type: 'hp', fc: 7000, q: 0.7, decay: 0.22, level: 0.09 } },
    ride: { metal: { tune: 1.7, hp: 5500, decay: 0.6, level: 0.05 } },
    clap: softClap,
    shaker: softShaker,
  }),
  // A small marching band: a felt bass drum, tight high snares whose rolls buzz, a tambourine on
  // the shaker line and a triangle's ting on the ride.
  parade: kit({
    kick: {
      tone: { f0: 60, sweep: 30, sweepTime: 0.03, decay: 0.22, level: 0.4 },
      noise: { type: 'lp', fc: 1200, q: 0.7, decay: 0.012, level: 0.08 },
    },
    snare: {
      noise: { type: 'bp', fc: 5000, q: 1, decay: 0.07, level: 0.3 },
      tone: { f0: 360, sweep: 20, sweepTime: 0.01, decay: 0.04, level: 0.1 },
    },
    shaker: {
      metal: { tune: 2.4, hp: 8000, decay: 0.09, level: 0.05 },
      noise: { type: 'hp', fc: 6000, q: 0.7, decay: 0.04, level: 0.05 },
    },
    ride: { metal: { tune: 2, hp: 7000, decay: 0.35, level: 0.04 } },
    hat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.02, level: 0.09 } },
    openhat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.2, level: 0.09 } },
    clap: softClap,
  }),
  // The trail: woodblocks for the hooves on the hat ("clip") and shaker ("clop") lines, a tom on
  // the clap line for the gallop, a felt kick and a dry rim-and-wires snare. The tom is tuned up
  // and the kick kept light so the stampede's downbeats peak in the band loudness hears, not under
  // 120 Hz: lower, they held the mix at the limiter's bound.
  western: kit({
    kick: {
      tone: { f0: 55, sweep: 35, sweepTime: 0.03, decay: 0.18, level: 0.25 },
      noise: { type: 'lp', fc: 1500, q: 0.7, decay: 0.01, level: 0.06 },
    },
    snare: {
      noise: { type: 'bp', fc: 2200, q: 1, decay: 0.06, level: 0.18 },
      tone: { f0: 330, sweep: 0, sweepTime: 0.01, decay: 0.02, level: 0.12 },
    },
    hat: {
      tone: { f0: 1150, sweep: 0, sweepTime: 0.01, decay: 0.022, level: 0.22 },
      noise: { type: 'bp', fc: 2600, q: 2, decay: 0.006, level: 0.05 },
    },
    shaker: {
      tone: { f0: 780, sweep: 0, sweepTime: 0.01, decay: 0.028, level: 0.22 },
      noise: { type: 'bp', fc: 1800, q: 2, decay: 0.006, level: 0.05 },
    },
    clap: {
      tone: { f0: 130, sweep: 40, sweepTime: 0.03, decay: 0.16, level: 0.3 },
      noise: { type: 'lp', fc: 1500, q: 0.7, decay: 0.015, level: 0.05 },
    },
    ride: { metal: { tune: 1.5, hp: 6000, decay: 0.45, level: 0.05 } },
    openhat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.2, level: 0.09 } },
  }),  // A small band's kit played with sticks: the ride carries the time and rings long and low, the
  // hat is the foot's chick, and the kick is feathered, round and low in the mix.
  jazz: kit({
    kick: { tone: { f0: 52, sweep: 30, sweepTime: 0.04, decay: 0.2, level: 0.3 } },
    snare: {
      noise: { type: 'bp', fc: 2000, q: 0.8, decay: 0.1, level: 0.15 },
      tone: { f0: 210, sweep: 10, sweepTime: 0.02, decay: 0.06, level: 0.08 },
    },
    hat: { noise: { type: 'bp', fc: 3500, q: 1.2, attack: 0.003, decay: 0.03, level: 0.1 } },
    openhat: { noise: { type: 'hp', fc: 6000, q: 0.7, decay: 0.3, level: 0.07 } },
    ride: {
      metal: { tune: 1.55, hp: 4200, decay: 1.1, level: 0.09 },
      // The stick's ping.
      tone: { f0: 2600, sweep: 0, sweepTime: 0.01, decay: 0.05, level: 0.03 },
    },
    clap: softClap,
    shaker: softShaker,
  }),
  // Big-room EDM: a long, round kick that carries the low end under the ducked bass, a wide
  // clap on two and four, a snare for the builds' rolls, and hats darker than Hyperpop's.
  edm: kit({
    kick: {
      tone: { f0: 48, sweep: 140, sweepTime: 0.03, decay: 0.32, level: 0.85 },
      noise: { type: 'lp', fc: 3000, q: 0.7, decay: 0.006, level: 0.12 },
    },
    clap: { noise: { type: 'bp', fc: 1200, q: 1, decay: 0.16, level: 0.38, bursts: true } },
    snare: {
      noise: { type: 'bp', fc: 1800, q: 0.8, decay: 0.12, level: 0.22 },
      tone: { f0: 200, sweep: 60, sweepTime: 0.02, decay: 0.06, level: 0.12 },
    },
    hat: { noise: { type: 'hp', fc: 8000, q: 0.8, decay: 0.02, level: 0.1 } },
    openhat: { noise: { type: 'hp', fc: 7500, q: 0.7, decay: 0.22, level: 0.11 } },
    ride: twoStepRide,
    shaker: softShaker,
  }),
};

/** How long a voice rings, in seconds. */
function lengthOf(voice: DrumVoice): number {
  const { tone, noise, metal } = voice;
  return Math.max(
    tone ? RING * tone.decay : 0,
    noise ? (noise.attack ?? 0) + RING * noise.decay + (noise.bursts ? BURSTS[2] : 0) : 0,
    metal ? RING * metal.decay : 0,
  );
}

export function renderKit(
  hits: readonly DrumHit[],
  drums: Kit,
  duration: number,
  sampleRate: number,
  seed: number,
): Float32Array {
  const sr = sampleRate;
  const out = new Float32Array(Math.ceil(duration * sr));
  const noiseFilter = createFilter('bp', sr);
  const filters = {
    lp: createFilter('lp', sr),
    bp: noiseFilter,
    hp: createFilter('hp', sr),
  };
  hits.forEach((hit, index) => {
    const voice = drums[hit.kind];
    const first = Math.round(hit.time * sr);
    if (first < 0 || first >= out.length) return;
    const total = Math.min(out.length - first, Math.ceil(lengthOf(voice) * sr));
    const gain = hit.velocity * (voice.level ?? 1);
    const rng = createRng(seed + index);
    const { tone, noise, metal } = voice;

    if (tone) {
      const kAmp = Math.exp(-1 / (tone.decay * sr));
      const kSweep = Math.exp(-1 / (tone.sweepTime * sr));
      let amp = tone.level * gain;
      let sweep = tone.sweep;
      let phase = 0;
      for (let n = 0; n < total; n++) {
        out[first + n] = (out[first + n] ?? 0) + amp * Math.sin(TAU * phase);
        phase = (phase + (tone.f0 + sweep) / sr) % 1;
        amp *= kAmp;
        sweep *= kSweep;
      }
    }

    if (noise) {
      const filter = filters[noise.type];
      filter.reset();
      filter.set(noise.fc, noise.q);
      const attack = (noise.attack ?? 0) * sr;
      const kDecay = Math.exp(-1 / (noise.decay * sr));
      const kBurst = Math.exp(-1 / (BURST_DECAY * sr));
      const starts = noise.bursts ? BURSTS.map((s) => Math.round(s * sr)) : [0];
      const last = starts[starts.length - 1] ?? 0;
      let env = 0;
      for (let n = 0; n < total; n++) {
        if (starts.includes(n)) env = 1;
        else if (n < attack) env = n / attack;
        else env *= n < last ? kBurst : kDecay;
        const x = filter.step(rng.next() * 2 - 1);
        out[first + n] = (out[first + n] ?? 0) + noise.level * gain * env * x;
      }
    }

    if (metal) {
      const filter = filters.hp;
      filter.reset();
      filter.set(metal.hp, 0.7);
      const kAmp = Math.exp(-1 / (metal.decay * sr));
      const dts = METAL_HZ.map((hz) => (hz * metal.tune) / sr);
      const phases = dts.map(() => rng.next());
      let amp = metal.level * gain;
      for (let n = 0; n < total; n++) {
        let x = 0;
        for (let i = 0; i < dts.length; i++) {
          const dt = dts[i] ?? 0;
          const p = phases[i] ?? 0;
          x += waveAt('square', p, dt);
          phases[i] = (p + dt) % 1;
        }
        out[first + n] = (out[first + n] ?? 0) + amp * filter.step(x);
        amp *= kAmp;
      }
    }
  });
  return out;
}
