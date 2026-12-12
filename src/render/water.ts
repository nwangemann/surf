/**
 * The water every surface is made of (ADR 9, ADR 13): one shader, worn by each instrument's
 * ribbon in that instrument's tints and by the sea in nobody's.
 *
 * - Two tints flow slowly through each other, with streaks fixed to the water that carry the speed.
 * - Light from the sky and from the low sun ahead, with a sheen on what faces it: it is what makes
 *   a crest and a swell read as shape.
 * - Foam along a ribbon's edges and wherever a surface meets the sea, so a ribbon rising out of
 *   the water or tapering back into it is seen doing so; the sides between are in shadow.
 * - A ribbon's lighter tint wherever its `light` says: under the rider, and where a ripple passes.
 * - A rail along the corner of every edge a rider could slide (ADR 25), as strong as its `rail`
 *   says: a pale line on the corner with a band of ink under it, hot where the rider's light is.
 *
 * Nothing in it moves to the beat (ADR 15): its only clock is song time, running slowly. A frame
 * is a function of song time and place, so a frozen frame is exact.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { BEND_GLSL, bendUniform } from './bend.ts';

export interface WaterTints {
  /** The two tints that flow through each other, the sides' shadow and the light it can take on. */
  readonly deep: Color;
  readonly body: Color;
  readonly shadow: Color;
  readonly glow: Color;
  readonly foam: Color;
  /** How much foam gathers at its edges and its waterline, 0–1: none on the sea. */
  readonly foaming: number;
  /** How strongly the streaks and the marks across it show, 0–1. */
  readonly marks: number;
  /**
   * The bowl (ADR 19), worn by the floor alone: metres across of the wall's foot (`x`) and of its
   * lip (`y`), the same on both sides. The wall lightens towards the lip, the lip is a pale line,
   * and the deck beyond is plain. Kept by reference, so the renderer can move it. None if left out.
   */
  readonly bowl?: Vector2;
}

/** What every surface shares: one set of uniforms, set once a frame. */
export interface WaterWorld {
  readonly uTime: { value: number };
  readonly uLight: { value: number };
  readonly uSaturation: { value: number };
  /** Where the sun is and which way is up, both as the camera sees them. */
  readonly uSun: { value: Vector3 };
  readonly uUp: { value: Vector3 };
  readonly uFarColour: { value: Color };
  /** The sea's colour: what a surface is the colour of where it comes out of the water. */
  readonly uSea: { value: Color };
  /** Metres ahead at which a surface starts to take on the far colour, and where it is all of it. */
  readonly uNear: { value: number };
  readonly uFar: { value: number };
}

export const createWaterWorld = (near: number, far: number): WaterWorld => ({
  uTime: { value: 0 },
  uLight: { value: 1 },
  uSaturation: { value: 1 },
  uSun: { value: new Vector3(0, 0.3, -1) },
  uUp: { value: new Vector3(0, 1, 0) },
  uFarColour: { value: new Color() },
  uSea: { value: new Color() },
  uNear: { value: near },
  uFar: { value: far },
});

