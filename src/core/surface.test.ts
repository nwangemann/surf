import { describe, expect, it } from 'vitest';
import ride from './__fixtures__/sunrise.ride.json' with { type: 'json' };
import { distanceAt, timeAtDistance } from './clock';
import { ENV_RATE } from './layers';
import { RIDE } from './rideTuning';
import { bytesToBase64 } from './course';
import {
  bowlWall,
  buildSurface,
  createPoint,
  floorAt,
  floorRowAt,
  heightAt,
  RAIL_FADE,
  railAt,
  RailCache,
  ribbonHeightAt,
  ribbonRowAt,
  ribbonSpanAt,
  riseAt,
  sampleSurface,
  SURFACE_STEP,
  wallSine,
  type Surface,
} from './surface';
import { DIST_RATE, RIBBON_STEP, SPINE_STEP, type RideCourse } from './types';

const course = ride as unknown as RideCourse;
const surface = buildSurface(course);
const index = (role: string) => surface.ribbons.findIndex((r) => r.role === role);
/** The middle of a ribbon at song time `t`, in metres across. */
const middle = (s: Surface, role: string, t: number) => {
  const ribbon = s.ribbons[index(role)];
  return ribbon?.centre[Math.round(distanceAt(s.dist, t) / SURFACE_STEP)] ?? NaN;
};
/** A song time far from `t`, so that nothing at `t`'s place is breathing. */
const still = (t: number) => (t > 50 ? 0 : 97);

