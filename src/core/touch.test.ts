import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { hueForKey } from './palette';
import { OPEN_SEA, THEMES } from './theme';
import {
  createRide,
  createRideState,
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_MODE,
  RIDE_RATE,
  type RideState,
} from './ride';
import { buildSurface } from './surface';
import {
  createTouchGlow,
  glowAtPoint,
  landingLevel,
  hissLevel,
  landingNote,
  airPopNote,
  splashLevel,
  trickNote,
  overspinLevel,
  overspinNote,
  overspinVoice,
  TONE_VOICES,
  tonicForHue,
  toneHueFor,
  PENTATONIC,
  moveNote,
  resolveNote,
  grabNote,
  TOUCH,
  touchGlowAt,
  clinkLevel,
  grindLevel,
  onRail,
  railCatchAt,
  railNote,
  railVoice,
} from './touch';
import type { RideCourse } from './types';

const course = ride as unknown as RideCourse;
const prepared = createRide(course, buildSurface(course));

/** A rider on ribbon 1 at step 1200 (10 s), with these happenings behind them. */
function riderWith(fx: readonly (readonly [number, number, number, number])[]): RideState {
  const state = createRideState(prepared);
  state.tick = 1200;
  state.ribbon = 1;
  state.floor = 1;
  state.y = 1;
  fx.forEach((entry, i) => state.fx.set(entry, i * RIDE_FX_SIZE));
  state.fxCount = fx.length;
  return state;
}

/** A rider who popped and came down on `ribbon` at `impact` m/s, 0.2 s before 10 s. */
const landed = (impact: number, ribbon = 1) =>
  riderWith([
    [1100, RIDE_FX.pop, 1, 0],
    [1176, RIDE_FX.land, ribbon, impact * 1000],
    [1176, RIDE_FX.crooked, ribbon, 100],
  ]);

describe('the glow where a ribbon is touched', () => {
  const glow = createTouchGlow();

  it('is under a rider on a ribbon, strongest at their feet, and reaches a few metres', () => {
    touchGlowAt(riderWith([]), 10, glow);
    expect(glow.ribbon).toBe(1);
    expect(glow.under).toBe(TOUCH.glow);
    expect(glowAtPoint(glow, 0, 0)).toBe(TOUCH.glow);
    expect(glowAtPoint(glow, 1, 1)).toBeLessThan(TOUCH.glow);
    expect(glowAtPoint(glow, 1, 1)).toBeGreaterThan(0);
    expect(glowAtPoint(glow, TOUCH.reach, 0)).toBe(0);
    expect(glowAtPoint(glow, 0, -TOUCH.reach - 1)).toBe(0);
  });

  it('stretches along the path, as under a full carve, while the rider slides an edge', () => {
    const state = riderWith([]);
    state.slide = 1;
    touchGlowAt(state, 10, glow);
    expect(glow.under).toBeCloseTo(TOUCH.glow + TOUCH.pressed, 9);
    expect(glow.stretch).toBe(TOUCH.slideStretch);
    expect(glowAtPoint(glow, glow.reach * 2, 0)).toBeGreaterThan(0);
    expect(glowAtPoint(glow, 0, glow.reach)).toBe(0);
    state.slide = 0;
    touchGlowAt(state, 10, glow);
    expect(glow.stretch).toBe(1);
  });

  it('fades as the rider rises from the surface, without a step, and the sea does not glow', () => {
    const state = riderWith([]);
    state.mode = RIDE_MODE.air;
    let last: number = TOUCH.glow;
    for (let above = 0; above <= TOUCH.lift + 0.2; above += 0.02) {
      state.y = state.floor + above;
      const { under } = touchGlowAt(state, 10, glow);
      expect(under).toBeLessThanOrEqual(last);
      expect(last - under).toBeLessThan(0.03);
      last = under;
    }
    expect(last).toBe(0);
    state.ribbon = -1;
    state.y = state.floor;
    expect(touchGlowAt(state, 10, glow).under).toBe(0);
  });

  it('swells and reaches further as the rider carves, the same to either side, without a step', () => {
    const state = riderWith([]);
    let last = touchGlowAt(state, 10, glow).under;
    for (let vx = 0; vx <= TOUCH.carveFull + 2; vx += 0.1) {
      state.vx = vx;
      const { under, reach } = touchGlowAt(state, 10, glow);
      expect(under).toBeGreaterThanOrEqual(last);
      expect(under - last).toBeLessThan(0.01);
      expect(reach).toBeLessThanOrEqual(TOUCH.reach + TOUCH.pressedReach);
      last = under;
    }
    expect(last).toBeCloseTo(TOUCH.glow + TOUCH.pressed, 9);
    expect(glow.reach).toBeCloseTo(TOUCH.reach + TOUCH.pressedReach, 9);
    expect(glowAtPoint(glow, TOUCH.reach, 0)).toBeGreaterThan(0);
    state.vx = -state.vx;
    expect(touchGlowAt(state, 10, glow).under).toBeCloseTo(last, 9);
  });

  it('spreads a ring from a landing on that ribbon, stronger for a harder one', () => {
    touchGlowAt(landed(9), 10, glow);
    expect(glow.ringRadius).toBeCloseTo(TOUCH.ringSpeed * 0.2, 6);
    expect(glow.ring).toBeGreaterThan(TOUCH.ring * 0.8);
    // On the ring it glows more than just inside it.
    expect(glowAtPoint(glow, glow.ringRadius, 0)).toBeGreaterThan(glowAtPoint(glow, 0.9, 0) - 0.2);
    expect(glowAtPoint(glow, glow.ringRadius + TOUCH.ringWidth, 3)).toBe(0);
    const hard = glow.ring;
    expect(touchGlowAt(landed(4), 10, glow).ring).toBeLessThan(hard);
    expect(touchGlowAt(landed(4), 10, glow).ring).toBeGreaterThan(0);
    // A landing on another ribbon, or one long ago, leaves none here.
    expect(touchGlowAt(landed(9, 2), 10, glow).ring).toBe(0);
    expect(touchGlowAt(landed(9), 1176 / RIDE_RATE + TOUCH.ringLife, glow).ring).toBe(0);
    expect(glowAtPoint(glow, 0, 0)).toBeLessThanOrEqual(1);
  });
});

