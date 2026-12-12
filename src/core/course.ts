/** Reading, writing and checking courses (ADR 5). */
import { ENV_RATE, ROLES } from './layers.ts';
import { DIST_RATE, RIBBON_STEP, SPINE_STEP, type RideCourse } from './types.ts';

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const sorted = (values: readonly number[]) =>
  values.every((v, i) => i === 0 || v >= (values[i - 1] ?? 0));

/**
 * Everything wrong with a course's shape, in plain sentences; empty when it is sound. This checks
 * that the data is consistent, not that the course is good to ride.
 */
export function checkCourse(course: RideCourse): string[] {
  const problems: string[] = [];
  const say = (text: string) => problems.push(text);
  const d = course.durationSec;

  if (course.v !== 2) say(`unknown version ${String(course.v)}`);
  if (!(d > 0)) say('the duration is not positive');
  if (course.beats.length < 2) say('fewer than two beats');
  if (!sorted(course.beats)) say('the beats are not in order');
  if (course.beats.some((t) => t < 0 || t > d)) say('a beat is outside the song');
  if (course.bars.some((b) => !Number.isInteger(b) || b < 0 || b >= course.beats.length)) {
    say('a bar points at a beat that does not exist');
  }
  if (!sorted(course.bars)) say('the bars are not in order');

  const expected = Math.ceil(d * DIST_RATE) + 1;
  if (course.dist.length !== expected) {
    say(`dist has ${course.dist.length} values, expected ${expected}`);
  }
  if (!sorted(course.dist)) say('the distance goes backwards');
  const length = course.dist.at(-1) ?? 0;
  if (course.spine.length % 2 !== 0) say('the spine has an odd number of values');
  if ((course.spine.length / 2) * SPINE_STEP < length)
    say('the spine is shorter than the distance');
  if (course.spine.some((turn) => Math.abs(turn) > 0.35)) say('the spine turns too sharply');

  if (!(course.hue >= 0 && course.hue < 360)) say('the hue is outside 0–360');
  if (course.theme !== undefined && typeof course.theme !== 'string')
    say('the theme is not a name');
  if (
    course.tonic !== undefined &&
    !(Number.isInteger(course.tonic) && course.tonic >= 0 && course.tonic < 12)
  ) {
    say('the tonic is not a pitch class');
  }
  if (course.minor !== undefined && typeof course.minor !== 'boolean')
    say('minor is not true or false');

  let previousEnd = 0;
  course.sections.forEach((section, i) => {
    if (!(section.t1 > section.t0)) say(`section ${i} has no length`);
    if (section.t0 < previousEnd - 1e-6) say(`section ${i} overlaps the one before`);
    previousEnd = section.t1;
  });

  const frames = Math.ceil(d * ENV_RATE);
  const bytes = (text: string, what: string) => {
    try {
      const n = base64ToBytes(text).length;
      if (Math.abs(n - frames) > 1) say(`${what} has ${n} values, expected ${frames}`);
    } catch {
      say(`${what} is not base64`);
    }
  };
  bytes(course.energy, 'the energy');
  const seen = new Set<string>();
  let share = 0;
  for (const layer of course.layers) {
    if (!ROLES.includes(layer.role)) say(`unknown role ${String(layer.role)}`);
    if (seen.has(layer.role)) say(`two layers for ${layer.role}`);
    seen.add(layer.role);
    bytes(layer.env, `the ${layer.role} envelope`);
    if (layer.active.some(([a, b]) => !(b > a) || a < 0 || b > d + 1)) {
      say(`the ${layer.role} layer has a bad span`);
    }
    share += layer.share;
  }
  if (course.layers.length > 0 && Math.abs(share - 1) > 0.01)
    say('the layer shares do not add up to 1');

  // One ribbon for each layer, in the same order, sampled along the whole path.
  const samples = Math.floor(length / RIBBON_STEP) + 1;
  if (course.ribbons.length !== course.layers.length) {
    say(`${course.ribbons.length} ribbons for ${course.layers.length} layers`);
  }
  course.ribbons.forEach((ribbon, i) => {
    const role = course.layers[i]?.role;
    if (role !== undefined && ribbon.role !== role) {
      say(`ribbon ${i} is the ${ribbon.role}'s, but layer ${i} is the ${role}`);
    }
    for (const [name, values] of [
      ['centre', ribbon.centre],
      ['half', ribbon.half],
      ['base', ribbon.base],
      ['rise', ribbon.rise],
    ] as const) {
      if (values.length < samples) {
        say(`the ${ribbon.role} ribbon's ${name} has ${values.length} values, expected ${samples}`);
      }
    }
    if (ribbon.half.some((half) => half < 0)) say(`the ${ribbon.role} ribbon has a negative width`);
    if (ribbon.rise.some((rise) => rise < 0 || rise > 1)) {
      say(`the ${ribbon.role} ribbon's rise is outside 0–1`);
    }
  });
  for (const layer of course.layers) {
    const times = layer.onsets.filter((_, i) => i % 2 === 0);
    if (layer.onsets.length % 2 !== 0) say(`the ${layer.role} onsets have an odd number of values`);
    else if (!sorted(times)) say(`the ${layer.role} onsets are not in order`);
  }
  return problems;
}
