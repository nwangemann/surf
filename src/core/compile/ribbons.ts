/**
 * Where each instrument's ribbon lies (ADR 14): the layout across the path, from who is playing.
 *
 * - A ribbon exists while its instrument plays. It rises from the sea over the bar before and
 *   tapers back over the bar after.
 * - The lowest instrument playing has the middle. The others stand outward from it on their own
 *   side, each a terrace higher than the one inside it.
 * - Widths follow each one's share of the sound among those playing; one alone is wide.
 * - When an instrument enters or leaves, the layout re-settles over a few bars. Room is made
 *   before a ribbon rises and kept until it has gone, so two risen ribbons never share water.
 * - The layout stays inside the bowl (ADR 19): where one side would reach past the room inside
 *   the wall's foot, that side's widths and gaps are scaled down together for the moment, so the
 *   layout is as it would be wherever it fits.
 * - A ribbon's side is its own for the whole song: by balance, and by the seed where the music
 *   does not decide (which way round the world is, and which side when the two are level).
 */
import { timeAtDistance } from '../clock.ts';
import type { Role } from '../layers.ts';
import { layoutRoom, REGISTER, RIDE, type RideTuning } from '../rideTuning.ts';
import { createRng } from '../rng.ts';
import { DIST_RATE, RIBBON_STEP, type RibbonTrack } from '../types.ts';

export interface LayoutLayer {
  readonly role: Role;
  readonly active: readonly (readonly [number, number])[];
  readonly share: number;
}

const smoothstep = (x: number) => {
  const k = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return k * k * (3 - 2 * k);
};

/** A mean over `reach` samples either side, twice: an ease with no step in it. */
function settle(values: Float64Array, reach: number): void {
  const sums = new Float64Array(values.length + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < values.length; i++) sums[i + 1] = (sums[i] ?? 0) + (values[i] ?? 0);
    for (let i = 0; i < values.length; i++) {
      const a = Math.max(0, i - reach);
      const b = Math.min(values.length, i + reach + 1);
      values[i] = ((sums[b] ?? 0) - (sums[a] ?? 0)) / (b - a);
    }
  }
}

/** Fills the samples where a ribbon is absent with its nearest place, so it eases from there. */
function carry(values: Float64Array, present: Uint8Array): void {
  const before = new Int32Array(values.length).fill(-1);
  let last = -1;
  for (let i = 0; i < values.length; i++) {
    if (present[i]) last = i;
    before[i] = last;
  }
  let next = -1;
  for (let i = values.length - 1; i >= 0; i--) {
    if (present[i]) {
      next = i;
      continue;
    }
    const back = before[i] ?? -1;
    const from = back < 0 || (next >= 0 && next - i < i - back) ? next : back;
    if (from >= 0) values[i] = values[from] ?? 0;
  }
}

const rounded = (values: ArrayLike<number>, places: number) =>
  Array.from(values, (v) => Number(v.toFixed(places)));

/** Shares of the sound closer than this are level: the seed says which side the next one takes. */
const LEVEL = 0.03;

/**
 * Which side of the middle each layer's ribbon keeps, −1 or 1, by layer index. In register order
 * each goes to the side that holds less of the sound so far, so the world balances. With a seed,
 * it also decides what the music leaves open: the side taken when the two are level, and whether
 * the whole world is the other way round.
 */
function sidesOf(
  layers: readonly LayoutLayer[],
  order: readonly number[],
  seed?: number,
): Int8Array {
  const rng = seed === undefined ? null : createRng(seed).fork('sides');
  const mirror = rng !== null && rng.next() < 0.5 ? -1 : 1;
  const side = new Int8Array(layers.length);
  const held = [0, 0];
  const lighter = () => {
    const lean = (held[1] ?? 0) - (held[0] ?? 0);
    if (rng !== null && Math.abs(lean) < LEVEL) return rng.next() < 0.5 ? 1 : 0;
    return lean <= 0 ? 1 : 0;
  };
  order.forEach((index, place) => {
    if (place === 0) return;
    const k = lighter();
    side[index] = (k === 1 ? 1 : -1) * mirror;
    held[k] = (held[k] ?? 0) + (layers[index]?.share ?? 0);
  });
  // The lowest has the middle whenever it plays; its side matters only to the code below.
  side[order[0] ?? 0] = (lighter() === 1 ? 1 : -1) * mirror;
  return side;
}

