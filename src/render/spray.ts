/**
 * Spray (ADR 13): drops of water thrown up where the rider comes down onto a surface, by how hard
 * they meet it, a smaller burst where they leave one, over a crest, off an edge or by a pop, and a
 * fan thrown off the board's outer edge while they carve hard across a surface (not where they
 * come down onto an edge or slide along it, which throws sparks instead, `sparks.ts`). It is read from the record of where the rider has just been (`src/core/trail.ts`): each change
 * between surface and air in it is a burst, and every drop's flight is worked out from that
 * moment, so a frame stays a function of the ride. One instanced draw.
 */
import {
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  Vector3,
  type Color,
} from 'three';
import { distanceAt } from '../core/clock.ts';
import { RIDE_RATE, type RideState } from '../core/ride.ts';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import type { Surface } from '../core/surface.ts';
import { TRAIL, trailSlot, type Trail } from '../core/trail.ts';
import { bent } from './bend.ts';

/** Drops in the largest burst, and the most drawn at once. */
const DROPS = 16;
const MOST = DROPS * 10;
/** Seconds a drop lasts, and how fast it falls, in metres a second squared. */
const LASTS = 0.75;
const FALL = 11;
/** The meeting speed (landing) or leaving speed (take-off) below which there is no burst, and at
 * which it is whole, in metres a second. */
const LEAST = 1.2;
const WHOLE = 7;
/** A take-off's burst as a share of a landing's. */
const LEAVING = 0.45;
/** The share of the song's forward speed the drops keep, so they fall behind the rider. */
const CARRIED = 0.72;
/**
 * A carve throws a fan from the sideways speed `CARVE_LEAST`, in metres a second, and the most at
 * `CARVE_WHOLE`: up to `CARVE_DROPS` drops from each record of the trail, lasting `CARVE_LASTS`
 * seconds, smaller than a landing's.
 */
const CARVE_LEAST = 4;
const CARVE_WHOLE = 8.5;
const CARVE_DROPS = 3;
const CARVE_LASTS = 0.42;
const CARVE_SIZE = 0.7;
/** A drop's size in metres. */
const SIZE = 0.11;
const STEP = TRAIL.every / RIDE_RATE;

export interface Spray {
  readonly mesh: InstancedMesh;
  /** Places the drops for the state drawn `blend` of the way into its last step. */
  update(surface: Surface, trail: Trail, state: RideState, blend: number): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to drop `j` of the burst at step `tick`, the same every time. */
function grain(tick: number, j: number): number {
  const v = Math.sin(tick * 0.618 + j * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

/** `colour` is the foam's. */
export function createSpray(path: SpinePath, colour: Color): Spray {
  const geometry = new OctahedronGeometry(1, 0);
  const material = bent(new MeshBasicMaterial({ color: colour }));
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
    update(surface, trail, state, blend) {
      mesh.count = 0;
      const now = state.tick - 1 + blend;
      for (let i = 0; i < TRAIL.samples - 1 && mesh.count < MOST; i++) {
        const a = trailSlot(trail, i, state.tick);
        const b = trailSlot(trail, i + 1, state.tick);
        if (a < 0 || b < 0) break;
        const tick = trail.tick[a] ?? 0;
        const age = (now - tick) / RIDE_RATE;
        if (age > LASTS) break;
        if (age < 0) continue;
        const vx = ((trail.x[a] ?? 0) - (trail.x[b] ?? 0)) / STEP;
        // Coming down onto an edge to slide on it throws sparks instead (ADR 25).
        const burst = trail.ground[a] !== trail.ground[b] && trail.slide[a] === 0;
        const landed = trail.ground[a] === 1;
        let strength = 0;
        let lasts = LASTS;
        if (burst) {
          const vy = ((trail.y[a] ?? 0) - (trail.y[b] ?? 0)) / STEP;
          // A landing is as hard as the fall; a leaving as the speed it went up or across with.
          const hard = landed ? -vy : Math.max(vy, Math.abs(vx));
          strength = Math.min(1, (hard - LEAST) / (WHOLE - LEAST)) * (landed ? 1 : LEAVING);
        } else if (landed && age < CARVE_LASTS && trail.slide[a] === 0) {
          // On the surface at both records: a carve, as hard as the speed across. Not on an
          // edge slide, which throws sparks instead (ADR 25).
          strength = Math.min(1, (Math.abs(vx) - CARVE_LEAST) / (CARVE_WHOLE - CARVE_LEAST));
          lasts = CARVE_LASTS;
        }
        if (strength <= 0) continue;
        const t0 = tick / RIDE_RATE;
        const s0 = distanceAt(surface.dist, t0);
        const speed = (distanceAt(surface.dist, t0 + 0.1) - s0) * 10;
        frameAt(path, s0 + speed * CARRIED * age, frame);
        right.set(frame.rx, 0, frame.rz);
        back.set(-frame.fx, -frame.fy, -frame.fz);
        up.crossVectors(back, right);
        const floor = trail.floor[a] ?? 0;
        const drops = Math.ceil((burst ? DROPS : CARVE_DROPS) * strength);
        // A carve's fan goes to the outside of the turn: away from where the board is heading.
        const out = vx > 0 ? -1 : 1;
        for (let j = 0; j < drops && mesh.count < MOST; j++) {
          const side = burst
            ? (grain(tick, j) * 2 - 1) * (1.2 + 3.2 * strength) + vx * 0.35
            : out * (0.4 + grain(tick, j)) * (1.6 + 2.6 * strength);
          const rise = burst
            ? (0.5 + grain(tick, j + 31)) * (1.6 + 3.4 * strength)
            : (0.5 + grain(tick, j + 31)) * (1.1 + 1.5 * strength);
          const along = (grain(tick, j + 67) - 0.5) * 2.4;
          const high = floor + 0.1 + rise * age - (FALL / 2) * age * age;
          if (high < floor) continue;
          const small =
            SIZE * (burst ? 1 : CARVE_SIZE) * (0.6 + 0.8 * grain(tick, j + 97)) * (1 - age / lasts);
          place
            .set(frame.x, frame.y, frame.z)
            .addScaledVector(right, (trail.x[a] ?? 0) + side * age)
            .addScaledVector(up, high)
            .addScaledVector(back, along * age);
          matrix
            .makeBasis(right, up, back)
            .scale(size.set(small, small * 1.5, small))
            .setPosition(place);
          mesh.setMatrixAt(mesh.count++, matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
