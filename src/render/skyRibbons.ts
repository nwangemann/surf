/**
 * The voice's ribbons in the sky (ADR 12): a few long curtains of light above the horizon, in the
 * vocals' tints. They are there while the voice sings (they bloom in and fade out over a bar),
 * hang taller and brighter the louder it is as a mean, and drift slowly with song time; nothing
 * in them follows a single note (ADR 15). Like the sky they are drawn in directions, not places,
 * round where the sun stands. One instanced draw.
 */
import {
  BufferAttribute,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Vector3,
} from 'three';

/**
 * Each curtain: how far round from the sun its middle is and how high its foot hangs (radians),
 * its height at full voice (radians), and where its drift starts.
 */
const CURTAINS: readonly (readonly [number, number, number, number])[] = [
  [-0.42, 0.1, 0.12, 0.0],
  [0.3, 0.16, 0.14, 2.1],
  [-0.1, 0.24, 0.13, 4.4],
  [0.55, 0.29, 0.15, 1.2],
  [-0.6, 0.33, 0.14, 5.6],
];
/** A curtain reaches this far round to each side of its middle, in this many pieces. */
const REACH = 0.85;
const PIECES = 48;

export interface SkyRibbons {
  readonly mesh: Mesh;
  /**
   * `presence` is whether the voice is in and `loud` its loudness as a mean, both 0–1 and both
   * slow; `saturation` is the mood's; `sun` the direction the sun stands in.
   */
  update(t: number, presence: number, loud: number, saturation: number, sun: Vector3): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
attribute vec4 aCurtain;
uniform float uTime;
uniform float uLoud;
uniform float uSunRound;
varying vec2 vAt;
varying float vDrift;

void main() {
  // position.x runs along the curtain, −1 to 1; position.y from its foot (0) to its top (1).
  float along = position.x;
  float drift = aCurtain.w;
  float round = uSunRound + aCurtain.x + along * ${REACH.toFixed(2)};
  // The foot wanders in slow folds; the whole curtain stands taller with the voice.
  float foot = aCurtain.y
    + 0.022 * sin(along * 4.0 + drift + uTime * 0.11)
    + 0.012 * sin(along * 9.0 - drift * 2.0 - uTime * 0.07);
  float high = foot + position.y * aCurtain.z * (0.45 + 0.55 * uLoud);
  vec3 dir = vec3(sin(round) * cos(high), sin(high), -cos(round) * cos(high));
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * dir, 0.0);
  // On the far plane, with the sky: whatever is nearer covers it.
  gl_Position = clip.xyww;
  vAt = vec2(along, position.y);
  vDrift = drift;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPresence;
uniform float uLoud;
uniform float uSaturation;
uniform vec3 uFoot;
uniform vec3 uTop;
varying vec2 vAt;
varying float vDrift;

float hash(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  return fract(p * (p + p));
}
float noise(float p) {
  float i = floor(p);
  float f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), f);
}

void main() {
  // Bright at the foot and thinning upward, as a curtain of light hangs; gone at both ends.
  float up = vAt.y;
  float body = smoothstep(0.0, 0.12, up) * pow(1.0 - up, 1.6);
  float ends = 1.0 - smoothstep(0.55, 1.0, abs(vAt.x));
  // Rays down its length, sliding slowly along it.
  float rays = 0.4 + 0.6 * noise(vAt.x * 30.0 + vDrift * 7.0 + uTime * 0.25);
  float alpha = body * ends * rays * uPresence * (0.5 + 0.4 * uLoud);
  vec3 colour = mix(uFoot, uTop, up);
  float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = mix(vec3(grey), colour, uSaturation);
  gl_FragColor = vec4(colour, alpha);
  #include <colorspace_fragment>
}
`;

/** `foot` and `top` are the colours of a curtain's foot and of its top. */
export function createSkyRibbons(foot: Color, top: Color): SkyRibbons {
  // One strip, two rows of points, shared by every curtain.
  const positions = new Float32Array((PIECES + 1) * 2 * 3);
  const index = new Uint16Array(PIECES * 6);
  for (let i = 0; i <= PIECES; i++) {
    const x = (i / PIECES) * 2 - 1;
    positions.set([x, 0, 0, x, 1, 0], i * 6);
    if (i === PIECES) break;
    const a = i * 2;
    index.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.setAttribute(
    'aCurtain',
    new InstancedBufferAttribute(Float32Array.from(CURTAINS.flat()), 4),
  );
  geometry.instanceCount = CURTAINS.length;

  const uniforms = {
    uTime: { value: 0 },
    uPresence: { value: 0 },
    uLoud: { value: 0 },
    uSaturation: { value: 1 },
    uSunRound: { value: 0 },
    uFoot: { value: foot },
    uTop: { value: top },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: NormalBlending,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // After the sky, which is drawn last of the solid things, so that the curtains lie over it.
  mesh.renderOrder = 1001;

  return {
    mesh,
    update(t, presence, loud, saturation, sun) {
      uniforms.uTime.value = t;
      uniforms.uPresence.value = presence;
      uniforms.uLoud.value = loud;
      uniforms.uSaturation.value = saturation;
      uniforms.uSunRound.value = Math.atan2(sun.x, -sun.z);
      // With no voice there is nothing to draw.
      mesh.visible = presence > 0.002;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
