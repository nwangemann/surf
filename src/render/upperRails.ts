/**
 * The upper rails (ADR 31): a round grind surface floating `upperGap` above its ribbon, drawn as
 * part of its instrument. It is polished steel (ADR 33, amendment), near white whatever the
 * theme, so it reads apart from every ribbon: a white stripe along its top, a dark steel underside
 * so it stands out against a pale sky, white-hot where the rider grinds it. Nothing holds it up;
 * its height reads from a soft line of shadow it lays on its ribbon's top straight under it, and
 * from its ends rising out of the ribbon.
 *
 * One sheet for every rail in view and one for their shadow lines, on the ribbons' own rows,
 * rewritten each frame since the rails breathe with their ribbons. A frame is a function of
 * course, song time and state, and drawing one allocates nothing.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
} from 'three';
import { createFrame, frameAt, type SpinePath } from '../core/spine.ts';
import { ribbonHeightAt, type Surface } from '../core/surface.ts';
import { upperAt, upperRiseAt, type UpperRail } from '../core/upper.ts';
import { BEND_GLSL, bendUniform } from './bend.ts';
import type { WaterWorld } from './water.ts';

/** Points round the rail, and its radius in metres; thicker with distance so it does not thin to
 * nothing far ahead. */
const AROUND = 8;
const RADIUS = 0.22;
const RADIUS_FAR = 0.003;
/** The shadow line's half-width in metres, how dark it is at its middle, and how far above the
 * ribbon's top it is laid so the water does not cut it. */
const SHADOW_HALF = 0.9;
const SHADOW_DARK = 0.75;
const SHADOW_LIFT = 0.04;
/** Columns across the shadow line. */
const SHADOW_COLS = 5;

export interface UpperRailLook {
  readonly rail: Mesh;
  readonly shadow: Mesh;
  /**
   * Draws the rails of `rails` on `rows` rows one metre apart from `first` metres along, the rider
   * `s0` metres along at song time `t`. `grinding` is the rail the rider is on (−1 none) and
   * `hotAt(s, x)` how hot the rail is `s` metres along and `x` across, 0–1.
   */
  update(
    surface: Surface,
    rails: readonly UpperRail[],
    first: number,
    s0: number,
    t: number,
    grinding: number,
    hotAt: (s: number, x: number) => number,
  ): void;
  dispose(): void;
}

const RAIL_VERTEX = /* glsl */ `
attribute vec3 glow;
attribute vec3 ink;
attribute float light;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vGlow;
varying vec3 vInk;
varying float vLight;
${BEND_GLSL}
void main() {
  vGlow = glow;
  vInk = ink;
  vLight = light;
  vNormal = normalMatrix * normal;
  vec4 mv = bendView(modelViewMatrix * vec4(position, 1.0));
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const RAIL_FRAGMENT = /* glsl */ `
uniform float uLight;
uniform float uSaturation;
uniform vec3 uSun;
uniform vec3 uUp;
uniform vec3 uFarColour;
uniform float uNear;
uniform float uFar;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vGlow;
varying vec3 vInk;
varying float vLight;
void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(-vView);
  // Polished steel (ADR 33, amendment): near white in every theme, so it reads apart from every
  // ribbon. Its top reflects a little of the world's far colour, never its instrument's.
  float top = dot(n, uUp);
  vec3 steel = vec3(0.78, 0.8, 0.84);
  vec3 colour = mix(steel, steel * (0.55 + 0.6 * uFarColour), 0.35 * smoothstep(-0.2, 0.8, top));
  colour *= 0.7 + 0.3 * top;
  float stripe = smoothstep(0.55, 0.85, top);
  colour = mix(colour, vec3(1.0), stripe * 0.85);
  colour += pow(max(dot(reflect(-uSun, n), toEye), 0.0), 24.0) * 0.6;
  // White-hot under the rider, with a hint of its ribbon's light, like the sparks.
  colour = mix(colour, vec3(1.25, 1.15, 0.95) + vGlow * 0.25, vLight);
  // A dark steel underside, the outline a rider sees from behind, so it stands out against a
  // pale sky. (Seen along its length every point of a rail is at its outline, so the dark goes by
  // how far round it the point is, not by the view.)
  vec3 under = vec3(0.1, 0.11, 0.13) + vInk * 0.06;
  colour = mix(colour, under, (1.0 - smoothstep(0.15, 0.4, top)) * (1.0 - 0.6 * vLight));
  colour *= 0.8 + 0.2 * uLight;
  colour = mix(colour, uFarColour, smoothstep(uNear, uFar, -vView.z));
  float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = mix(vec3(grey), colour, 0.6 + 0.4 * uSaturation);
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}
`;

const SHADOW_VERTEX = /* glsl */ `
attribute vec3 ink;
attribute float dark;
varying vec3 vInk;
varying float vDark;
varying float vDepth;
${BEND_GLSL}
void main() {
  vInk = ink;
  vDark = dark;
  vec4 mv = bendView(modelViewMatrix * vec4(position, 1.0));
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const SHADOW_FRAGMENT = /* glsl */ `
uniform float uNear;
uniform float uFar;
varying vec3 vInk;
varying float vDark;
varying float vDepth;
void main() {
  float fade = 1.0 - smoothstep(uNear, uFar, vDepth);
  gl_FragColor = vec4(vInk * 0.3, vDark * fade);
  #include <colorspace_fragment>
}
`;

/** A grid's triangles: `rows` × `cols` points, closed round when `round`. */
function gridIndex(rows: number, cols: number, round: boolean): Uint16Array {
  const wide = round ? cols : cols - 1;
  const index = new Uint16Array((rows - 1) * wide * 6);
  let n = 0;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j < wide; j++) {
      const a = i * cols + j;
      const a1 = i * cols + ((j + 1) % cols);
      index[n++] = a;
      index[n++] = a + cols;
      index[n++] = a1;
      index[n++] = a1;
      index[n++] = a + cols;
      index[n++] = a1 + cols;
    }
  }
  return index;
}

