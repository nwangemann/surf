/**
 * The rider (ADR 13): a figure in a surfer's stance on a board, in paper and ink: a quaver, a
 * vinyl record or a waveform (ADR 13, the boards). Every board's nose is pale and its tail dark, and the figure stands side on with its
 * leading arm out over the nose, so which way it faces reads at a glance through a spin. It leans into the carve, turns
 * and pitches with its travel, stretches in the air and is squashed for a moment by a landing
 * (`src/core/riderPose.ts`). It flips head over heels, tucks through a rotation and tweaks the
 * board in a grab (ADR 16). Two draws: the board, and the figure that squashes on it; two more
 * for the thin ink outline a coloured rider wears (ADR 13, the rider's colours). A psychedelic
 * rider's shirt and deck take their colours of the moment from `drift`.
 *
 * Turning faster than it can be drawn in free rotation (ADR 20), it leaves after-images at the
 * angles it has just passed through, from a fixed pool, and pale arcs where the board's ends and
 * the figure's head have swept: two more draws for each after-image shown and one for each arc.
 */
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  BufferAttribute,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  MeshBasicMaterial,
  RingGeometry,
  Shape,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Helmet } from '../core/helmet.ts';
import type { RiderBoard } from '../core/riderLook.ts';
import type { RiderPose } from '../core/riderPose.ts';
import { bent } from './bend.ts';

/** How far the figure is turned from side on towards the nose, and the size of the whole. */
const STANCE = 0.75;
const SIZE = 1.25;
/** The height, in the figure's own units, that a flip turns about: about its middle. */
const FLIP_HEIGHT = 0.7;

export interface Rider {
  /** Place this where the rider stands, facing down the path. */
  readonly group: Group;
  /**
   * Holds the rider as `pose` says, turned `spin` turns from straight ahead (clockwise positive)
   * and `flip` turns over about the line across the path (positive is a backflip).
   */
  pose(pose: RiderPose, spin: number, flip: number): void;
  /**
   * The heightened moment (ADR 20), after `pose`: after-images `spinBack` and `flipBack` turns
   * apart behind the rider, and arcs along the turn, all as strong as `strength` (0 hides them).
   */
  overspin(spinBack: number, flipBack: number, strength: number): void;
  /**
   * For a drifting rider (psychedelic), the shirt's and the deck's colours of the moment, as
   * linear colour; copied, so the caller may reuse them. Does nothing for any other rider.
   */
  drift(shirt: Color, deck: Color): void;
  dispose(): void;
}

/**
 * The quaver board's flag: where it leaves the stem, about how long it is, and, fully streamed,
 * how far its tip turns back (radians), how much longer it is drawn and how far it lifts.
 */
const FLAG_ROOT_X = 0.04;
const FLAG_ROOT_Z = 1.02;
const FLAG_LONG = 0.95;
const FLAG_SWEEP = 0.9;
const FLAG_STRETCH = 0.25;
const FLAG_LIFT = 0.08;

/** After-images in the pool, how see-through the nearest is at full strength, and the arcs'. */
const AFTER_IMAGES = 4;
const AFTER_OPACITY = 0.42;
const ARC_OPACITY = 0.55;
/** How much of a turn each arc trails behind what made it. */
const ARC_TURN = 0.3;

/**
 * `geometry` in flat faces, every point in one colour; `dye` 1 marks the parts a tie-dye swirls
 * over (the shirt and the deck).
 */
function tinted(geometry: BufferGeometry, colour: Color, dye = 0): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  if (plain !== geometry) geometry.dispose();
  plain.deleteAttribute('uv');
  plain.computeVertexNormals();
  const count = plain.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([colour.r, colour.g, colour.b], i * 3);
  plain.setAttribute('color', new BufferAttribute(colours, 3));
  plain.setAttribute('dye', new BufferAttribute(new Float32Array(count).fill(dye), 1));
  return plain;
}

function merged(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return whole;
}

