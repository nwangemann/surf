import { describe, expect, it } from 'vitest';
import type { DrumKind } from '../arrange';
import { KITS, renderKit } from './kit';

const SR = 32000;
const KINDS: readonly DrumKind[] = [
  'kick',
  'snare',
  'hat',
  'clap',
  'shaker',
  'ride',
  'ghost',
  'openhat',
];

describe('the drum kits', () => {
  for (const [name, kit] of Object.entries(KITS)) {
    it(`every drum of the ${name} kit sounds, cleanly and the same each time`, () => {
      for (const kind of KINDS) {
        const hits = [{ time: 0.1, kind, velocity: 1 }];
        const x = renderKit(hits, kit, 1.5, SR, 3);
        expect(x.some((v) => Number.isNaN(v))).toBe(false);
        const peak = x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
        expect(peak, `${name} ${kind}`).toBeGreaterThan(0.005);
        expect(peak, `${name} ${kind}`).toBeLessThan(1);
        expect(x.slice(0, 0.1 * SR).every((v) => v === 0)).toBe(true);
        expect(renderKit(hits, kit, 1.5, SR, 3)).toEqual(x);
      }
    });
  }

  it('a ghost note is quieter than the snare', () => {
    const peak = (kind: DrumKind) =>
      renderKit([{ time: 0, kind, velocity: 1 }], KITS.soft, 0.5, SR, 1).reduce(
        (most, v) => Math.max(most, Math.abs(v)),
        0,
      );
    expect(peak('ghost')).toBeLessThan(peak('snare') * 0.5);
  });
});
