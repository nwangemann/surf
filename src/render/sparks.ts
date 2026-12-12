/**
 * Sparks and the contact flare of an edge slide (ADR 25): while the rider slides along an edge
 * (ADR 17), sparks are thrown back and out over the drop from where the board meets it, more and
 * further the harder the thumb leans against the edge, with a burst at the catch; a bright flare
 * marks the point of contact. Like the spray they are read from the record of where the rider has
 * just been (`src/core/trail.ts`): every spark's flight is worked out from the record it was thrown
 * at, so a frame stays a function of the ride. Off an upper rail (ADR 31) they fly off both sides.
 * Nothing in them follows the beat (ADR 15). The sparks are one instanced draw, the flare one quad
 * turned to the camera.
 */
import {
  AdditiveBlending,
  Color,
  DataTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { distanceAt } from '../core/clock.ts';
import { RIDE_RATE, type RideState } from '../core/ride.ts';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import type { Surface } from '../core/surface.ts';
import { TRAIL, trailSlot, type Trail } from '../core/trail.ts';
import { bent } from './bend.ts';

/** The most sparks drawn at once. */
const MOST = 128;
/** Sparks thrown at each record of a slide: `LEAST` with the thumb at rest, `LEAST + LEANED` at
 * the hardest lean; `BURST` at the catch. */
const LEAST = 3;
const LEANED = 8;
const BURST = 18;
/** The longest a spark lasts, in seconds, and how fast it falls, in metres a second squared. */
const LASTS = 0.42;
const FALL = 14;
/** The share of the song's forward speed a spark keeps, so it falls behind the rider. */
const CARRIED = 0.8;
/** A spark's width in metres, and how long it is drawn per metre a second it flies (a streak). */
const WIDTH = 0.06;
const STREAK = 0.045;
/** How far towards white a spark and the flare are from the ribbon's glow. */
const SPARK_WHITE = 0.7;
const FLARE_WHITE = 0.75;
/** The flare's size in metres, and how much larger it flashes at the catch, over `FLASH` s. */
const FLARE = 2;
const FLASH_GROW = 0.9;
const FLASH = 0.15;
/** How far towards the camera the flare is drawn, in metres. */
const TOWARDS = 1;
const STEP = TRAIL.every / RIDE_RATE;

export interface Sparks {
  readonly mesh: InstancedMesh;
  readonly flare: Mesh;
  /** Places the sparks for the state drawn `blend` of the way into its last step. */
  update(surface: Surface, trail: Trail, state: RideState, blend: number): void;
  /**
   * Places the flare at `contact`, turned to a camera at `facing`, at song time `t`; hidden when
   * the rider is not sliding.
   */
  placeFlare(state: RideState, trail: Trail, t: number, contact: Vector3, facing: Quaternion): void;
  dispose(): void;
}

/** A number in 0–1 that belongs to spark `j` of the record at step `tick`, the same every time. */
function grain(tick: number, j: number): number {
  const v = Math.sin(tick * 0.391 + j * 78.233) * 24634.6345;
  return v - Math.floor(v);
}

/** The flare's picture: a soft round glow with four thin rays, white, its strength in alpha. */
function flareTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = ((i + 0.5) / size) * 2 - 1;
      const v = ((j + 0.5) / size) * 2 - 1;
      const r = Math.hypot(u, v);
      const glow = Math.max(0, 1 - r) ** 2.2;
      const ray = Math.max(0, 1 - r) * (Math.exp(-Math.abs(u) * 28) + Math.exp(-Math.abs(v) * 28));
      const a = Math.min(1, glow + 0.8 * ray);
      const at = (j * size + i) * 4;
      data[at] = 255;
      data[at + 1] = 255;
      data[at + 2] = 255;
      data[at + 3] = Math.round(a * 255);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.needsUpdate = true;
  return texture;
}

/**
 * `glows` are the ribbons' glow colours, by ribbon; `calm` throws half as many sparks, for a player
 * who asked for less motion, and along an upper rail, ground for seconds at a time, a third of that.
 */
