import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadShare } from '../src/core/loading.ts';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const component = readFileSync(new URL('../src/ui/LoadingScreen.tsx', import.meta.url), 'utf8');

/** The tags and classes of a piece of markup, in order: what must match for no change to show. */
function shape(markup: string): string[] {
  return [...markup.matchAll(/<([a-z]+)\b([^>]*)>/g)].map(
    ([, tag, attributes]) =>
      `${tag}.${/\bclass(?:Name)?="([^"]*)"/.exec(attributes ?? '')?.[1] ?? ''}`,
  );
}

/** The ribbons' paths. */
function paths(markup: string): string[] {
  return [...markup.matchAll(/\sd="([^"]+)"/g)].map(([, d]) => d ?? '');
}

describe('the boot screen in index.html', () => {
  const boot = page.slice(page.indexOf('<div id="root">') + '<div id="root">'.length);
  const block = boot.slice(0, boot.indexOf('<script'));
  const drawn = component.slice(component.indexOf('return ('));

  it('has the shape LoadingScreen draws', () => {
    expect(shape(drawn)).toContain('div.loading-fill');
    expect(shape(block).slice(0, shape(drawn).length)).toEqual(shape(drawn));
  });

  it('draws the same ribbons', () => {
    expect(paths(drawn)).toHaveLength(3);
    expect(paths(block)).toEqual(paths(drawn));
  });

  it('fills the first half of the code stage, as the loading model says', () => {
    const half = /const CODE_HALF = ([\d.]+);/.exec(page)?.[1];
    expect(Number(half)).toBeCloseTo(loadShare('code', 0.5), 10);
  });
});
