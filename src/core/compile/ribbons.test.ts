import { describe, expect, it } from 'vitest';
import { layoutRoom, RIDE } from '../rideTuning';
import { DIST_RATE, RIBBON_STEP } from '../types';
import { layoutRibbons, type LayoutLayer } from './ribbons';

// 100 s at a steady 16 m/s; a bar is 2 s, so a ribbon rises over 2 s and the layout eases over 8.
const dist = Array.from({ length: 100 * DIST_RATE + 1 }, (_, i) => (i / DIST_RATE) * 16);
const BAR = 2;
const at = (t: number) => Math.round((t * 16) / RIBBON_STEP);

const layers: LayoutLayer[] = [
  { role: 'vocals', active: [[40, 60]], share: 0.2 },
  { role: 'bass', active: [[20, 70]], share: 0.5 },
  { role: 'keys', active: [[0, 100]], share: 0.3 },
];
const tracks = layoutRibbons(layers, dist, BAR);
const [vocals, bass, keys] = tracks;

/** The least open water between ribbons once the bowl has pressed a side in (ADR 19). */
const MIN_GAP = 1;

const flip = (v: number) => (v === 0 ? 0 : -v);
const unsigned = (v: number) => (v === 0 ? 0 : v);

describe('layoutRibbons', () => {
  it('gives a track for each layer, in order, sampled along the whole path', () => {
    expect(tracks.map((t) => t.role)).toEqual(['vocals', 'bass', 'keys']);
    for (const track of tracks) expect(track.centre).toHaveLength(1600 / RIBBON_STEP + 1);
  });

  it('raises a ribbon over the bar before its instrument plays and tapers it after', () => {
    expect(bass?.rise[at(17.5)]).toBe(0);
    expect(bass?.rise[at(19)]).toBeGreaterThan(0.2);
    expect(bass?.rise[at(19)]).toBeLessThan(0.8);
    expect(bass?.rise[at(20)]).toBe(1);
    expect(bass?.rise[at(70)]).toBe(1);
    expect(bass?.rise[at(71)]).toBeLessThan(0.8);
    expect(bass?.rise[at(72.5)]).toBe(0);
  });

  it('gives one instrument alone the middle and the full width', () => {
    for (const t of [1, 88, 99]) {
      expect(keys?.centre[at(t)]).toBe(0);
      expect(keys?.half[at(t)]).toBe(RIDE.ribbonAlone / 2);
      expect(keys?.base[at(t)]).toBe(RIDE.ribbonBase);
    }
  });

  it('makes room before a ribbon rises, and closes up only once it has gone', () => {
    // The bass starts to rise at 18 s: by then the keys have left it the middle.
    const before = at(18);
    expect((bass?.rise[before] ?? 1) < 0.01).toBe(true);
    // (The bowl presses the keys' side in, gap and all, so the gap is less than the whole one.)
    expect(Math.abs(keys?.centre[before] ?? 0) - (keys?.half[before] ?? 0)).toBeGreaterThan(
      (bass?.half[at(30)] ?? 0) + MIN_GAP,
    );
    // It has sunk by 72 s: the keys are still where they were, and only then come back.
    expect(keys?.centre[at(72)]).toBeCloseTo(keys?.centre[at(70.5)] ?? 0, 0);
    expect(Math.abs(keys?.centre[at(76)] ?? 0)).toBeLessThan(Math.abs(keys?.centre[at(72)] ?? 0));
    // No two ribbons out of the sea ever share water.
    for (let i = 0; i < (bass?.rise.length ?? 0); i++) {
      const up = tracks.filter((track) => (track.rise[i] ?? 0) > 0);
      for (const a of up) {
        for (const b of up) {
          if ((a.centre[i] ?? 0) >= (b.centre[i] ?? 0)) continue;
          const gap = (b.centre[i] ?? 0) - (b.half[i] ?? 0) - (a.centre[i] ?? 0) - (a.half[i] ?? 0);
          expect(gap, `${a.role} and ${b.role} at ${i}`).toBeGreaterThan(MIN_GAP);
        }
      }
    }
  });

  it('gives the lowest instrument the middle, with the others outside and above', () => {
    const i = at(50);
    expect(bass?.centre[i]).toBe(0);
    expect(bass?.base[i]).toBe(RIDE.ribbonBase);
    for (const other of [vocals, keys]) {
      const gap = Math.abs(other?.centre[i] ?? 0) - (other?.half[i] ?? 0) - (bass?.half[i] ?? 0);
      expect(gap).toBeCloseTo(RIDE.ribbonGap, 1);
      expect(other?.base[i]).toBeCloseTo(RIDE.ribbonBase + RIDE.terrace, 1);
    }
    // One each side.
    expect((vocals?.centre[i] ?? 0) * (keys?.centre[i] ?? 0)).toBeLessThan(0);
    // Widths follow the shares.
    expect(bass?.half[i]).toBeGreaterThan(keys?.half[i] ?? 9);
    expect(keys?.half[i]).toBeGreaterThan(vocals?.half[i] ?? 9);
  });

  it('keeps every ribbon inside the bowl, pressing in only the side that would pass it', () => {
    // Bass 14 m in the middle, the keys 11.25 m beside it: 20.25 m out, past the room (ADR 19).
    const wide: LayoutLayer[] = [
      { role: 'bass', active: [[0, 100]], share: 0.5 },
      { role: 'keys', active: [[0, 100]], share: 0.3 },
      { role: 'vocals', active: [[0, 100]], share: 0.2 },
    ];
    const [low, mid, high] = layoutRibbons(wide, dist, BAR);
    const room = layoutRoom(RIDE);
    for (const track of [low, mid, high]) {
      for (let i = 0; i < (track?.centre.length ?? 0); i++) {
        const out = Math.abs(track?.centre[i] ?? 0) + (track?.half[i] ?? 0);
        expect(out, `${track?.role} at ${i}`).toBeLessThan(room + 0.01);
      }
    }
    const i = at(50);
    // The keys' side meets the room, gap and width pressed in together; the bass is untouched.
    const reach = Math.abs(mid?.centre[i] ?? 0) + (mid?.half[i] ?? 0);
    expect(Math.abs(reach - room)).toBeLessThan(0.1);
    expect(low?.half[i]).toBe(RIDE.ribbonMax / 2);
    const gap = Math.abs(mid?.centre[i] ?? 0) - (mid?.half[i] ?? 0) - (low?.half[i] ?? 0);
    const scale = (room - RIDE.ribbonMax / 2) / (RIDE.ribbonGap + 0.3 * 30);
    expect(gap).toBeCloseTo(RIDE.ribbonGap * scale, 1);
    expect(mid?.half[i]).toBeCloseTo((0.3 * 30 * scale) / 2, 1);
    // The vocals' side fits (7 + 2 + 6 = 15 m) and is as it was.
    const open = Math.abs(high?.centre[i] ?? 0) - (high?.half[i] ?? 0) - (low?.half[i] ?? 0);
    expect(open).toBeCloseTo(RIDE.ribbonGap, 1);
    expect(high?.half[i]).toBeCloseTo(3, 1);
  });

  it('re-settles gradually when an instrument enters or leaves', () => {
    for (const track of tracks) {
      for (let i = 1; i < track.centre.length; i++) {
        const moved = Math.abs((track.centre[i] ?? 0) - (track.centre[i - 1] ?? 0));
        expect(moved / RIBBON_STEP, `${track.role} at ${i}`).toBeLessThan(0.25);
        const raised = Math.abs((track.base[i] ?? 0) - (track.base[i - 1] ?? 0));
        expect(raised / RIBBON_STEP, `${track.role} at ${i}`).toBeLessThan(0.1);
      }
    }
    // The keys have moved out of the middle by the time the bass is in.
    expect(Math.abs(keys?.centre[at(20)] ?? 0)).toBeGreaterThan(5);
  });

  it('presses the first ease into a short opening, so the opener still starts in the middle', () => {
    // The bass starts to rise at 6 s: an ease takes 8 s.
    const soon: LayoutLayer[] = [
      { role: 'bass', active: [[8, 100]], share: 0.6 },
      { role: 'keys', active: [[0, 100]], share: 0.4 },
    ];
    const [low, high] = layoutRibbons(soon, dist, BAR);
    expect(high?.centre[0]).toBe(0);
    expect(high?.half[0]).toBe(RIDE.ribbonAlone / 2);
    const i = at(6);
    expect(low?.rise[i]).toBeLessThan(0.01);
    const room = Math.abs(high?.centre[i] ?? 0) - (high?.half[i] ?? 0) - (low?.half[i] ?? 0);
    expect(room).toBeGreaterThan(MIN_GAP);
  });

  it('starts two instruments that enter almost together in their places', () => {
    // The bass starts to rise at 1 s: there was never time for the keys to be alone.
    const together: LayoutLayer[] = [
      { role: 'bass', active: [[3, 100]], share: 0.6 },
      { role: 'keys', active: [[0, 100]], share: 0.4 },
    ];
    const [low, high] = layoutRibbons(together, dist, BAR);
    expect(low?.centre[0]).toBe(0);
    expect(Math.abs(high?.centre[0] ?? 0)).toBeCloseTo(Math.abs(high?.centre[at(50)] ?? 9), 1);
  });

  it('keeps each ribbon on one side for the whole song', () => {
    for (const track of [vocals, keys]) {
      const signs = new Set((track?.centre ?? []).map((c) => Math.sign(Number(c.toFixed(1)))));
      signs.delete(0);
      expect(signs.size).toBe(1);
    }
  });

  it('lets the seed turn the world the other way round, and nothing else', () => {
    const seeded = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
      layoutRibbons(layers, dist, BAR, RIDE, seed),
    );
    let mirrored = 0;
    for (const made of seeded) {
      const same = made.every((track, k) => `${track.centre}` === `${tracks[k]?.centre}`);
      const other = made.every(
        (track, k) => `${track.centre.map(flip)}` === `${tracks[k]?.centre.map(unsigned)}`,
      );
      expect(same || other).toBe(true);
      if (!same) mirrored++;
      made.forEach((track, k) => {
        expect(track.half).toEqual(tracks[k]?.half);
        expect(track.base).toEqual(tracks[k]?.base);
        expect(track.rise).toEqual(tracks[k]?.rise);
      });
    }
    expect(mirrored).toBeGreaterThan(0);
    expect(mirrored).toBeLessThan(seeded.length);
    expect(layoutRibbons(layers, dist, BAR, RIDE, 3)).toEqual(seeded[2]);
  });
});
