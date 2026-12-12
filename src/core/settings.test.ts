import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, lessMotion, readSettings } from './settings';

describe('settings', () => {
  it('are the defaults when nothing, or nonsense, was kept', () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(
      readSettings({
        motion: 'lots',
        leftHanded: 'yes',
        latencyMs: 'a',
        intensity: 5,
        lastSong: 3,
      }),
    ).toEqual(DEFAULT_SETTINGS);
  });

  it('keep what fits and bound the rest', () => {
    const kept = readSettings({
      motion: 'less',
      leftHanded: true,
      latencyMs: 1200.4,
      lastSong: 'synth-02-rush',
      taught: true,
      extra: 1,
    });
    expect(kept).toEqual({
      motion: 'less',
      leftHanded: true,
      latencyMs: 500,
      lastSong: 'synth-02-rush',
      taught: true,
      rotation: 'free',
      terrain: 'enhanced',
      rotationCounter: true,
      riderColour: 'paper',
      riderBoard: 'quaver',
      helmet: true,
    });
    expect(readSettings({ rotation: 'tricks' }).rotation).toBe('tricks');
    expect(readSettings({ rotation: 'spin' }).rotation).toBe('free');
    expect(readSettings({ terrain: 'calm' }).terrain).toBe('calm');
    expect(readSettings({ terrain: 'enhanced' }).terrain).toBe('enhanced');
    // The old default moves to the new one (ADR 38).
    expect(readSettings({ terrain: 'normal' }).terrain).toBe('enhanced');
    expect(readSettings({ terrain: 'steep' }).terrain).toBe('enhanced');
    expect(readSettings({ rotationCounter: false }).rotationCounter).toBe(false);
    expect(readSettings({ rotationCounter: 'no' }).rotationCounter).toBe(true);
    expect(readSettings({ riderColour: 'teal' }).riderColour).toBe('teal');
    expect(readSettings({ riderColour: 'pink' }).riderColour).toBe('paper');
    expect(readSettings({ riderBoard: 'disc' }).riderBoard).toBe('disc');
    expect(readSettings({ riderBoard: 'kite' }).riderBoard).toBe('quaver');
    expect(readSettings({ helmet: false }).helmet).toBe(false);
    expect(readSettings({ helmet: 'no' }).helmet).toBe(true);
    expect(readSettings({ taught: 'yes' }).taught).toBe(false);
    expect(readSettings({ latencyMs: -900 }).latencyMs).toBe(-300);
    expect(readSettings({ latencyMs: 41.6 }).latencyMs).toBe(42);
    expect(readSettings({ lastSong: '../x' }).lastSong).toBeNull();
    expect(readSettings({ intensity: 0 })).toEqual(DEFAULT_SETTINGS);
  });

  it('give less motion when asked for here, or by the device unless overruled', () => {
    expect(lessMotion(DEFAULT_SETTINGS, false)).toBe(false);
    expect(lessMotion(DEFAULT_SETTINGS, true)).toBe(true);
    expect(lessMotion({ ...DEFAULT_SETTINGS, motion: 'less' }, false)).toBe(true);
    expect(lessMotion({ ...DEFAULT_SETTINGS, motion: 'full' }, true)).toBe(false);
  });
});
