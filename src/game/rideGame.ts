/**
 * The game: one song ridden from start to finish (ADR 13). It owns the frame loop, which lives
 * outside React: read song time, run the ride's steps up to it, draw. There is no score: React is
 * told the phase and how far through the song a few times a second through `subscribe`.
 */
import { createAudioEngine, type AudioEngine } from '../audio/engine.ts';
import {
  createHeldNote,
  createWaterSounds,
  playTone,
  type HeldNote,
  type WaterSounds,
} from '../audio/tone.ts';
import { createBot } from '../core/bot.ts';
import { terrainTuning, toDownhill, type Terrain } from '../core/downhill.ts';
import {
  countTurns,
  createTurnCount,
  linksShown,
  ROTATION_COUNTER,
  turnsLanded,
  turnsShown,
} from '../core/turnCount.ts';
import { HAPTIC, hapticFor, noHaptics, type Haptics } from '../core/haptics.ts';
import type { Role } from '../core/layers.ts';
import { createGovernor, governFrame, MIN_SCALE } from '../core/resolution.ts';
import {
  airborne,
  copyRideState,
  createRide,
  createRideLog,
  createRideState,
  RIDE_FX,
  RIDE_FX_SIZE,
  RIDE_FX_SLOTS,
  recordRideIntent,
  RIDE_INTENT,
  RIDE_MODE,
  overspinAt,
  RIDE_RATE,
  rideBlendAt,
  stepRide,
  type Ride,
  type RideIntentKind,
  type RideRotation,
  type RideState,
} from '../core/ride.ts';
import { createTrail, nextTrailTick, recordTrail, TRAIL } from '../core/trail.ts';
import {
  CHARACTERS,
  REGISTER,
  withCharacters,
  type Character,
  type RideTuning,
} from '../core/rideTuning.ts';
import { createLessons, learn, lessonFor, taught, type Lesson } from '../core/firstRide.ts';
import { advanceClock, clockAt, createRenderClock, resumePoint } from '../core/songClock.ts';
import { buildSurface, ribbonSpanAt, riseAt, type Surface } from '../core/surface.ts';
import {
  clinkLevel,
  grindLevel,
  hissLevel,
  landingLevel,
  onRail,
  railCatchAt,
  railNote,
  railVoice,
  airPopNote,
  grabNote,
  landingNote,
  moveNote,
  resolveLevel,
  resolveNote,
  trickNote,
  overspinLevel,
  overspinNote,
  overspinVoice,
  splashLevel,
  TONE_VOICES,
  toneHueFor,
  TOUCH,
} from '../core/touch.ts';
import { themeOf } from '../core/theme.ts';
import type { RiderBoard, RiderColour } from '../core/riderLook.ts';
import type { RideCourse } from '../core/types.ts';
import { createRideRenderer } from '../render/rideRenderer.ts';

export type RidePhase =
  'ready' | 'loading' | 'playing' | 'paused' | 'ended' | 'frozen' | 'failed' | 'preview';

/** What the screen shows over the ride. A new object each time something in it changes. */
export interface RideView {
  readonly phase: RidePhase;
  /** Where the rider is across the path, in metres to one decimal, and whether they are in the air. */
  readonly across: number;
  readonly airborne: boolean;
  /** Whether the rider is grinding an upper rail (ADR 31). */
  readonly grinding: boolean;
  /** How far through the song, 0–1. */
  readonly progress: number;
  readonly problem: string;
  /** In a ride that teaches: the mark to show the thumb now, and whether all has been shown. */
  readonly hint: Lesson | null;
  readonly taught: boolean;
  /** How the air turns the rider in this ride (ADR 20): fixed for the whole song. */
  readonly rotation: RideRotation;
  /** What there is to ride (ADR 32): fixed for the whole song. */
  readonly terrain: Terrain;
  /**
   * The downhill ride's rotation counter (ADR 29, 30): the whole turns of this run of turning to
   * show, 0 for none, and whether the run is over and it is fading out.
   */
  readonly turns: number;
  readonly turnsLanded: boolean;
  /** The links in the shown run's chain (ADR 39): grinds between spin segments, 0 for none. */
  readonly links: number;
}

