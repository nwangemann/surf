/**
 * The ride's renderer (ADR 13), in plain shapes: every ribbon, the floor between them (ADR 18) and
 * the sea drawn from the surface
 * function the simulation rides, each ribbon in its instrument's colour and shaded so that its
 * shape reads, with bands fixed to the path that show the speed. It reads the course, song time
 * and the ride's state and writes nothing back. A frame is a function of those alone, and drawing
 * one allocates nothing.
 */
import {
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { distanceAt } from '../core/clock.ts';
import { base64ToBytes } from '../core/course.ts';
import { createSignal, signalAt, trackOf } from '../core/layerSignal.ts';
import { createMood, moodAt, TIER_MOOD } from '../core/mood.ts';
import {
  oklchToLinearSrgb,
  oklchToLinearSrgbInto,
  themePalette,
  type Oklch,
} from '../core/palette.ts';
import { createSkyNow, seaColour, skyAt, sunGlowOf, themeOf } from '../core/theme.ts';
import {
  launchViewAt,
  overspinAt,
  setFloorRamps,
  type Ride,
  type RideState,
} from '../core/ride.ts';
import { buildSpine, createFrame, frameAt, type SpineFrame } from '../core/spine.ts';
import {
  bankAt,
  loudnessAt,
  floorRowAt,
  liftAt,
  ribbonRowAt,
  RailCache,
  ribbonSpanAt,
  riseAt,
  wallSine,
  type Surface,
} from '../core/surface.ts';
import { createRiderPose, riderPoseAt } from '../core/riderPose.ts';
import { ringLightAt } from '../core/ripple.ts';
import type { Trail } from '../core/trail.ts';
import {
  createTouchGlow,
  glowAtPoint,
  nearTop,
  streamerGlowAt,
  touchGlowAt,
  type TouchGlow,
} from '../core/touch.ts';
import { wallRun } from '../core/rideTuning.ts';
import type { RideCourse } from '../core/types.ts';
import { bent } from './bend.ts';
import { createPaint } from './paint.ts';
import { helmetFor } from '../core/helmet.ts';
import { createRider } from './rider.ts';
import {
  DRIFT,
  driftAt,
  driftColourInto,
  riderDrift,
  riderLook,
  type RiderBoard,
  type RiderColour,
} from '../core/riderLook.ts';
import { createRipples } from './ripples.ts';
import { createSky } from './sky.ts';
import { createCrystals } from './crystals.ts';
import { createDrumPads } from './drumPads.ts';
import { createDunes } from './dunes.ts';
import { createSkyRibbons } from './skyRibbons.ts';
import { createSteppingStones } from './steppingStones.ts';
import { createVineArches } from './vineArches.ts';
import { createSparks } from './sparks.ts';
import { createSpray } from './spray.ts';
import { createUpperRails } from './upperRails.ts';
import { createWake } from './wake.ts';
import { createWaterSheet, createWaterWorld } from './water.ts';

/** Metres of surface drawn behind the rider and ahead of them, in rows this far apart. */
const BEHIND = 16;
const AHEAD = 176;
const ROWS = BEHIND + AHEAD + 1;
/**
 * Where a ribbon's columns stand across it: as a share of its half-width, and as a share of its
 * skirt beyond the edge. Three columns for each side's fall, nine for the top.
 */
const ACROSS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, -0.5],
  [-1, 0],
  [-0.85, 0],
  [-0.6, 0],
  [-0.3, 0],
  [0, 0],
  [0.3, 0],
  [0.6, 0],
  [0.85, 0],
  [1, 0],
  [1, 0.5],
  [1, 1],
];
const COLS = ACROSS.length;
/** The same, as plain numbers for the frame loop: the share of the half-width, and of the skirt. */
const INNER = Float32Array.from(ACROSS, (column) => column[0]);
const OUTER = Float32Array.from(ACROSS, (column) => column[1]);
/** The sea's rows are this far apart, close enough to follow a ramp's curve (ADR 21), and it
 * reaches this far to each side. */
const SEA_ROW = 1;
const SEA_ROWS = Math.floor((BEHIND + AHEAD) / SEA_ROW) + 2;
const SEA_HALF = 90;
/** The sea is drawn a little under its true height, so a ribbon's foot stands clear of it. */
const SEA_SINK = 0.05;
/**
 * The floor under the ribbons (ADR 18) and the bowl (ADR 19): a row every `FLOOR_ROW` metres on
 * even metres along the path, so its rows never shift with the rider, and columns `FLOOR_COL` apart
 * out to `FLOOR_HALF` each side, past the lip at 26 m; then the flat deck in wider steps of
 * `DECK_COL` out to `DECK_HALF`, far enough that its outer edge is not the skyline from up the
 * wall. Where the floor is the sea it lies hidden under it.
 */
