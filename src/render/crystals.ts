/**
 * The synth's crystals (ADR 12): clusters of tall crystal standing far out on either side of the
 * ribbons, on the bowl's deck beyond its lip (ADR 19), each sending a beam of light straight up. They stand at fixed places along
 * the path, in the far distance and the air. A cluster is as far out of the sea as the synth's
 * ribbon is risen at that place along the path, and all of them stand taller the louder the synth
 * is as a mean; nothing in them follows a single note (ADR 15). One instanced draw, unlit: the
 * light is painted into the faces, so the beams glow.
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
import { floorAt, loudnessAt, riseAt, type Surface } from '../core/surface.ts';
import { bent } from './bend.ts';
import { painted } from './painted.ts';

/** Metres along the path from one cluster to the next (they alternate sides), and the reach drawn. */
const EVERY = 14;
const BEHIND = 14;
const AHEAD = 196;
const MOST = Math.ceil((BEHIND + AHEAD) / EVERY) + 1;
/**
 * How far from the middle of the path a cluster stands: at least, and up to this much more. All on
 * the deck, which runs flat from the lip at 26 m (`acrossLimit`) to the floor sheet's edge at 42 m.
 */
const OUT = 30;
const SPREAD = 8;
/** A cluster's height in metres: at least, up to this much more by the cluster, and when loud. */
const TALL = 15;
const TALLER = 13;
const SWELL = 0.35;
/** The beam's height as a multiple of the cluster's, and its width as a share of it. */
const BEAM = 5;
const BEAM_WIDE = 0.026;
/** Where the painted light comes from: ahead and above, as the sun stands. */
const SUNWARD = new Vector3(0.45, 0.55, -0.7).normalize();

export interface Crystals {
  readonly mesh: InstancedMesh;
  /**
   * Places the clusters for song time `t`, the rider being `s0` metres along, by ribbon `ribbon`;
   * `light` is the section's mood, 0–1.
   */
  update(surface: Surface, ribbon: number, s0: number, t: number, light: number): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to cluster `k`, the same every time. */
function grain(k: number): number {
  const v = Math.sin(k * 78.233 + 1.7) * 43758.5453;
  return v - Math.floor(v);
}

/** One six-sided crystal standing on y = 0, `high` tall and `wide` across, with a pointed top. */
function shard(high: number, wide: number): BufferGeometry {
  const point = wide * 1.4;
  const parts = [
    new CylinderGeometry(wide / 2, wide * 0.36, high - point, 6, 1, true).translate(
      0,
      (high - point) / 2,
      0,
    ),
    new CylinderGeometry(0, wide / 2, point, 6, 1, true).translate(0, high - point / 2, 0),
  ];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** One cluster 1 tall on y = 0: a tall crystal, three lesser ones leaning from its foot, a beam. */
function clusterGeometry(shadow: Color, body: Color, glow: Color): BufferGeometry {
  const white = new Color(1, 1, 1);
  const beam = glow.clone().lerp(white, 0.3);
  const parts = [
    painted(shard(1, 0.3), shadow, body, 0.1, SUNWARD),
    painted(shard(0.62, 0.22).rotateZ(0.42).translate(-0.08, 0, 0.06), shadow, body, 0.1, SUNWARD),
    painted(shard(0.48, 0.2).rotateZ(-0.5).rotateY(0.9), shadow, body, 0.1, SUNWARD),
    painted(shard(0.34, 0.18).rotateX(0.55).translate(0.06, 0, 0.08), shadow, glow, 0.1, SUNWARD),
    painted(
      new CylinderGeometry(BEAM_WIDE * 0.3, BEAM_WIDE, BEAM, 4, 1, true).translate(
        0,
        0.95 + BEAM / 2,
        0,
      ),
      beam,
      beam,
      0,
    ),
  ];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** `shadow`, `body` and `glow` are the synth's tints. */
export function createCrystals(path: SpinePath, shadow: Color, body: Color, glow: Color): Crystals {
  const geometry = clusterGeometry(shadow, body, glow);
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

  return {
    mesh,
    update(surface, ribbon, s0, t, light) {
      mesh.count = 0;
      material.color.setScalar(0.72 + 0.28 * light);
      const loud = loudnessAt(surface, ribbon, t);
      const first = Math.ceil((s0 - BEHIND) / EVERY);
      for (let k = Math.max(0, first); k * EVERY <= s0 + AHEAD && mesh.count < MOST; k++) {
        const s = k * EVERY;
        // As far out of the sea as the ribbon is risen there: none where the synth is not.
        const grown = riseAt(surface, ribbon, s);
        if (grown <= 0.02) continue;
        const side = k % 2 === 0 ? 1 : -1;
        const across = side * (OUT + SPREAD * grain(k));
        const high = (TALL + TALLER * grain(k + 0.5)) * (1 - SWELL + SWELL * loud) * grown;
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        // Standing on the deck, as high as the floor sheet draws it there.
        place
          .set(frame.x, frame.y, frame.z)
          .addScaledVector(right, across)
          .addScaledVector(up, floorAt(surface, s, across, t));
        matrix
          .makeBasis(right, up, back)
          .multiply(turn.makeRotationY(grain(k + 0.25) * 6.283))
          .scale(size.setScalar(high))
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
