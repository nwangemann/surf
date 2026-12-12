import { describe, expect, it } from 'vitest';
import { arrangeSong, renderSong, type Song } from './song';
import { shellOf, STYLED_SAMPLE_RATE } from './styled';
import { createFilter } from './voices/filter';

/** A small made-up styled song: swung, four bars a section, every part kind. */
const TOY: Song = {
  id: 'toy-styled',
  title: 'Toy',
  bpm: 120,
  seed: 9,
  sections: [
    { label: 'a', key: 'E major', chords: 'I7 IV7', repeat: 2, roles: ['drums', 'bass', 'keys'], level: 1 },
    { label: 'b', key: 'E major', chords: 'IV7 V7:2 I7:2', repeat: 2, roles: ['drums', 'bass', 'vocals', 'synth'], level: 2 },
    { label: 'c', key: 'E major', chords: 'I7 I7', roles: ['keys', 'guitar'], level: 0 },
  ],
  style: {
    theme: 'test',
    order: 99,
    artist: 'Test',
    swing: 0.15,
    kit: 'shuffle',
    patches: { bass: 'upright', keys: 'organ', vocals: 'reed', synth: 'warm-pad', guitar: 'steel-pluck' },
    gains: { keys: 0.5 },
    effects: {
      keys: [{ kind: 'reverb', size: 1, decay: 1.2, mix: 0.2 }],
      synth: [{ kind: 'duck', depth: 0.5, release: 0.2 }],
      vocals: [{ kind: 'delay', beats: 0.75, feedback: 0.3, mix: 0.2 }],
    },
    parts: {
      a: {
        drums: { kick: 'X-------x-------', snare: '----x-------x---', hat: 'x-o-x-o-x-o-x-o-', fill: { snare: '----x-----x-x-x-' } },
        bass: { kind: 'figure', grid: '1-3-5-6-7-6-5-3-' },
        keys: { kind: 'comp', grid: 'x-----x-x-----x-', gate: 0.8 },
      },
      b: {
        drums: { kick: 'X---x---X---x---', ride: 'x-o-x-o-x-o-x-o-' },
        bass: { kind: 'figure', grid: '1-------5-----a-' },
        vocals: { kind: 'line', motif: "5:2 b7:2 1':4 3^:4 1:4 | r:16" },
        synth: { kind: 'pad' },
      },
      c: {
        keys: { kind: 'pad' },
        guitar: { kind: 'line', motif: '1:16' },
      },
    },
    brief: { launches: [0, 2], ribbons: [1, 4], loneSeconds: 0 },
  },
};

const rendered = renderSong(TOY);