const FLOOR_ROW = 2;
const FLOOR_ROWS = Math.floor((ROWS - 2) / FLOOR_ROW) + 1;
const FLOOR_COL = 0.4;
const FLOOR_HALF = 26.8;
const DECK_COL = 2;
const DECK_HALF = 42;
const DECK_STEPS = Math.ceil((DECK_HALF - FLOOR_HALF) / DECK_COL);
const FLOOR_INNER = Math.round((2 * FLOOR_HALF) / FLOOR_COL) + 1;
const FLOOR_COLS = FLOOR_INNER + 2 * DECK_STEPS;
/** Metres across of the floor sheet's column `j`. */
const floorColumnX = (j: number): number => {
  const k = j - DECK_STEPS;
  if (k < 0) return -FLOOR_HALF + k * DECK_COL;
  if (k >= FLOOR_INNER) return FLOOR_HALF + (k - FLOOR_INNER + 1) * DECK_COL;
  return -FLOOR_HALF + k * FLOOR_COL;
};
/** A touched ribbon's glow is looked for within this many metres of the rider along the path. */
const GLOW_ROWS = 12;
/**
 * Free rotation's heightened moment (ADR 20): the after-images are this many steps' turn apart,
 * and at its height the field of view narrows by this share.
 */
const AFTER_STEPS = 1.4;
const FOV_PULL = 0.07;
/**
 * The powered glow (ADR 13): the heightened moment's light at this share at most, with a soft
 * pale aura round the rider at `GLOW_AURA`, breathing once every `GLOW_BREATH` seconds of song time.
 */
const GLOW_LIGHT = 0.5;
const GLOW_AURA = 0.7;
const GLOW_BREATH = 2.6;
/** The share of the rider's height over the surface the camera follows outside a launch's air. */
const CAMERA_FOLLOW = 0.3;

export interface RideRenderer {
  /**
   * Draws song time `t`. `blend` is how far to draw between the state's last step and this one.
   * The ride is passed each time: the tuning panel replaces it. `trail` is where the rider has
   * just been.
   */
  render(t: number, ride: Ride, state: RideState, blend: number, trail: Trail): void;
  resize(width: number, height: number, pixelRatio: number): void;
  /**
   * Builds every shader program the ride can need, with every part shown for the moment, so that
   * none is built mid-ride when sparks, the flare, after-images, arcs or ripples first appear.
   */
  warm(): void;
  /** Dynamic resolution: the scene's size each way as a share of the canvas's, 0.5–1. */
  setScale(scale: number): void;
  dispose(): void;
}

/** A palette colour as three's linear colour. */
function colourOf(colour: Oklch): Color {
  const [r, g, b] = oklchToLinearSrgb(colour);
  return new Color(Math.max(0, r), Math.max(0, g), Math.max(0, b));
}

const linear: number[] = [0, 0, 0];
const shade = { l: 0, c: 0, h: 0 };

/** Writes `colour`, its lightness and chroma scaled, into `out` as linear colour. Allocates nothing. */
function writeColour(out: Color, colour: Oklch, l = 1, c = 1): void {
  shade.l = colour.l * l;
  shade.c = colour.c * c;
  shade.h = colour.h;
  oklchToLinearSrgbInto(shade, linear);
  out.setRGB(Math.max(0, linear[0]!), Math.max(0, linear[1]!), Math.max(0, linear[2]!));
}

export interface RideRendererOptions {
  /** Whether hard drum hits send ripples over the sea. Off under reduced motion (ADR 15). */
  readonly ripples?: boolean;
  /** A calmer picture for a player who asked for less motion: the paint pass barely moves. */
  readonly calm?: boolean;
  /** A theme's id that overrides the course's own (`?theme=`, ADR 23). */
  readonly theme?: string;
  /** What the rider wears (ADR 13). The paper and ink unless given. */
  readonly riderColour?: RiderColour;
  /** The board the rider stands on (ADR 13, the boards). The quaver unless given. */
  readonly riderBoard?: RiderBoard;
  /** Whether the rider wears the theme's helmet (ADR 35). On unless given. */
  readonly helmet?: boolean;
}

