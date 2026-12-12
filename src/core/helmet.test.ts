import { describe, expect, it } from 'vitest';
import { HELMETS, THEME_HELMETS, helmetFor } from './helmet.ts';
import { THEMES } from './theme.ts';

describe('helmetFor', () => {
  it('gives Western Waltz a cowboy hat and Hyperpop cat ears', () => {
    expect(helmetFor('high-noon')).toBe('cowboy');
    expect(helmetFor('candy')).toBe('cat-ears');
  });

  it('gives the default helmet to a theme with none of its own', () => {
    expect(helmetFor('open-sea')).toBe('default');
    expect(helmetFor('no-such-theme')).toBe('default');
    expect(helmetFor('toString')).toBe('default');
  });

  it('gives no helmet when helmets are off', () => {
    expect(helmetFor('high-noon', false)).toBeNull();
    expect(helmetFor('open-sea', false)).toBeNull();
  });

  it('names only real themes and real helmets', () => {
    for (const [theme, helmet] of Object.entries(THEME_HELMETS)) {
      expect(THEMES[theme]).toBeDefined();
      expect(HELMETS).toContain(helmet);
    }
  });
});
