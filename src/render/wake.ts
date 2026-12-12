/**
 * What the rider leaves behind (ADR 13): a streamer of light from their back, there on the
 * surface and in the air, and a wake on the water that widens and fades where they rode. Both
 * are drawn from the record of where the rider has just been (`src/core/trail.ts`), in one draw.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Color,
} from 'three';
import { distanceAt } from '../core/clock.ts';
import { RIDE_MODE, RIDE_RATE, type RideState } from '../core/ride.ts';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import type { Surface } from '../core/surface.ts';
import { TRAIL, trailSlot, type Trail } from '../core/trail.ts';
import { bent } from './bend.ts';

/** Places along each strip: the rider now, and every record. */
const POINTS = TRAIL.samples + 1;
/** Seconds over which both fade. */
const LASTS = (TRAIL.samples * TRAIL.every) / RIDE_RATE;
/** The streamer: its height over the board, half-width at the rider, strength, and its wave. */
const STREAM_UP = 1.2;
const STREAM_HALF = 0.07;
const STREAM_LEVEL = 0.6;
/** How much wider the streamer is at its brightest, from a launch's moves (ADR 21). */
const STREAM_GLOW_WIDE = 1.5;
/** The share of the record's length over which the streamer fades: it is shorter than the wake. */
const STREAM_LASTS = 0.13;
const WAVE = 0.22;
const WAVE_RATE = 5;
/** The wake: its height over the surface, half-width at the rider and at its end, and strength. */
const WAKE_UP = 0.07;
const WAKE_NEAR = 0.16;
const WAKE_FAR = 0.6;
const WAKE_LEVEL = 0.34;
/** The share of the record's length over which the wake fades: gone before it reaches the camera. */
const WAKE_LASTS = 0.233;
/** The groove (ADR 28): its height over the surface, half-widths at the rider and at its end, strength, and the share of the record it lasts. */
const GROOVE_UP = 0.05;
const GROOVE_NEAR = 0.1;
const GROOVE_FAR = 0.045;
const GROOVE_LEVEL = 0.5;
const GROOVE_LASTS = 0.8;

export interface Wake {
  readonly mesh: Mesh;
  /**
   * Draws both for song time `t`, the rider being drawn `x` metres across and `y` high, `blend`
   * of the way into the state's last step. `glow` (0–1) brightens and widens the streamer: the
   * moves of a launch's air (ADR 21).
   */
  update(
    surface: Surface,
    trail: Trail,
    state: RideState,
    x: number,
    y: number,
    t: number,
    blend: number,
    glow: number,
  ): void;
  dispose(): void;
}

/** `stream` is the streamer's colour and `foam` the wake's. */
export function createWake(path: SpinePath, stream: Color, foam: Color, ink: Color): Wake {
  // Three strips, the streamer, the wake then the groove: two points at each place along.
  const positions = new Float32Array(POINTS * 6 * 3);
  const colours = new Float32Array(POINTS * 6 * 4);
  const index: number[] = [];
  for (let strip = 0; strip < 3; strip++) {
    const colour = strip === 0 ? stream : strip === 1 ? foam : ink;
    for (let i = 0; i < POINTS; i++) {
      const v = (strip * POINTS + i) * 2;
      colours.set([colour.r, colour.g, colour.b, 0, colour.r, colour.g, colour.b, 0], v * 4);
      if (i < POINTS - 1) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geometry = new BufferGeometry();
  const place = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(colours, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', place);
  geometry.setAttribute('color', colour);
  geometry.setIndex(index);
  const material = bent(
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  const frame = createFrame();
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const middle = new Vector3();

  /** Writes the two points of place `i` of `strip`: `half` either side of `across`, `high` up. */
  const write = (
    strip: number,
    i: number,
    across: number,
    high: number,
    half: number,
    level: number,
  ) => {
    const v = (strip * POINTS + i) * 2;
    middle.set(frame.x, frame.y, frame.z).addScaledVector(right, across).addScaledVector(up, high);
    positions[v * 3] = middle.x - right.x * half;
    positions[v * 3 + 1] = middle.y - right.y * half;
    positions[v * 3 + 2] = middle.z - right.z * half;
    positions[v * 3 + 3] = middle.x + right.x * half;
    positions[v * 3 + 4] = middle.y + right.y * half;
    positions[v * 3 + 5] = middle.z + right.z * half;
    colours[v * 4 + 3] = level;
    colours[v * 4 + 7] = level;
  };

  return {
    mesh,
    update(surface, trail, state, x, y, t, blend, glow) {
      const level = STREAM_LEVEL + (1 - STREAM_LEVEL) * glow;
      const wide = 1 + STREAM_GLOW_WIDE * glow;
      const now = state.tick - 1 + blend;
      // The last place written, repeated with no strength where the record runs out.
      let s = distanceAt(surface.dist, t);
      let across = x;
      let high = y;
      let floor = state.floor;
      let ground = state.mode === RIDE_MODE.surf ? 1 : 0;
      let age = 0;
      let held = true;
      for (let i = 0; i < POINTS; i++) {
        if (i > 0) {
          const at: number = held ? trailSlot(trail, i - 1, state.tick) : -1;
          held = at >= 0;
          if (held) {
            const tick = trail.tick[at] ?? 0;
            s = distanceAt(surface.dist, tick / RIDE_RATE);
            across = trail.x[at] ?? 0;
            high = trail.y[at] ?? 0;
            floor = trail.floor[at] ?? 0;
            ground = trail.ground[at] ?? 0;
            age = Math.min(1, Math.max(0, (now - tick) / RIDE_RATE / LASTS));
          }
        }
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        const fade = held ? 1 - age : 0;
        write(
          0,
          i,
          across + WAVE * age * Math.sin(age * 9 - t * WAVE_RATE),
          high + STREAM_UP,
          STREAM_HALF * wide * (0.35 + 0.65 * fade),
          held ? level * Math.max(0, 1 - age / STREAM_LASTS) ** 2 : 0,
        );
        write(
          1,
          i,
          across,
          floor + WAKE_UP,
          WAKE_NEAR + (WAKE_FAR - WAKE_NEAR) * Math.min(1, age / WAKE_LASTS),
          ground && held
            ? WAKE_LEVEL * Math.max(0, 1 - age / WAKE_LASTS) * Math.min(1, age * 16 + 0.3)
            : 0,
        );
        write(
          2,
          i,
          across,
          floor + GROOVE_UP,
          GROOVE_NEAR + (GROOVE_FAR - GROOVE_NEAR) * Math.min(1, age / GROOVE_LASTS),
          ground && held
            ? GROOVE_LEVEL * Math.max(0, 1 - age / GROOVE_LASTS) ** 2 * Math.min(1, age * 16 + 0.3)
            : 0,
        );
      }
      place.needsUpdate = true;
      colour.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
