import { describe, expect, it } from 'vitest';
import { analyze } from '../analysis/analysis';
import { arrangeSong, renderSong, rolesOf, STEM_ROLES } from './song';
import { SYNTH_SONGS } from './songs';

const rendered = SYNTH_SONGS.map((song) => renderSong(song));

describe('arrangeSong', () => {
  it('gives every part at least one span where it is silent', () => {
    for (const song of SYNTH_SONGS) {
      const { truth } = arrangeSong(song);
      for (const role of truth.roles) {
        const covered = truth.stems[role].active.reduce((sum, [a, b]) => sum + (b - a), 0);
        expect(covered, `${song.id} ${role}`).toBeGreaterThan(8);
        expect(covered, `${song.id} ${role}`).toBeLessThan(truth.duration - 8);
      }
    }
  });

  it('keeps each part inside its spans', () => {
    for (const song of SYNTH_SONGS) {
      const { truth } = arrangeSong(song);
      for (const role of truth.roles) {
        const { onsets, active } = truth.stems[role];
        expect(onsets.length).toBeGreaterThan(10);
        for (const t of onsets) {
          expect(active.some(([a, b]) => t >= a - 1e-9 && t < b)).toBe(true);
        }
      }
    }
  });

  it('plays a repeated section the same way', () => {
    const { truth, parts } = arrangeSong(SYNTH_SONGS[0]!);
    const choruses = (truth.sections ?? []).filter((s) => s.label === 'chorus');
    const line = (start: number, end: number) =>
      parts.vocals.notes
        .filter((n) => n.start >= start - 1e-9 && n.start < end - 1e-9)
        .map((n) => [Math.round((n.start - start) * 1000), n.midi]);
    expect(choruses).toHaveLength(2);
    expect(line(choruses[0]!.start, choruses[0]!.end)).toEqual(
      line(choruses[1]!.start, choruses[1]!.end),
    );
  });
});

describe('renderSong', () => {
  it('is deterministic', () => {
    const again = renderSong(SYNTH_SONGS[1]!);
    expect(again.mix).toEqual(rendered[1]!.mix);
  });

  it('mixes to the sum of its stems, peaking at 0.9', () => {
    for (const { mix, stems, roles } of rendered) {
      let peak = 0;
      let worst = 0;
      for (let i = 0; i < mix.length; i++) {
        let sum = 0;
        for (const role of roles) sum += stems[role][i] ?? 0;
        worst = Math.max(worst, Math.abs(sum - (mix[i] ?? 0)));
        peak = Math.max(peak, Math.abs(mix[i] ?? 0));
      }
      expect(worst).toBeLessThan(1e-5);
      expect(peak).toBeCloseTo(0.9, 4);
    }
  });

  it('leaves a stem silent where its part does not play', () => {
    for (const { truth, stems, sampleRate } of rendered) {
      for (const role of truth.roles) {
        const { active } = truth.stems[role];
        // Half a second of grace after a span for the last note's release.
        const playing = (t: number) => active.some(([a, b]) => t >= a && t < b + 0.5);
        let loud = 0;
        const stem = stems[role];
        for (let i = 0; i < stem.length; i += 7) {
          if (!playing(i / sampleRate) && Math.abs(stem[i] ?? 0) > 1e-4) loud++;
        }
        expect(loud, `${truth.id} ${role}`).toBe(0);
      }
    }
  });
});

describe('the analyser on the synthetic songs', () => {
  it('finds the tempo and puts its beats on the true ones', () => {
    for (const { truth, mix, sampleRate } of rendered) {
      const analysis = analyze({ samples: mix, sampleRate });
      expect(analysis.tempo, truth.id).toBeGreaterThan(truth.bpm * 0.97);
      expect(analysis.tempo, truth.id).toBeLessThan(truth.bpm * 1.03);
      const beats = analysis.beats ?? [];
      const near = beats.filter((b) => truth.beats.some((t) => Math.abs(t - b) < 0.07)).length;
      expect(near / beats.length, truth.id).toBeGreaterThan(0.9);
      expect(analysis.beatsPerBar, truth.id).toBe(4);
    }
  });
});

describe('rolesOf', () => {
  it('gives the old songs their old four parts, in their old order', () => {
    for (const song of SYNTH_SONGS) expect(rolesOf(song)).toEqual(['drums', 'bass', 'keys', 'vocals']);
  });

  it('leaves a part the song does not use as an empty stem with no truth', () => {
    for (const { roles, stems, truth } of rendered) {
      for (const role of STEM_ROLES.filter((r) => !roles.includes(r))) {
        expect(stems[role].length).toBe(0);
        expect(truth.stems[role]).toEqual({ onsets: [], active: [] });
      }
    }
  });
});