const VERTEX = /* glsl */ `
// Metres across the path, metres along it, and height above the sea.
attribute vec3 coord;
// Metres beyond the edge of a ribbon's top: negative on the top, positive down its side.
attribute float edge;
attribute float light;
// How grindable the nearer edge of the top is, 0–1 (ADR 25).
attribute float rail;
varying vec3 vCoord;
varying vec3 vNormal;
varying vec3 vView;
varying float vEdge;
varying float vLight;
varying float vRail;
${BEND_GLSL}
void main() {
  vCoord = coord;
  vEdge = edge;
  vLight = light;
  vRail = rail;
  vNormal = normalMatrix * normal;
  vec4 mv = bendView(modelViewMatrix * vec4(position, 1.0));
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uLight;
uniform float uSaturation;
uniform vec3 uSun;
uniform vec3 uUp;
uniform vec3 uFarColour;
uniform vec3 uSea;
uniform float uNear;
uniform float uFar;
uniform vec3 uDeep;
uniform vec3 uBody;
uniform vec3 uShadow;
uniform vec3 uGlow;
uniform vec3 uFoam;
uniform float uFoaming;
uniform float uMarks;
uniform vec2 uBowl;
varying vec3 vCoord;
varying vec3 vNormal;
varying vec3 vView;
varying float vEdge;
varying float vLight;
varying float vRail;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  // The place on the water, wrapped so the noise keeps its precision late in a long song.
  vec2 p = vec2(vCoord.x, mod(vCoord.y, 512.0));

  // Two tints flowing through each other, the pattern warped by a slower one.
  vec2 warp = vec2(noise(p * 0.11 + uTime * 0.07), noise(p * 0.09 - uTime * 0.05));
  float flow = noise(p * vec2(0.35, 0.12) + warp * 2.5 + vec2(0.0, uTime * 0.3));
  flow = smoothstep(0.25, 0.75, flow);
  vec3 colour = mix(uDeep, uBody, flow);

  // Streaks fixed to the water, long in the direction of travel, and a faint mark across it every
  // eight metres: they carry the speed.
  float streak = noise(p * vec2(3.0, 0.22));
  colour += uBody * smoothstep(0.62, 0.9, streak) * 0.2 * uMarks;
  float mark = abs(fract(vCoord.y / 8.0 + 0.5) - 0.5) * 8.0;
  colour *= 1.0 - 0.16 * uMarks * (1.0 - smoothstep(0.15, 0.5, mark));

  // The bowl's wall (ADR 19): lighter the higher up it, so its curve reads against the shelf at its
  // foot; past the lip the deck is plain and a little darker, so the lip stands as an edge.
  float outward = abs(vCoord.x);
  float climb = clamp((outward - uBowl.x) / max(uBowl.y - uBowl.x, 0.01), 0.0, 1.0);
  float deck = step(uBowl.y, outward);
  colour = mix(colour, uGlow, pow(climb, 1.5) * 0.6 * (1.0 - deck));
  colour = mix(colour, uDeep * 0.85, deck * 0.7);

  // The sides fall away into shadow.
  float side = smoothstep(0.0, 0.35, vEdge);
  colour = mix(colour, uShadow, side * 0.85);

  // Where it is touched, and where a ripple passes, it takes on its lighter tint.
  colour = mix(colour, uGlow, vLight * 0.85);

  // It comes out of the sea in the sea's own colour: a ribbon rising ahead is first a shoal.
  colour = mix(uSea, colour, smoothstep(0.0, 0.25, vCoord.z));

  // Light: the sky from above, the low sun from ahead, and a sheen on what faces the sun.
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(-vView);
  float sky = 0.5 + 0.5 * dot(n, uUp);
  float sun = max(dot(n, uSun), 0.0);
  colour *= 0.36 + 0.3 * sky + 0.9 * sun;
  float sheen = pow(max(dot(reflect(-uSun, n), toEye), 0.0), 14.0);
  colour += uGlow * sheen * 0.45 * (1.0 - side);

  // Foam along the edges of the top, breaking up inward, and wherever the surface meets the sea.
  float froth = noise(p * vec2(0.9, 0.35) + vec2(0.0, uTime * 0.6));
  float lip = smoothstep(-0.55, -0.05, vEdge) * (1.0 - smoothstep(0.0, 0.2, vEdge));
  float shore = 1.0 - smoothstep(0.02, 0.14, vCoord.z);
  float foam = max(
    smoothstep(0.35, 0.7, lip * (0.1 + 0.9 * froth)),
    shore * (0.12 + 0.75 * smoothstep(0.4, 0.75, froth))
  );
  // The foam keeps back from a rail (ADR 25), so the rail is not lost in it.
  colour = mix(colour, uFoam, foam * uFoaming * 0.8 * (1.0 - 0.75 * vRail));

  // The lip: a pale line along the wall's top, softened by distance so it does not shimmer.
  float edgeWidth = 0.12 + 0.004 * -vView.z;
  float coping = 1.0 - smoothstep(edgeWidth, edgeWidth * 2.5, abs(outward - uBowl.y));
  colour = mix(colour, uFoam, coping * 0.85);

  // A rail along the corner of a grindable edge (ADR 25): a bar of the ribbon's own light just
  // inside the corner with a bright stripe down it, inked on both sides so it stands out against
  // any tint, hot where the rider's light falls on it. Widened with distance so it does not
  // shimmer.
  float railWidth = 0.11 + 0.004 * -vView.z;
  float railMiddle = vEdge + railWidth;
  float railBar = 1.0 - smoothstep(railWidth * 0.8, railWidth * 1.1, abs(railMiddle));
  float railStripe = 1.0 - smoothstep(railWidth * 0.15, railWidth * 0.4, abs(railMiddle + railWidth * 0.3));
  float railInk = (1.0 - smoothstep(railWidth * 1.1, railWidth * 1.6, abs(railMiddle))) * (1.0 - railBar);
  float railInkBelow = smoothstep(0.0, railWidth * 0.3, vEdge) * (1.0 - smoothstep(railWidth * 2.0, railWidth * 3.5, vEdge));
  colour = mix(colour, uShadow * 0.3, max(railInk, railInkBelow * 0.7) * vRail);
  vec3 railColour = mix(uGlow * 1.25 + 0.1, vec3(1.0), railStripe * 0.75);
  railColour = mix(railColour, uGlow * 1.8 + 0.35, vLight);
  colour = mix(colour, railColour, railBar * vRail);

  // The mood: dimmer and greyer when the song is calm.
  colour *= 0.8 + 0.2 * uLight;

  // Far off it takes on the colour of the distance.
  colour = mix(colour, uFarColour, smoothstep(uNear, uFar, -vView.z));

  float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = mix(vec3(grey), colour, 0.6 + 0.4 * uSaturation);
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}
`;