/**
 * The quaver board (ADR 13), about 2.2 m long with its nose at −z (ahead): an eighth note laid
 * flat. Its head is the nose, pale and tilted like a written note head; its stem the dark spine
 * the figure stands on; its flag a dark fin off the tail that curls forward towards the head at
 * rest and streams back with speed. The streamed flag is the geometry's one morph target, so the
 * board stays one draw.
 */
function boardGeometry(pale: Color, dark: Color, deck: Color): BufferGeometry {
  const head = tinted(
    new SphereGeometry(1, 10, 4).scale(0.46, 0.08, 0.32).rotateY(0.45).translate(0, 0.07, -0.72),
    pale,
  );
  const stem = tinted(
    new SphereGeometry(1, 6, 3).scale(0.2, 0.07, 0.95).translate(0, 0.07, 0.15),
    deck,
    1,
  );
  const fin = tinted(
    new BoxGeometry(0.04, 0.16, 0.3).rotateX(-0.4).translate(0, -0.03, 0.72),
    dark,
  );
  // The flag, drawn in x and z (a shape's y), from the stem's end out to its tip and back.
  const outline = new Shape()
    .moveTo(FLAG_ROOT_X, FLAG_ROOT_Z)
    .quadraticCurveTo(0.68, 1.02, 0.6, 0.28)
    .quadraticCurveTo(0.5, 0.66, 0.1, 0.6)
    .lineTo(FLAG_ROOT_X, FLAG_ROOT_Z);
  // Laid flat by a quarter turn about x (a shape's y becomes z, its depth −y), then raised.
  const flag = tinted(
    new ExtrudeGeometry(outline, { depth: 0.06, bevelEnabled: false, curveSegments: 6 })
      .rotateX(Math.PI / 2)
      .translate(0, 0.11, 0),
    deck,
    1,
  );
  const whole = merged([head, stem, fin, flag]);
  // The streamed flag: each of its points turned back about the root, further and longer the
  // further along the flag it is, and lifted a little, as cloth blown back.
  const places = whole.getAttribute('position');
  const streamed = new Float32Array(places.array);
  const first = places.count - flag.getAttribute('position').count;
  for (let i = first; i < places.count; i++) {
    const x = places.getX(i) - FLAG_ROOT_X;
    const z = places.getZ(i) - FLAG_ROOT_Z;
    const along = Math.min(1, Math.sqrt(x * x + z * z) / FLAG_LONG);
    const turn = FLAG_SWEEP * along;
    const longer = 1 + FLAG_STRETCH * along;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    streamed[i * 3] = FLAG_ROOT_X + (x * cos - z * sin) * longer;
    streamed[i * 3 + 1] = places.getY(i) + FLAG_LIFT * along;
    streamed[i * 3 + 2] = FLAG_ROOT_Z + (x * sin + z * cos) * longer;
  }
  whole.morphAttributes['position'] = [new BufferAttribute(streamed, 3)];
  return whole;
}

/** The vinyl record's half-width across and half-length along: a little oval, longer than wide. */
const DISC_WIDE = 0.72;
const DISC_LONG = 0.95;

/** A flat ring between `inner` and `outer`, facing up at `y`, over `arc` radians centred on the nose. */
function flatRing(inner: number, outer: number, y: number, arc = 2 * Math.PI): BufferGeometry {
  // A ring's angle runs from +x towards +y; laid flat by a quarter turn back about x, +y is the
  // nose (−z) and the face looks up.
  return new RingGeometry(inner, outer, 28, 1, Math.PI / 2 - arc / 2, arc)
    .rotateX(-Math.PI / 2)
    .scale(DISC_WIDE, 1, DISC_LONG)
    .translate(0, y, 0);
}

/**
 * The vinyl record (ADR 13, the boards), about 1.9 m long: a disc in the deck's colour with two
 * grooves, a pale label and a dark spindle hole, and a pale shine across the grooves towards the
 * nose, so which way it faces reads as on the quaver. A dark fin under the tail. No morph target:
 * it does not stream.
 */
