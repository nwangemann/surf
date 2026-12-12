/**
 * The watercolour pass (ADR 9): the scene is drawn into a texture, and one full-screen pass paints
 * that texture onto the canvas as if in pigment on wet paper.
 *
 * - Wobble: the picture is read through a slow, small displacement, so edges are never ruled.
 * - Bleed: a little of a blurred copy is mixed in, so colour runs past its edge.
 * - Pooling: where the colour changes sharply, pigment gathers and the edge dries darker.
 * - Paper: a grain fixed to the screen. Pigment settles in its hollows, and the sheet itself
 *   multiplies everything.
 *
 * The blurred copy and the edges are read from the texture's smaller mip levels, so the pass
 * takes six samples a pixel. It is a function of the scene and song time alone.
 *
 * In free rotation's heightened moment (ADR 20) it also lights a place on the screen, the rider:
 * colour there saturates and blooms (one more sample, only while it shows), and near the top of
 * the moment a soft ring of light stands round it.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';

export interface Paint {
  /** Draws the scene to the canvas through the pass, at song time `t`. */
  render(scene: Scene, camera: Camera, t: number): void;
  /** The size of the canvas's drawing buffer in pixels. */
  resize(width: number, height: number): void;
  /**
   * How large the scene is drawn, as a share of the canvas's size each way (dynamic resolution).
   * The pass itself always fills the canvas.
   */
  setScale(scale: number): void;
  /**
   * Lights the place `x`, `y` on the screen (0–1 each way, from the bottom left): saturation and
   * bloom by `light`, a ring of `colour` by `halo`, and a soft light of `colour` close round the
   * place by `aura`, all 0–1. All 0 leave the pass as it was.
   */
  focus(x: number, y: number, light: number, halo: number, colour: Color, aura: number): void;
  dispose(): void;
}

/** The lit place's reach, and the halo's radius and width, as shares of the screen's width. */
const FOCUS_REACH = 0.22;
const HALO_RADIUS = 0.15;
const HALO_WIDTH = 0.018;
/** The aura's reach, as a share of the screen's width: about the rider's own size on screen. */
const AURA_REACH = 0.075;