const midi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

describe('the landing tone', () => {
  it('finds the key a hue stands for', () => {
    for (let tonic = 0; tonic < 12; tonic++) {
      expect(tonicForHue(hueForKey({ tonic, minor: false }))).toBe(tonic);
      // A minor key sounds its relative major's scale: the same notes.
      expect(tonicForHue(hueForKey({ tonic, minor: true }))).toBe((tonic + 3) % 12);
    }
    expect(tonicForHue(hueForKey(null))).toBe(0);
  });

  it('is always a note of the key’s pentatonic scale, an octave up for each two registers', () => {
    const scale = new Set([0, 2, 4, 7, 9]);
    for (const hue of [280, 310, 100]) {
      const tonic = tonicForHue(hue);
      const heard = new Set<number>();
      for (let count = 0; count < 10; count++) {
        const note = midi(landingNote(hue, 0, count));
        expect(Math.abs(note - Math.round(note))).toBeLessThan(1e-9);
        const degree = (((Math.round(note) - 60 - tonic) % 12) + 12) % 12;
        expect(scale.has(degree)).toBe(true);
        heard.add(degree);
        // Never the same note twice running.
        expect(landingNote(hue, 0, count + 1)).not.toBe(landingNote(hue, 0, count));
      }
      expect(heard.size).toBe(5);
      expect(landingNote(hue, 2, 0)).toBeCloseTo(2 * landingNote(hue, 0, 0), 9);
      expect(landingNote(hue, 9, 0)).toBeCloseTo(4 * landingNote(hue, 0, 0), 9);
    }
    // C major, the first landing on the lowest ribbon: middle C.
    expect(landingNote(280, 0, 0)).toBeCloseTo(261.626, 2);
  });

  it('runs a trick up the scale, above the landing tones, and each air pop higher', () => {
    let last = 0;
    for (let step = 0; step < 8; step++) {
      const note = trickNote(280, 0, step);
      expect(note).toBeGreaterThan(last);
      expect(note).toBeGreaterThan(landingNote(280, 0, step));
      last = note;
    }
    // C major on the lowest ribbon: the run starts on the C above middle C.
    expect(trickNote(280, 0, 0)).toBeCloseTo(523.251, 2);
    expect(airPopNote(280, 0, 3)).toBeGreaterThan(airPopNote(280, 0, 2));
  });

  it('takes a theme’s scale, and with the default one is what it always was', () => {
    for (const hue of [280, 100]) {
      for (let i = 0; i < 12; i++) {
        expect(landingNote(hue, 1, i, PENTATONIC)).toBe(landingNote(hue, 1, i));
        expect(trickNote(hue, 1, i, PENTATONIC)).toBe(trickNote(hue, 1, i));
      }
      expect(moveNote(hue, 0, 3, PENTATONIC)).toBe(moveNote(hue, 0, 3));
      expect(resolveNote(hue, 0, PENTATONIC)).toBe(resolveNote(hue, 0));
      expect(grabNote(hue, 0, 2, PENTATONIC)).toBe(grabNote(hue, 0, 2));
      expect(airPopNote(hue, 0, 2, PENTATONIC)).toBe(airPopNote(hue, 0, 2));
      expect(overspinNote(hue, 0, PENTATONIC)).toBe(overspinNote(hue, 0));
    }
    // Blues: six notes, walked modulo six, an octave up after the sixth.
    const blues = [0, 3, 5, 6, 7, 10];
    const degrees = new Set<number>();
    for (let i = 0; i < 6; i++) {
      degrees.add(Math.round(midi(trickNote(280, 0, i, blues))) - 72);
      degrees.add((((Math.round(midi(landingNote(280, 0, i, blues))) - 60) % 12) + 12) % 12);
    }
    expect([...degrees].toSorted((a, b) => a - b)).toEqual(blues);
    expect(trickNote(280, 0, 6, blues)).toBeCloseTo(2 * trickNote(280, 0, 0, blues), 9);
  });

  it('finds its key from the ride’s tonic when it has one, else from the hue', () => {
    // No tonic (older rides): the hue, as before.
    expect(toneHueFor({ hue: 123 }, OPEN_SEA)).toBe(123);
    for (let tonic = 0; tonic < 12; tonic++) {
      // The open sea: what the key's own hue gives, minor as its relative major.
      for (const minor of [false, true]) {
        const hue = hueForKey({ tonic, minor });
        expect(tonicForHue(toneHueFor({ hue: 999, tonic, minor }, OPEN_SEA))).toBe(
          tonicForHue(hue),
        );
      }
      // A theme's scale is built on the key's own tonic, whatever the theme's hue.
      const theme = THEMES['night-drive']!;
      expect(tonicForHue(toneHueFor({ hue: 270, tonic, minor: true }, theme))).toBe(tonic);
    }
  });

  it('is silent for a hop, soft for a soft landing and never loud', () => {
    expect(landingLevel(TOUCH.quiet - 0.1)).toBe(0);
    expect(landingLevel(2)).toBeGreaterThan(0);
    expect(landingLevel(2)).toBeLessThan(landingLevel(6));
    expect(landingLevel(30)).toBeCloseTo(TOUCH.toneLevel, 9);
  });
});