function discGeometry(pale: Color, dark: Color, deck: Color): BufferGeometry {
  const groove = pale.clone().lerp(dark, 0.6);
  const top = 0.105;
  return merged([
    tinted(
      new CylinderGeometry(1, 1, 0.07, 28).scale(DISC_WIDE, 1, DISC_LONG).translate(0, 0.07, 0),
      deck,
      1,
    ),
    tinted(flatRing(0.55, 0.58, top), groove),
    tinted(flatRing(0.78, 0.8, top), groove),
    tinted(flatRing(0.62, 0.92, top + 0.002, 1.1), pale),
    tinted(flatRing(0.04, 0.3, top + 0.002), pale),
    tinted(flatRing(0, 0.04, top + 0.003), dark),
    tinted(new BoxGeometry(0.04, 0.16, 0.3).rotateX(-0.4).translate(0, -0.03, 0.62), dark),
  ]);
}

/**
 * The waveform's bars from nose to tail: each one's half-width across, as a sound's waveform
 * drawn from above, quiet at the nose, loudest a little behind the middle and fading at the tail.
 */
const WAVE_BARS = [
  0.08, 0.16, 0.12, 0.26, 0.2, 0.34, 0.27, 0.42, 0.3, 0.46, 0.36, 0.4, 0.24, 0.32, 0.16, 0.2, 0.09,
];
/** How long the waveform is, how much of each bar's place is bar, and the pale bars at the nose. */
const WAVE_LONG = 2.1;
const WAVE_FILL = 0.62;
const WAVE_NOSE = 3;
/** How much wider the bars are drawn at full speed: the waveform grows louder. */
const WAVE_LOUDER = 0.4;

/**
 * The waveform (ADR 13, the boards), about 2.1 m long: a thin dark spine with bars across it, as a
 * waveform seen from above, the nose's bars pale. Its morph target widens every bar, so with the
 * same speed that streams the quaver's flag, the waveform grows louder. One draw.
 */
function waveformGeometry(pale: Color, dark: Color, deck: Color): BufferGeometry {
  const spine = tinted(new BoxGeometry(0.06, 0.05, WAVE_LONG).translate(0, 0.07, 0), dark);
  const step = WAVE_LONG / WAVE_BARS.length;
  const bars = WAVE_BARS.map((half, i) =>
    tinted(
      new BoxGeometry(half * 2, 0.07, step * WAVE_FILL).translate(
        0,
        0.075,
        -WAVE_LONG / 2 + step * (i + 0.5),
      ),
      i < WAVE_NOSE ? pale : deck,
      i < WAVE_NOSE ? 0 : 1,
    ),
  );
  const fin = tinted(
    new BoxGeometry(0.04, 0.16, 0.3).rotateX(-0.4).translate(0, -0.03, 0.72),
    dark,
  );
  const first = spine.getAttribute('position').count;
  const last = first + bars.reduce((n, bar) => n + bar.getAttribute('position').count, 0);
  const whole = merged([spine, ...bars, fin]);
  const places = whole.getAttribute('position');
  const louder = new Float32Array(places.array);
  for (let i = first; i < last; i++) louder[i * 3] = places.getX(i) * (1 + WAVE_LOUDER);
  whole.morphAttributes['position'] = [new BufferAttribute(louder, 3)];
  return whole;
}

const BOARDS: Readonly<
  Record<RiderBoard, (pale: Color, dark: Color, deck: Color) => BufferGeometry>
> = {
  quaver: boardGeometry,
  disc: discGeometry,
  waveform: waveformGeometry,
};

const limb = (wide: number, long: number) => new BoxGeometry(wide, long, wide);

/** Where the figure's head is, and its radius, in the figure's own units. */
const HEAD = { x: 0.02, y: 1.4, z: -0.12, r: 0.18 } as const;

/** A sphere's cap from its top down to `down` of a half turn, over `arc` round about `from`. */
const cap = (r: number, down: number, from = 0, arc = 2 * Math.PI, rings = 6) =>
  new SphereGeometry(r, 14, rings, from, arc, 0, down * Math.PI);

