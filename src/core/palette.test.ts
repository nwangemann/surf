import { describe, expect, it } from 'vitest';
import { ROLES } from './layers';
import {
  colourDistance,
  hueForKey,
  inGamut,
  oklchToLinearSrgb,
  oklchToLinearSrgbInto,
  paletteProblems,
  ROLE_COLOUR,
  songPalette,
  toHex,
} from './palette';

const HUES = Array.from({ length: 12 }, (_, i) => i * 30);

describe('hueForKey', () => {
  it('puts keys a fifth apart 30 degrees apart', () => {
    const c = hueForKey({ tonic: 0, minor: false });
    const g = hueForKey({ tonic: 7, minor: false });
    expect((g - c + 360) % 360).toBe(30);
  });

  it('gives a minor key the hue of its relative major', () => {
    expect(hueForKey({ tonic: 9, minor: true })).toBe(hueForKey({ tonic: 0, minor: false }));
  });

  it('gives twelve different hues for twelve major keys', () => {
    const hues = new Set(HUES.map((_, tonic) => hueForKey({ tonic, minor: false })));
    expect(hues.size).toBe(12);
  });

  it('has a hue for a song with no key', () => {
    expect(hueForKey(null)).toBe(280);
  });
});

describe('colour conversion', () => {
  it('knows white, black and a pure red', () => {
    expect(toHex({ l: 1, c: 0, h: 0 })).toBe('#ffffff');
    expect(toHex({ l: 0, c: 0, h: 0 })).toBe('#000000');
    expect(toHex({ l: 0.62796, c: 0.25768, h: 29.234 })).toBe('#ff0000');
  });

  it('brings a colour no screen can show back into range, keeping hue and lightness', () => {
    const wild = { l: 0.7, c: 0.4, h: 150 };
    const tamed = inGamut(wild);
    expect(tamed.h).toBe(150);
    expect(tamed.l).toBe(0.7);
    expect(tamed.c).toBeLessThan(0.4);
    for (const v of oklchToLinearSrgb(tamed)) {
      expect(v).toBeGreaterThanOrEqual(-1e-4);
      expect(v).toBeLessThanOrEqual(1 + 1e-4);
    }
  });
});

// The cohesion rules of ADR 12, for every base hue a key can give.
describe('songPalette', () => {
  it('keeps every colour on screen', () => {
    for (const hue of HUES) {
      const palette = songPalette(hue);
      const all = [
        palette.paper,
        palette.ink,
        ...ROLES.flatMap((r) => Object.values(palette.roles[r])),
      ];
      for (const colour of all) {
        for (const v of oklchToLinearSrgb(colour)) {
          expect(v).toBeGreaterThanOrEqual(-1e-4);
          expect(v).toBeLessThanOrEqual(1 + 1e-4);
        }
      }
    }
  });

  it('keeps each role at its own angle from the base', () => {
    for (const hue of HUES) {
      const palette = songPalette(hue);
      for (const role of ROLES) {
        expect(palette.roles[role].body.h).toBe((hue + ROLE_COLOUR[role].offset) % 360);
      }
    }
  });

  it('keeps every pair of roles clearly apart', () => {
    for (const hue of HUES) {
      const { roles } = songPalette(hue);
      for (const a of ROLES) {
        for (const b of ROLES) {
          if (a < b) {
            expect(
              colourDistance(roles[a].body, roles[b].body),
              `${hue} ${a}/${b}`,
            ).toBeGreaterThan(0.1);
          }
        }
      }
    }
  });

  it('keeps every other role readable against the wave, which is the bass colour', () => {
    for (const hue of HUES) {
      const { roles } = songPalette(hue);
      for (const role of ROLES) {
        if (role === 'bass') continue;
        expect(roles[role].body.l - roles.bass.body.l, `${hue} ${role}`).toBeGreaterThan(0.3);
      }
    }
  });

  it('does not lose more than half of any role colour to the screen', () => {
    for (const hue of HUES) {
      const { roles } = songPalette(hue);
      for (const role of ROLES) {
        expect(roles[role].body.c, `${hue} ${role}`).toBeGreaterThan(ROLE_COLOUR[role].c * 0.5);
      }
    }
  });

  it('orders the tints from shadow to glow', () => {
    const { roles } = songPalette(200);
    for (const role of ROLES) {
      expect(roles[role].shadow.l).toBeLessThan(roles[role].body.l);
      expect(roles[role].glow.l).toBeGreaterThan(roles[role].body.l);
    }
  });
});

describe('paletteProblems', () => {
  it('finds none in any key', () => {
    for (const hue of HUES) expect(paletteProblems(songPalette(hue)), `${hue}`).toEqual([]);
  });

  it('finds two roles that sit on one colour', () => {
    const palette = songPalette(0);
    const same = { ...palette, roles: { ...palette.roles, keys: palette.roles.synth } };
    expect(paletteProblems(same)).toContain('keys and synth are too close');
  });
});

describe('oklchToLinearSrgbInto', () => {
  it('writes what oklchToLinearSrgb returns into the array it is given', () => {
    const out = [0, 0, 0];
    for (const colour of [
      { l: 0.5, c: 0.1, h: 30 },
      { l: 0.86, c: 0.12, h: 250 },
      { l: 0.2, c: 0, h: 0 },
    ]) {
      expect(oklchToLinearSrgbInto(colour, out)).toBe(out);
      expect(out).toEqual(oklchToLinearSrgb(colour));
    }
  });
});
