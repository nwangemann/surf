import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { distanceAt } from './clock';
import { base64ToBytes } from './course';
import { CALM_SECONDS, createSignal, signalAt, trackOf } from './layerSignal';
import { createMood, moodAt } from './mood';
import { createRipple, RIPPLE, rippleAt } from './ripple';
import { RIDE } from './rideTuning';
import { buildSurface, loudnessAt, ribbonHeightAt, ribbonSpanAt } from './surface';
import type { RideCourse } from './types';

/**
 * ADR 15: nothing steps. Every value the music drives takes a quarter of a second or more to
 * cross its range, so in one frame at 60 a second it moves by no more than this share of it.
 */
const FRAME = 1 / 60;
const MOST = FRAME / CALM_SECONDS;

const course = ride as unknown as RideCourse;
const surface = buildSurface(course);
const bar = ((course.beats[1] ?? 0) - (course.beats[0] ?? 0)) * 4;

describe('nothing the music drives steps (ADR 15)', () => {
  it.each(course.layers.map((layer, index) => [layer.role, index] as const))(
    'the %s layer’s presence and loudness',
    (_, index) => {
      const layer = course.layers[index]!;
      const track = trackOf({ env: base64ToBytes(layer.env), active: layer.active }, layer.onsets);
      const now = createSignal();
      let presence = 0;
      let loud = signalAt(track, 0, bar, now).loud;
      let surfaceLoud = loudnessAt(surface, index, 0);
      for (let t = FRAME; t < course.durationSec; t += FRAME) {
        signalAt(track, t, bar, now);
        expect(Math.abs(now.presence - presence), `presence at ${t}`).toBeLessThanOrEqual(MOST);
        expect(Math.abs(now.loud - loud), `loudness at ${t}`).toBeLessThanOrEqual(MOST);
        presence = now.presence;
        loud = now.loud;
        // The loudness the sky's sun and the breathing read.
        const heard = loudnessAt(surface, index, t);
        expect(Math.abs(heard - surfaceLoud), `surface loudness at ${t}`).toBeLessThanOrEqual(MOST);
        surfaceLoud = heard;
      }
    },
  );

  it('the breathing of every ribbon, at places the rider passes', () => {
    const span = new Float32Array(2);
    let moved = 0;
    for (let r = 0; r < surface.ribbons.length; r++) {
      // A place every 15 m along, watched from before the rider's reach until after it.
      for (let s = 30; s < surface.length; s += 15) {
        ribbonSpanAt(surface, r, s, span);
        const x = span[0] ?? 0;
        // Its height with the rider far away: what the breathing is a share of.
        const rest = ribbonHeightAt(surface, r, s, x, s + 1000, 0);
        if (rest <= 0) continue;
        const range = 2 * RIDE.breathe * rest;
        let last = NaN;
        for (let t = 0; t < course.durationSec; t += FRAME) {
          const s0 = distanceAt(surface.dist, t);
          if (s0 < s - RIDE.breatheReach - 2) continue;
          if (s0 > s + RIDE.breatheReach + 2) break;
          const y = ribbonHeightAt(surface, r, s, x, s0, t);
          expect(Math.abs(y - rest)).toBeLessThanOrEqual(range / 2 + 1e-6);
          if (!Number.isNaN(last)) {
            expect(Math.abs(y - last), `ribbon ${r} at ${s} m, ${t} s`).toBeLessThanOrEqual(
              range * MOST,
            );
            moved = Math.max(moved, Math.abs(y - rest));
          }
          last = y;
        }
      }
    }
    // The test is of something: the ribbons do breathe.
    expect(moved).toBeGreaterThan(0.02);
  });

  it('the section’s light and saturation', () => {
    const mood = createMood();
    moodAt(course.sections, 0, bar, mood);
    let { light, saturation } = mood;
    for (let t = FRAME; t < course.durationSec; t += FRAME) {
      moodAt(course.sections, t, bar, mood);
      expect(Math.abs(mood.light - light)).toBeLessThanOrEqual(MOST);
      expect(Math.abs(mood.saturation - saturation)).toBeLessThanOrEqual(MOST);
      ({ light, saturation } = mood);
    }
  });

  it('a ripple’s strength, from a hit to its end', () => {
    const ripple = createRipple();
    let last = 0;
    for (let age = -0.1; age < RIPPLE.life + 0.1; age += FRAME) {
      rippleAt(age, 1, ripple);
      expect(Math.abs(ripple.alpha - last), `at ${age} s`).toBeLessThanOrEqual(RIPPLE.level * MOST);
      last = ripple.alpha;
    }
  });
});