describe('the fixture ride', () => {
  it('has a ribbon for each layer, in the same order', () => {
    expect(course.ribbons.map((r) => r.role)).toEqual(course.layers.map((l) => l.role));
    expect(surface.ribbons).toHaveLength(4);
  });

  it('gives a ribbon exactly where its instrument plays', () => {
    const bar = ((course.beats[1] ?? 0) - (course.beats[0] ?? 0)) * 4;
    course.layers.forEach((layer, r) => {
      const spans = layer.active;
      for (let t = 0.2; t < course.durationSec; t += 0.25) {
        const s = distanceAt(surface.dist, t);
        const playing = spans.some(([a, b]) => t >= a && t <= b);
        // The tracks are sampled every few metres: allow a third of a second at each end.
        const near = spans.some(([a, b]) => t > a - bar - 0.35 && t < b + bar + 0.35);
        if (playing) expect(riseAt(surface, r, s), `${layer.role} at ${t}`).toBeGreaterThan(0.98);
        if (!near) expect(riseAt(surface, r, s), `${layer.role} at ${t}`).toBe(0);
      }
    });
  });

  it("is the ribbon under the rider on its own middle line, and the bowl's deck far outside", () => {
    const point = createPoint();
    for (const t of [20, 40, 60, 80]) {
      for (const layer of course.layers) {
        if (!layer.active.some(([a, b]) => t >= a && t <= b)) continue;
        const s = distanceAt(surface.dist, t);
        sampleSurface(surface, s, middle(surface, layer.role, t), t, point);
        expect(surface.ribbons[point.ribbon]?.role, `${layer.role} at ${t}`).toBe(layer.role);
        expect(point.y).toBeGreaterThan(RIDE.ribbonBase * 0.9);
      }
      sampleSurface(surface, distanceAt(surface.dist, t), 80, t, point);
      expect(point.ribbon).toBe(-1);
      // The deck at the lip's height over the outer shelf, or over the sea.
      expect(point.y).toBeGreaterThan(wall(80) - 1e-6);
    }
  });

  it('gives one instrument alone the middle, and wide', () => {
    // The keys open the song by themselves.
    // As the song opens: the layout starts to make room for the band straight away.
    const i = 0;
    const keys = surface.ribbons[index('keys')];
    expect(Math.abs(keys?.centre[i] ?? 9)).toBeLessThan(0.5);
    expect((keys?.half[i] ?? 0) * 2).toBeGreaterThan(RIDE.ribbonAlone - 1);
  });

  it('stands the terraces apart: lower in the middle, higher outside', () => {
    const i = Math.round(distanceAt(surface.dist, 40) / SURFACE_STEP);
    const bass = surface.ribbons[index('bass')];
    expect(Math.abs(bass?.centre[i] ?? 9)).toBeLessThan(0.5);
    for (const ribbon of surface.ribbons) {
      if (ribbon === bass) continue;
      expect(ribbon.base[i] ?? 0, ribbon.role).toBeGreaterThan((bass?.base[i] ?? 0) + 1);
      const apart = Math.abs((ribbon.centre[i] ?? 0) - (bass?.centre[i] ?? 0));
      expect(apart, ribbon.role).toBeGreaterThan((ribbon.half[i] ?? 0) + (bass?.half[i] ?? 0));
    }
  });

  it('has no step anywhere: a small move changes the height a little', () => {
    // The steepest thing is a ribbon's side: the tallest terrace over the skirt, and half again.
    const steepest = (1.5 * 8) / RIDE.skirt;
    for (let t = 0.5; t < course.durationSec; t += 0.37) {
      const s = distanceAt(surface.dist, t);
      for (let x = -32; x <= 32; x += 0.31) {
        const here = heightAt(surface, s, x, t);
        expect(here).toBeGreaterThanOrEqual(0);
        const across = Math.abs(heightAt(surface, s, x + 0.02, t) - here);
        expect(across, `across at ${t}, ${x}`).toBeLessThan(0.02 * steepest);
      }
    }
  });

  it('keeps a ribbon inside the slope limit along its middle', () => {
    for (const layer of course.layers) {
      const r = index(layer.role);
      for (const [a, b] of layer.active) {
        for (let t = a + 0.5; t < b - 0.5; t += 0.05) {
          const s = distanceAt(surface.dist, t);
          const x = middle(surface, layer.role, t);
          const step =
            heightAt(surface, s + SURFACE_STEP, x, still(t)) - heightAt(surface, s, x, still(t));
          // The layout drifting and the base rising add a little to the shape's own slope.
          expect(Math.abs(step) / SURFACE_STEP, `${layer.role} at ${t}`).toBeLessThan(
            RIDE.slopeMax + 0.15,
          );
          expect(riseAt(surface, r, s)).toBeGreaterThan(0);
        }
      }
    }
  });

  it('puts a crest where the rider is as a hard, lone note sounds', () => {
    let found = 0;
    for (const layer of course.layers) {
      const ribbon = surface.ribbons[index(layer.role)];
      if (!ribbon) continue;
      const onsets = layer.onsets;
      for (let k = 0; k + 1 < onsets.length; k += 2) {
        const t = onsets[k] ?? 0;
        if ((onsets[k + 1] ?? 0) < 0.8) continue;
        // Lone: no other note within a second either side.
        if (t - (onsets[k - 2] ?? -9) < 1 || (onsets[k + 2] ?? 999) - t < 1) continue;
        const i = Math.round(distanceAt(surface.dist, t) / SURFACE_STEP);
        // It stands above the line between the water either side of it, whatever the swell does.
        const beside = ((ribbon.shape[i - 6] ?? 9) + (ribbon.shape[i + 6] ?? 9)) / 2;
        expect(ribbon.shape[i] ?? 0, `${layer.role} at ${t}`).toBeGreaterThan(beside);
        found++;
      }
    }
    expect(found).toBeGreaterThan(3);
  });

  it('breathes near the rider only, and by a small part of the shape', () => {
    const t = 40;
    const s = distanceAt(surface.dist, t);
    const x = middle(surface, 'bass', t);
    const base = surface.ribbons[index('bass')]?.base[Math.round(s / SURFACE_STEP)] ?? 0;
    const here = heightAt(surface, s, x, t);
    const quiet = heightAt(surface, s, x, still(t));
    expect(here).not.toBe(quiet);
    expect(Math.abs(here - quiet)).toBeLessThanOrEqual(RIDE.breathe * (quiet - base) + 1e-6);
    // Far ahead of the rider the shape holds still.
    const ahead = s + RIDE.breatheReach + 5;
    expect(heightAt(surface, ahead, x, t)).toBe(heightAt(surface, ahead, x, still(t)));
  });

  it('never changes by a step from one frame to the next', () => {
    // ADR 15: at the rider's own place, a sixtieth of a second moves the height only as far as
    // the slope and a slow breath can.
    for (let t = 1; t < course.durationSec - 1; t += 0.173) {
      const x = middle(surface, 'bass', t);
      if (Number.isNaN(x)) continue;
      const a = heightAt(surface, distanceAt(surface.dist, t), x, t);
      const b = heightAt(surface, distanceAt(surface.dist, t + 1 / 60), x, t + 1 / 60);
      expect(Math.abs(b - a), `at ${t}`).toBeLessThan(0.3);
    }
  });

  it('gives the slopes of the height it reports', () => {
    const point = createPoint();
    const t = 35;
    const s = distanceAt(surface.dist, t);
    const x = middle(surface, 'drums', t) + 1;
    sampleSurface(surface, s, x, t, point);
    expect(point.y).toBe(heightAt(surface, s, x, t));
    const along = (heightAt(surface, s + 0.5, x, t) - heightAt(surface, s - 0.5, x, t)) / 1;
    expect(point.slopeS).toBeCloseTo(along, 6);
  });

  it('is taller at a wilder intensity', () => {
    const wild = buildSurface({ ...course, intensity: 2 });
    const calm = buildSurface({ ...course, intensity: 0 });
    const s = distanceAt(surface.dist, 40);
    const x = middle(surface, 'bass', 40);
    expect(heightAt(wild, s, x, 0)).toBeGreaterThan(heightAt(calm, s, x, 0));
  });
});

