/**
 * The guitar's vines (ADR 12): arches of vine over its ribbon, rooted in the sea on either side,
 * with leaves along them and a flower at the crown and at each foot. They stand at fixed places
 * along the path, so riding under them shows the speed. An arch is as grown as the ribbon under
 * it is risen, and all of them stand a little taller the louder the guitar is as a mean; nothing
 * in them follows a single note (ADR 15). One instanced draw.
 */
import {
  BufferAttribute,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  OctahedronGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import { loudnessAt, ribbonHeightAt, ribbonSpanAt, riseAt, type Surface } from '../core/surface.ts';
import { bent } from './bend.ts';

/** Metres along the path from one arch to the next, and how far behind and ahead they are drawn. */
const EVERY = 24;
const BEHIND = 24;
const AHEAD = 176;
const MOST = Math.ceil((BEHIND + AHEAD) / EVERY) + 1;
/** An arch's feet stand this far outside the ribbon's skirt. */
const OUTSIDE = 0.7;
/** Its crown is this far above the ribbon's top, so that the camera passes under it; more when loud. */
const CLEAR = 9;
const SWELL = 1.5;
/** The vine's thickness as a share of the arch's size, and how many leaves it carries. */
const VINE = 0.028;
const LEAVES = 11;

export interface VineArches {
  readonly mesh: InstancedMesh;
  /** Places the arches for song time `t`, the rider being `s0` metres along: over ribbon `ribbon`. */
  update(surface: Surface, ribbon: number, s0: number, t: number): void;
  dispose(): void;
}

/** `geometry` with every point in one colour. */
function tinted(geometry: BufferGeometry, colour: Color): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = plain.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([colour.r, colour.g, colour.b], i * 3);
  plain.setAttribute('color', new BufferAttribute(colours, 3));
  return plain;
}

/**
 * One arch, a half circle of radius 1 standing on y = 0 across x: the vine in `vine`, its leaves
 * in `leaf` and its three flowers in `flower`.
 */
function archGeometry(vine: Color, leaf: Color, flower: Color): BufferGeometry {
  const parts = [tinted(new TorusGeometry(1, VINE, 5, 32, Math.PI), vine)];
  for (let i = 0; i < LEAVES; i++) {
    // Leaves alternate between the two sides of the vine, and lie along it.
    const angle = ((i + 1) / (LEAVES + 1)) * Math.PI;
    const side = i % 2 === 0 ? 1 : -1;
    parts.push(
      tinted(
        new OctahedronGeometry(0.13)
          .scale(0.5, 1, 0.3)
          .rotateX(side * 0.9)
          .rotateZ(angle)
          .translate(Math.cos(angle), Math.sin(angle), side * 0.07),
        leaf,
      ),
    );
  }
  for (const angle of [0.1, Math.PI / 2, Math.PI - 0.1]) {
    parts.push(
      tinted(
        new IcosahedronGeometry(angle === Math.PI / 2 ? 0.15 : 0.11, 0)
          .scale(1, 0.7, 1)
          .rotateZ(angle - Math.PI / 2)
          .translate(Math.cos(angle) * 1.02, Math.sin(angle) * 1.02, 0),
        flower,
      ),
    );
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** `vine`, `leaf` and `flower` are the guitar's shadow, body and glow tints. */
export function createVineArches(
  path: SpinePath,
  vine: Color,
  leaf: Color,
  flower: Color,
): VineArches {
  const geometry = archGeometry(vine, leaf, flower);
  const material = bent(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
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
    update(surface, ribbon, s0, t) {
      mesh.count = 0;
      const loud = loudnessAt(surface, ribbon, t);
      const first = Math.ceil((s0 - BEHIND) / EVERY) * EVERY;
      for (let s = Math.max(0, first); s <= s0 + AHEAD && mesh.count < MOST; s += EVERY) {
        // As grown as the ribbon is risen there: none where the guitar is not.
        const grown = riseAt(surface, ribbon, s);
        if (grown <= 0.02) continue;
        ribbonSpanAt(surface, ribbon, s, span);
        const centre = span[0] ?? 0;
        // The ribbon's own top at rest, so that an arch does not bob as the rider nears it.
        const top = ribbonHeightAt(surface, ribbon, s, centre, s + 1e6, 0);
        const wide = (span[1] ?? 0) + surface.tuning.skirt + OUTSIDE;
        const high = (top + CLEAR + SWELL * loud) * grown;
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        place.set(frame.x, frame.y, frame.z).addScaledVector(right, centre);
        matrix
          .makeBasis(right, up, back)
          .scale(size.set(wide, high, (wide + high) / 2))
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