export interface RideGameOptions {
  /** The song time to start from, in seconds. */
  readonly startAt?: number;
  /** Draw the one frame at `startAt` and stop: no sound, no loop. */
  readonly freeze?: boolean;
  readonly trackUrl: string;
  /**
   * Hold the scene at this scale (0.5–1), whatever frames cost: for judging sharpness and for
   * measuring. Without it the scale follows the frame time.
   */
  readonly scale?: number;
  /** The autopilot rides (ADR 14): the player's intents are not taken. */
  readonly bot?: boolean;
  /**
   * A silent picture of the ride for behind a menu: the autopilot rides from `startAt` with no
   * sound, on the display's clock, and starts the song over when it ends. It runs at once and
   * takes no input.
   */
  readonly preview?: boolean;
  /** The largest scale the frame-time governor may use (0.5–1; default 1), for a picture behind a menu. */
  readonly maxScale?: number;
  /**
   * How the air turns the rider (ADR 20). Set tricks unless given; the autopilot always rides set
   * tricks.
   */
  readonly rotation?: RideRotation;
  /** What there is to ride (ADR 32, 38). Enhanced unless given. */
  readonly terrain?: Terrain;
  /** Tapered ribbon edges, a trial (ADR 34): the share of the half-width they taper over; off unless given. */
  readonly edgeTaper?: number;
  /** Less motion (no ripples, a stiller paint pass). Unless given, the device's own setting. */
  readonly lessMotion?: boolean;
  /** Milliseconds later than the device reports that the player hears the music. */
  readonly latencyMs?: number;
  /** The first ride: watch what the player does and say which mark to show (`src/core/firstRide.ts`). */
  readonly teach?: boolean;
  /** What taps the hand on a pop and a landing. Nothing, unless the native shell gives one. */
  readonly haptics?: Haptics;
  /** A theme's id that overrides the course's own (`?theme=`, ADR 23). */
  readonly theme?: string;
  /** What the rider wears (ADR 13). The paper and ink unless given. */
  readonly riderColour?: RiderColour;
  /** The board the rider stands on (ADR 13). The quaver unless given. */
  readonly riderBoard?: RiderBoard;
  /** Whether the rider wears the theme's helmet (ADR 35). On unless given. */
  readonly helmet?: boolean;
}

export type CharacterOverrides = Partial<Record<Role, Partial<Character>>>;

export interface RideGame {
  subscribe(listener: () => void): () => void;
  view(): RideView;
  /**
   * Makes the audio engine (its context waits, suspended, for the tap) and decodes the song's
   * bytes, so that `start` has nothing left to load. Calling it is optional: without it `start`
   * fetches `trackUrl` itself.
   */
  prepare(bytes: ArrayBuffer): Promise<void>;
  /** Starts the song. Call it from a touch or a click: browsers start sound only from one. */
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  /** From a pause or the song's end: rides the song again from its first bar. */
  again(): void;
  /** An intent from the player, stamped with the input event's `timeStamp`. */
  intent(kind: RideIntentKind, timeStampMs: number, x?: number): void;
  /** Whether the rider is clear of the surface: a drag spins them then, and carves otherwise. */
  airborne(): boolean;
  /**
   * Sets the tuning and the instruments' characters, while the game runs, to the defaults (the
   * terrain's, `terrainTuning`) with these values replaced. The surfaces are built again; the
   * rider stays where they are.
   */
  setTuning(overrides: Partial<RideTuning>, characters?: CharacterOverrides): void;
  tuning(): RideTuning;
  /** The instruments that have a ribbon in this ride, in the course's order. */
  readonly roles: readonly Role[];
  readonly title: string;
  /** Where each section of the song after the first begins, as a share of the song (0–1). */
  readonly sections: readonly number[];
  dispose(): void;
}

/** Seconds of quiet before the song starts. */
const LEAD_IN = 1;
const VIEW_INTERVAL_MS = 100;

interface Checkpoint {
  readonly state: RideState;
  intents: number;
  taken: boolean;
}

