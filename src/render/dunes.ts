/**
 * The bass's dunes (ADR 12): long low swells of ground on the bowl's deck (ADR 19), just past
 * its lip on either side, so the bass fills in the ground round the bowl; the outer shelf inside
 * the wall is ridden and stays clear. They stand at fixed places along the path. A dune is as far out of the sea as the
 * bass's ribbon is risen at that place along the path, and all of them stand higher the louder the
 * bass is as a mean; nothing in them follows a single note (ADR 15). One instanced draw, unlit,
 * the light painted into the faces.
 */
import {
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import { floorAt, loudnessAt, riseAt, type Surface } from '../core/surface.ts';
import { bent } from './bend.ts';
import { painted } from './painted.ts';

/** Metres along the path from one dune to the next (they alternate sides), and the reach drawn. */
const EVERY = 17;
const BEHIND = 34;
const AHEAD = 196;
const MOST = Math.ceil((BEHIND + AHEAD) / EVERY) + 1;
/** A dune's half-width across the path: at least, and up to this much more by the dune. */
const WIDE = 4.5;
const WIDER = 2.9;
/** Its half-length along the path, as a multiple of its half-width. */
const LONG = 1.9;
/** Its height: at least, up to this much more by the dune, and the share of it that is loudness. */
const HIGH = 1.3;
const HIGHER = 2;
const SWELL = 0.5;
/**
 * Clear deck between the lip (`acrossLimit`) and a dune's foot. With the widest dune its far foot
 * is at the floor sheet's edge, 42 m out.
 */
const CLEAR = 1.2;
/** Where the painted light comes from: ahead and above, as the sun stands. */
const SUNWARD = new Vector3(0.3, 0.75, -0.6).normalize();

export interface Dunes {
  readonly mesh: InstancedMesh;
  /**
   * Places the dunes for song time `t`, the rider being `s0` metres along, by ribbon `ribbon`
   * (the bass's); `light` is the section's mood, 0–1.
   */
  update(surface: Surface, ribbon: number, s0: number, t: number, light: number): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to dune `k`, the same every time. */
function grain(k: number): number {
  const v = Math.sin(k * 39.346 + 2.3) * 43758.5453;
  return v - Math.floor(v);
}

/** Half a ball of radius 1 on y = 0, in flat faces. */
function duneGeometry(shadow: Color, body: Color): BufferGeometry {
  const ball = new SphereGeometry(1, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const dune = painted(ball, shadow, body, 0.07, SUNWARD);
  if (dune !== ball) ball.dispose();
  return dune;
}

/** `shadow` and `body` are the bass's tints. */
export function createDunes(path: SpinePath, shadow: Color, body: Color): Dunes {
  const geometry = duneGeometry(shadow, body);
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

  return {
    mesh,
    update(surface, ribbon, s0, t, light) {
      mesh.count = 0;
      material.color.setScalar(0.72 + 0.28 * light);
      const loud = loudnessAt(surface, ribbon, t);
      const first = Math.ceil((s0 - BEHIND) / EVERY);
      for (let k = Math.max(0, first); k * EVERY <= s0 + AHEAD && mesh.count < MOST; k++) {
        const s = k * EVERY;
        // As far out of the sea as the bass's ribbon is risen there: none where the bass is not.
        const grown = riseAt(surface, ribbon, s);
        if (grown <= 0.02) continue;
        const side = k % 2 === 0 ? 1 : -1;
        const wide = WIDE + WIDER * grain(k);
        const across = side * (surface.tuning.acrossLimit + CLEAR + wide);
        const high = (HIGH + HIGHER * grain(k + 0.5)) * (1 - SWELL + SWELL * loud) * grown;
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        // On the deck, as high as the floor sheet draws it there.
        place
          .set(frame.x, frame.y, frame.z)
          .addScaledVector(right, across)
          .addScaledVector(up, floorAt(surface, s, across, t));
        matrix
          .makeBasis(right, up, back)
          .scale(size.set(wide, high, wide * LONG))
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