/** A helmet's shell, set on the head: tipped a little back and up. */
const onHead = (g: BufferGeometry) =>
  g.rotateX(0.15).translate(HEAD.x, HEAD.y + 0.025, HEAD.z + 0.01);

/** A part of the hat, set `up` above the middle of the head. */
const atBrim = (g: BufferGeometry, up: number) => g.translate(HEAD.x, HEAD.y + up, HEAD.z + 0.01);

/**
 * The skate helmet's shell over the head, in ink, a stripe in the shirt from brow to nape (the
 * look is towards −z). In a sphere's own angles, −z is a half turn and a quarter round.
 */
function skateHelmet(dark: Color, shirt: Color): BufferGeometry[] {
  const stripe = (centre: number) => onHead(cap(0.212, 0.5, centre - 0.22, 0.44));
  return [
    tinted(onHead(cap(0.205, 0.56)), dark),
    tinted(stripe(Math.PI / 2), shirt, 1),
    tinted(stripe((3 * Math.PI) / 2), shirt, 1),
  ];
}

/** A cartoon cat's ear on the helmet: a dark pyramid with a paler, smaller one in front. */
function catEar(side: number, dark: Color, pale: Color): BufferGeometry[] {
  const place = (g: BufferGeometry, forward: number) =>
    g.rotateZ(-side * 0.38).translate(HEAD.x + side * 0.15, HEAD.y + 0.25, HEAD.z - forward);
  return [
    tinted(place(new ConeGeometry(0.085, 0.24, 4).rotateY(Math.PI / 4), 0), dark),
    tinted(
      place(new ConeGeometry(0.05, 0.15, 4).rotateY(Math.PI / 4).translate(0, -0.03, 0), 0.04),
      pale,
    ),
  ];
}

/**
 * A cowboy hat: a dented crown in ink with a band in the shirt, on a wide brim curled up at the
 * sides.
 */
function cowboyHat(dark: Color, shirt: Color): BufferGeometry[] {
  const brimWide = 0.36;
  const brim = new CylinderGeometry(brimWide, brimWide, 0.025, 24, 1).scale(1, 1, 1.15);
  const places = brim.getAttribute('position');
  for (let i = 0; i < places.count; i++) {
    const across = places.getX(i) / brimWide;
    places.setY(i, places.getY(i) + 0.13 * across * across * across * across);
  }
  const crown = new CylinderGeometry(0.15, 0.185, 0.2, 12, 1);
  const top = crown.getAttribute('position');
  for (let i = 0; i < top.count; i++) {
    // The crown's dent: its top pressed down along the middle, front to back.
    if (top.getY(i) > 0.05) top.setY(i, top.getY(i) - 0.045 * (1 - Math.abs(top.getX(i)) / 0.15));
  }
  return [
    tinted(atBrim(brim, 0.08), dark),
    tinted(atBrim(crown, 0.19), dark),
    tinted(atBrim(new CylinderGeometry(0.183, 0.188, 0.045, 12, 1, true), 0.115), shirt, 1),
  ];
}

/** The helmet's parts for `helmet` (ADR 35), or none. */
function helmetGeometry(
  helmet: Helmet | null,
  pale: Color,
  dark: Color,
  shirt: Color,
): BufferGeometry[] {
  if (helmet === null) return [];
  if (helmet === 'cowboy') return cowboyHat(dark, shirt);
  const shell = skateHelmet(dark, shirt);
  if (helmet === 'cat-ears') return [...shell, ...catEar(1, dark, pale), ...catEar(-1, dark, pale)];
  if (helmet === 'visor') {
    // A pale band across the eyes, round the front of the face.
    const visor = onHead(
      new SphereGeometry(
        0.215,
        14,
        3,
        (3 * Math.PI) / 2 - 0.85,
        1.7,
        0.42 * Math.PI,
        0.16 * Math.PI,
      ),
    );
    return [...shell, tinted(visor, pale)];
  }
  return shell;
}