/**
 * The ribbon tracks for a song's layers, in the layers' order. `barSeconds` is the length of a
 * bar, and `dist` the course's distance curve. Without a `seed` the sides follow balance alone.
 */
export function layoutRibbons(
  layers: readonly LayoutLayer[],
  dist: ArrayLike<number>,
  barSeconds: number,
  tuning: RideTuning = RIDE,
  seed?: number,
): RibbonTrack[] {
  const length = dist[dist.length - 1] ?? 0;
  const count = Math.ceil(length / RIBBON_STEP) + 1;
  const n = layers.length;
  const order = layers
    .map((layer, index) => ({ index, rank: REGISTER.indexOf(layer.role) }))
    .toSorted((a, b) => a.rank - b.rank)
    .map((entry) => entry.index);
  const side = sidesOf(layers, order, seed);
  const room = layoutRoom(tuning);

  const rise = layers.map(() => new Float64Array(count));
  const lead = Math.max(tuning.riseBars * barSeconds, tuning.riseSeconds);

  // Bars are near enough the same length in distance for an ease: take the course's mean speed.
  const seconds = (dist.length - 1) / DIST_RATE;
  const speed = seconds > 0 ? length / seconds : 0;
  const reach = Math.max(1, Math.round((tuning.settleBars * barSeconds * speed) / RIBBON_STEP / 4));
  /** The ease below reaches this many samples each way, so a whole ease is twice this long. */
  const ease = 2 * reach;

  const starts = new Int32Array(n).fill(-1);
  for (let i = 0; i < count; i++) {
    const t = timeAtDistance(dist, i * RIBBON_STEP);
    for (let l = 0; l < n; l++) {
      let level = 0;
      for (const [start, end] of layers[l]?.active ?? []) {
        const here = smoothstep((t - (start - lead)) / lead) * (1 - smoothstep((t - end) / lead));
        if (here > level) level = here;
      }
      (rise[l] as Float64Array)[i] = level;
      if (level > 0 && (starts[l] ?? -1) < 0) starts[l] = i;
    }
  }

  // The song's opening. A ribbon that starts to rise within half an ease of the start is there
  // from the start: those open the song together. If the next to enter comes before a whole ease
  // could finish, the layout is worked out as if the song had begun early enough for one (`pad`
  // samples earlier), and that opening stretch is then pressed into the time there is: the first
  // ribbons start in their opening places and move aside faster, at most twice as fast.
  let next = -1;
  for (let l = 0; l < n; l++) {
    const start = starts[l] ?? -1;
    if (start >= ease && (next < 0 || start < next)) next = start;
  }
  const pad = next >= 0 && next < 2 * ease ? 2 * ease - next + 1 : 0;
  const total = count + pad;
  const centre = layers.map(() => new Float64Array(total));
  const half = layers.map(() => new Float64Array(total));
  const base = layers.map(() => new Float64Array(total));
  const present = layers.map(() => new Uint8Array(total));

  // A ribbon has its place in the layout from a whole ease before it starts to rise until a
  // whole ease after it has gone. So the others have made room by the time it rises, and close
  // up only once it has sunk.
  for (let l = 0; l < n; l++) {
    const level = rise[l] as Float64Array;
    const here = present[l] as Uint8Array;
    const opens = (starts[l] ?? -1) >= 0 && (starts[l] ?? -1) < ease;
    const up = (j: number) => (j < pad ? opens : (level[j - pad] ?? 0) > 0);
    let until = -1;
    for (let j = 0; j < total; j++) {
      if (up(j)) until = j + ease;
      if (j <= until) here[j] = 1;
    }
    let from = total;
    for (let j = total - 1; j >= 0; j--) {
      if (up(j)) from = j - ease;
      if (j >= from) here[j] = 1;
    }
  }

  for (let i = 0; i < total; i++) {
    let weight = 0;
    let playing = 0;
    for (let l = 0; l < n; l++) {
      if (!(present[l] as Uint8Array)[i]) continue;
      weight += layers[l]?.share ?? 0;
      playing++;
    }
    // Lay out those playing: the lowest in the middle, the rest outward on their own sides.
    let middle = -1;
    const edge = [0, 0];
    const step = [0, 0];
    for (const l of order) {
      if (!(present[l] as Uint8Array)[i]) continue;
      const share = weight > 0 ? (layers[l]?.share ?? 0) / weight : 1;
      const width =
        playing === 1
          ? tuning.ribbonAlone
          : Math.max(tuning.ribbonMin, Math.min(tuning.ribbonMax, tuning.ribbonField * share));
      (half[l] as Float64Array)[i] = width / 2;
      if (middle < 0) {
        middle = l;
        (centre[l] as Float64Array)[i] = 0;
        (base[l] as Float64Array)[i] = tuning.ribbonBase;
        edge[0] = edge[1] = width / 2;
        continue;
      }
      const k = (side[l] ?? 1) > 0 ? 1 : 0;
      step[k] = (step[k] ?? 0) + 1;
      (centre[l] as Float64Array)[i] =
        (k === 1 ? 1 : -1) * ((edge[k] ?? 0) + tuning.ribbonGap + width / 2);
      (base[l] as Float64Array)[i] = tuning.ribbonBase + (step[k] ?? 0) * tuning.terrace;
      edge[k] = (edge[k] ?? 0) + tuning.ribbonGap + width;
    }
    // A side that reaches past the room in the bowl is pressed in: its gaps and widths outside
    // the middle ribbon scaled down together, so its outermost edge meets the room.
    if (middle < 0) continue;
    const inner = (half[middle] as Float64Array)[i] ?? 0;
    for (let k = 0; k < 2; k++) {
      const out = edge[k] ?? 0;
      if (out <= room || out <= inner) continue;
      const scale = Math.max(0, room - inner) / (out - inner);
      for (const l of order) {
        if (l === middle || !(present[l] as Uint8Array)[i]) continue;
        if (((side[l] ?? 1) > 0 ? 1 : 0) !== k) continue;
        const c = centre[l] as Float64Array;
        const sign = (c[i] ?? 0) < 0 ? -1 : 1;
        c[i] = sign * (inner + (Math.abs(c[i] ?? 0) - inner) * scale);
        (half[l] as Float64Array)[i] = ((half[l] as Float64Array)[i] ?? 0) * scale;
      }
    }
  }

  /** A padded track back in the song's own samples, the opening stretch pressed into place. */
  const fitted = (values: Float64Array) => {
    if (pad === 0) return values;
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const u = i < next ? (i * (next + pad)) / next : i + pad;
      const k = Math.min(total - 1, Math.floor(u));
      const a = values[k] ?? 0;
      out[i] = a + ((values[k + 1] ?? a) - a) * (u - k);
    }
    return out;
  };

  return layers.map((layer, l) => {
    const where = present[l] as Uint8Array;
    for (const values of [centre[l], half[l], base[l]] as Float64Array[]) {
      carry(values, where);
      settle(values, reach);
    }
    return {
      role: layer.role,
      centre: rounded(fitted(centre[l] as Float64Array), 2),
      half: rounded(fitted(half[l] as Float64Array), 2),
      base: rounded(fitted(base[l] as Float64Array), 2),
      rise: rounded(rise[l] as Float64Array, 3),
    };
  });
}