/** How far the picture wobbles, as a share of the screen's width. */
const WOBBLE = 0.0035;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uLod;
uniform float uAspect;
uniform float uTime;
uniform float uWobble;
uniform float uBleed;
uniform float uEdge;
uniform float uGrain;
uniform vec2 uFocus;
uniform float uLight;
uniform float uHalo;
uniform float uAura;
uniform vec3 uHaloColour;
varying vec2 vUv;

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
  // The page in square units, a thousand to its width, whatever the resolution.
  vec2 page = vec2(vUv.x, vUv.y / uAspect) * 1000.0;

  // Wobble: a slow drift of where each point of the picture is read from.
  vec2 drift = vec2(
    noise(page * 0.012 + vec2(uTime * 0.11, 0.0)),
    noise(page * 0.012 + vec2(31.7, uTime * 0.09))
  ) - 0.5;
  vec2 uv = vUv + drift * uWobble * vec2(1.0, uAspect);

  vec3 colour = texture2D(tScene, uv).rgb;

  // Bleed: colour runs a little past its edge.
  vec3 soft = textureLod(tScene, uv, max(0.0, 2.5 + uLod)).rgb;
  colour = mix(colour, soft, uBleed);

  // Pooling: the change in colour across this point, read from the half-size picture.
  // Distances and blur are in canvas pixels, so the look is the same at any scene scale.
  vec2 d = uTexel * 2.0;
  float edgeLod = max(0.0, 1.0 + uLod);
  vec3 across = textureLod(tScene, uv + vec2(d.x, 0.0), edgeLod).rgb -
    textureLod(tScene, uv - vec2(d.x, 0.0), edgeLod).rgb;
  vec3 along = textureLod(tScene, uv + vec2(0.0, d.y), edgeLod).rgb -
    textureLod(tScene, uv - vec2(0.0, d.y), edgeLod).rgb;
  float edge = smoothstep(0.03, 0.3, length(across) + length(along));

  // Paper: a fine tooth and a broader unevenness, fixed to the screen.
  float tooth = noise(page * 0.9) * 0.6 + noise(page * 2.3 + 5.0) * 0.4;
  float sheet = noise(page * 0.05 + 11.0);

  // Pigment lies thicker at edges and in the paper's hollows. Twice the pigment is the colour
  // multiplied by itself, so thicker paint is darker and stronger, never grey.
  float density = 1.0 + edge * uEdge + ((tooth - 0.5) * 0.3 + (sheet - 0.5) * 0.14) * uGrain;
  colour -= (colour - colour * colour) * (density - 1.0);

  // The heightened moment: round the lit place colour grows stronger and blooms, and a ring of
  // light stands, painted like the rest (it takes the paper's tooth).
  if (uLight > 0.0 || uHalo > 0.0 || uAura > 0.0) {
    vec2 off = vec2(vUv.x - uFocus.x, (vUv.y - uFocus.y) / uAspect);
    float d = length(off);
    float near = exp(-(d * d) / (${(FOCUS_REACH * FOCUS_REACH).toFixed(4)}));
    float lit = uLight * near;
    float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    colour = max(vec3(0.0), mix(vec3(grey), colour, 1.0 + 0.7 * lit));
    vec3 glow = textureLod(tScene, uv, max(0.0, 4.0 + uLod)).rgb;
    colour += glow * glow * 0.6 * lit;
    float ring = (d - ${HALO_RADIUS.toFixed(4)}) / ${HALO_WIDTH.toFixed(4)};
    float halo = uHalo * exp(-ring * ring) * (0.75 + 0.25 * tooth);
    colour = mix(colour, uHaloColour, clamp(halo, 0.0, 1.0) * 0.8);
    // The aura: a soft light laid over the place like a screen, taking the paper's tooth too.
    float aura = uAura * exp(-(d * d) / (${(AURA_REACH * AURA_REACH).toFixed(4)})) * (0.8 + 0.2 * tooth);
    colour = 1.0 - (1.0 - colour) * (1.0 - uHaloColour * clamp(aura, 0.0, 1.0));
  }

  // The sheet itself.
  colour *= 1.0 - 0.05 * uGrain + 0.05 * uGrain * tooth;

  gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
  #include <colorspace_fragment>
}
`;

/** The pass's strengths, as multiples of the open sea's (ADR 23): a theme's `paint`. */
export interface PaintStrengths {
  readonly wobble: number;
  readonly bleed: number;
  readonly edge: number;
  readonly grain: number;
}

const PLAIN: PaintStrengths = { wobble: 1, bleed: 1, edge: 1, grain: 1 };

/**
 * `wobble` is how much of the pass's own slow movement is kept, 0–1: less for a calmer picture.
 * `look` scales the wobble, the bleed, the pooling at edges and the paper's grain.
 */
export function createPaint(
  renderer: WebGLRenderer,
  wobble = 1,
  look: PaintStrengths = PLAIN,
): Paint {
  // The scene is drawn in linear light and stored sRGB-encoded in eight bits, so dark colours
  // keep their steps; reading the texture gives linear light back.
  const target = new WebGLRenderTarget(2, 2, {
    samples: 4,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    colorSpace: SRGBColorSpace,
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  const uniforms = {
    tScene: { value: target.texture },
    // One canvas pixel in texture coordinates, and the mip level that matches the canvas.
    uTexel: { value: new Vector2(0.5, 0.5) },
    uLod: { value: 0 },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uWobble: { value: WOBBLE * wobble * look.wobble },
    uBleed: { value: 0.22 * look.bleed },
    uEdge: { value: 0.55 * look.edge },
    uGrain: { value: look.grain },
    uFocus: { value: new Vector2(0.5, 0.5) },
    uLight: { value: 0 },
    uHalo: { value: 0 },
    uAura: { value: 0 },
    uHaloColour: { value: new Color(1, 1, 1) },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let full = [2, 2];
  let share = 1;
  const fit = () => {
    const w = Math.max(2, Math.round((full[0] ?? 2) * share));
    const h = Math.max(2, Math.round((full[1] ?? 2) * share));
    if (w === target.width && h === target.height) return;
    target.setSize(w, h);
    uniforms.uLod.value = Math.log2(share);
  };

  return {
    render(scene, camera, t) {
      uniforms.uTime.value = t;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(mesh, flat);
    },
    resize(width, height) {
      full = [Math.max(2, Math.floor(width)), Math.max(2, Math.floor(height))];
      uniforms.uAspect.value = (full[0] ?? 2) / (full[1] ?? 2);
      uniforms.uTexel.value.set(1 / (full[0] ?? 2), 1 / (full[1] ?? 2));
      fit();
    },
    setScale(scale) {
      if (scale === share) return;
      share = scale;
      fit();
    },
    focus(x, y, light, halo, colour, aura) {
      uniforms.uFocus.value.set(x, y);
      uniforms.uLight.value = light;
      uniforms.uHalo.value = halo;
      uniforms.uAura.value = aura;
      uniforms.uHaloColour.value.copy(colour);
    },
    dispose() {
      target.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