/**
 * `glows` and `inks` are each ribbon's light and shadow tints, by ribbon; `world` the water's
 * shared uniforms, so a rail is lit, dimmed and fogged as the water is.
 */
export function createUpperRails(
  path: SpinePath,
  rows: number,
  glows: readonly Color[],
  inks: readonly Color[],
  world: WaterWorld,
): UpperRailLook {
  const count = rows * AROUND;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const glowTints = new Float32Array(count * 3);
  const inkTints = new Float32Array(count * 3);
  const lights = new Float32Array(count);
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(normals, 3).setUsage(DynamicDrawUsage);
  const glow = new BufferAttribute(glowTints, 3).setUsage(DynamicDrawUsage);
  const ink = new BufferAttribute(inkTints, 3).setUsage(DynamicDrawUsage);
  const light = new BufferAttribute(lights, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('glow', glow);
  geometry.setAttribute('ink', ink);
  geometry.setAttribute('light', light);
  geometry.setIndex(new BufferAttribute(gridIndex(rows, AROUND, true), 1));
  const material = new ShaderMaterial({
    uniforms: {
      uLight: world.uLight,
      uSaturation: world.uSaturation,
      uSun: world.uSun,
      uUp: world.uUp,
      uFarColour: world.uFarColour,
      uNear: world.uNear,
      uFar: world.uFar,
      uBend: bendUniform,
    },
    vertexShader: RAIL_VERTEX,
    fragmentShader: RAIL_FRAGMENT,
  });
  const rail = new Mesh(geometry, material);
  rail.frustumCulled = false;
  rail.visible = false;

  const shadowCount = rows * SHADOW_COLS;
  const shadowPositions = new Float32Array(shadowCount * 3);
  const shadowInks = new Float32Array(shadowCount * 3);
  const darks = new Float32Array(shadowCount);
  const shadowGeometry = new BufferGeometry();
  const shadowPosition = new BufferAttribute(shadowPositions, 3).setUsage(DynamicDrawUsage);
  const shadowInk = new BufferAttribute(shadowInks, 3).setUsage(DynamicDrawUsage);
  const dark = new BufferAttribute(darks, 1).setUsage(DynamicDrawUsage);
  shadowGeometry.setAttribute('position', shadowPosition);
  shadowGeometry.setAttribute('ink', shadowInk);
  shadowGeometry.setAttribute('dark', dark);
  shadowGeometry.setIndex(new BufferAttribute(gridIndex(rows, SHADOW_COLS, false), 1));
  const shadowMaterial = new ShaderMaterial({
    uniforms: { uNear: world.uNear, uFar: world.uFar, uBend: bendUniform },
    vertexShader: SHADOW_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const shadow = new Mesh(shadowGeometry, shadowMaterial);
  shadow.frustumCulled = false;
  shadow.visible = false;
  // After the water, before the rider's own shadow and the sparks.
  shadow.renderOrder = 1;

  // Each point's angle round the rail, found once.
  const cos = Float32Array.from({ length: AROUND }, (_, j) => Math.cos((2 * Math.PI * j) / AROUND));
  const sin = Float32Array.from({ length: AROUND }, (_, j) => Math.sin((2 * Math.PI * j) / AROUND));
  const frame = createFrame();
  const line = new Float32Array(2);
  // Which rows were written this frame: the rest are folded onto a written neighbour.
  const written = new Uint8Array(rows);

  /** Copies row `from` of both sheets over row `to`, so the triangles between them are empty. */
  const fold = (to: number, from: number) => {
    positions.copyWithin(to * AROUND * 3, from * AROUND * 3, (from + 1) * AROUND * 3);
    shadowPositions.copyWithin(
      to * SHADOW_COLS * 3,
      from * SHADOW_COLS * 3,
      (from + 1) * SHADOW_COLS * 3,
    );
    darks.fill(0, to * SHADOW_COLS, (to + 1) * SHADOW_COLS);
  };

  return {
    rail,
    shadow,
    update(surface, rails, first, s0, t, grinding, hotAt) {
      written.fill(0);
      let any = -1;
      let index = 0;
      for (let i = 0; i < rows; i++) {
        const row = first + i;
        // The rail on this row, or one that starts within this row or ended within the last: those
        // rows are drawn at its very end, so its ends close where they sink into the ribbon.
        while (index < rails.length && (rails[index]?.s1 ?? 0) < row - 1) index++;
        const r = rails[index];
        if (!r || r.s0 >= row + 1) continue;
        const s = row < r.s0 ? r.s0 : row > r.s1 ? r.s1 : row;
        const end = s === r.s0 || s === r.s1;
        upperAt(surface, r, s, s0, t, line);
        const x = line[0] ?? 0;
        const y = line[1] ?? 0;
        const tint = glows[r.ribbon];
        const shade = inks[r.ribbon];
        frameAt(path, s, frame);
        const rx = frame.rx;
        const rz = frame.rz;
        // Up is back × right, with back = −forward and right level.
        const ux = -frame.fy * rz;
        const uy = frame.fx * rz - frame.fz * rx;
        const uz = frame.fy * rx;
        const radius = end ? 0 : RADIUS + RADIUS_FAR * Math.max(0, s - s0);
        // Its top is the line the rider stands on.
        const cy = y - radius;
        const hot = index === grinding ? hotAt(s, x) : 0;
        for (let j = 0; j < AROUND; j++) {
          const p = i * AROUND + j;
          const v = p * 3;
          const nx = rx * (cos[j] ?? 0) + ux * (sin[j] ?? 0);
          const ny = uy * (sin[j] ?? 0);
          const nz = rz * (cos[j] ?? 0) + uz * (sin[j] ?? 0);
          positions[v] = frame.x + rx * x + ux * cy + nx * radius;
          positions[v + 1] = frame.y + uy * cy + ny * radius;
          positions[v + 2] = frame.z + rz * x + uz * cy + nz * radius;
          normals[v] = nx;
          normals[v + 1] = ny;
          normals[v + 2] = nz;
          glowTints[v] = tint?.r ?? 1;
          glowTints[v + 1] = tint?.g ?? 1;
          glowTints[v + 2] = tint?.b ?? 1;
          inkTints[v] = shade?.r ?? 0;
          inkTints[v + 1] = shade?.g ?? 0;
          inkTints[v + 2] = shade?.b ?? 0;
          lights[p] = hot;
        }
        // The shadow line on the ribbon's top straight under it, as dark as the rail stands up.
        const stands = upperRiseAt(r, s);
        for (let j = 0; j < SHADOW_COLS; j++) {
          const p = i * SHADOW_COLS + j;
          const v = p * 3;
          const u = (2 * j) / (SHADOW_COLS - 1) - 1;
          const sx = x + u * SHADOW_HALF;
          const sy = ribbonHeightAt(surface, r.ribbon, s, sx, s0, t) + SHADOW_LIFT;
          shadowPositions[v] = frame.x + rx * sx + ux * sy;
          shadowPositions[v + 1] = frame.y + uy * sy;
          shadowPositions[v + 2] = frame.z + rz * sx + uz * sy;
          shadowInks[v] = shade?.r ?? 0;
          shadowInks[v + 1] = shade?.g ?? 0;
          shadowInks[v + 2] = shade?.b ?? 0;
          darks[p] = SHADOW_DARK * stands * (1 - u * u);
        }
        written[i] = 1;
        if (any < 0) any = i;
      }
      rail.visible = any >= 0;
      shadow.visible = any >= 0;
      if (any < 0) return;
      // Rows with no rail fold onto the written row before them (or, before the first, after).
      for (let i = 0; i < rows; i++) {
        if (written[i] === 1) continue;
        fold(i, i < any ? any : i - 1);
      }
      position.needsUpdate = true;
      normal.needsUpdate = true;
      glow.needsUpdate = true;
      ink.needsUpdate = true;
      light.needsUpdate = true;
      shadowPosition.needsUpdate = true;
      shadowInk.needsUpdate = true;
      dark.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
    },
  };
}
