/**
 * The rider's helmet (ADR 35): chosen by the theme the ride is drawn in, with a default for every
 * theme that has none of its own. The player can turn helmets off in the settings.
 */

/**
 * `default`, a rounded skate helmet; `cowboy`, a hat with a wide, upturned brim; `cat-ears`, the
 * default helmet with two tall cartoon ears; `visor`, the default helmet with a visor across the
 * face.
 */
export type Helmet = 'default' | 'cowboy' | 'cat-ears' | 'visor';

export const HELMETS: readonly Helmet[] = ['default', 'cowboy', 'cat-ears', 'visor'];

/** The themes (`src/core/theme.ts`) with a helmet of their own. */
export const THEME_HELMETS: Readonly<Record<string, Helmet>> = {
  'high-noon': 'cowboy',
  candy: 'cat-ears',
  'night-drive': 'visor',
};

/** The helmet for the theme `themeId`, or `null` when helmets are off. */
export function helmetFor(themeId: string, on = true): Helmet | null {
  if (!on) return null;
  return Object.hasOwn(THEME_HELMETS, themeId) ? (THEME_HELMETS[themeId] ?? 'default') : 'default';
}
