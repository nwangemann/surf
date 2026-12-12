import { describe, expect, it } from 'vitest';
import { songPalette, themePalette } from './palette';
import {
  clearOfDrums,
  DRIFT,
  driftAt,
  driftColourInto,
  DRUM_CLEAR,
  isRiderBoard,
  isRiderColour,
  RIDER_COLOURS,
  RIDER_SOLIDS,
  riderDrift,
  riderLook,
} from './riderLook';
import { THEMES } from './theme';

const apart = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

describe('clearOfDrums', () => {
  it('leaves a hue far from the drums alone', () => {
    expect(clearOfDrums(100, 300)).toBe(100);
  });

  it('moves a hue near the drums out the shorter way', () => {
    expect(clearOfDrums(290, 300)).toBe(300 - DRUM_CLEAR);
    expect(clearOfDrums(310, 300)).toBe(300 + DRUM_CLEAR);
    expect(clearOfDrums(5, 350)).toBe(30);
  });
});

describe('riderLook', () => {
  it('keeps the paper and ink, without an outline, by default', () => {
    const palette = songPalette(40);
    const look = riderLook('paper', palette);
    expect(look.shirt).toBe(palette.paper);
    expect(look.deck).toBe(palette.ink);
    expect(look.outline).toBe(false);
    expect(look.dye).toHaveLength(0);
  });

  it('never takes the drums’ hue nor outshines them, in any world', () => {
    const palettes = [
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((hue) => songPalette(hue)),
      ...Object.values(THEMES).map((theme) => themePalette(theme, 280)),
    ];
    for (const palette of palettes) {
      const drums = palette.roles.drums.body;
      for (const colour of RIDER_COLOURS) {
        if (colour === 'paper') continue;
        const look = riderLook(colour, palette);
        expect(look.outline).toBe(true);
        for (const shade of [look.shirt, look.deck, ...look.dye]) {
          if (shade === palette.paper || shade === palette.ink) continue;
          expect(apart(shade.h, drums.h)).toBeGreaterThanOrEqual(DRUM_CLEAR - 1e-9);
          expect(shade.c).toBeLessThan(drums.c);
        }
      }
    }
  });

  it('gives each solid its own hue where the drums are far from it', () => {
    // A base hue of 0 puts the drums at 180: teal (190) moves, the rest keep their hues.
    const palette = songPalette(0);
    expect(riderLook('coral', palette).shirt.h).toBeCloseTo(RIDER_SOLIDS.coral);
    expect(riderLook('violet', palette).shirt.h).toBeCloseTo(RIDER_SOLIDS.violet);
    expect(apart(riderLook('teal', palette).shirt.h, 180)).toBeCloseTo(DRUM_CLEAR);
  });

  it('dyes in four colours', () => {
    expect(riderLook('tie-dye', songPalette(120)).dye).toHaveLength(4);
  });
});

describe('isRiderColour', () => {
  it('knows the choices and nothing else', () => {
    expect(isRiderColour('teal')).toBe(true);
    expect(isRiderColour('tie-dye')).toBe(true);
    expect(isRiderColour('pink')).toBe(false);
    expect(isRiderColour(3)).toBe(false);
  });
});

describe('isRiderBoard', () => {
  it('knows the three boards and nothing else', () => {
    expect(isRiderBoard('quaver')).toBe(true);
    expect(isRiderBoard('disc')).toBe(true);
    expect(isRiderBoard('waveform')).toBe(true);
    expect(isRiderBoard('kite')).toBe(false);
    expect(isRiderBoard(null)).toBe(false);
  });
});

/** Linear sRGB back to OKLCH, for checking the drift's table. */
function oklchOf(r: number, g: number, b: number) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

describe('the psychedelic drift', () => {
  it('goes out and back once a period, never leaving 0 to 1 and never jumping', () => {
    expect(driftAt(0)).toBeCloseTo(0);
    expect(driftAt(DRIFT.period / 2)).toBeCloseTo(1);
    expect(driftAt(DRIFT.period)).toBeCloseTo(0);
    // At most π / period of the way a second, so a quarter of a second moves it under 3 %.
    const most = Math.PI / DRIFT.period;
    for (let t = 0; t < 2 * DRIFT.period; t += 0.05) {
      const now = driftAt(t);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
      expect(Math.abs(driftAt(t + 0.05) - now) / 0.05).toBeLessThanOrEqual(most + 1e-9);
    }
  });

  it('lags the deck behind the shirt', () => {
    expect(driftAt(DRIFT.period * DRIFT.deckLag, DRIFT.deckLag)).toBeCloseTo(driftAt(0));
  });

  it('sweeps the hues but never the drums’, nor outshines them, in any world', () => {
    const palettes = [
      ...[0, 90, 180, 270].map((hue) => songPalette(hue)),
      ...Object.values(THEMES).map((theme) => themePalette(theme, 280)),
    ];
    for (const palette of palettes) {
      const drums = palette.roles.drums.body;
      const drift = riderDrift(palette, 32);
      const hues: number[] = [];
      for (const table of [drift.shirt, drift.deck]) {
        for (let i = 0; i < drift.steps; i++) {
          const colour = oklchOf(table[i * 3] ?? 0, table[i * 3 + 1] ?? 0, table[i * 3 + 2] ?? 0);
          expect(apart(colour.h, drums.h)).toBeGreaterThanOrEqual(DRUM_CLEAR - 0.5);
          expect(colour.c).toBeLessThan(drums.c);
          if (table === drift.shirt) hues.push(colour.h);
        }
      }
      // From one side of the drums round to the other.
      expect(apart(hues[0] ?? 0, hues.at(-1) ?? 0)).toBeCloseTo(2 * DRUM_CLEAR, 0);
    }
  });

  it('eases between the table’s steps', () => {
    const table = new Float32Array([0, 0, 0, 1, 0.5, 0.25]);
    const out = [0, 0, 0];
    driftColourInto(table, 2, 0.5, out);
    expect(out).toEqual([0.5, 0.25, 0.125]);
    driftColourInto(table, 2, 2, out);
    expect(out).toEqual([1, 0.5, 0.25]);
  });

  it('rests opposite the drums, outlined, and says it drifts', () => {
    const palette = songPalette(0);
    const look = riderLook('psychedelic', palette);
    expect(look.drifts).toBe(true);
    expect(look.outline).toBe(true);
    expect(apart(look.shirt.h, palette.roles.drums.body.h)).toBeCloseTo(180);
    expect(riderLook('teal', palette).drifts).toBe(false);
  });
});