export function createSparks(path: SpinePath, glows: readonly Color[], calm: boolean): Sparks {
  const geometry = new OctahedronGeometry(1, 0);
  const material = bent(
    new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const mesh = new InstancedMesh(geometry, material, MOST);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 2;
  // Each ribbon's spark and flare colour, its glow lit towards white.
  const white = new Color(1, 1, 1);
  const sparkColours = glows.map((glow) => glow.clone().lerp(white, SPARK_WHITE));
  const flareColours = glows.map((glow) => glow.clone().lerp(white, FLARE_WHITE));
  const lit = new Color();
  // Every instance has a colour from the start, so the shader is built with them.
  for (let k = 0; k < MOST; k++) mesh.setColorAt(k, white);

  const texture = flareTexture();
  const flareMaterial = bent(
    new MeshBasicMaterial({
      map: texture,
      color: 0xffffff,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const flare = new Mesh(new PlaneGeometry(1, 1), flareMaterial);
  flare.matrixAutoUpdate = false;
  flare.frustumCulled = false;
  flare.renderOrder = 3;
  flare.visible = false;

  const frame = createFrame();
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const place = new Vector3();
  const flight = new Vector3();
  const across = new Vector3();
  const along = new Vector3();
  const size = new Vector3();
  const matrix = new Matrix4();
  const keep = calm ? 0.5 : 1;
  const railKeep = calm ? 1 / 3 : 1;

  return {
    mesh,
    flare,
    update(surface, trail, state, blend) {
      mesh.count = 0;
      const now = (state.tick - 1 + blend) / RIDE_RATE;
      for (let i = 0; i < TRAIL.samples - 1 && mesh.count < MOST; i++) {
        const a = trailSlot(trail, i, state.tick);
        if (a < 0) break;
        const tick = trail.tick[a] ?? 0;
        if (now - tick / RIDE_RATE > LASTS + STEP) break;
        const side = trail.slide[a] ?? 0;
        if (side === 0) continue;
        const b = trailSlot(trail, i + 1, state.tick);
        const caught = b < 0 || trail.slide[b] === 0;
        const lean = trail.lean[a] ?? 0;
        const ribbon = trail.slideRibbon[a] ?? 0;
        // Off an upper rail (ADR 31) they fly off both sides of it, from its top.
        const rail = trail.upper[a] === 1;
        const colour = sparkColours[ribbon] ?? white;
        const sparks = Math.round(
          (caught ? BURST : (LEAST + LEANED * lean) * (rail ? railKeep : 1)) * keep,
        );
        const hard = caught ? 1.4 : 0.6 + 0.8 * lean;
        const xa = trail.x[a] ?? 0;
        const ya = trail.y[a] ?? 0;
        const xb = b < 0 ? xa : (trail.x[b] ?? 0);
        const yb = b < 0 ? ya : (trail.y[b] ?? 0);
        for (let j = 0; j < sparks && mesh.count < MOST; j++) {
          // Thrown at a moment between the record before and this one (a burst all at the catch).
          const g = caught ? 0 : grain(tick, j);
          const born = (tick - g * TRAIL.every) / RIDE_RATE;
          const age = now - born;
          const lasts = LASTS * (0.55 + 0.45 * grain(tick, j + 13));
          if (age < 0 || age > lasts) continue;
          const way = rail && j % 2 === 1 ? -side : side;
          const out = way * (1.2 + 4 * grain(tick, j + 29)) * hard;
          const rise = (0.8 + 2.6 * grain(tick, j + 41)) * hard;
          const kick = (1 + 3 * grain(tick, j + 53)) * hard;
          const x0 = xa + (xb - xa) * g + (rail ? 0 : side * 0.12);
          const y0 = ya + (yb - ya) * g + 0.05;
          const s0 = distanceAt(surface.dist, born);
          const speed = (distanceAt(surface.dist, born + 0.1) - s0) * 10;
          frameAt(path, s0 + speed * CARRIED * age, frame);
          right.set(frame.rx, 0, frame.rz);
          back.set(-frame.fx, -frame.fy, -frame.fz);
          up.crossVectors(back, right);
          const fall = rise - FALL * age;
          place
            .set(frame.x, frame.y, frame.z)
            .addScaledVector(right, x0 + out * age)
            .addScaledVector(up, y0 + rise * age - (FALL / 2) * age * age)
            .addScaledVector(back, kick * age);
          // Streaked along its flight as the rider sees it.
          flight
            .set(0, 0, 0)
            .addScaledVector(right, out)
            .addScaledVector(up, fall)
            .addScaledVector(back, kick + speed * (1 - CARRIED));
          const fast = flight.length();
          if (fast < 1e-3) continue;
          flight.multiplyScalar(1 / fast);
          across.crossVectors(flight, up);
          if (across.lengthSq() < 0.01) across.crossVectors(flight, right);
          across.normalize();
          along.crossVectors(across, flight);
          const fade = 1 - age / lasts;
          const wide = WIDTH * (0.6 + 0.4 * fade);
          const long = Math.min(0.9, Math.max(0.12, fast * STREAK));
          matrix
            .makeBasis(across, flight, along)
            .scale(size.set(wide, long, wide))
            .setPosition(place);
          lit.copy(colour).multiplyScalar(0.35 + 0.65 * fade);
          mesh.setColorAt(mesh.count, lit);
          mesh.setMatrixAt(mesh.count++, matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    placeFlare(state, trail, t, contact, facing) {
      flare.visible = state.slide !== 0;
      if (!flare.visible) return;
      const newest = trailSlot(trail, 0, state.tick);
      const lean = newest >= 0 && trail.slide[newest] !== 0 ? (trail.lean[newest] ?? 0) : 0;
      const since = t - state.slideAt;
      const flash = since < FLASH ? 1 + FLASH_GROW * (1 - Math.max(0, since) / FLASH) : 1;
      const flicker = 0.88 + 0.12 * grain(state.tick, 7);
      const big = FLARE * (0.7 + 0.45 * lean) * flash * flicker;
      flareMaterial.color.copy(flareColours[state.slideRibbon] ?? white);
      // Drawn a little towards the camera, so the board and the edge do not cut it, while what
      // stands in front of the rider still hides it.
      place.set(0, 0, 1).applyQuaternion(facing).multiplyScalar(TOWARDS).add(contact);
      matrix.compose(place, facing, size.set(big, big, big));
      flare.matrix.copy(matrix);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      flare.geometry.dispose();
      flareMaterial.dispose();
      texture.dispose();
    },
  };
}