/**
 * The figure, feet on y = 0.12: side on, chest to the rider's right, knees bent, the leading arm
 * out over the nose and the other back and up. The chest and arms wear `shirt`; the head wears
 * `helmet` (ADR 35), merged in so it is the same draw.
 */
function figureGeometry(
  pale: Color,
  dark: Color,
  shirt: Color,
  helmet: Helmet | null,
): BufferGeometry {
  return merged([
    // Legs: the leading one ahead, the other behind, both to the hips.
    tinted(limb(0.17, 0.52).rotateX(0.42).translate(0, 0.36, -0.3), dark),
    tinted(limb(0.17, 0.52).rotateX(-0.42).translate(0, 0.36, 0.3), dark),
    // Hips and chest, leaning a little over the nose, and the sash between them.
    tinted(new BoxGeometry(0.3, 0.22, 0.52).translate(0, 0.66, 0), dark),
    tinted(new BoxGeometry(0.3, 0.52, 0.44).rotateX(-0.16).translate(0.02, 0.98, -0.05), shirt, 1),
    tinted(new BoxGeometry(0.31, 0.1, 0.45).rotateX(-0.16).translate(0.02, 0.9, -0.04), dark),
    tinted(new IcosahedronGeometry(HEAD.r, 1).translate(HEAD.x, HEAD.y, HEAD.z), pale),
    ...helmetGeometry(helmet, pale, dark, shirt),
    // Arms: the leading one out over the nose, the other back and up.
    tinted(
      limb(0.11, 0.56)
        .rotateX(Math.PI / 2 - 0.25)
        .translate(0, 1.1, -0.52),
      shirt,
      1,
    ),
    tinted(
      limb(0.11, 0.52)
        .rotateX(Math.PI / 2 + 0.55)
        .translate(0, 1.24, 0.42),
      shirt,
      1,
    ),
  ]);
}

/**
 * The outline's shell for `geometry` (an inverted hull): every point pushed `width` out along the
 * mean of the faces' normals at its place, so the shell closes over corners, and its morph
 * target pushed the same way. Drawn from inside, in ink, it shows as a thin dark line round the
 * silhouette.
 */
function shellOf(geometry: BufferGeometry, width: number): BufferGeometry {
  const places = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const key = (i: number) =>
    `${Math.round(places.getX(i) * 1e4)},${Math.round(places.getY(i) * 1e4)},${Math.round(places.getZ(i) * 1e4)}`;
  const sums = new Map<string, [number, number, number]>();
  for (let i = 0; i < places.count; i++) {
    const sum = sums.get(key(i)) ?? [0, 0, 0];
    sum[0] += normals.getX(i);
    sum[1] += normals.getY(i);
    sum[2] += normals.getZ(i);
    sums.set(key(i), sum);
  }
  const push = new Float32Array(places.count * 3);
  for (let i = 0; i < places.count; i++) {
    const [x, y, z] = sums.get(key(i)) ?? [0, 0, 0];
    const long = Math.sqrt(x * x + y * y + z * z) || 1;
    push.set([(x / long) * width, (y / long) * width, (z / long) * width], i * 3);
  }
  const pushed = (from: ArrayLike<number>) => {
    const out = new Float32Array(from.length);
    for (let i = 0; i < out.length; i++) out[i] = (from[i] ?? 0) + (push[i] ?? 0);
    return new BufferAttribute(out, 3);
  };
  const shell = new BufferGeometry();
  shell.setAttribute('position', pushed(places.array));
  const morph = geometry.morphAttributes['position']?.[0];
  if (morph) shell.morphAttributes['position'] = [pushed(morph.array)];
  return shell;
}

/**
 * Swirls `colours` (four) over the parts marked to be dyed, by their place on the rider: bands
 * that spiral out from a point beside the chest, blended softly, as a tie-dye's run.
 */
