/**
 * The path of the wave through the world. A course stores it as small turns; this turns them into
 * points once, on load, and finds the place and the directions at any distance along it.
 *
 * World axes: +y is up, and the wave starts at the origin heading along −z.
 */
import { SPINE_STEP } from './types.ts';

export interface SpinePath {
  /** x, y, z of each point, `SPINE_STEP` metres apart along the path. */
  readonly points: Float32Array;
  /** Heading (yaw) and slope (pitch) of the stretch that starts at each point, in radians. */
  readonly yaw: Float32Array;
  readonly pitch: Float32Array;
  /** The length of the path in metres. */
  readonly length: number;
}

/** A place on the path: where it is and which way is forward and to the right. */
export interface SpineFrame {
  x: number;
  y: number;
  z: number;
  /** Unit vector along the path. */
  fx: number;
  fy: number;
  fz: number;
  /** Unit vector to the right of the path, level with the horizon. */
  rx: number;
  rz: number;
  yaw: number;
  pitch: number;
}

export function createFrame(): SpineFrame {
  return { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, rz: 0, yaw: 0, pitch: 0 };
}

/** Lay the path out from a course's `spine` turns. */
export function buildSpine(spine: ArrayLike<number>): SpinePath {
  const steps = Math.floor(spine.length / 2);
  const points = new Float32Array((steps + 1) * 3);
  const yaws = new Float32Array(steps + 1);
  const pitches = new Float32Array(steps + 1);
  let yaw = 0;
  let pitch = 0;
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < steps; i++) {
    yaw += spine[2 * i] ?? 0;
    pitch += spine[2 * i + 1] ?? 0;
    yaws[i] = yaw;
    pitches[i] = pitch;
    x += SPINE_STEP * Math.sin(yaw) * Math.cos(pitch);
    y += SPINE_STEP * Math.sin(pitch);
    z -= SPINE_STEP * Math.cos(yaw) * Math.cos(pitch);
    points[3 * (i + 1)] = x;
    points[3 * (i + 1) + 1] = y;
    points[3 * (i + 1) + 2] = z;
  }
  yaws[steps] = yaw;
  pitches[steps] = pitch;
  return { points, yaw: yaws, pitch: pitches, length: steps * SPINE_STEP };
}

/**
 * The place `s` metres along the path, written into `out` (no allocation). Past either end the
 * path carries straight on. Heading and slope blend from one stretch to the next, so the camera
 * turns smoothly.
 */
export function frameAt(path: SpinePath, s: number, out: SpineFrame): SpineFrame {
  const steps = path.yaw.length - 1;
  const u = s / SPINE_STEP;
  const i = Math.min(Math.max(0, steps - 1), Math.max(0, Math.floor(u)));
  const along = u - i;
  const yaw0 = path.yaw[i] ?? 0;
  const pitch0 = path.pitch[i] ?? 0;
  // Blend toward the next stretch's direction over the second half of this one and the first half
  // of the next, without leaving the straight line between the points.
  const blend = Math.min(1, Math.max(0, along)) - 0.5;
  const j = Math.min(steps - 1, Math.max(0, blend >= 0 ? i + 1 : i - 1));
  const w = Math.abs(blend);
  const yaw = yaw0 + ((path.yaw[j] ?? yaw0) - yaw0) * w;
  const pitch = pitch0 + ((path.pitch[j] ?? pitch0) - pitch0) * w;

  const dx = Math.sin(yaw0) * Math.cos(pitch0);
  const dy = Math.sin(pitch0);
  const dz = -Math.cos(yaw0) * Math.cos(pitch0);
  out.x = (path.points[3 * i] ?? 0) + dx * along * SPINE_STEP;
  out.y = (path.points[3 * i + 1] ?? 0) + dy * along * SPINE_STEP;
  out.z = (path.points[3 * i + 2] ?? 0) + dz * along * SPINE_STEP;
  out.fx = Math.sin(yaw) * Math.cos(pitch);
  out.fy = Math.sin(pitch);
  out.fz = -Math.cos(yaw) * Math.cos(pitch);
  out.rx = Math.cos(yaw);
  out.rz = Math.sin(yaw);
  out.yaw = yaw;
  out.pitch = pitch;
  return out;
}