/** The samples where a ribbon stands fully risen. */
const fullyRisen = (r: number) => {
  const out: number[] = [];
  const rise = surface.ribbons[r]!.rise;
  for (let i = 0; i < surface.count; i++) if ((rise[i] ?? 0) >= 1) out.push(i);
  return out;
};

describe('lower lows (ADR 14)', () => {
  const flat = buildSurface(course, { ...RIDE, lowDepth: 0 });

  it('dips a ribbon below its base where its instrument is quiet, and only there', () => {
    let deepest = 0;
    surface.ribbons.forEach((ribbon, r) => {
      const twin = flat.ribbons[r]!;
      for (const i of fullyRisen(r)) {
        const low = (ribbon.shape[i] ?? 0) - (twin.shape[i] ?? 0);
        // Lows only lower a shape, never raise it.
        expect(low).toBeLessThanOrEqual(1e-6);
        if ((ribbon.shape[i] ?? 0) < deepest) deepest = ribbon.shape[i] ?? 0;
      }
    });
    expect(deepest).toBeLessThan(-0.2);
    // Where the instrument plays at its usual level the shape is what it was.
    const bass = index('bass');
    const same = fullyRisen(bass).filter(
      (i) => surface.ribbons[bass]!.shape[i] === flat.ribbons[bass]!.shape[i],
    );
    expect(same.length).toBeGreaterThan(fullyRisen(bass).length / 2);
  });

  it("keeps a ribbon's middle over the sea by lowKeep, breathing included", () => {
    surface.ribbons.forEach((ribbon, r) => {
      for (const i of fullyRisen(r)) {
        const s = i * SURFACE_STEP;
        const x = ribbon.centre[i] ?? 0;
        // The rider here, breathing at its fullest, and at rest.
        const t = timeAtDistance(surface.dist, s);
        expect(ribbonHeightAt(surface, r, s, x, s, t)).toBeGreaterThan(RIDE.lowKeep - 0.02);
        expect(ribbonHeightAt(surface, r, s, x, -1e6, t)).toBeGreaterThan(RIDE.lowKeep - 0.02);
      }
    });
  });

  it('sinks the whole ribbon level across, and deeper as the moment is quieter', () => {
    // Unbanked, so that across a ribbon only its shape changes the height.
    const level = buildSurface(course, { ...RIDE, bankMax: 0 });
    const r = level.ribbons.findIndex(
      (ribbon, k) => ribbon.cross !== 0 && fullyRisen(k).some((i) => (ribbon.shape[i] ?? 0) < -0.2),
    );
    const ribbon = level.ribbons[r]!;
    const i = fullyRisen(r).find((k) => (ribbon.shape[k] ?? 0) < -0.2)!;
    const s = i * SURFACE_STEP;
    const centre = ribbon.centre[i] ?? 0;
    const side = centre + 0.8 * (ribbon.half[i] ?? 0);
    expect(ribbonHeightAt(level, r, s, side, -1e6, 0)).toBeCloseTo(
      ribbonHeightAt(level, r, s, centre, -1e6, 0),
      5,
    );
    // Near the rider in a quiet moment (its breath below the middle) the low is deeper than at rest.
    const t = timeAtDistance(surface.dist, s);
    const breath = ribbon.breath[Math.round(t * ENV_RATE)] ?? 0;
    const here = ribbonHeightAt(level, r, s, centre, s, t);
    const rest = ribbonHeightAt(level, r, s, centre, -1e6, t);
    if (breath < 0) expect(here).toBeLessThan(rest);
    else expect(here).toBeGreaterThanOrEqual(rest);
  });
});