function dyed<T extends Material>(material: T, colours: readonly Color[]): T {
  const bend = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    bend(shader, renderer);
    shader.uniforms['uDye'] = { value: colours };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float dye;\nvarying float vDye;\nvarying vec3 vDyePlace;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDye = dye;\nvDyePlace = position;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DYE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, dyeAt(vDyePlace), vDye);',
      );
  };
  material.customProgramCacheKey = () => 'bent-dyed';
  return material;
}

/**
 * Paints the parts marked to be dyed (the shirt, or the deck) in one colour set from outside each
 * frame (`uDrift`), for the psychedelic drift.
 */
function drifted<T extends Material>(material: T, colour: Color): T {
  const bend = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    bend(shader, renderer);
    shader.uniforms['uDrift'] = { value: colour };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float dye;\nvarying float vDye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDye = dye;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uDrift;\nvarying float vDye;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uDrift, vDye);',
      );
  };
  material.customProgramCacheKey = () => 'bent-drifted';
  return material;
}

/** GLSL: the tie-dye's colour at a place on the rider, in its own units. */
const DYE_GLSL = /* glsl */ `
uniform vec3 uDye[4];
varying float vDye;
varying vec3 vDyePlace;
vec3 dyeAt(vec3 p) {
  vec2 q = vec2(p.z, p.y - 0.55 + p.x);
  float turns = atan(q.y, q.x) / 6.2831853 * 2.0 + length(q) * 2.4;
  float band = fract(turns) * 4.0;
  int i = int(floor(band));
  vec3 a = uDye[i];
  vec3 b = uDye[(i + 1) - 4 * ((i + 1) / 4)];
  return mix(a, b, smoothstep(0.3, 0.7, fract(band)));
}
`;

/**
 * Two arcs of `radius` in the plane y = 0, half a turn apart: one from +x round towards +z, the
 * other from −x round towards −z, each `ARC_TURN` of a turn long and fading to nothing at its end.
 */
function arcsGeometry(radius: number, wide: number, colour: Color): BufferGeometry {
  const steps = 16;
  const parts = [0, Math.PI].map((start) => {
    // A ring's angle runs from +x towards +y; laid flat by a quarter turn about x, from +x
    // towards +z.
    const ring = new RingGeometry(
      radius - wide / 2,
      radius + wide / 2,
      steps,
      1,
      start,
      ARC_TURN * 2 * Math.PI,
    ).rotateX(Math.PI / 2);
    const plain = ring.toNonIndexed();
    ring.dispose();
    plain.deleteAttribute('uv');
    plain.deleteAttribute('normal');
    const places = plain.getAttribute('position');
    const colours = new Float32Array(places.count * 4);
    for (let i = 0; i < places.count; i++) {
      // How far round the arc this point is, 0 at its start and 1 at its end.
      let angle = Math.atan2(places.getZ(i), places.getX(i)) - start;
      angle = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const along = Math.min(1, angle / (ARC_TURN * 2 * Math.PI));
      colours.set([colour.r, colour.g, colour.b, (1 - along) * (1 - along)], i * 4);
    }
    plain.setAttribute('color', new BufferAttribute(colours, 4));
    return plain;
  });
  return merged(parts);
}

