/** Renders one part's notes through a patch (ADR 23). Deterministic for a seed. */
import { createRng } from '../../core/rng.ts';
import { midiToFrequency } from '../../analysis/pitch.ts';
import type { Note } from '../arrange.ts';
import { createFilter } from './filter.ts';
import { oscVoice, type Voice } from './osc.ts';
import { pluckVoice } from './pluck.ts';
import type { Patch } from './types.ts';

const TAU = 2 * Math.PI;
/** Modulated filter coefficients and live pitches are updated this often, in samples. */
const BLOCK = 16;
/** How many release times a note is rendered for after it is let go. */
const RELEASE_TAIL = 2;

export function renderPart(
  notes: readonly Note[],
  patch: Patch,
  duration: number,
  sampleRate: number,
  seed: number,
): Float32Array {
  const sr = sampleRate;
  const out = new Float32Array(Math.ceil(duration * sr));
  const { amp, filter: spec, vibrato, drop } = patch;
  const formants = (patch.formants ?? []).map((formant) => {
    const bp = createFilter('bp', sr);
    return { ...formant, bp };
  });
  const longest = notes.reduce((most, note) => Math.max(most, note.duration), 0);
  // The release falls by e every r/5 s, so 2r is ten of those (−87 dB): render no further.
  const tail = amp.r * RELEASE_TAIL;
  const scratch = new Float32Array(Math.ceil((longest + tail) * sr) + 1);
  const filter = spec ? createFilter(spec.type, sr) : null;
  const drive = patch.drive ?? 0;
  const driveIn = 1 + 4 * drive;
  const driveNorm = drive > 0 ? 1 / Math.tanh(driveIn) : 1;
  const kd = Math.exp(-1 / ((amp.d * sr) / 4));
  const kr = Math.exp(-1 / ((amp.r * sr) / 5));
  const attack = Math.max(1, amp.a * sr);

  notes.forEach((note, index) => {
    const first = Math.round(note.start * sr);
    if (first >= out.length) return;
    const held = Math.round(note.duration * sr);
    const total = Math.min(out.length - first, held + Math.ceil(tail * sr), scratch.length);
    const f0 = midiToFrequency(note.midi);
    const rng = createRng(seed + index);
    const { source } = patch;
    const voice: Voice =
      source.kind === 'pluck'
        ? pluckVoice(source.brightness, source.decay, f0, sr, rng)
        : oscVoice(source, f0, sr, rng);
    const bendFrom = note.bendFrom ?? 0;
    const bendTime = note.bendTime ?? 0.12;
    const live = bendFrom !== 0 || vibrato !== undefined || drop !== undefined;
    const scale = note.velocity * patch.gain * 0.25;
    let f = f0;
    let level = 0;
    for (let n = 0; n < total; n++) {
      const t = n / sr;
      if (live && n % BLOCK === 0) {
        let bend = bendFrom * Math.max(0, 1 - t / bendTime);
        if (drop) bend += drop.semitones * Math.exp(-t / drop.time);
        let vib = 0;
        if (vibrato && t > vibrato.delay) {
          const fade = Math.min(1, (t - vibrato.delay) / 0.1);
          vib = fade * vibrato.depth * Math.sin(TAU * vibrato.rate * (t - vibrato.delay));
        }
        f = f0 * 2 ** ((bend + vib) / 12);
      }
      if (n < held) {
        if (n < attack && level < 1) level = Math.min(1, (n + 1) / attack);
        else level = amp.s + (level - amp.s) * kd;
      } else level *= kr;
      scratch[n] = voice(f) * level * scale;
    }
    if (filter && spec) {
      filter.reset();
      const keyed = (spec.keyTrack ?? 0) * Math.log2(f0 / 220);
      const envAmount = spec.envAmount ?? 0;
      const envDecay = spec.envDecay ?? 0.1;
      const lfoDepth = spec.lfoDepth ?? 0;
      const lfoRate = spec.lfoRate ?? 0;
      const moving = envAmount !== 0 || lfoDepth !== 0;
      const cutoffAt = (t: number) =>
        spec.cutoff *
        2 **
          (keyed +
            envAmount * Math.exp(-t / envDecay) +
            lfoDepth * Math.sin(TAU * lfoRate * (note.start + t)));
      filter.set(cutoffAt(0), spec.q);
      for (let n = 0; n < total; n++) {
        if (moving && n % BLOCK === 0) filter.set(cutoffAt(n / sr), spec.q);
        scratch[n] = filter.step(scratch[n] ?? 0);
      }
    }
    if (formants.length > 0) {
      for (const { bp, hz, q } of formants) {
        bp.reset();
        bp.set(hz, q);
      }
      for (let n = 0; n < total; n++) {
        const x = scratch[n] ?? 0;
        let y = 0;
        for (const formant of formants) y += formant.gain * formant.bp.step(x);
        scratch[n] = y;
      }
    }
    for (let n = 0; n < total; n++) {
      let v = scratch[n] ?? 0;
      if (drive > 0) v = Math.tanh(v * driveIn) * driveNorm;
      out[first + n] = (out[first + n] ?? 0) + v;
    }
  });
  return out;
}