describe('a row of a ribbon', () => {
  it('has exactly the heights the ribbon has point by point', () => {
    const xs = new Float32Array(9);
    const ys = new Float32Array(9);
    const span = new Float32Array(2);
    let risen = 0;
    for (let r = 0; r < surface.ribbons.length; r++) {
      for (let t = 1; t < course.durationSec; t += 1.7) {
        const s0 = distanceAt(surface.dist, t);
        for (const ahead of [-10, 0, 3.3, 40, 150]) {
          const s = s0 + ahead;
          ribbonSpanAt(surface, r, s, span);
          // From beyond one skirt to beyond the other.
          for (let j = 0; j < 9; j++) xs[j] = (span[0] ?? 0) + ((j - 4) / 3) * (span[1] ?? 0);
          ribbonRowAt(surface, r, s, s0, t, xs, ys, 0, 9);
          for (let j = 0; j < 9; j++) {
            const y = ribbonHeightAt(surface, r, s, xs[j] ?? 0, s0, t);
            expect(ys[j]).toBe(Math.fround(y));
            if (y > 0) risen++;
          }
        }
      }
    }
    expect(risen).toBeGreaterThan(1000);
  });
});

/** A straight still course 480 m long, with level ribbons as given: [role, centre, half, base, rise]. */
function plain(strips: [string, number, number, number, number?][]): Surface {
  const seconds = 30;
  const length = 16 * seconds;
  const samples = Math.ceil(length / RIBBON_STEP) + 1;
  const fill = (v: number) => Array.from({ length: samples }, () => v);
  return buildSurface({
    durationSec: seconds,
    intensity: 1,
    dist: Array.from({ length: seconds * DIST_RATE + 1 }, (_, i) => (i * 16) / DIST_RATE),
    spine: Array.from({ length: 2 * (Math.ceil(length / SPINE_STEP) + 1) }, () => 0),
    layers: strips.map(([role]) => ({
      role,
      env: bytesToBase64(new Uint8Array(seconds * 30)),
      active: [[0, seconds]],
      share: 1 / strips.length,
      onsets: [],
    })),
    ribbons: strips.map(([role, centre, half, base, rise]) => ({
      role,
      centre: fill(centre),
      half: fill(half),
      base: fill(base),
      rise: fill(rise ?? 1),
    })),
  } as unknown as RideCourse);
}

/** The bowl's wall over the shelf at `x`, worked out with trigonometry (ADR 19). */
function wall(x: number): number {
  const lip = Math.asin(RIDE.wallLip);
  const radius = RIDE.wallRadius;
  const run = radius * Math.sin(lip);
  const past = Math.min(Math.abs(x) - (RIDE.acrossLimit - run), run);
  return past <= 0 ? 0 : radius * (1 - Math.cos(Math.asin(past / radius)));
}

