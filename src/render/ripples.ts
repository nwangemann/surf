/**
 * Travelling ripples (ADR 15): each hard drum hit sends a ring spreading over the sea from the
 * foot of the drums' ribbon, a little ahead of the rider. One instanced draw, in the drums' glow
 * tint, added to what is under it. The rings are a function of song time: `src/core/ripple.ts`
 * says how far each has spread and how strongly it shows.
 */
import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
} from 'three';
import { distanceAt } from '../core/clock.ts';
import { hitsBefore, type LayerTrack } from '../core/layerSignal.ts';
import { createRipple, RING_SIZE, RIPPLE, rippleAt } from '../core/ripple.ts';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import { liftAt, ribbonSpanAt, type Surface } from '../core/surface.ts';
import { bent } from './bend.ts';

/** The ring's line is this share of its radius wide, and it lies this far above the sea. */
const LINE = 0.035;
const ABOVE = 0.03;

export interface Ripples {
  readonly mesh: InstancedMesh;
  /**
   * The rings of the last `update`, `RING_SIZE` numbers each (`mesh.count` of them), for the
   * ribbons to show where one passes over them: `ringLightAt` reads it.
   */
  readonly rings: Float32Array;
  /** Draws the ripples of song time `t`: those of the hits of `track`, the layer of `ribbon`. */
  update(surface: Surface, ribbon: number, track: LayerTrack, t: number): void;
  dispose(): void;
}

export function createRipples(path: SpinePath, tint: Color): Ripples {
  const geometry = new RingGeometry(1 - LINE, 1, 96).rotateX(-Math.PI / 2);
  const material = bent(
    new MeshBasicMaterial({
      color: 0xffffff,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  const mesh = new InstancedMesh(geometry, material, RIPPLE.max);
  mesh.frustumCulled = false;
  // Over the sea and the rider's shadow, under nothing else: the ribbons hide what they cover.
  mesh.renderOrder = 1;
  const black = new Color(0, 0, 0);
  for (let i = 0; i < RIPPLE.max; i++) mesh.setColorAt(i, black);
  mesh.count = 0;

  const frame = createFrame();
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const place = new Vector3();
  const size = new Vector3();
  const matrix = new Matrix4();
  const colour = new Color();
  const ripple = createRipple();
  const span = new Float32Array(2);
  const rings = new Float32Array(RIPPLE.max * RING_SIZE);

  return {
    mesh,
    rings,
    update(surface, ribbon, track, t) {
      mesh.count = 0;
      const { hits } = track;
      for (let n = hitsBefore(track, t) - 1; n >= 0 && mesh.count < RIPPLE.max; n--) {
        const at = hits[n * 2] ?? 0;
        if (t - at >= RIPPLE.life) break;
        if (!rippleAt(t - at, hits[n * 2 + 1] ?? 0, ripple)) continue;
        const s = distanceAt(surface.dist, at) + RIPPLE.ahead;
        ribbonSpanAt(surface, ribbon, s, span);
        frameAt(path, s, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        place
          .set(frame.x, frame.y, frame.z)
          .addScaledVector(right, span[0] ?? 0)
          .addScaledVector(up, ABOVE + liftAt(surface, s));
        const radius = (span[1] ?? 0) + surface.tuning.skirt + ripple.spread;
        matrix
          .makeBasis(right, up, back)
          .scale(size.set(radius, 1, radius))
          .setPosition(place);
        const k = mesh.count * RING_SIZE;
        rings[k] = s;
        rings[k + 1] = span[0] ?? 0;
        rings[k + 2] = radius;
        rings[k + 3] = ripple.alpha;
        mesh.setColorAt(mesh.count, colour.copy(tint).multiplyScalar(ripple.alpha));
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