/** A sheet of water: a grid of `rows` × `cols` points, rewritten each frame. */
export interface WaterSheet {
  readonly mesh: Mesh;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Three numbers a point: metres across the path, metres along it, height above the sea. */
  readonly coords: Float32Array;
  /** One number a point, 0–1: how much of its lighter tint it takes on. */
  readonly lights: Float32Array;
  /** One number a point: metres beyond the edge of a ribbon's top, negative on the top. */
  readonly edges: Float32Array;
  /** One number a point, 0–1: how grindable the nearer edge of the top is (ADR 25). */
  readonly rails: Float32Array;
  /**
   * Say that the frame's numbers have been written. With `fixed`, the point's lights, edges and
   * rails are not among them (a sheet that sets them once): they are not sent to the GPU again.
   */
  written(fixed?: boolean): void;
  dispose(): void;
}

export function createWaterSheet(
  rows: number,
  cols: number,
  tints: WaterTints,
  world: WaterWorld,
): WaterSheet {
  const count = rows * cols;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const coords = new Float32Array(count * 3);
  const lights = new Float32Array(count);
  const edges = new Float32Array(count);
  const rails = new Float32Array(count);
  const index = new Uint16Array((rows - 1) * (cols - 1) * 6);
  let n = 0;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j + 1 < cols; j++) {
      const a = i * cols + j;
      const b = a + cols;
      index[n++] = a;
      index[n++] = a + 1;
      index[n++] = b;
      index[n++] = a + 1;
      index[n++] = b + 1;
      index[n++] = b;
    }
  }
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(normals, 3).setUsage(DynamicDrawUsage);
  const coord = new BufferAttribute(coords, 3).setUsage(DynamicDrawUsage);
  const light = new BufferAttribute(lights, 1).setUsage(DynamicDrawUsage);
  const edge = new BufferAttribute(edges, 1).setUsage(DynamicDrawUsage);
  const rail = new BufferAttribute(rails, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('coord', coord);
  geometry.setAttribute('light', light);
  geometry.setAttribute('edge', edge);
  geometry.setAttribute('rail', rail);
  geometry.setIndex(new BufferAttribute(index, 1));

  const material = new ShaderMaterial({
    uniforms: {
      ...world,
      uBend: bendUniform,
      uDeep: { value: tints.deep },
      uBody: { value: tints.body },
      uShadow: { value: tints.shadow },
      uGlow: { value: tints.glow },
      uFoam: { value: tints.foam },
      uFoaming: { value: tints.foaming },
      uMarks: { value: tints.marks },
      uBowl: { value: tints.bowl ?? new Vector2(1e4, 1e4 + 1) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    positions,
    normals,
    coords,
    lights,
    edges,
    rails,
    written(fixed = false) {
      position.needsUpdate = true;
      normal.needsUpdate = true;
      coord.needsUpdate = true;
      if (fixed) return;
      light.needsUpdate = true;
      edge.needsUpdate = true;
      rail.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
