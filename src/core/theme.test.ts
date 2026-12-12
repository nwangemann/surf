import { describe, expect, it } from 'vitest';
import { ROLES } from './layers';
import { paletteProblems, songPalette, themePalette } from './palette';
import { hashString } from './rng';
import { createSkyNow, OPEN_SEA, seaColour, skyAt, sunGlowOf, themeOf, THEMES } from './theme';
import type { Theme } from './theme';

describe('the open sea', () => {
  it('is the palette the game has always had', () => {
    // Hashes of songPalette as it was before themes, at three hues.
    const recorded: Record<number, string> = { 0: 'f3a86623', 100: '3f0ddd21', 280: 'a285e1f9' };
    for (const [hue, hash] of Object.entries(recorded)) {
      expect(hashString(JSON.stringify(themePalette(OPEN_SEA, Number(hue)))).toString(16)).toBe(
        hash,
      );
      expect(songPalette(Number(hue))).toEqual(themePalette(OPEN_SEA, Number(hue)));
    }
  });

  it('is what a ride with no theme, or an unknown one, gets', () => {
    expect(themeOf(undefined)).toBe(OPEN_SEA);
    expect(themeOf('no-such-theme')).toBe(OPEN_SEA);
    expect(themeOf('toString')).toBe(OPEN_SEA);
    expect(themeOf('sunset').id).toBe('sunset');
  });
});

describe.each(Object.values(THEMES))('the $id theme', (theme) => {
  const hues = theme.hue === null ? [0, 90, 180, 270] : [theme.hue];

  it("keeps the palette's rules at its hues", () => {
    for (const hue of hues) {
      expect(paletteProblems(themePalette(theme, hue), theme.chroma), `${hue}`).toEqual([]);
    }
  });

  // The open sea's palette (ADR 12) loses some of the drums' chroma to the screen in a few keys,
  // as it always has; the themes that set their own hues are held to it.
  it.skipIf(theme.hue === null)('keeps the drums the strongest colour', () => {
    for (const hue of hues) {
      const { roles } = themePalette(theme, hue);
      for (const role of ROLES) {
        if (role !== 'drums') expect(roles.drums.body.c, role).toBeGreaterThan(roles[role].body.c);
      }
    }
  });

  it('has a tone scale and sky keys in order', () => {
    expect(theme.tone.scale.length).toBeGreaterThan(0);
    const ats = (theme.sky ?? []).map((key) => key.at);
    expect(ats).toEqual(ats.toSorted((a, b) => a - b));
  });
});

describe('skyAt', () => {
  const sunset = themeOf('sunset');

  it('is the first key at the start and the last at the end', () => {
    const now = createSkyNow();
    skyAt(sunset, 0, now);
    expect(now.zenith).toEqual(sunset.sky![0]!.zenith);
    expect(now.sunHeight).toBe(0.34);
    skyAt(sunset, 1, now);
    expect(now.horizon).toEqual(sunset.sky![3]!.horizon);
    expect(now.sunHeight).toBe(sunset.sky![3]!.sunHeight);
    skyAt(sunset, 1.5, now);
    expect(now.sunHeight).toBe(sunset.sky![3]!.sunHeight);
  });

  it('goes straight between two keys, and its hue the short way round', () => {
    const now = skyAt(sunset, 0.25, createSkyNow());
    expect(now.zenith.l).toBeCloseTo((0.45 + 0.38) / 2, 9);
    expect(now.zenith.h).toBeCloseTo((265 + 290) / 2, 9);
    expect(now.sunHeight).toBeCloseTo(0.27, 9);
    // Horizon 30° to 10° at the end: halfway is 20°.
    skyAt(sunset, 0.925, now);
    expect(now.horizon.h).toBeCloseTo(20, 9);
    // A horizon from 320° to 200° goes the short way, past 260°, not round through 80°.
    const wide = {
      ...OPEN_SEA,
      sky: [
        {
          at: 0,
          zenith: { l: 0.1, c: 0.05, h: 270 },
          horizon: { l: 0.4, c: 0.1, h: 320 },
          sunHeight: 0.1,
        },
        {
          at: 1,
          zenith: { l: 0.1, c: 0.05, h: 270 },
          horizon: { l: 0.4, c: 0.1, h: 200 },
          sunHeight: 0.1,
        },
      ],
    };
    expect(skyAt(wide, 0.5, now).horizon.h).toBeCloseTo(260, 9);
  });

  it('leaves the sky alone for a theme without one', () => {
    const now = createSkyNow();
    now.sunHeight = 0.5;
    skyAt(OPEN_SEA, 0.5, now);
    expect(now.sunHeight).toBe(0.5);
  });
});

describe('sunGlowOf', () => {
  it('gives all of the sun at or above the horizon, and less of it the deeper it sinks', () => {
    expect(sunGlowOf(0.2)).toBe(1);
    expect(sunGlowOf(0)).toBe(1);
    expect(sunGlowOf(-0.15)).toBeCloseTo(0.5, 9);
    expect(sunGlowOf(-0.3)).toBe(0);
    expect(sunGlowOf(-1)).toBe(0);
  });
});

describe('seaColour', () => {
  it("is the renderer's fixed colour for a theme without a sea", () => {
    expect(seaColour(OPEN_SEA, 0.33, 0.045, 200)).toEqual({ l: 0.33, c: 0.045, h: 200 });
  });

  it("scales the lightness and chroma by the theme's sea, and keeps the hue", () => {
    const dark: Theme = { ...OPEN_SEA, id: 'dark', sea: { light: 0.5, chroma: 2 } };
    const out = seaColour(dark, 0.4, 0.05, 120);
    expect(out.l).toBeCloseTo(0.2);
    expect(out.c).toBeCloseTo(0.1);
    expect(out.h).toBe(120);
  });

  it("takes the sea's own hue when the theme gives one", () => {
    const pond: Theme = { ...OPEN_SEA, id: 'pond', sea: { light: 1, chroma: 1, hue: 200 } };
    expect(seaColour(pond, 0.4, 0.05, 300).h).toBe(200);
    expect(seaColour(OPEN_SEA, 0.4, 0.05, 300).h).toBe(300);
  });

  it('never goes lighter than 0.97', () => {
    const pale: Theme = { ...OPEN_SEA, id: 'pale', sea: { light: 3, chroma: 1 } };
    expect(seaColour(pale, 0.7, 0.05, 60).l).toBe(0.97);
  });
});
