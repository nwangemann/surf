/**
 * The sound check: plays a course's song through the audio engine with the render clock running,
 * and measures how well they agree. It is a development and calibration tool, opened with
 * `?soundcheck=1`, and what the browser test for sync drives.
 */
import { advanceClock, createRenderClock } from '../core/songClock.ts';
import type { RideCourse } from '../core/types.ts';
import { createAudioEngine, type AudioEngine } from './engine.ts';

export interface SoundCheckReport {
  readonly playing: boolean;
  /** Song time on the render clock, and as the audio clock reports it. */
  readonly songTime: number;
  readonly audioTime: number;
  /** Frames measured since the last start or resume, leaving out the first few. */
  readonly frames: number;
  /** Render clock against audio clock, in seconds: mean and worst over those frames. */
  readonly meanError: number;
  readonly maxError: number;
  /** The same at the frames on which a beat was crossed. */
  readonly beatsCrossed: number;
  readonly meanBeatError: number;
  /** How many times the render clock moved backwards between frames. It should never. */
  readonly backwards: number;
  readonly outputLatency: number;
}

export interface SoundCheck {
  readonly engine: AudioEngine;
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  /** Whether a click sounds on every beat, to judge sync by ear. */
  setMetronome(on: boolean): void;
  report(): SoundCheckReport;
  /**
   * Compares what is coming out with the track itself: how far, in seconds, the sound is from
   * where song time says it should be (positive: the sound is late), and how sure the match is
   * (0–1). Null when there is too little sound to tell.
   */
  measureLag(): { lag: number; strength: number } | null;
  dispose(): void;
}

/** Frames to leave out of the figures after a start or resume, while the clock settles. */
const SETTLE_FRAMES = 20;
const LOOK_AHEAD = 0.15;
const WINDOW = 2048;

export async function createSoundCheck(course: RideCourse, trackUrl: string): Promise<SoundCheck> {
  const engine = createAudioEngine();
  const buffer = await engine.load(trackUrl);
  const clock = createRenderClock();
  const analyser = engine.context.createAnalyser();
  analyser.fftSize = WINDOW * 2;
  engine.output.connect(analyser);
  const heard = new Float32Array(analyser.fftSize);

  // The track as one channel, as the analyser hears it.
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) {
      mono[i] = (mono[i] ?? 0) + (channel[i] ?? 0) / buffer.numberOfChannels;
    }
  }

  let frame = 0;
  let settle = 0;
  let frames = 0;
  let sum = 0;
  let max = 0;
  let beatsCrossed = 0;
  let beatSum = 0;
  let backwards = 0;
  let last = -Infinity;
  let nextBeat = 0;
  let nextClick = 0;
  let metronome = false;
  let audioTime = 0;

  const reset = () => {
    settle = SETTLE_FRAMES;
    frames = 0;
    sum = 0;
    max = 0;
    beatsCrossed = 0;
    beatSum = 0;
    backwards = 0;
    last = -Infinity;
  };

  /** The first beat after song time `t`. */
  const beatAfter = (t: number) => {
    const i = course.beats.findIndex((beat) => beat > t);
    return i < 0 ? course.beats.length : i;
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    audioTime = engine.songTime();
    const t = advanceClock(clock, now, audioTime, engine.playing);
    if (!engine.playing) return;

    if (metronome) {
      while ((course.beats[nextClick] ?? Infinity) < audioTime + LOOK_AHEAD) {
        engine.click(course.beats[nextClick] ?? 0, course.bars.includes(nextClick));
        nextClick++;
      }
    }
    if (settle > 0) {
      settle--;
      nextBeat = beatAfter(t);
      last = t;
      return;
    }
    const error = Math.abs(t - audioTime);
    frames++;
    sum += error;
    max = Math.max(max, error);
    if (t < last) backwards++;
    last = t;
    while ((course.beats[nextBeat] ?? Infinity) <= t) {
      beatsCrossed++;
      beatSum += error;
      nextBeat++;
    }
  };
  frame = requestAnimationFrame(tick);

  const begin = () => {
    reset();
    nextClick = beatAfter(engine.songTime() + LOOK_AHEAD);
  };

  return {
    engine,
    async start() {
      await engine.unlock();
      engine.start({ leadIn: 0.5 });
      begin();
    },
    pause() {
      engine.pause();
    },
    resume() {
      engine.resume(course.beats, course.bars);
      begin();
    },
    setMetronome(on) {
      metronome = on;
      nextClick = beatAfter(engine.songTime() + LOOK_AHEAD);
    },
    report: () => ({
      playing: engine.playing,
      songTime: clock.t,
      audioTime,
      frames,
      meanError: frames > 0 ? sum / frames : 0,
      maxError: max,
      beatsCrossed,
      meanBeatError: beatsCrossed > 0 ? beatSum / beatsCrossed : 0,
      backwards,
      outputLatency: engine.outputLatency(),
    }),
    measureLag() {
      if (!engine.playing) return null;
      // The analyser's newest sample is the one the audio clock has just reached.
      const end = Math.round((engine.context.currentTime - engine.whenAt(0)) * buffer.sampleRate);
      analyser.getFloatTimeDomainData(heard);
      const reach = Math.round(0.03 * buffer.sampleRate);
      const from = heard.length - WINDOW - reach;
      let power = 0;
      for (let i = 0; i < WINDOW; i++) power += (heard[from + i] ?? 0) ** 2;
      if (power < 1e-4) return null;
      let best = 0;
      let bestLag = 0;
      for (let lag = -reach; lag <= reach; lag++) {
        // If the sound is `lag` samples late, the heard sample at i is the track's at i − lag.
        const at = end - heard.length + from - lag;
        let dot = 0;
        let own = 0;
        for (let i = 0; i < WINDOW; i++) {
          const sample = mono[at + i] ?? 0;
          dot += (heard[from + i] ?? 0) * sample;
          own += sample * sample;
        }
        const match = own > 0 ? dot / Math.sqrt(own * power) : 0;
        if (match > best) {
          best = match;
          bestLag = lag;
        }
      }
      return { lag: bestLag / buffer.sampleRate, strength: best };
    },
    dispose() {
      cancelAnimationFrame(frame);
      engine.dispose();
    },
  };
}