describe('a styled song', () => {
  it('renders at the styled rate, the same every time', () => {
    expect(rendered.sampleRate).toBe(STYLED_SAMPLE_RATE);
    expect(rendered.roles).toEqual(['drums', 'bass', 'keys', 'vocals', 'guitar', 'synth']);
    const again = renderSong(TOY);
    expect(again.mix).toEqual(rendered.mix);
    expect(rendered.mix.some((v) => Number.isNaN(v))).toBe(false);
  });

  it('mixes to the sum of its stems, under the peak ceiling', () => {
    let worst = 0;
    let peak = 0;
    for (let i = 0; i < rendered.mix.length; i++) {
      const sum = rendered.roles.reduce((s, role) => s + (rendered.stems[role][i] ?? 0), 0);
      worst = Math.max(worst, Math.abs(sum - (rendered.mix[i] ?? 0)));
      peak = Math.max(peak, Math.abs(rendered.mix[i] ?? 0));
    }
    expect(worst).toBeLessThan(1e-5);
    expect(peak).toBeLessThanOrEqual(0.97 + 1e-6);
    expect(peak).toBeGreaterThan(0.1);
  });

  it('keeps each part inside its spans', () => {
    const { truth } = rendered;
    for (const role of truth.roles) {
      const { onsets, active } = truth.stems[role];
      expect(onsets.length, role).toBeGreaterThan(0);
      for (const t of onsets) expect(active.some(([a, b]) => t >= a - 1e-9 && t < b), role).toBe(true);
    }
  });

  it('swings the off-beat eighths, and the sound follows', () => {
    const { truth, stems, sampleRate } = rendered;
    const beat = 60 / TOY.bpm;
    const offbeat = truth.stems.drums.onsets.find((t) => {
      const p = ((t - truth.beats[0]!) / beat) % 1;
      return p > 0.1 && p < 0.9;
    });
    expect(offbeat).toBeDefined();
    const p = ((offbeat! - truth.beats[0]!) / beat) % 1;
    expect(p).toBeCloseTo(0.65, 6);

    for (const role of ['drums', 'bass', 'keys'] as const) {
      const stem = stems[role];
      const top = stem.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      for (const t of truth.stems[role].onsets) {
        let i = Math.max(0, Math.round((t - 0.01) * sampleRate));
        while (i < stem.length && Math.abs(stem[i] ?? 0) <= 0.05 * top) i++;
        expect(Math.abs(i / sampleRate - t), `${role} at ${t.toFixed(3)}`).toBeLessThan(0.025);
      }
    }
  });

  it('plays the fill in the last bar of a section, and a bend where marked', () => {
    const { parts, truth } = arrangeSong(TOY);
    const a = truth.sections!.find((s) => s.label === 'a')!;
    const lastBar = a.end - 4 * (60 / TOY.bpm);
    const snares = parts.drums.drums.filter((h) => h.kind === 'snare' && h.time >= lastBar - 1e-9 && h.time < a.end);
    expect(snares).toHaveLength(4);
    expect(parts.vocals.notes.some((n) => n.bendFrom === -1)).toBe(true);
  });

  it('glides a ~ note in from the note before it, across a bar line', () => {
    const style = TOY.style!;
    const glided: Song = {
      ...TOY,
      style: {
        ...style,
        parts: {
          ...style.parts,
          b: { ...style.parts.b, vocals: { kind: 'line', motif: '1:8 5~:8 | 3~:16', glide: 0.05 } },
        },
      },
    };
    const notes = arrangeSong(glided).parts.vocals.notes.slice(0, 3);
    expect(notes.map((n) => [n.bendFrom, n.bendTime])).toEqual([
      [undefined, undefined],
      [-7, 0.05],
      [3, 0.05],
    ]);
  });

  it('a ~ after a rest, or at the start of a part, does not glide', () => {
    const style = TOY.style!;
    const rested: Song = {
      ...TOY,
      style: {
        ...style,
        parts: { ...style.parts, b: { ...style.parts.b, vocals: { kind: 'line', motif: '1~:8 r:4 5~:4' } } },
      },
    };
    const notes = arrangeSong(rested).parts.vocals.notes.slice(0, 2);
    expect(notes.every((n) => n.bendFrom === undefined)).toBe(true);
  });

  it('a roll puts two hits half a (swung) step apart', () => {
    const style = TOY.style!;
    const rolled: Song = {
      ...TOY,
      style: {
        ...style,
        parts: { ...style.parts, a: { ...style.parts.a, drums: { hat: '-r--------------' } } },
      },
    };
    const { parts, truth } = arrangeSong(rolled);
    const hats = parts.drums.drums.filter((h) => h.kind === 'hat');
    const start = truth.sections![0]!.start;
    const beat = 60 / TOY.bpm;
    // Step 1 falls at 0.325 of a beat with swing 0.15 and step 2 at 0.65: the roll splits that.
    expect(hats[0]!.time - start).toBeCloseTo(0.325 * beat, 9);
    expect(hats[1]!.time - start).toBeCloseTo(0.4875 * beat, 9);
    expect(hats[0]!.velocity).toBe(0.7);
  });

  it("a shell keeps a seventh chord's root, third and seventh, and leaves a triad whole", () => {
    // C minor seventh: C, E flat, G, B flat.
    expect(shellOf([0, 3, 7, 10])).toEqual([0, 3, 10]);
    // C major: C, E, G.
    expect(shellOf([0, 4, 7])).toEqual([0, 4, 7]);
  });

  it('strikes a shell comp without the fifth, and a plain comp with it', () => {
    const style = TOY.style!;
    const a = style.parts.a!;
    const shelled: Song = {
      ...TOY,
      style: {
        ...style,
        parts: { ...style.parts, a: { ...a, keys: { kind: 'comp', grid: 'x-----x-x-----x-', gate: 0.8, voicing: 'shell' } } },
      },
    };
    // Section a opens on E7 (E, G sharp, B, D): its fifth, B, is pitch class 11.
    const firstStrike = (song: Song) => {
      const notes = arrangeSong(song).parts.keys.notes;
      return notes.filter((n) => n.start === notes[0]!.start).map((n) => n.midi % 12);
    };
    expect(firstStrike(shelled).sort((x, y) => x - y)).toEqual([2, 4, 8]);
    expect(firstStrike(TOY).sort((x, y) => x - y)).toEqual([2, 4, 8, 11]);
  });

  it('throws when a section lists a part it does not write', () => {
    const broken: Song = { ...TOY, sections: [{ ...TOY.sections[2]!, roles: ['keys', 'bass'] }] };
    expect(() => arrangeSong(broken)).toThrow(/lists bass but has no part/);
  });
});

