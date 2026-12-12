/**
 * The keys' stepping stones (ADR 12): flat stones floating in a line along each side of the keys'
 * ribbon, climbing and descending like a stair, each with a few bubbles hanging over it. They
 * stand at fixed places along the path. A stone is as far out of the sea as the ribbon beside it
 * is risen, all of them float a little higher the louder the keys are as a mean, and each bobs
 * slowly with song time; nothing in them follows a single note (ADR 15). One instanced draw,
 * unlit: the light is painted into the stones' faces, so the bubbles glow.
 */
import {
  Color,
  IcosahedronGeometry,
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

/** Metres along the path from one stone to the next (they alternate sides), and the reach drawn. */
const EVERY = 8;
const BEHIND = 16;
const AHEAD = 176;
const MOST = Math.ceil((BEHIND + AHEAD) / EVERY) + 1;
/** A stone floats this far outside the ribbon's skirt. */
const OUTSIDE = 0.4;
/** The lowest stone's height over the ribbon's top, the stair's step, and the lift when loud. */
const LOW = 1.5;
const STEP = 0.55;
const LIFT = 0.9;
/** The stair: how many steps up each stone of the cycle stands. */
const STAIR = [0, 1, 2, 3, 2, 1];
/** The slow bob: metres, and radians a second of song time. */
const BOB = 0.14;
const BOB_RATE = 0.7;

export interface SteppingStones {
  readonly mesh: InstancedMesh;
  /**
   * Places the stones for song time `t`, the rider being `s0` metres along, beside ribbon
   * `ribbon`; `light` is the section's mood, 0–1.
   */
  update(surface: Surface, ribbon: number, s0: number, t: number, light: number): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to stone `k`, the same every time. */
function grain(k: number): number {
  const v = Math.sin(k * 12.9898 + 4.1) * 43758.5453;
  return v - Math.floor(v);
}

/** One stone about 2 m across with its top at y = 0, and three bubbles hanging over it. */
function stoneGeometry(shadow: Color, body: Color, glow: Color): BufferGeometry {
  const parts = [
    painted(
      new IcosahedronGeometry(1, 0).scale(1, 0.3, 0.78).translate(0, -0.3, 0),
      shadow,
      body,
      0.06,
    ),
    painted(new IcosahedronGeometry(0.3, 1).translate(0.12, 0.66, 0.05), body, glow, 0.25),
    painted(new IcosahedronGeometry(0.19, 0).translate(-0.3, 1.16, -0.12), body, glow, 0.25),
    painted(new IcosahedronGeometry(0.12, 0).translate(0.22, 1.6, 0.16), body, glow, 0.25),
  ];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** `shadow`, `body` and `glow` are the keys' tints. */
export function createSteppingStones(
  path: SpinePath,
  shadow: Color,
  body: Color,
  glow: Color,
): SteppingStones {
  const geometry = stoneGeometry(shadow, body, glow);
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
  const turn = new Matrix4();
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
        // As far out of the sea as the ribbon is risen there: none where the keys are not.
        const grown = riseAt(surface, ribbon, s);
        if (grown <= 0.02) continue;
        ribbonSpanAt(surface, ribbon, s, span);
        const centre = span[0] ?? 0;
        const side = k % 2 === 0 ? 1 : -1;
        const across = centre + side * ((span[1] ?? 0) + surface.tuning.skirt + OUTSIDE);
        // The ribbon's own top at rest, so that a stone does not move as the rider nears it.
        const top = ribbonHeightAt(surface, ribbon, s, centre, s + 1e6, 0);
        const stair = STAIR[k % STAIR.length] ?? 0;
        const high =
          (top + LOW + STEP * stair + LIFT * loud + BOB * Math.sin(t * BOB_RATE + k * 1.7)) * grown;
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        place
          .set(frame.x, frame.y, frame.z)
          .addScaledVector(right, across)
          .addScaledVector(up, high);
        matrix
          .makeBasis(right, up, back)
          .multiply(turn.makeRotationY(grain(k) * 6.283))
          .scale(size.setScalar((1.1 + 0.7 * grain(k + 0.5)) * grown))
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