describe('the floor between and beside the ribbons (ADR 18)', () => {
  const S = 200;
  const T = 25;
  // The middle ribbon 0.6 m up, a terrace 1.8 m up on the left and 3 m up beyond it.
  const three = plain([
    ['bass', 0, 4, 0.6],
    ['drums', -10, 4, 1.8],
    ['keys', -20, 4, 3],
  ]);

  it('lies a shelf under the lower edge in a gap between risen ribbons, flat across', () => {
    const point = createPoint();
    for (const x of [-15.3, -15, -14.7]) {
      sampleSurface(three, S, x, T, point);
      expect(point.y).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
      expect(point.ribbon).toBe(-1);
      expect(point.slopeX).toBeCloseTo(0, 5);
    }
    // Inside the skirts the ribbons' sides fall onto it, not to the sea.
    expect(heightAt(three, S, -16 + RIDE.skirt * 0.9, T)).toBeCloseTo(1.8 - RIDE.shelfBelow, 5);
    expect(heightAt(three, S, -14 - RIDE.skirt * 0.2, T)).toBeGreaterThan(1.8 - RIDE.shelfBelow);
  });

  it('keeps the sea beside the lowest ribbon, where a shelf would lie under it', () => {
    expect(floorAt(three, S, -5, T)).toBe(0);
    expect(heightAt(three, S, -5, T)).toBe(0);
  });

  it('runs a shelf flat outside the outermost ribbons, and the sea beside a low one', () => {
    // The keys' edge is at −24, beyond the bowl's wall (hand-built): the shelf is under it.
    for (const x of [-24 - RIDE.skirt - 0.1, -25]) {
      expect(floorAt(three, S, x, T) - wall(x)).toBeCloseTo(3 - RIDE.shelfBelow, 5);
    }
    // And on the right, from the lowest ribbon's edge: 0.6 − 0.9 is under the sea.
    expect(floorAt(three, S, 5, T)).toBe(0);
    expect(floorAt(three, S, 15, T)).toBe(0);
  });

  it('fills an empty place: the shelf spans a ribbon that has sunk', () => {
    const gone = plain([
      ['bass', 0, 4, 0.6],
      ['drums', -10, 4, 1.8, 0],
      ['keys', -20, 4, 3],
    ]);
    // Between the keys' edge at −16 and the bass's at −4: under the lower, the bass, it is sea.
    expect(floorAt(gone, S, -10, T)).toBe(0);
    const high = plain([
      ['bass', 0, 4, 2.4],
      ['drums', -10, 4, 1.8, 0],
      ['keys', -20, 4, 3],
    ]);
    for (const x of [-15, -10, -5])
      expect(floorAt(high, S, x, T)).toBeCloseTo(2.4 - RIDE.shelfBelow, 5);
  });

  it('changes smoothly as a ribbon between rises: no step', () => {
    let before = NaN;
    for (let k = 0; k <= 100; k++) {
      const w = plain([
        ['bass', 0, 4, 2.4],
        ['drums', -10, 4, 1.8, k / 100],
        ['keys', -20, 4, 3],
      ]);
      const y = heightAt(w, S, -15, T) + heightAt(w, S, -10, T) + heightAt(w, S, -5, T);
      if (k > 0) expect(Math.abs(y - before)).toBeLessThan(0.1);
      before = y;
    }
  });

  it('gives a row exactly the floor point by point', () => {
    const xs = Float32Array.from({ length: 241 }, (_, j) => -30 + j * 0.25);
    const ys = new Float32Array(241);
    for (const t of [10, 25, 50, 80, 87.9]) {
      const s0 = distanceAt(surface.dist, t);
      for (const s of [s0, s0 + 3, s0 + 30]) {
        floorRowAt(surface, s, s0, t, xs, ys, 0, 241);
        for (let j = 0; j < 241; j++) {
          // Asked at song time t, the rider is at s0.
          expect(ys[j]).toBe(Math.fround(floorAt(surface, s, xs[j] ?? 0, t)));
        }
      }
    }
  });
});