/** One section of drums only, no hits, with a riser stopping a beat before the end. */
const RISER_SONG: Song = {
  id: 'toy-riser',
  title: 'Riser',
  bpm: 120,
  seed: 3,
  sections: [{ label: 'a', key: 'A minor', chords: 'i i i i', roles: ['drums'], level: 2 }],
  style: {
    theme: 'test',
    order: 99,
    artist: 'Test',
    kit: 'hyper',
    patches: {},
    gains: {},
    parts: {
      a: { drums: { kick: '----------------' }, riser: { from: 400, to: 7000, level: 0.2, stopBeats: 1 } },
    },
    brief: { launches: [0, 0], ribbons: [0, 1], loneSeconds: 0 },
  },
};

function energy(x: Float32Array, from: number, to: number): number {
  let e = 0;
  for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) e += (x[i] ?? 0) ** 2;
  return e;
}

function crossings(x: Float32Array, from: number, to: number): number {
  let n = 0;
  for (let i = from + 1; i < to; i++) if ((x[i - 1] ?? 0) < 0 !== (x[i] ?? 0) < 0) n++;
  return n;
}

describe('a riser', () => {
  const { stems, sampleRate, truth } = renderSong(RISER_SONG);
  const drums = stems.drums;
  const start = Math.round(truth.levels[0]!.start * sampleRate);
  const stop = Math.round((truth.levels[0]!.end - 60 / RISER_SONG.bpm) * sampleRate);
  const quarter = Math.floor((stop - start) / 4);

  it('swells: its first quarter has under a quarter of its last quarter\'s energy', () => {
    const firstQ = energy(drums, start, start + quarter);
    const lastQ = energy(drums, stop - quarter, stop);
    expect(lastQ).toBeGreaterThan(0);
    expect(firstQ).toBeLessThan(lastQ / 4);
  });

  it('rises in pitch: more zero crossings in its last quarter than its first', () => {
    // The first quarter's noise is faint but not silent.
    expect(crossings(drums, stop - quarter, stop)).toBeGreaterThan(crossings(drums, start, start + quarter));
  });

  it('is silent after it stops, and adds no onsets', () => {
    expect(energy(drums, stop, drums.length)).toBe(0);
    expect(truth.stems.drums.onsets).toEqual([]);
  });

  it('throws in a section without drums', () => {
    const broken: Song = {
      ...RISER_SONG,
      sections: [{ ...RISER_SONG.sections[0]!, roles: ['synth'] }],
      style: {
        ...RISER_SONG.style!,
        patches: { synth: 'supersaw' },
        parts: { a: { ...RISER_SONG.style!.parts.a, synth: { kind: 'pad' } } },
      },
    };
    expect(() => renderSong(broken)).toThrow(/riser but no drums/);
  });
});

/** A pad that opens over its first section and plays plain in its second. */
function padSong(open: boolean): Song {
  return {
    id: 'toy-open',
    title: 'Open',
    bpm: 120,
    seed: 4,
    sections: [
      { label: 'a', key: 'A minor', chords: 'i VI III VII', roles: ['synth'], level: 1 },
      { label: 'b', key: 'A minor', chords: 'i VI III VII', roles: ['synth'], level: 1 },
    ],
    style: {
      theme: 'test',
      order: 99,
      artist: 'Test',
      kit: 'hyper',
      patches: { synth: 'supersaw' },
      gains: { synth: 0.3 },
      parts: {
        a: { synth: open ? { kind: 'pad', open: { from: 200, to: 8000 } } : { kind: 'pad' } },
        b: { synth: { kind: 'pad' } },
      },
      brief: { launches: [0, 0], ribbons: [0, 1], loneSeconds: 0 },
    },
  };
}

describe('a filter opening', () => {
  const opened = renderSong(padSong(true));
  const plain = renderSong(padSong(false));
  const sr = opened.sampleRate;
  const span = opened.truth.levels[0]!;
  const bar = Math.round(4 * (60 / 120) * sr);
  const first = Math.round(span.start * sr);
  const end = Math.round(span.end * sr);

  it('lets little through above 2 kHz at first, and all of it by the end', () => {
    const high = (x: Float32Array) => {
      const hp = createFilter('hp', sr);
      hp.set(2000, 0.7);
      return Float32Array.from(x, (v) => hp.step(v));
    };
    const h = high(opened.stems.synth);
    expect(energy(h, first, first + bar)).toBeLessThan(energy(h, end - bar, end) / 10);
  });

  it('leaves the samples outside its span as they were', () => {
    // The two mixes differ in loudness by one scalar, so compare the ratio.
    const a = opened.stems.synth;
    const b = plain.stems.synth;
    let ratio = 0;
    for (let i = end; i < a.length; i++) {
      if (Math.abs(b[i] ?? 0) < 1e-3) continue;
      const r = (a[i] ?? 0) / (b[i] ?? 1);
      if (ratio === 0) ratio = r;
      expect(r).toBeCloseTo(ratio, 4);
    }
    expect(ratio).toBeGreaterThan(0);
  });
});

