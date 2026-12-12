/**
 * The sky (ADR 9): one full-screen shader behind everything. A gradient from the horizon to the
 * zenith, warped so it is never a flat band; a sun that swells with the voice (the vocals layer
 * lives here, ADR 12); and ink clouds that drift. It is drawn in directions, not places: it turns
 * as the wave turns and never comes nearer.
 */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3 } from 'three';

export interface Sky {
  readonly mesh: Mesh;
  /** The colours the caller sets each frame, in place. */
  readonly zenith: Color;
  readonly horizon: Color;
  /** The direction of the sun, of length one. */
  readonly sun: Vector3;
  /** `voice` is how loud the vocals are, 0–1; `saturation` is the mood's. */
  update(t: number, voice: number, saturation: number): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  // The direction each corner of the screen looks in, in the world.
  vec4 view = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDir = transpose(mat3(viewMatrix)) * (view.xyz / view.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uVoice;
uniform float uSaturation;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColour;
uniform vec3 uInk;
uniform vec3 uSun;
uniform float uReach;
uniform float uHalo;
varying vec3 vDir;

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
float fbm(vec2 p) {
  return noise(p) * 0.6 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.1;
}

void main() {
  vec3 dir = normalize(vDir);
  // Where in the sky: how far round, and how high. The sky is flattened toward the horizon.
  vec2 p = vec2(atan(dir.x, -dir.z) * 2.0, dir.y * 3.0);

  // Domain warp: the gradient's bands wander and fold.
  vec2 warp = vec2(fbm(p * 2.2 + uTime * 0.02), fbm(p * 2.2 - uTime * 0.015 + 4.0));
  float height = dir.y + (warp.x - 0.5) * 0.3;
  // The zenith is reached at 0.3, inside a portrait view (its top edge looks about 0.4 up).
  vec3 colour = mix(uHorizon, uZenith, smoothstep(-0.02, uReach, height));
  // Below the horizon, where the bent world shows the sky under itself, it stays the horizon's.

  // Ink clouds, drifting; thinner toward the zenith and gone at the sun.
  float cloud = fbm(p * vec2(1.6, 5.0) + warp * 1.4 + vec2(uTime * 0.03, 0.0));
  float toSun = max(0.0, dot(dir, uSun));
  cloud = smoothstep(0.46, 0.66, cloud) * (1.0 - smoothstep(0.15, 0.75, dir.y));
  colour = mix(colour, uInk, cloud * 0.4 * (1.0 - pow(toSun, 8.0)));

  // The sun: a disc with a soft edge and a wide halo, both swelling with the voice.
  float size = 0.9976 - 0.0008 * uVoice;
  float disc = smoothstep(size, size + 0.0006, toSun);
  float halo = pow(toSun, 24.0) * (0.25 + 0.45 * uVoice) + pow(toSun, 4.0) * 0.12 * uHalo;
  colour = mix(colour, uSunColour, clamp(disc + halo, 0.0, 1.0));

  float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = mix(vec3(grey), colour, uSaturation);
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * `reach` is the height at which the gradient arrives at the zenith (0.3 by default) and `halo`
 * scales the sun's wide halo (1 by default): a theme whose zenith colour is lost under the horizon
 * or the halo sets them (ADR 23).
 */
export function createSky(sunColour: Color, ink: Color, reach = 0.3, halo = 1): Sky {
  // One triangle that covers the screen.
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  const zenith = new Color();
  const horizon = new Color();
  const sun = new Vector3(0, 0.2, -1).normalize();
  const uniforms = {
    uTime: { value: 0 },
    uVoice: { value: 0 },
    uSaturation: { value: 1 },
    uZenith: { value: zenith },
    uHorizon: { value: horizon },
    uSunColour: { value: sunColour },
    uInk: { value: ink },
    uSun: { value: sun },
    uReach: { value: reach },
    uHalo: { value: halo },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return {
    mesh,
    zenith,
    horizon,
    sun,
    update(t, voice, saturation) {
      uniforms.uTime.value = t;
      uniforms.uVoice.value = voice;
      uniforms.uSaturation.value = saturation;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