describe('the bowl (ADR 19)', () => {
  const S = 200;
  const T = 25;
  // The bass in the middle 0.6 m up, the drums 1.8 m up on the left, their edge at −14.
  const two = plain([
    ['bass', 0, 4, 0.6],
    ['drums', -10, 4, 1.8],
  ]);
  const shelf = 1.8 - RIDE.shelfBelow;
  const run = RIDE.wallRadius * RIDE.wallLip;

  it("gives the wall's steepness as a sine, signed by the side, for the camera", () => {
    const foot = RIDE.acrossLimit - run;
    expect(wallSine(RIDE, 0)).toBe(0);
    expect(wallSine(RIDE, foot)).toBe(0);
    expect(wallSine(RIDE, -RIDE.acrossLimit)).toBeCloseTo(-RIDE.wallLip, 9);
    expect(wallSine(RIDE, RIDE.acrossLimit + 5)).toBeCloseTo(RIDE.wallLip, 9);
    // Halfway up the run it is half the lip's, and it matches the wall's slope there.
    const x = foot + run / 2;
    expect(wallSine(RIDE, x)).toBeCloseTo(RIDE.wallLip / 2, 9);
    const slope = (bowlWall(RIDE, x + 1e-4) - bowlWall(RIDE, x - 1e-4)) / 2e-4;
    expect(wallSine(RIDE, x)).toBeCloseTo(slope / Math.sqrt(1 + slope * slope), 6);
    expect(wallSine(RIDE, -x)).toBe(-wallSine(RIDE, x));
  });
  const foot = RIDE.acrossLimit - run;
  const lipHeight = RIDE.wallRadius * (1 - Math.cos(Math.asin(RIDE.wallLip)));

  it("puts the wall's foot inside the rim by the curve's run, and the lip about 3.7 m up", () => {
    expect(foot).toBeCloseTo(20.17, 2);
    expect(lipHeight).toBeCloseTo(3.71, 2);
  });

  it('keeps the outer shelf flat out to the foot of the wall', () => {
    const point = createPoint();
    for (const x of [-14 - RIDE.skirt - 0.05, -17, -foot + 0.05]) {
      sampleSurface(two, S, x, T, point);
      expect(point.y, `at ${x}`).toBeCloseTo(shelf, 5);
      expect(point.ribbon).toBe(-1);
      expect(point.slopeX).toBeCloseTo(0, 5);
    }
  });

  it('curves up from the shelf as a circle to the lip, measured from the shelf', () => {
    for (const d of [0.5, 1, 2, 3, 4, run]) {
      const x = -(foot + d);
      const expected = RIDE.wallRadius - Math.sqrt(RIDE.wallRadius ** 2 - d * d);
      expect(floorAt(two, S, x, T), `${d} m up the wall`).toBeCloseTo(shelf + expected, 5);
      expect(floorAt(two, S, x, T)).toBeCloseTo(shelf + wall(x), 5);
    }
    // Its slope grows to the lip's, 75° (tan ≈ 3.73), and is level at the foot.
    const point = createPoint();
    sampleSurface(two, S, -(foot + 3), T, point);
    expect(point.slopeX).toBeCloseTo(-3 / Math.sqrt(RIDE.wallRadius ** 2 - 9), 2);
    sampleSurface(two, S, -(RIDE.acrossLimit - 0.05), T, point);
    expect(-point.slopeX).toBeGreaterThan(3.2);
    expect(-point.slopeX).toBeLessThan(3.73);
  });

  it("lays a flat deck at the lip's height beyond the rim", () => {
    for (const x of [-RIDE.acrossLimit, -27, -28, -60]) {
      expect(heightAt(two, S, x, T), `at ${x}`).toBeCloseTo(shelf + lipHeight, 5);
    }
  });

  it('rises from the sea where the shelf is the sea, the same on both sides', () => {
    // On the right, the bass alone: its edge 0.6 − 0.9 is under the sea, so the wall stands on it.
    expect(floorAt(two, S, foot - 0.05, T)).toBe(0);
    for (const x of [foot + 1, foot + 4, RIDE.acrossLimit, 28]) {
      expect(floorAt(two, S, x, T), `at ${x}`).toBeCloseTo(wall(x), 5);
    }
    expect(heightAt(two, S, 60, T)).toBeCloseTo(lipHeight, 5);
  });

  it('brings an outer ribbon still rising up through a bank, never under a cliff of shelf', () => {
    // The bass high in the middle sets the outer shelf (1.5 m) until the drums outside it rise;
    // risen, the drums' own shelf (0.9 m) takes over. Their outer edge is at −14.
    const xs = Float32Array.from({ length: 261 }, (_, j) => -19 + j * 0.05);
    const ys = new Float32Array(261);
    for (let k = 1; k < 20; k++) {
      const w = plain([
        ['bass', 0, 4, 2.4],
        ['drums', -10, 4, 1.8, k / 20],
      ]);
      let before = heightAt(w, S, -19, T);
      for (let x = -18.95; x <= -6; x += 0.05) {
        const y = heightAt(w, S, x, T);
        expect(Math.abs(y - before), `rise ${k / 20} at ${x.toFixed(2)}`).toBeLessThan(0.2);
        before = y;
      }
      // The shelf outside the edge is the share of each, as before.
      expect(floorAt(w, S, -16, T)).toBeCloseTo((k / 20) * 0.9 + (1 - k / 20) * 1.5, 5);
      floorRowAt(w, S, S, T, xs, ys, 0, 261);
      for (let j = 0; j < 261; j++) {
        expect(ys[j]).toBe(Math.fround(floorAt(w, S, xs[j] ?? 0, T)));
      }
    }
  });

  it('gives a row exactly the bowl point by point', () => {
    const xs = Float32Array.from({ length: 241 }, (_, j) => -30 + j * 0.25);
    const ys = new Float32Array(241);
    floorRowAt(two, S, S, T, xs, ys, 0, 241);
    for (let j = 0; j < 241; j++) {
      expect(ys[j]).toBe(Math.fround(floorAt(two, S, xs[j] ?? 0, T)));
    }
  });
});