export function createRideRenderer(
  canvas: HTMLCanvasElement,
  course: RideCourse,
  options: RideRendererOptions = {},
): RideRenderer {
  const path = buildSpine(course.spine);
  // The scene is drawn into the watercolour pass's texture, which does its own antialiasing.
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  const theme = themeOf(options.theme ?? course.theme);
  const paint = createPaint(renderer, options.calm ? 0.25 : 1, theme.paint);
  const bufferSize = new Vector2();
  let drawnAt = 1;
  const scene = new Scene();
  const palette = themePalette(theme, course.hue);
  const camera = new PerspectiveCamera(70, 9 / 16, 0.1, AHEAD + 40);

  // The sky is the voice's (ADR 12), between a dusk and a day by the section's mood.
  const voice = palette.roles.vocals.body;
  const zenithDusk = colourOf({ l: 0.2, c: 0.06, h: palette.hue });
  const zenithDay = colourOf({ l: 0.42, c: 0.13, h: palette.hue });
  const horizonDusk = colourOf({ l: 0.5, c: 0.07, h: voice.h });
  const horizonDay = colourOf({ l: 0.86, c: 0.11, h: voice.h });
  // A theme's own sky moves through the song between its keys (ADR 23); its colours are written
  // into these four each frame.
  const skyNow = createSkyNow();
  const themeSky = theme.sky && theme.sky.length > 0;
  const moodTable = theme.mood ?? TIER_MOOD;
  // The sun's colour, dimmed each frame while it is under the horizon.
  const sunBase = colourOf(theme.sun ?? palette.roles.vocals.glow);
  const sunColour = sunBase.clone();
  const sky = createSky(sunColour, colourOf(palette.ink), theme.skyReach, theme.skyHalo);
  scene.add(sky.mesh);
  const far = new Color();
  scene.fog = new Fog(far, AHEAD * 0.5, AHEAD);
  const light = new HemisphereLight(0xffffff, 0x223355, 3);
  scene.add(light);
  // A low light from where the sun stands, ahead: the face of a crest that looks back at the
  // rider is darker than its far side, so the shapes on a ribbon's top read from behind.
  const sun = new DirectionalLight(0xffffff, 2);
  scene.add(sun);
  const vocals = course.layers.findIndex((layer) => layer.role === 'vocals');
  // The voice's ribbons of light in the sky (ADR 12), when the song has a voice.
  const voiceLayer = course.layers[vocals];
  const voiceTrack = voiceLayer
    ? trackOf({ env: base64ToBytes(voiceLayer.env), active: voiceLayer.active }, voiceLayer.onsets)
    : null;
  const voiceSignal = createSignal();
  const skyRibbons = voiceTrack
    ? createSkyRibbons(
        colourOf({ l: 0.97, c: 0.05, h: voice.h }),
        colourOf({ l: voice.l * 0.85, c: voice.c * 1.25, h: voice.h }),
      )
    : null;
  if (skyRibbons) scene.add(skyRibbons.mesh);
  const mood = createMood();
  const barSeconds =
    (course.beats[course.bars[1] ?? 4] ?? 2) - (course.beats[course.bars[0] ?? 0] ?? 0);

  // One sheet of water for each ribbon, in its instrument's tints, and one for the sea, in nobody's.
  const world = createWaterWorld(AHEAD * 0.5, AHEAD);
  world.uFarColour.value = far;
  world.uSea.value = colourOf(seaColour(theme, 0.29, 0.04, palette.hue));
  const foam = colourOf(palette.paper);
  const ribbons = course.ribbons.map((track) => {
    const { shadow, body, glow } = palette.roles[track.role];
    const sheet = createWaterSheet(
      ROWS,
      COLS,
      {
        deep: colourOf({ l: body.l * 0.8, c: body.c, h: body.h }),
        body: colourOf(body),
        shadow: colourOf(shadow),
        glow: colourOf(glow),
        foam,
        foaming: 1,
        marks: 1,
      },
      world,
    );
    return sheet;
  });
  for (const ribbon of ribbons) scene.add(ribbon.mesh);
  const sea = createWaterSheet(
    SEA_ROWS,
    2,
    {
      deep: colourOf(seaColour(theme, 0.24, 0.03, palette.hue)),
      body: colourOf(seaColour(theme, 0.33, 0.045, palette.hue)),
      shadow: colourOf(palette.ink),
      glow: colourOf(seaColour(theme, 0.7, 0.05, palette.hue)),
      foam,
      foaming: 0,
      marks: 0.6,
    },
    world,
  );
  scene.add(sea.mesh);
  sea.edges.fill(-100);
  // Where the bowl's wall starts and its lip, across (ADR 19): set each frame from the ride's tuning.
  const bowl = new Vector2();
  // The shelves between and beside the ribbons and the bowl, a little lighter than the sea.
  const floor = createWaterSheet(
    FLOOR_ROWS,
    FLOOR_COLS,
    {
      deep: colourOf(seaColour(theme, 0.3, 0.035, palette.hue)),
      body: colourOf(seaColour(theme, 0.4, 0.05, palette.hue)),
      shadow: colourOf(palette.ink),
      glow: colourOf(seaColour(theme, 0.72, 0.05, palette.hue)),
      foam,
      foaming: 0.6,
      marks: 0.6,
      bowl,
    },
    world,
  );
  scene.add(floor.mesh);
  // No lip and no shadowed sides: it is all top.
  floor.edges.fill(-100);
  const floorXs = Float32Array.from({ length: FLOOR_ROWS * FLOOR_COLS }, (_, j) =>
    floorColumnX(j % FLOOR_COLS),
  );
  const floorYs = new Float32Array(FLOOR_ROWS * FLOOR_COLS);
  // The heights and places across of the sheet being written, kept to find its slopes from.
  const heights = new Float32Array(ROWS * COLS);
  const places = new Float32Array(ROWS * COLS);

  // Ripples from the drums' hard hits (ADR 15), when there are drums and motion is welcome.
  const drums = course.layers.findIndex((layer) => layer.role === 'drums');
  const drumLayer = course.layers[drums];
  const drumTrack =
    drumLayer && options.ripples !== false
      ? trackOf({ env: base64ToBytes(drumLayer.env), active: drumLayer.active }, drumLayer.onsets)
      : null;
  const ripples = drumTrack ? createRipples(path, colourOf(palette.roles.drums.glow)) : null;
  if (ripples) scene.add(ripples.mesh);
  const touch: TouchGlow = createTouchGlow();

  // The guitar's vines arch over its ribbon (ADR 12), when the song has a guitar.
  const guitar = course.ribbons.findIndex((track) => track.role === 'guitar');
  const vines =
    guitar < 0
      ? null
      : createVineArches(
          path,
          colourOf(palette.roles.guitar.shadow),
          colourOf(palette.roles.guitar.body),
          colourOf(palette.roles.guitar.glow),
        );
  if (vines) scene.add(vines.mesh);

  // The keys' stepping stones float along its ribbon (ADR 12), when the song has keys.
  const keys = course.ribbons.findIndex((track) => track.role === 'keys');
  const stones =
    keys < 0
      ? null
      : createSteppingStones(
          path,
          colourOf(palette.roles.keys.shadow),
          colourOf(palette.roles.keys.body),
          colourOf(palette.roles.keys.glow),
        );
  if (stones) scene.add(stones.mesh);

  // The synth's crystals stand far out in the sea (ADR 12), when the song has a synth.
  const synth = course.ribbons.findIndex((track) => track.role === 'synth');
  const crystals =
    synth < 0
      ? null
      : createCrystals(
          path,
          colourOf(palette.roles.synth.shadow),
          colourOf(palette.roles.synth.body),
          colourOf(palette.roles.synth.glow),
        );
  if (crystals) scene.add(crystals.mesh);

  // The bass's dunes break the sea outside the ribbons (ADR 12), when the song has a bass.
  const bass = course.ribbons.findIndex((track) => track.role === 'bass');
  const dunes =
    bass < 0
      ? null
      : createDunes(path, colourOf(palette.roles.bass.shadow), colourOf(palette.roles.bass.body));
  if (dunes) scene.add(dunes.mesh);

  // The drums' pads stand along the edges of its ribbon (ADR 12), when the song has drums.
  const drumRibbon = course.ribbons.findIndex((track) => track.role === 'drums');
  const pads =
    drumRibbon < 0
      ? null
      : createDrumPads(
          path,
          colourOf(palette.roles.drums.shadow),
          colourOf(palette.roles.drums.body),
          colourOf(palette.roles.drums.glow),
        );
  if (pads) scene.add(pads.mesh);

  // The light of free rotation's heightened moment (ADR 20), in the song's hue.
  const overLight = colourOf({ l: 0.96, c: 0.07, h: palette.hue });
  const wears = riderLook(options.riderColour ?? 'paper', palette);
  const rider = createRider(colourOf(palette.paper), colourOf(palette.ink), overLight, {
    shirt: colourOf(wears.shirt),
    deck: colourOf(wears.deck),
    outline: wears.outline,
    dye: wears.dye.map(colourOf),
    board: options.riderBoard ?? 'quaver',
    drifts: wears.drifts,
    helmet: helmetFor(theme.id, options.helmet ?? true),
  });
  // The psychedelic drift (ADR 13): its table, made once, and the colours of the moment.
  const hues = wears.drifts ? riderDrift(palette) : null;
  const driftRgb = [0, 0, 0];
  const shirtNow = new Color();
  const deckNow = new Color();
  const riderMiddle = new Vector3();
  scene.add(rider.group);
  const pose = createRiderPose();
  // The streamer behind the rider and their wake on the water.
  const wake = createWake(path, colourOf(palette.paper), foam, colourOf(palette.ink));
  scene.add(wake.mesh);
  // Spray where they come down onto the water and where they leave it.
  const spray = createSpray(path, foam);
  scene.add(spray.mesh);
  // Sparks off the edge the rider slides on, and the flare where the board meets it (ADR 25).
  const sparks = createSparks(
    path,
    course.ribbons.map((track) => colourOf(palette.roles[track.role].glow)),
    options.calm === true,
  );
  scene.add(sparks.mesh, sparks.flare);
  const contact = new Vector3();
  // The upper rails floating over their ribbons, and their shadow lines on them (ADR 31).
  const uppers = createUpperRails(
    path,
    ROWS,
    course.ribbons.map((track) => colourOf(palette.roles[track.role].glow)),
    course.ribbons.map((track) => colourOf(palette.roles[track.role].shadow)),
    world,
  );
  scene.add(uppers.rail, uppers.shadow);
  // Where the rider is this frame, for how hot the rail they grind is under them.
  let hotFrom = 0;
  let hotAcross = 0;
  const railHotAt = (s: number, x: number) => glowAtPoint(touch, s - hotFrom, x - hotAcross);
  // The rider's shadow on whatever is under them: it is what shows how high they are.
  const shadow = new Mesh(
    new CircleGeometry(0.75, 20).rotateX(-Math.PI / 2),
    bent(
      new MeshBasicMaterial({
        color: colourOf(palette.ink),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    ),
  );
  shadow.matrixAutoUpdate = false;
  scene.add(shadow);

  // The path's frame at each row, found once a frame and used by every ribbon.
  const frame: SpineFrame = createFrame();
  const rowPlace = new Float32Array(ROWS * 3);
  const rowRight = new Float32Array(ROWS * 3);
  const rowUp = new Float32Array(ROWS * 3);
  const span = new Float32Array(2);
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  const place = new Vector3();
  const look = new Vector3();

  /** Sets `frame`, `right`, `up` and `back` for the place `s` metres along the path. */
  const at = (s: number) => {
    frameAt(path, s, frame);
    right.set(frame.rx, 0, frame.rz);
    back.set(-frame.fx, -frame.fy, -frame.fz);
    up.crossVectors(back, right);
  };
  /** Writes the place `across` metres across and `height` up from the last `at` into `place`. */
  const offset = (across: number, height: number) =>
    place.set(frame.x, frame.y, frame.z).addScaledVector(right, across).addScaledVector(up, height);

  /** The floor's sheet, on the ribbons' rows from `first` metres along (ADR 18). */
  const drawFloor = (surface: Surface, s0: number, t: number, first: number) => {
    // Rows on even metres, so each stays where it is on the path as the rider moves.
    const odd = ((first % FLOOR_ROW) + FLOOR_ROW) % FLOOR_ROW;
    const start = odd === 0 ? 0 : FLOOR_ROW - odd;
    let anywhere = false;
    const { tuning } = surface;
    bowl.set(tuning.acrossLimit - wallRun(tuning), tuning.acrossLimit);
    for (let i = 0; i < FLOOR_ROWS; i++) {
      const row = i * FLOOR_COLS;
      const s = first + start + i * FLOOR_ROW;
      floorRowAt(surface, s, s0, t, floorXs, floorYs, row, FLOOR_COLS);
      // The sea's height here: the world's lift (ADR 21).
      const seaY = liftAt(surface, s);
      for (let j = row; j < row + FLOOR_COLS; j++) {
        // Where the sea is the floor, the sheet lies hidden under it.
        if ((floorYs[j] ?? 0) > seaY + 1e-4) anywhere = true;
        else floorYs[j] = seaY - 0.3;
      }
    }
    floor.mesh.visible = anywhere;
    if (!anywhere) return;
    const { positions, normals, coords } = floor;
    for (let i = 0; i < FLOOR_ROWS; i++) {
      const k = (start + i * FLOOR_ROW) * 3;
      const s = first + start + i * FLOOR_ROW;
      const px = rowPlace[k] ?? 0;
      const py = rowPlace[k + 1] ?? 0;
      const pz = rowPlace[k + 2] ?? 0;
      const rx = rowRight[k] ?? 0;
      const ry = rowRight[k + 1] ?? 0;
      const rz = rowRight[k + 2] ?? 0;
      const ux = rowUp[k] ?? 0;
      const uy = rowUp[k + 1] ?? 0;
      const uz = rowUp[k + 2] ?? 0;
      // Forward is up × right.
      const fx = uy * rz - uz * ry;
      const fy = uz * rx - ux * rz;
      const fz = ux * ry - uy * rx;
      const before = (i > 0 ? i - 1 : i) * FLOOR_COLS;
      const after = (i + 1 < FLOOR_ROWS ? i + 1 : i) * FLOOR_COLS;
      const apart = ((i + 1 < FLOOR_ROWS ? i + 1 : i) - (i > 0 ? i - 1 : i)) * FLOOR_ROW;
      for (let j = 0; j < FLOOR_COLS; j++) {
        const point = i * FLOOR_COLS + j;
        const x = floorXs[point] ?? 0;
        const y = floorYs[point] ?? 0;
        const v = point * 3;
        positions[v] = px + rx * x + ux * y;
        positions[v + 1] = py + ry * x + uy * y;
        positions[v + 2] = pz + rz * x + uz * y;
        coords[v] = x;
        coords[v + 1] = s;
        coords[v + 2] = y;
        const left = j > 0 ? point - 1 : point;
        const rightward = j + 1 < FLOOR_COLS ? point + 1 : point;
        const across =
          ((floorYs[rightward] ?? 0) - (floorYs[left] ?? 0)) /
          ((floorXs[rightward] ?? 0) - (floorXs[left] ?? 0) || 1);
        const along = ((floorYs[after + j] ?? 0) - (floorYs[before + j] ?? 0)) / (apart || 1);
        normals[v] = ux - across * rx - along * fx;
        normals[v + 1] = uy - across * ry - along * fy;
        normals[v + 2] = uz - across * rz - along * fz;
      }
    }
    floor.written(true);
  };

  const railCache = new RailCache(ROWS, ribbons.length);
  const railPair = new Float32Array(2);

  /** `grinding` is the upper rail the rider grinds, or −1: then the ribbon under it is not lit. */
  const drawSurfaces = (
    surface: Surface,
    s0: number,
    t: number,
    riderX: number,
    grinding: number,
  ) => {
    const first = Math.floor(s0) - BEHIND;
    for (let i = 0; i < ROWS; i++) {
      at(first + i);
      const k = i * 3;
      rowPlace[k] = frame.x;
      rowPlace[k + 1] = frame.y;
      rowPlace[k + 2] = frame.z;
      rowRight[k] = right.x;
      rowRight[k + 1] = right.y;
      rowRight[k + 2] = right.z;
      rowUp[k] = up.x;
      rowUp[k + 1] = up.y;
      rowUp[k + 2] = up.z;
    }
    const skirt = surface.tuning.skirt;
    const rings = ripples ? ripples.mesh.count : 0;
    for (let r = 0; r < ribbons.length; r++) {
      const ribbon = ribbons[r];
      if (!ribbon) continue;
      // A ribbon that is nowhere in the stretch drawn (its instrument rests) is left out whole.
      let anywhere = false;
      for (let i = 0; i < ROWS && !anywhere; i++) anywhere = riseAt(surface, r, first + i) > 0;
      ribbon.mesh.visible = anywhere;
      if (!anywhere) continue;
      const { positions, normals, coords, lights, edges, rails } = ribbon;
      for (let i = 0; i < ROWS; i++) {
        const s = first + i;
        const k = i * 3;
        // Where the ribbon is not, its row lies hidden under the sea.
        const there = riseAt(surface, r, s) > 0;
        ribbonSpanAt(surface, r, s, span);
        // The ribbon under the rider glows where it is touched (ADR 13).
        const lit = there && grinding < 0 && touch.ribbon === r && Math.abs(s - s0) < GLOW_ROWS;
        const ringed = there && rings > 0;
        const centre = span[0] ?? 0;
        const half = span[1] ?? 0;
        const row = i * COLS;
        // How grindable each edge is here (ADR 25): its rail line.
        if (there) railCache.at(surface, r, s, s0, t, railPair);
        else railPair.fill(0);
        const railLeft = railPair[0] ?? 0;
        const railRight = railPair[1] ?? 0;
        for (let j = 0; j < COLS; j++) {
          places[row + j] = centre + (INNER[j] ?? 0) * half + (OUTER[j] ?? 0) * skirt;
        }
        if (there) ribbonRowAt(surface, r, s, s0, t, places, heights, row, COLS);
        else heights.fill(liftAt(surface, s) - 0.3, row, row + COLS);
        const px = rowPlace[k] ?? 0;
        const py = rowPlace[k + 1] ?? 0;
        const pz = rowPlace[k + 2] ?? 0;
        const rx = rowRight[k] ?? 0;
        const ry = rowRight[k + 1] ?? 0;
        const rz = rowRight[k + 2] ?? 0;
        const ux = rowUp[k] ?? 0;
        const uy = rowUp[k + 1] ?? 0;
        const uz = rowUp[k + 2] ?? 0;
        for (let j = 0; j < COLS; j++) {
          const point = row + j;
          const x = places[point] ?? 0;
          const y = heights[point] ?? 0;
          const v = point * 3;
          positions[v] = px + rx * x + ux * y;
          positions[v + 1] = py + ry * x + uy * y;
          positions[v + 2] = pz + rz * x + uz * y;
          coords[v] = x;
          coords[v + 1] = s;
          coords[v + 2] = y;
          const beyond = Math.abs(OUTER[j] ?? 0);
          edges[point] = beyond > 0 ? beyond * skirt : (Math.abs(INNER[j] ?? 0) - 1) * half;
          let g = lit ? glowAtPoint(touch, s - s0, x - riderX) : 0;
          // And where a ripple's ring is passing over it (ADR 15).
          if (ringed && ripples) g = Math.min(1, g + ringLightAt(ripples.rings, rings, s, x));
          lights[point] = g;
          const inner = INNER[j] ?? 0;
          rails[point] = inner < 0 ? railLeft : inner > 0 ? railRight : 0;
        }
      }
      // Each point's normal, from the slopes to its neighbours along the path and across it.
      for (let i = 0; i < ROWS; i++) {
        const k = i * 3;
        const rx = rowRight[k] ?? 0;
        const ry = rowRight[k + 1] ?? 0;
        const rz = rowRight[k + 2] ?? 0;
        const ux = rowUp[k] ?? 0;
        const uy = rowUp[k + 1] ?? 0;
        const uz = rowUp[k + 2] ?? 0;
        // Forward is up × right.
        const fx = uy * rz - uz * ry;
        const fy = uz * rx - ux * rz;
        const fz = ux * ry - uy * rx;
        const before = i > 0 ? i - 1 : i;
        const after = i + 1 < ROWS ? i + 1 : i;
        for (let j = 0; j < COLS; j++) {
          const point = i * COLS + j;
          const left = j > 0 ? point - 1 : point;
          const rightward = j + 1 < COLS ? point + 1 : point;
          const wide = (places[rightward] ?? 0) - (places[left] ?? 0);
          const across =
            wide > 1e-4 ? ((heights[rightward] ?? 0) - (heights[left] ?? 0)) / wide : 0;
          const along =
            ((heights[after * COLS + j] ?? 0) - (heights[before * COLS + j] ?? 0)) /
            (after - before);
          const v = point * 3;
          normals[v] = ux - across * rx - along * fx;
          normals[v + 1] = uy - across * ry - along * fy;
          normals[v + 2] = uz - across * rz - along * fz;
        }
      }
      ribbon.written();
    }

    drawFloor(surface, s0, t, first);

    const seaFirst = Math.floor((s0 - BEHIND) / SEA_ROW) * SEA_ROW;
    for (let i = 0; i < SEA_ROWS; i++) {
      const s = seaFirst + i * SEA_ROW;
      at(s);
      const lifted = liftAt(surface, s);
      for (let j = 0; j < 2; j++) {
        const x = j === 0 ? -SEA_HALF : SEA_HALF;
        offset(x, lifted - SEA_SINK);
        const v = (i * 2 + j) * 3;
        sea.positions[v] = place.x;
        sea.positions[v + 1] = place.y;
        sea.positions[v + 2] = place.z;
        sea.normals[v] = up.x;
        sea.normals[v + 1] = up.y;
        sea.normals[v + 2] = up.z;
        sea.coords[v] = x;
        sea.coords[v + 1] = s;
        // Its own height is never near the waterline: the sea has no shore with itself.
        sea.coords[v + 2] = 1;
      }
    }
    sea.written(true);
  };

  return {
    render(t, ride, state, blend, trail) {
      const { surface, tuning } = ride;
      const s0 = distanceAt(surface.dist, t);
      setFloorRamps(ride, state);

      // The section's mood: how light the sky is, and how strong its colours.
      moodAt(course.sections, t, barSeconds, mood, moodTable);
      if (themeSky) {
        skyAt(theme, course.durationSec > 0 ? t / course.durationSec : 0, skyNow);
        writeColour(zenithDay, skyNow.zenith);
        writeColour(zenithDusk, skyNow.zenith, 0.5, 0.6);
        writeColour(horizonDay, skyNow.horizon);
        writeColour(horizonDusk, skyNow.horizon, 0.5, 0.6);
      }
      sunColour.copy(sunBase).multiplyScalar(sunGlowOf(skyNow.sunHeight));
      sky.zenith.lerpColors(zenithDusk, zenithDay, mood.light);
      sky.horizon.lerpColors(horizonDusk, horizonDay, mood.light);
      sky.update(t, vocals < 0 ? 0 : loudnessAt(surface, vocals, t), mood.saturation);
      const grey = 0.2126 * sky.horizon.r + 0.7152 * sky.horizon.g + 0.0722 * sky.horizon.b;
      far.setRGB(grey, grey, grey).lerp(sky.horizon, mood.saturation);
      light.intensity = 1.5 + 0.6 * mood.light;
      sun.intensity = 1.6 + 0.6 * mood.light;
      // The sun stands ahead, between where the path is heading and where it set out for.
      at(0);
      sky.sun.set(frame.fx * 0.6, 0, frame.fz * 0.6);
      at(s0 + 60);
      sky.sun.x += frame.fx;
      sky.sun.z += frame.fz;
      sky.sun.normalize().setY(skyNow.sunHeight).normalize();
      sun.position.copy(sky.sun).setY(0.25 + skyNow.sunHeight);
      if (skyRibbons && voiceTrack) {
        signalAt(voiceTrack, t, barSeconds, voiceSignal);
        skyRibbons.update(t, voiceSignal.presence, voiceSignal.loud, mood.saturation, sky.sun);
      }
      world.uTime.value = t;
      world.uLight.value = mood.light;
      world.uSaturation.value = mood.saturation;

      // The rider, drawn between the last step and this one: leaning into the carve, turned by
      // the spin.
      const x = state.px + (state.x - state.px) * blend;
      const y = state.py + (state.y - state.py) * blend;
      touchGlowAt(state, t, touch);
      if (ripples && drumTrack) ripples.update(surface, drums, drumTrack, t);
      drawSurfaces(surface, s0, t, x, state.upper);
      hotFrom = s0;
      hotAcross = x;
      uppers.update(surface, ride.uppers, Math.floor(s0) - BEHIND, s0, t, state.upper, railHotAt);
      vines?.update(surface, guitar, s0, t);
      stones?.update(surface, keys, s0, t, mood.light);
      crystals?.update(surface, synth, s0, t, mood.light);
      dunes?.update(surface, bass, s0, t, mood.light);
      pads?.update(surface, drumRibbon, s0, t, mood.light);
      const spin = state.pspin + (state.spin - state.pspin) * blend;
      const flip = state.pflip + (state.flip - state.pflip) * blend;
      at(s0);
      offset(x, y);
      rider.group.matrix.makeBasis(right, up, back).setPosition(place);
      const speed = (distanceAt(surface.dist, t + 0.1) - s0) * 10;
      rider.pose(riderPoseAt(state, speed, blend, pose), spin, flip);
      if (hues) {
        // Still, at rest opposite the drums, for a player who asked for less motion.
        const shirtAt = options.calm ? 0.5 : driftAt(t);
        const deckAt = options.calm ? 0.5 : driftAt(t, DRIFT.deckLag);
        driftColourInto(hues.shirt, hues.steps, shirtAt, driftRgb);
        shirtNow.setRGB(driftRgb[0] ?? 0, driftRgb[1] ?? 0, driftRgb[2] ?? 0);
        driftColourInto(hues.deck, hues.steps, deckAt, driftRgb);
        deckNow.setRGB(driftRgb[0] ?? 0, driftRgb[1] ?? 0, driftRgb[2] ?? 0);
        rider.drift(shirtNow, deckNow);
      }
      // The heightened moment (ADR 20): after-images at the angles the rider passed through a
      // moment ago (what one step turned, a little more than a step apart), and arcs, unless the
      // player asked for less motion. The light round the rider and the halo are drawn below.
      const over = overspinAt(ride, state, t);
      const moving = options.calm ? 0 : over;
      rider.overspin(
        (state.spin - state.pspin) * AFTER_STEPS,
        (state.flip - state.pflip) * AFTER_STEPS,
        moving,
      );
      riderMiddle.copy(place).addScaledVector(up, 0.9);
      wake.update(surface, trail, state, x, y, t, blend, streamerGlowAt(state, t));
      spray.update(surface, trail, state, blend);
      sparks.update(surface, trail, state, blend);
      // The contact: the edge's corner, or the top of an upper rail under the board.
      offset(x + (state.upper >= 0 ? 0 : state.slide * 0.1), y + 0.05);
      contact.copy(place);
      offset(x, state.floor + 0.04);
      shadow.matrix.makeBasis(right, up, back).setPosition(place);

      // The camera: behind and above, following part of the rider's travel across and the height
      // of what they ride, looking down the path, rolled a little with its bank. Up the bowl's
      // wall (ADR 19) it moves out with the rider, turns towards the middle and leans with the
      // wall, all by how steep the wall is under them, so the bowl's far side comes into view.
      // In a launch's air (ADR 21) it rises with more of the rider's height, draws back and
      // widens, so the rider and the ground ahead stay in view, and eases back after the landing.
      const launchView = launchViewAt(ride, state, t);
      const steep = wallSine(tuning, x);
      // Eased in from the foot, so the camera starts to move and turn without a jolt.
      const share = (steep * Math.abs(steep)) / (tuning.wallLip * tuning.wallLip);
      const drift = x * tuning.cameraFollow + share * tuning.cameraWallOut;
      const follow = CAMERA_FOLLOW + (tuning.launchCameraFollow - CAMERA_FOLLOW) * launchView;
      const height = state.floor + (y - state.floor) * follow;
      at(s0 + tuning.cameraAhead);
      offset(drift - share * tuning.cameraWallTurn, height * 0.5 + 0.5);
      look.copy(place);
      const lookFloor = frame.y;
      at(s0 - tuning.cameraBack - tuning.launchCameraBack * launchView);
      offset(drift, tuning.cameraUp + tuning.launchCameraUp * launchView + height);
      camera.position.copy(place);
      // On a slope the look rises by `cameraLevel` of the path's drop between camera and look, so
      // the camera tilts less than the path and the ground is seen to fall away (ADR 29).
      look.y += tuning.cameraLevel * (frame.y - lookFloor);
      camera.up
        .copy(up)
        .addScaledVector(
          right,
          bankAt(surface, s0) * tuning.cameraRoll - share * tuning.wallLip * tuning.cameraWallLean,
        );
      camera.lookAt(look);
      // The heightened moment pulls the view in a little.
      const fov =
        tuning.cameraFov * (1 - FOV_PULL * moving + tuning.launchCameraWiden * launchView);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      // The water is lit in the camera's own frame.
      camera.updateMatrixWorld();
      world.uSun.value.copy(sun.position).normalize().transformDirection(camera.matrixWorldInverse);
      world.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
      sparks.placeFlare(state, trail, t, contact, camera.quaternion);
      // A full charge held, or the powered window, lights the rider softly, breathing slowly on
      // song time and not the beat (ADR 13, ADR 15); with less motion it holds still. The
      // heightened moment, when stronger, wins.
      const breath = options.calm ? 1 : 0.75 + 0.25 * Math.cos((2 * Math.PI * t) / GLOW_BREATH);
      const glow = pose.glow * GLOW_LIGHT * breath;
      const aura = pose.glow * GLOW_AURA * breath;
      if (over > 0 || glow > 0) {
        riderMiddle.project(camera);
        paint.focus(
          riderMiddle.x * 0.5 + 0.5,
          riderMiddle.y * 0.5 + 0.5,
          over > glow ? over : glow,
          nearTop(over),
          overLight,
          aura,
        );
      } else {
        paint.focus(0.5, 0.5, 0, 0, overLight, 0);
      }
      paint.render(scene, camera, t);
    },
    warm() {
      const hidden: Object3D[] = [];
      scene.traverse((object) => {
        if (!object.visible) hidden.push(object);
        object.visible = true;
      });
      renderer.compile(scene, camera);
      for (const object of hidden) object.visible = false;
    },
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(Math.min(2, pixelRatio));
      renderer.setSize(width, height, false);
      renderer.getDrawingBufferSize(bufferSize);
      paint.resize(bufferSize.x, bufferSize.y);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    setScale(scale) {
      if (scale === drawnAt) return;
      drawnAt = scale;
      paint.setScale(scale);
      // For measuring scripts and tests to read.
      canvas.dataset['scale'] = String(scale);
    },
    dispose() {
      rider.dispose();
      wake.dispose();
      spray.dispose();
      sparks.dispose();
      uppers.dispose();
      shadow.geometry.dispose();
      shadow.material.dispose();
      for (const sheet of [sea, floor, ...ribbons]) sheet.dispose();
      ripples?.dispose();
      vines?.dispose();
      stones?.dispose();
      crystals?.dispose();
      dunes?.dispose();
      pads?.dispose();
      sky.dispose();
      skyRibbons?.dispose();
      paint.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