/** The see-through material of an after-image or an arc, in one flat colour. */
function veil(colour: Color, vertexColors: boolean): MeshBasicMaterial {
  return bent(
    new MeshBasicMaterial({
      color: vertexColors ? 0xffffff : colour,
      vertexColors,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
}

/** A copy of the rider's frames of turn, holding `board` and `figure` meshes of its own. */
interface Turned {
  held: Group;
  flipped: Group;
  spun: Group;
  board: Mesh;
  figure: Mesh;
}

function turned(
  boardShape: BufferGeometry,
  figureShape: BufferGeometry,
  material: Material,
  figureMaterial = material,
): Turned {
  const board = new Mesh(boardShape, material);
  const figure = new Mesh(figureShape, figureMaterial);
  figure.position.y = 0.12;
  // Turned part of the way to face ahead, so that from behind the stance and both arms show.
  figure.rotation.y = STANCE;
  // The spin turns board and figure; the lean, heading and pitch belong to the travel, not to
  // the way the rider faces, so they are applied outside it.
  const spun = new Group();
  spun.add(board, figure);
  spun.scale.setScalar(SIZE);
  // The flip turns the whole rider about the middle of the figure, across the path, outside the
  // spin, so that it reads as head over heels from behind whichever way the rider faces.
  const flipped = new Group();
  flipped.position.y = FLIP_HEIGHT * SIZE;
  spun.position.y = -FLIP_HEIGHT * SIZE;
  flipped.add(spun);
  const held = new Group();
  held.add(flipped);
  held.rotation.order = 'YXZ';
  return { held, flipped, spun, board, figure };
}

/** Holds `t` as `pose` says, turned `spin` and flipped `flip` turns. */
function hold(t: Turned, pose: RiderPose, spin: number, flip: number): void {
  t.held.rotation.set(pose.pitch, -pose.yaw, pose.roll);
  t.flipped.rotation.x = flip * 2 * Math.PI;
  t.spun.rotation.y = -spin * 2 * Math.PI;
  // A grab tweaks the board under the figure, each way its own (ADR 17). The nose is at −z,
  // so a positive turn about x lifts it.
  t.board.rotation.set(pose.tweakPitch, 0, pose.tweakRoll);
  const influences = t.board.morphTargetInfluences;
  if (influences) influences[0] = pose.stream;
  // The board's outline, when it has one, streams with it.
  const shell = t.board.children[0];
  if (shell instanceof Mesh && shell.morphTargetInfluences) {
    shell.morphTargetInfluences[0] = pose.stream;
  }
  const wide = 1 / Math.sqrt(pose.tall);
  t.figure.scale.set(wide, pose.tall, wide);
}

/** What the rider wears (ADR 13, the rider's colours; `src/core/riderLook.ts`). */
export interface RiderPaint {
  /** The chest and arms. */
  readonly shirt: Color;
  /** The board's deck: the quaver's stem and flag, the record, the waveform's bars. */
  readonly deck: Color;
  /** Whether a thin line of ink is drawn round the rider. */
  readonly outline: boolean;
  /** Four colours swirled over the shirt and the deck, or none. */
  readonly dye: readonly Color[];
  /** The board the rider stands on (ADR 13, the boards). */
  readonly board: RiderBoard;
  /** Whether the shirt and deck take their colours from `drift` each frame (psychedelic). */
  readonly drifts: boolean;
  /** What the rider wears on their head (ADR 35), or nothing. */
  readonly helmet: Helmet | null;
}

/** The rider's own lit, flat-faced material, in its vertex colours. */
const lit = () => bent(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));

/** How far the outline stands out from the rider, in its own units. */
const OUTLINE = 0.028;

/**
 * `pale` and `dark` are the paper and the ink; `light` the colour of the after-images and arcs of
 * the heightened moment; `paint` what the rider wears.
 */
export function createRider(pale: Color, dark: Color, light: Color, paint: RiderPaint): Rider {
  // A drifting rider's board and figure each have their own colour of the moment, so their own
  // material; the same program draws both.
  const deckNow = paint.deck.clone();
  const shirtNow = paint.shirt.clone();
  const material = paint.drifts
    ? drifted(lit(), deckNow)
    : paint.dye.length === 4
      ? dyed(lit(), paint.dye)
      : lit();
  const figureMaterial = paint.drifts ? drifted(lit(), shirtNow) : material;
  const boardShape = BOARDS[paint.board](pale, dark, paint.deck);
  const figureShape = figureGeometry(pale, dark, paint.shirt, paint.helmet);
  const rider = turned(boardShape, figureShape, material, figureMaterial);
  // The outline: an ink shell behind the board and the figure, which carry it as they move.
  const shells: Mesh[] = [];
  let ink: MeshBasicMaterial | null = null;
  if (paint.outline) {
    ink = bent(new MeshBasicMaterial({ color: dark, side: BackSide }));
    for (const part of [rider.board, rider.figure]) {
      const shell = new Mesh(shellOf(part.geometry, OUTLINE), ink);
      part.add(shell);
      shells.push(shell);
    }
  }
  const group = new Group();
  group.add(rider.held);
  group.matrixAutoUpdate = false;

  // The pool of after-images, each drawn behind the rider, nearest first.
  const ghosts = Array.from({ length: AFTER_IMAGES }, () => {
    const ghost = turned(boardShape, figureShape, veil(light, false));
    ghost.held.visible = false;
    group.add(ghost.held);
    return ghost;
  });
  // The spin's arcs, swept by the board's nose and tail, turn with the spin about the board's
  // middle; the flip's, swept by the head and the feet, turn with the flip about its middle.
  const arcMaterial = veil(light, true);
  const spinArcs = new Mesh(
    // From the nose (−z), trailing towards +x.
    arcsGeometry(1.1 * SIZE, 0.12, light).rotateY(Math.PI / 2),
    arcMaterial,
  );
  spinArcs.position.y = (0.12 - FLIP_HEIGHT) * SIZE;
  rider.flipped.add(spinArcs);
  const flipArcs = new Mesh(
    arcsGeometry(0.85 * SIZE, 0.12, light).rotateZ(Math.PI / 2),
    arcMaterial,
  );
  rider.held.add(flipArcs);
  flipArcs.position.y = FLIP_HEIGHT * SIZE;
  spinArcs.visible = false;
  flipArcs.visible = false;
  let posed: RiderPose | null = null;
  let spinNow = 0;
  let flipNow = 0;

  return {
    group,
    pose(pose, spin, flip) {
      hold(rider, pose, spin, flip);
      posed = pose;
      spinNow = spin;
      flipNow = flip;
    },
    overspin(spinBack, flipBack, strength) {
      for (let i = 0; i < AFTER_IMAGES; i++) {
        const ghost = ghosts[i];
        if (!ghost) continue;
        // Each after-image comes in as the strength passes its share, the nearest first.
        const share = strength * AFTER_IMAGES - i;
        const shown = share > 0 && posed !== null;
        ghost.held.visible = shown;
        if (!shown || !posed) continue;
        hold(ghost, posed, spinNow - spinBack * (i + 1), flipNow - flipBack * (i + 1));
        (ghost.board.material as MeshBasicMaterial).opacity =
          AFTER_OPACITY * (share > 1 ? 1 : share) * (1 - i / (AFTER_IMAGES + 1));
      }
      // The arcs trail the way the rider turns: mirrored when it turns the other way.
      const spinning = strength > 0 && spinBack !== 0;
      spinArcs.visible = spinning;
      spinArcs.rotation.y = -spinNow * 2 * Math.PI;
      // A spin forwards carries the nose towards +x, so its arc trails towards −x.
      spinArcs.scale.x = spinBack > 0 ? -1 : 1;
      const flipping = strength > 0 && flipBack !== 0;
      flipArcs.visible = flipping;
      flipArcs.rotation.x = flipNow * 2 * Math.PI;
      // A backflip carries the head towards +z, so its arc trails towards −z.
      flipArcs.scale.z = flipBack > 0 ? -1 : 1;
      arcMaterial.opacity = ARC_OPACITY * strength;
    },
    drift(shirt, deck) {
      if (!paint.drifts) return;
      shirtNow.copy(shirt);
      deckNow.copy(deck);
    },
    dispose() {
      boardShape.dispose();
      figureShape.dispose();
      material.dispose();
      if (figureMaterial !== material) figureMaterial.dispose();
      for (const shell of shells) shell.geometry.dispose();
      ink?.dispose();
      for (const ghost of ghosts) (ghost.board.material as MeshBasicMaterial).dispose();
      spinArcs.geometry.dispose();
      flipArcs.geometry.dispose();
      arcMaterial.dispose();
    },
  };
}