/** Where the ride starts across the path: the middle of the ribbon nearest the middle line. */
function startAcross(ride: Ride): number {
  const span = new Float32Array(2);
  let best = 0;
  let distance = Infinity;
  for (let r = 0; r < ride.surface.ribbons.length; r++) {
    if (riseAt(ride.surface, r, 0) < 1) continue;
    ribbonSpanAt(ride.surface, r, 0, span);
    const centre = span[0] ?? 0;
    if (Math.abs(centre) < distance) {
      distance = Math.abs(centre);
      best = centre;
    }
  }
  return best;
}

export function createRideGame(
  canvas: HTMLCanvasElement,
  built: RideCourse,
  options: RideGameOptions,
): RideGame {
  // Every song is ridden downhill (ADR 29, 30), Enhanced or Calm (ADR 32, 38): the built ride is
  // the base it is made from.
  const terrain: Terrain = options.terrain ?? 'enhanced';
  const baseTuning: RideTuning =
    options.edgeTaper === undefined
      ? terrainTuning(terrain)
      : { ...terrainTuning(terrain), edgeTaper: options.edgeTaper };
  const course = toDownhill(built, baseTuning, terrain);
  // Travelling ripples are motion the music starts: left out for a player who asked for less.
  const calm = options.lessMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = createRideRenderer(canvas, course, {
    ripples: !calm,
    calm,
    ...(options.theme === undefined ? {} : { theme: options.theme }),
    ...(options.riderColour === undefined ? {} : { riderColour: options.riderColour }),
    ...(options.riderBoard === undefined ? {} : { riderBoard: options.riderBoard }),
    ...(options.helmet === undefined ? {} : { helmet: options.helmet }),
  });
  // A frozen frame draws once; a ride's parts that appear only later (sparks, the flare,
  // after-images, arcs) get their shaders built now, not in the middle of the ride.
  if (!options.freeze) renderer.warm();
  const clock = createRenderClock();
  const log = createRideLog();
  let startAt = Math.max(0, options.startAt ?? 0);

  let tuning: RideTuning = baseTuning;
  let characters: Readonly<Record<Role, Character>> = CHARACTERS;
  const piloted = options.bot === true || options.preview === true;
  const rotation: RideRotation = piloted ? 'tricks' : (options.rotation ?? 'tricks');
  const rideFor = (surface: Surface): Ride => createRide(course, surface, surface.tuning, rotation);
  let ride: Ride = rideFor(buildSurface(course, tuning, characters));
  const state = createRideState(ride, startAcross(ride));
  let bot = piloted ? createBot(ride, course.seed) : null;
  // The rotation counter, on every ride (ADR 30).
  const turnCount = ROTATION_COUNTER ? createTurnCount() : null;
  /** Runs the ride's steps up to song time `t`, the autopilot thinking on the way if it rides. */
  const step = (t: number) => {
    if (bot) bot.run(ride, state, log, t);
    else stepRide(ride, state, log, t);
  };
  const trail = createTrail();
  /** The same, stopping at each step where the trail takes a record, so it is the same at any pace. */
  const run = (t: number) => {
    for (let next = nextTrailTick(state); next / RIDE_RATE <= t; next += TRAIL.every) {
      step(next / RIDE_RATE);
      if (state.tick < next) break;
      recordTrail(trail, state, ride.tuning.slideLet);
    }
    step(t);
  };
  let engine: AudioEngine | null = null;
  /** The song decoded, once `prepare` (or `start`, without it) has asked for it. */
  let decoded: Promise<unknown> | null = null;
  const makeEngine = (): AudioEngine => {
    const made = createAudioEngine();
    made.setUserOffset((options.latencyMs ?? 0) / 1000);
    // A phone call or an alarm stops the sound (iOS): pause as for a hidden page.
    made.onInterrupted(() => pause());
    engine = made;
    return made;
  };
  let phase: RidePhase = 'ready';
  let problem = '';
  let frame = 0;
  let songTime = startAt;
  let lastView = 0;
  let lastFrame = 0;
  const governor = createGovernor(Math.min(1, Math.max(MIN_SCALE, options.maxScale ?? 1)));

  // The state at the start of each bar, to go back to when a pause resumes from there.
  const barTimes = course.bars.map((beat) => course.beats[beat] ?? 0);
  const checkpoints: Checkpoint[] = barTimes.map(() => ({
    state: createRideState(ride),
    intents: 0,
    taken: false,
  }));
  let nextBar = 0;

  const lessons = options.teach ? createLessons() : null;
  const listeners = new Set<() => void>();
  let current: RideView = makeView();
  function makeView(): RideView {
    return {
      phase,
      across: Math.round(state.x * 10) / 10,
      airborne: airborne(ride, state),
      grinding: onRail(state),
      progress: Math.min(1, Math.max(0, songTime / course.durationSec)),
      problem,
      hint: lessons && phase === 'playing' ? lessonFor(lessons, airborne(ride, state)) : null,
      taught: lessons !== null && taught(lessons),
      rotation: ride.free ? 'free' : 'tricks',
      terrain,
      turns: turnCount ? turnsShown(turnCount, songTime) : 0,
      turnsLanded: turnCount !== null && turnsLanded(turnCount),
      links: turnCount ? linksShown(turnCount, songTime) : 0,
    };
  }
  const publish = () => {
    const next = makeView();
    if (
      next.phase === current.phase &&
      next.across === current.across &&
      next.airborne === current.airborne &&
      next.grinding === current.grinding &&
      next.progress === current.progress &&
      next.hint === current.hint &&
      next.taught === current.taught &&
      next.problem === current.problem &&
      next.turns === current.turns &&
      next.turnsLanded === current.turnsLanded &&
      next.links === current.links
    ) {
      return;
    }
    current = next;
    for (const listener of listeners) listener();
  };

  /** Runs the ride up to song time `t`, keeping a checkpoint at each bar on the way. */
  const advance = (t: number) => {
    while (nextBar < barTimes.length && (barTimes[nextBar] ?? Infinity) <= t) {
      run(barTimes[nextBar] ?? 0);
      const checkpoint = checkpoints[nextBar];
      if (checkpoint) {
        copyRideState(checkpoint.state, state);
        checkpoint.intents = log.n;
        checkpoint.taken = true;
      }
      nextBar++;
    }
    run(t);
    if (turnCount) countTurns(turnCount, state, t);
  };

  // How high each ribbon's instrument sits among those of this song: 0 the lowest.
  const order = REGISTER.filter((role) => course.ribbons.some((ribbon) => ribbon.role === role));
  const registers = course.ribbons.map((ribbon) => order.indexOf(ribbon.role));
  /** The happenings already answered with sound and a tap. */
  let fxHeard = 0;
  // The autopilot's ride is watched, not ridden: the hand feels nothing of it.
  const haptics = piloted ? noHaptics : (options.haptics ?? noHaptics);
  // The landing tone's key, scale and voices (ADR 23).
  const theme = themeOf(options.theme ?? course.theme);
  const toneHue = toneHueFor(course, theme);
  const scale = theme.tone.scale;
  const voices = course.ribbons.map(
    (ribbon) => theme.tone.voices?.[ribbon.role] ?? TONE_VOICES[ribbon.role],
  );
  let water: WaterSounds | null = null;
  let held: HeldNote | null = null;
  /** The note held while an upper rail is ground (ADR 31). */
  let railHeld: HeldNote | null = null;
  /**
   * Answers each happening since the last call (ADR 13): a tap in the hand for a pop and for a
   * landing, a splash for a landing on the sea or a firm one on a ribbon, and for a landing on a
   * ribbon a tone in the song's key and that instrument's voice. When a swell takes a rider up to
   * carry them back onto a ribbon (ADR 18), a soft wash of the sea; the setting down is a landing.
   * When the bowl's lip throws the rider up (ADR 19), a spray off its foam line, as loud as a
   * landing on a ribbon at that speed. In a launch's air (ADR 21) each move sounds as it is made,
   * up the scale in the voice of the instrument loudest at the drop, in place of the air pop's or
   * the grab's own note; the landing resolves on the root in place of its walking note.
   */
  const answer = (sound: AudioEngine) => {
    if (fxHeard > state.fxCount) fxHeard = state.fxCount;
    if (state.fxCount - fxHeard > RIDE_FX_SLOTS) fxHeard = state.fxCount - RIDE_FX_SLOTS;
    for (; fxHeard < state.fxCount; fxHeard++) {
      const at = (fxHeard % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
      const kind = state.fx[at + 1] ?? 0;
      const ribbon = state.fx[at + 2] ?? -1;
      const strength = (state.fx[at + 3] ?? 0) / 1000;
      const tap = hapticFor(kind, strength);
      if (tap !== HAPTIC.none) haptics.impact(tap);
      const when = (state.fx[at] ?? 0) / RIDE_RATE;
      const register = ribbon < 0 ? 0 : (registers[ribbon] ?? 0);
      // What the ride told next in the same step, past a crooked landing's note: a launch's move
      // follows an air pop or a grab, and its resolve follows the landing.
      let then = 0;
      for (let ahead = fxHeard + 1; ahead < state.fxCount && ahead <= fxHeard + 2; ahead++) {
        const next = (ahead % RIDE_FX_SLOTS) * RIDE_FX_SIZE;
        if (state.fx[next] !== state.fx[at]) break;
        then = state.fx[next + 1] ?? 0;
        if (then !== RIDE_FX.crooked) break;
      }
      if (kind === RIDE_FX.move) {
        playTone(
          sound,
          when,
          moveNote(toneHue, register, strength, scale),
          TOUCH.moveLevel,
          TOUCH.moveSeconds,
          ribbon < 0 ? undefined : voices[ribbon],
        );
        continue;
      }
      if (kind === RIDE_FX.resolve) {
        playTone(
          sound,
          when,
          resolveNote(toneHue, register, scale),
          resolveLevel(strength),
          TOUCH.resolveSeconds,
          ribbon < 0 ? undefined : voices[ribbon],
        );
        continue;
      }
      if ((kind === RIDE_FX.airPop || kind === RIDE_FX.grab) && then === RIDE_FX.move) continue;
      if (kind === RIDE_FX.airPop) {
        playTone(
          sound,
          when,
          airPopNote(toneHue, register, strength, scale),
          TOUCH.airPopLevel,
          0.3,
        );
        continue;
      }
      if (kind === RIDE_FX.lip) {
        water?.splash(when, splashLevel(strength, false));
        continue;
      }
      if (kind === RIDE_FX.grab) {
        playTone(
          sound,
          when,
          grabNote(toneHue, register, strength, scale),
          TOUCH.grabLevel,
          0.35,
          ribbon < 0 ? undefined : voices[ribbon],
        );
        continue;
      }
      if (kind === RIDE_FX.trick) {
        // A run up the scale after the landing's note, one note a move (ADR 16).
        const notes = Math.min(TOUCH.trickMost, Math.round(strength));
        for (let i = 0; i < notes; i++) {
          playTone(
            sound,
            when + (i + 1) * TOUCH.trickGap,
            trickNote(toneHue, register, i, scale),
            TOUCH.trickLevel,
            TOUCH.trickSeconds,
            ribbon < 0 ? undefined : voices[ribbon],
          );
        }
        continue;
      }
      if (kind !== RIDE_FX.land) continue;
      // A rail's catch clinks; water splashes.
      if (railCatchAt(state, fxHeard)) water?.clink(when, clinkLevel(strength));
      else water?.splash(when, splashLevel(strength, ribbon < 0));
      if (ribbon < 0 || then === RIDE_FX.resolve) continue;
      playTone(
        sound,
        when,
        landingNote(toneHue, registers[ribbon] ?? 0, fxHeard, scale),
        landingLevel(strength),
        TOUCH.toneSeconds,
        voices[ribbon],
      );
    }
  };
  /**
   * The hiss of the board's edge, while the song carries the ride and the rider is on a surface;
   * on an upper rail (ADR 31) the metallic hiss in its place, and the rail's root held in its
   * instrument's voice.
   */
  const hiss = () => {
    const riding = phase === 'playing' && songTime >= (state.tick - 2) / RIDE_RATE;
    const rail = onRail(state);
    water?.hiss(
      riding && !rail ? hissLevel(state.vx, state.mode === RIDE_MODE.surf, state.slide !== 0) : 0,
    );
    water?.grind(riding ? grindLevel(state) : 0);
    if (!railHeld) return;
    const r = rail ? state.slideRibbon : -1;
    const base = r >= 0 ? voices[r] : undefined;
    railHeld.hold(
      riding && base ? TOUCH.railLevel : 0,
      railNote(toneHue, r >= 0 ? (registers[r] ?? 0) : 0, scale),
      base && railVoice(base),
    );
  };

  /** The ribbon the held note takes its voice and register from: the last one ridden. */
  let heldRibbon = 0;
  /** The held high note of free rotation's heightened moment (ADR 20), while the song plays. */
  const holdNote = () => {
    if (!held) return;
    if (state.ribbon >= 0) heldRibbon = state.ribbon;
    const base = voices[heldRibbon];
    const heldVoice = base && overspinVoice(base);
    // Not through a resume's lead-in, while the song has not caught up with the restored ride.
    const riding = phase === 'playing' && songTime >= (state.tick - 2) / RIDE_RATE;
    const over = riding ? overspinAt(ride, state, songTime) : 0;
    held.hold(
      overspinLevel(over),
      overspinNote(toneHue, registers[heldRibbon] ?? 0, scale),
      heldVoice,
    );
  };

  /** What the last picture was drawn at: nothing is drawn again while neither has changed. */
  let drawnPhase = '';
  let drawnAt = Number.NaN;
  const draw = () => {
    drawnPhase = phase;
    drawnAt = songTime;
    renderer.render(songTime, ride, state, rideBlendAt(state, songTime), trail);
  };

  /**
   * Puts everything the ride has made back to the song's first bar: the rider, what they did,
   * what they left behind, the bars to return to, and the autopilot's mind.
   */
  const rewind = () => {
    startAt = 0;
    copyRideState(state, createRideState(ride, startAcross(ride)));
    log.n = 0;
    trail.n = 0;
    trail.from = 0;
    nextBar = 0;
    for (const checkpoint of checkpoints) checkpoint.taken = false;
    if (bot) bot = createBot(ride, course.seed);
    advance(0);
    fxHeard = state.fxCount;
    songTime = 0;
  };

  /** The display time at which the preview's song time was 0, once it runs. */
  let previewZero = Number.NaN;
  /** A preview's frame: song time is the display's, and the song starts over at its end. */
  const previewTick = (now: number) => {
    // After a gap (a hidden page, a stall) the ride carries on from where it was.
    if (Number.isNaN(previewZero) || now - lastFrame > 500) previewZero = now - songTime * 1000;
    songTime = (now - previewZero) / 1000;
    if (state.done || songTime >= course.durationSec) {
      rewind();
      previewZero = now;
    }
    if (options.scale === undefined) renderer.setScale(governFrame(governor, now - lastFrame));
    advance(songTime);
    lastFrame = now;
    draw();
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (options.preview) {
      previewTick(now);
      return;
    }
    if (!engine) return;
    songTime = advanceClock(clock, now, engine.songTime(), engine.playing);
    if (phase === 'playing') {
      if (options.scale === undefined) renderer.setScale(governFrame(governor, now - lastFrame));
      advance(songTime);
      answer(engine);
      if (state.done) {
        phase = 'ended';
        engine.pause();
        publish();
      }
    }
    lastFrame = now;
    hiss();
    holdNote();
    // A pause, the end and a frozen frame show the same picture each frame: draw it once.
    if (phase === 'playing' || phase !== drawnPhase || songTime !== drawnAt) draw();
    if (
      now - lastView >= VIEW_INTERVAL_MS ||
      // A new whole turn ticks the counter at once, not at the next tenth of a second.
      (turnCount !== null &&
        (turnsShown(turnCount, songTime) !== current.turns ||
          turnsLanded(turnCount) !== current.turnsLanded ||
          linksShown(turnCount, songTime) !== current.links))
    ) {
      lastView = now;
      publish();
    }
  };

  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.resize(clientWidth, clientHeight, window.devicePixelRatio);
    if (phase !== 'playing') draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  const pause = () => {
    if (phase !== 'playing' || !engine) return;
    engine.pause();
    // A hidden page draws no more frames: quiet the hiss and the held note here, not at the next.
    water?.hiss(0);
    water?.grind(0);
    held?.silence();
    railHeld?.silence();
    phase = 'paused';
    publish();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') pause();
  };
  document.addEventListener('visibilitychange', onHidden);

  // Show where the ride starts. A frozen game is this one frame and nothing else.
  if (options.scale !== undefined) {
    renderer.setScale(Math.min(1, Math.max(MIN_SCALE, options.scale)));
  } else if (governor.ceiling < 1) renderer.setScale(governor.ceiling);
  advance(startAt);
  fxHeard = state.fxCount;
  if (options.freeze) phase = 'frozen';
  else if (options.preview) {
    phase = 'preview';
    frame = requestAnimationFrame(tick);
  }
  resize();
  publish();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    view: () => current,
    prepare(bytes) {
      decoded ??= makeEngine().decode(bytes);
      return decoded.then(() => {});
    },
    async start() {
      if (phase !== 'ready') return;
      try {
        // Inside the gesture and before any wait: iOS lets the sound start only from here.
        const sound = engine ?? makeEngine();
        const unlocked = sound.unlock();
        decoded ??= sound.load(options.trackUrl);
        phase = 'loading';
        publish();
        await Promise.all([unlocked, decoded]);
        water = createWaterSounds(sound);
        held = createHeldNote(sound, TOUCH.overspinEase);
        railHeld = createHeldNote(sound, TOUCH.railEase);
        sound.start({ from: startAt, leadIn: LEAD_IN });
        phase = 'playing';
        frame = requestAnimationFrame(tick);
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        phase = 'failed';
      }
      publish();
    },
    pause,
    resume() {
      if (phase !== 'paused' || !engine) return;
      // Back to the start of the bar, as it was then; what was ridden after it is ridden again.
      const { from } = resumePoint(course.beats, course.bars, engine.songTime());
      const bar = barTimes.indexOf(from);
      const checkpoint = checkpoints[bar];
      if (checkpoint?.taken && from >= startAt) {
        copyRideState(state, checkpoint.state);
        log.n = checkpoint.intents;
        nextBar = bar + 1;
        fxHeard = state.fxCount;
        bot?.reset(state);
      }
      // After an interruption the context waits to be woken, from this tap. Still held (a call
      // goes on), it wakes later and the song then plays on from the count-in.
      void engine.unlock().catch(() => {});
      engine.resume(course.beats, course.bars);
      phase = 'playing';
      publish();
    },
    again() {
      if ((phase !== 'paused' && phase !== 'ended') || !engine) return;
      rewind();
      engine.start({ from: 0, leadIn: LEAD_IN });
      phase = 'playing';
      publish();
    },
    intent(kind, timeStampMs, x = 0) {
      if (phase !== 'playing' || bot) return;
      const t = clockAt(clock, timeStampMs);
      // During a lead-in or a count-in the song has not caught up with the ride: carve, but do
      // not pop yet. The test is on the frame's song time, not the event's: an event always
      // arrives a little after its moment, and `recordRideIntent` moves such a one to the next
      // step.
      const waiting = songTime < (state.tick - 1) / RIDE_RATE;
      // In the lead-in, nothing that jumps is taken: a pop, a dive or a flick would go off late.
      if (
        waiting &&
        (kind === RIDE_INTENT.popDown ||
          kind === RIDE_INTENT.dive ||
          kind === RIDE_INTENT.flick ||
          kind === RIDE_INTENT.flickPace)
      )
        return;
      if (lessons) learn(lessons, kind, x, airborne(ride, state));
      recordRideIntent(log, state, kind, t, x);
    },
    airborne: () => airborne(ride, state),
    setTuning(overrides, characterOverrides = {}) {
      tuning = { ...baseTuning, ...overrides };
      characters = withCharacters(characterOverrides);
      ride = rideFor(buildSurface(course, tuning, characters));
      if (phase !== 'playing') draw();
    },
    tuning: () => tuning,
    roles: course.ribbons.map((ribbon) => ribbon.role),
    title: course.title,
    sections: course.sections
      .slice(1)
      .map((section) => section.t0 / course.durationSec)
      .filter((share) => share > 0 && share < 1),
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onHidden);
      water?.dispose();
      held?.dispose();
      railHeld?.dispose();
      engine?.dispose();
      renderer.dispose();
      listeners.clear();
    },
  };
}
