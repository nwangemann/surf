/**
 * The world bend (ADR 9): every vertex drops by the square of its distance ahead of the camera, so
 * the wave falls away over a horizon, the world feels vast and distant things rise into view. It
 * is done in view space in the vertex shader, the same for everything drawn, so nothing drifts
 * apart; the simulation knows nothing of it.
 */
import type { Material } from 'three';

/**
 * Metres of drop per metre ahead, squared: 1 m at 40 m and 14 m at 150 m. Seen from the camera's
 * 3 m, the water's own horizon is then about 70 m off: beyond what must be read to play (the
 * sight time covers at most 40 m), and near enough that the world visibly falls away.
 */
export const BEND = 0.0006;

/** One uniform shared by every material, so the bend can be changed in one place. */
export const bendUniform = { value: BEND };

/** GLSL: declares the uniform and `bendView`, which bends a view-space position. */
export const BEND_GLSL = /* glsl */ `
uniform float uBend;
vec4 bendView(vec4 mv) {
  mv.y -= uBend * mv.z * mv.z;
  return mv;
}
`;

/** three's `project_vertex` chunk with the bend applied before projection. */
const PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = bendView( modelViewMatrix * mvPosition );
gl_Position = projectionMatrix * mvPosition;
`;

/** Makes one of three's own materials bend with the world. Returns the same material. */
export function bent<T extends Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uBend'] = bendUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_GLSL}`)
      .replace('#include <project_vertex>', PROJECT);
  };
  material.customProgramCacheKey = () => 'bent';
  return material;
}
