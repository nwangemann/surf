import { describe, expect, it } from 'vitest';
import { LOAD_SHARE, LOAD_STAGES, loadShare } from './loading';

describe('loadShare', () => {
  it('runs from nothing to the whole through the stages in order', () => {
    expect(loadShare('code', 0)).toBe(0);
    expect(loadShare('sound', 1)).toBeCloseTo(1, 10);
    const total = LOAD_STAGES.reduce((sum, stage) => sum + LOAD_SHARE[stage], 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it('never goes back as the stages go by', () => {
    let last = -1;
    for (const stage of LOAD_STAGES) {
      for (let i = 0; i <= 10; i++) {
        const share = loadShare(stage, i / 10);
        expect(share).toBeGreaterThanOrEqual(last);
        last = share;
      }
    }
  });

  it('gives the song most of the line', () => {
    expect(loadShare('song', 1) - loadShare('song', 0)).toBeGreaterThan(0.5);
  });

  it('takes an unknown or wild fraction as none or all of its stage', () => {
    expect(loadShare('song', Number.NaN)).toBe(loadShare('song', 0));
    expect(loadShare('song', 3)).toBe(loadShare('song', 1));
    expect(loadShare('world', -1)).toBe(loadShare('world', 0));
  });
});