describe('the held note of the heightened moment', () => {
  it('is silent until near the top and rises smoothly to its loudest at the ceiling', () => {
    expect(overspinLevel(0)).toBe(0);
    expect(overspinLevel(TOUCH.overspinFrom)).toBe(0);
    expect(overspinLevel(1)).toBeCloseTo(TOUCH.overspinLevel, 12);
    let last = 0;
    for (let over = 0; over <= 1.0001; over += 0.01) {
      const level = overspinLevel(over);
      expect(level).toBeGreaterThanOrEqual(last);
      expect(level - last).toBeLessThan(TOUCH.overspinLevel * 0.05);
      last = level;
    }
  });

  it('is soft: a quiet level, a smooth ease, and a sine with little octave in every voice', () => {
    expect(TOUCH.overspinLevel).toBeLessThanOrEqual(0.035);
    expect(TOUCH.overspinEase).toBeGreaterThanOrEqual(0.1);
    for (const voice of Object.values(TONE_VOICES)) {
      const soft = overspinVoice(voice);
      expect(soft.wave).toBe('sine');
      expect(soft.upper).toBeLessThanOrEqual(TOUCH.overspinUpper);
      expect(soft.level).toBe(voice.level);
    }
  });

  it('sits above every note of a trick’s run', () => {
    for (const register of [0, 2, 4]) {
      const top = trickNote(280, register, TOUCH.trickMost - 1);
      expect(overspinNote(280, register)).toBeGreaterThan(top);
    }
  });
});