describe('RailCache', () => {
  it('gives railAt at every row, moving along the song and asked twice', () => {
    const rows = 120;
    const cache = new RailCache(rows, surface.ribbons.length);
    const pair = new Float32Array(2);
    const end = surface.dist[surface.dist.length - 1] ?? 0;
    for (const t of [30, 30.4, 31, 45, 45.2]) {
      const s0 = distanceAt(surface.dist, t);
      const first = Math.floor(s0) - 16;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < rows; i++) {
          const s = first + i;
          if (s < 0 || s > end) continue;
          for (let r = 0; r < surface.ribbons.length; r++) {
            cache.at(surface, r, s, s0, t, pair);
            expect(pair[0]).toBeCloseTo(railAt(surface, r, s, -1, t), 5);
            expect(pair[1]).toBeCloseTo(railAt(surface, r, s, 1, t), 5);
          }
        }
      }
    }
  });
});

describe('railAt (ADR 25)', () => {
  const span = new Float32Array(2);
  const probe = createPoint();
  const end = surface.dist[surface.dist.length - 1] ?? 0;

  it('is whole exactly where the ride would catch a slide, and nothing where the ribbon is not', () => {
    let whole = 0;
    let none = 0;
    for (let s = 10; s < end - 10; s += 3.7) {
      const t = 40;
      for (let r = 0; r < surface.ribbons.length; r++) {
        for (const side of [-1, 1]) {
          const rail = railAt(surface, r, s, side, t);
          expect(rail).toBeGreaterThanOrEqual(0);
          expect(rail).toBeLessThanOrEqual(1);
          if (riseAt(surface, r, s) <= 0) {
            expect(rail).toBe(0);
            continue;
          }
          // The catch's own test, as `catchEdge` in ride.ts asks it.
          ribbonSpanAt(surface, r, s, span);
          const edgeX = (span[0] ?? 0) + side * (span[1] ?? 0);
          sampleSurface(surface, s, edgeX, t, probe);
          const beyond = edgeX + side * (surface.tuning.skirt + 0.2);
          const drop = probe.y - heightAt(surface, s, beyond, t);
          const catches = probe.ribbon === r && drop >= surface.tuning.slideDrop;
          expect(rail === 1).toBe(catches);
          if (probe.ribbon !== r || drop <= surface.tuning.slideDrop * RAIL_FADE) {
            expect(rail).toBe(0);
          }
          if (catches) whole++;
          else if (rail === 0) none++;
        }
      }
    }
    expect(whole).toBeGreaterThan(50);
    expect(none).toBeGreaterThan(50);
  });
});

describe('a ledge (ADR 26)', () => {
  const s0 = 400;
  const ledge = {
    kind: 'ledge' as const,
    t: 20,
    s0,
    lip: s0 + 6,
    s1: s0 + 40,
    height: 0.9,
    ribbon: 1,
  };
  const withLedge = buildSurface({ ...course, lifts: [ledge] });
  const without = buildSurface({ ...course, lifts: [] });
  const diff = (r: number, s: number) => {
    const i = Math.round(s / SURFACE_STEP);
    return (withLedge.ribbons[r]?.shape[i] ?? 0) - (without.ribbons[r]?.shape[i] ?? 0);
  };

  it('raises its own ribbon and holds it, leaving the others as they were', () => {
    expect(diff(1, s0 + 20)).toBeGreaterThan(0.8);
    expect(diff(1, s0 - 4)).toBeCloseTo(0, 2);
    expect(diff(1, s0 + 60)).toBeCloseTo(0, 2);
    for (const r of [0, 2, 3]) expect(diff(r, s0 + 20)).toBeCloseTo(0, 6);
  });

  it('does not lift the world', () => {
    for (let i = 0; i < withLedge.lift.length; i++) {
      expect(withLedge.lift[i]).toBe(without.lift[i]);
    }
  });
});
