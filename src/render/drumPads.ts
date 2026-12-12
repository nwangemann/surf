/**
 * The drums' pads (ADR 12): a round pad on a post standing in the sea at each edge of the drums'
 * ribbon, every few metres, just over the level of its top: a fence of drums that shows the speed
 * to a rider on it. They stand at fixed places along the path. A pad is as far out of the sea as
 * the ribbon beside it is risen, and all of them stand a little higher the louder the drums are as
 * a mean; none of them moves to a hit (ADR 15: the hits send ripples). One instanced draw, unlit,
 * the light painted into the faces so the pads' tops glow.
 */
import {
  Color,
  CylinderGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import { loudnessAt, ribbonHeightAt, ribbonSpanAt, riseAt, type Surface } from '../core/surface.ts';
import { bent } from './bend.ts';
import { painted } from './painted.ts';

/** Metres along the path from one pad to the next (they alternate sides), and the reach drawn. */
const EVERY = 5;
const BEHIND = 15;
const AHEAD = 150;
const MOST = Math.ceil((BEHIND + AHEAD) / EVERY) + 1;
/** A post stands this far outside the ribbon's skirt. */
const OUTSIDE = 0.3;
/** A pad's top over the ribbon's edge: at least, and up to this much more when loud. */
const OVER = 0.25;
const SWELL = 0.6;
/** A pad's radius: at least, and up to this much more by the pad. */
const ROUND = 0.42;
const ROUNDER = 0.2;

export interface DrumPads {
  readonly mesh: InstancedMesh;
  /**
   * Places the pads for song time `t`, the rider being `s0` metres along, beside ribbon `ribbon`;
   * `light` is the section's mood, 0–1.
   */
  update(surface: Surface, ribbon: number, s0: number, t: number, light: number): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to pad `k`, the same every time. */
function grain(k: number): number {
  const v = Math.sin(k * 27.619 + 0.9) * 43758.5453;
  return v - Math.floor(v);
}

/** One pad of radius 1 with its top at y = 1, on a post down to y = 0. */
function padGeometry(shadow: Color, body: Color, glow: Color): BufferGeometry {
  const parts = [
    painted(
      new CylinderGeometry(0.16, 0.22, 0.86, 5, 1, true).translate(0, 0.43, 0),
      shadow,
      body,
      0,
    ),
    painted(new CylinderGeometry(1, 0.8, 0.14, 8).translate(0, 0.93, 0), body, glow, 0.2),
  ];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** `shadow`, `body` and `glow` are the drums' tints. */
export function createDrumPads(path: SpinePath, shadow: Color, body: Color, glow: Color): DrumPads {
  const geometry = padGeometry(shadow, body, glow);
  const material = bent(new MeshBasicMaterial({ vertexColors: true }));
  const mesh = new InstancedMesh(geometry, material, MOST);
  mesh.frustumCulled = false;
  mesh.count = 0;

  const frame = createFrame();
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const place = new Vector3();
  const size = new Vector3();
  const matrix = new Matrix4();
  const span = new Float32Array(2);

  return {
    mesh,
    update(surface, ribbon, s0, t, light) {
      mesh.count = 0;
      material.color.setScalar(0.72 + 0.28 * light);
      const loud = loudnessAt(surface, ribbon, t);
      const first = Math.ceil((s0 - BEHIND) / EVERY);
      for (let k = Math.max(0, first); k * EVERY <= s0 + AHEAD && mesh.count < MOST; k++) {
        const s = k * EVERY;
        // As far out of the sea as the ribbon is risen there: none where the drums are not.
        const grown = riseAt(surface, ribbon, s);
        if (grown <= 0.02) continue;
        ribbonSpanAt(surface, ribbon, s, span);
        const centre = span[0] ?? 0;
        const half = span[1] ?? 0;
        const side = k % 2 === 0 ? 1 : -1;
        // The ribbon's own edge at rest, so that a pad does not move as the rider nears it.
        const top = ribbonHeightAt(surface, ribbon, s, centre + side * half, s + 1e6, 0);
        const high = top + (OVER + SWELL * loud) * grown;
        const round = (ROUND + ROUNDER * grain(k)) * grown;
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        place
          .set(frame.x, frame.y, frame.z)
          .addScaledVector(right, centre + side * (half + surface.tuning.skirt + OUTSIDE));
        matrix
          .makeBasis(right, up, back)
          .scale(size.set(round, high, round))
          .setPosition(place);
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