describe('the splash and the hiss', () => {
  it('gives every instrument its own voice, none louder than the plain tone', () => {
    const voices = Object.values(TONE_VOICES);
    expect(voices).toHaveLength(6);
    expect(new Set(voices.map((voice) => JSON.stringify(voice))).size).toBe(6);
    for (const voice of voices) {
      expect(voice.level).toBeGreaterThan(0);
      expect(voice.level).toBeLessThanOrEqual(1);
      expect(voice.attack).toBeLessThan(voice.length * TOUCH.toneSeconds);
    }
  });

  it('splashes on the sea at any real landing, on a ribbon only at a firm one, under the tone', () => {
    expect(splashLevel(TOUCH.quiet - 0.1, true)).toBe(0);
    expect(splashLevel(2, true)).toBeGreaterThan(0);
    expect(splashLevel(2, false)).toBe(0);
    expect(splashLevel(5.3, false)).toBeGreaterThan(0);
    expect(splashLevel(5.3, false)).toBeLessThan(splashLevel(9, false));
    expect(splashLevel(9, true)).toBeGreaterThan(splashLevel(9, false));
    expect(splashLevel(30, true)).toBeLessThan(TOUCH.toneLevel);
  });

  it('hisses with the carve, the same to either side, without a step, and not in the air', () => {
    expect(hissLevel(0, true)).toBe(0);
    expect(hissLevel(TOUCH.hissFrom, true)).toBe(0);
    expect(hissLevel(9, false)).toBe(0);
    let last = 0;
    for (let vx = 0; vx <= 12; vx += 0.1) {
      const level = hissLevel(vx, true);
      expect(level).toBeGreaterThanOrEqual(last);
      expect(level - last).toBeLessThan(0.002);
      expect(hissLevel(-vx, true)).toBe(level);
      last = level;
    }
    expect(last).toBeCloseTo(TOUCH.hissLevel, 9);
  });

  it('hisses as at a full carve on an edge slide, and not in the air', () => {
    expect(hissLevel(0, true, true)).toBeCloseTo(TOUCH.hissLevel, 9);
    expect(hissLevel(0, false, true)).toBe(0);
  });
});

/** A catch at step 1176: the landing, its trick, then the slide told with `side`. */
const caught = (side: number) =>
  riderWith([
    [1100, RIDE_FX.pop, 1, 0],
    [1176, RIDE_FX.land, 1, 5000],
    [1176, RIDE_FX.trick, 1, 1000],
    [1176, RIDE_FX.slide, 1, side * 1000],
  ]);

describe('an upper rail (ADR 31)', () => {
  it('tells a rail catch apart from an edge catch and from a plain landing', () => {
    expect(railCatchAt(caught(2), 1)).toBe(true);
    expect(railCatchAt(caught(-2), 1)).toBe(true);
    expect(railCatchAt(caught(1), 1)).toBe(false);
    expect(railCatchAt(caught(-1), 1)).toBe(false);
    expect(railCatchAt(landed(5), 1)).toBe(false);
    // A slide told in a later step belongs to another landing.
    const later = riderWith([
      [1176, RIDE_FX.land, 1, 5000],
      [1177, RIDE_FX.slide, 1, 2000],
    ]);
    expect(railCatchAt(later, 0)).toBe(false);
  });

  it('clinks at every catch, harder catches louder, under the landing tone', () => {
    expect(clinkLevel(0)).toBeGreaterThan(0);
    expect(clinkLevel(2)).toBeLessThan(clinkLevel(8));
    expect(clinkLevel(30)).toBeCloseTo(TOUCH.clinkLevel, 9);
    expect(clinkLevel(30)).toBeLessThan(TOUCH.toneLevel);
  });

  it('grinds and holds its note only while the rider is on a rail', () => {
    const state = createRideState(prepared);
    expect(onRail(state)).toBe(false);
    expect(grindLevel(state)).toBe(0);
    state.slide = 1;
    expect(onRail(state)).toBe(false);
    state.upper = 0;
    expect(onRail(state)).toBe(true);
    expect(grindLevel(state)).toBe(TOUCH.grindLevel);
    expect(TOUCH.grindLevel).toBeLessThanOrEqual(TOUCH.hissLevel);
  });

  it("holds the song's root in the instrument's register and voice, with little octave", () => {
    const hue = 40;
    expect(railNote(hue, 3)).toBe(resolveNote(hue, 3));
    expect(railNote(hue, 4)).toBeCloseTo(railNote(hue, 0) * 4, 6);
    for (const voice of Object.values(TONE_VOICES)) {
      const held = railVoice(voice);
      expect(held.wave).toBe(voice.wave);
      expect(held.level).toBe(voice.level);
      expect(held.upper).toBeLessThanOrEqual(TOUCH.railUpper);
    }
  });
});
