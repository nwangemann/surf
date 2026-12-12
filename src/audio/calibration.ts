/**
 * The sound-delay calibration's metronome (ADR 3): a steady click through the audio engine, with
 * the render clock running beside it as it does in a ride, so that a tap is timed by the same
 * road an input takes in the game. The arithmetic is in `src/core/calibration.ts`.
 */
import { CALIBRATION, clickPhase, tapOffset, type TapResult } from '../core/calibration.ts';
import { advanceClock, clockAt, createRenderClock } from '../core/songClock.ts';
import { createAudioEngine } from './engine.ts';

export interface Calibration {
  /** Starts the click. Browsers start audio only from a touch or a click: call this from one. */
  start(): Promise<void>;
  /** Takes a tap by its event's `timeStamp`; returns how many are held. */
  tap(timeStampMs: number): number;
  /** Forgets the taps taken so far. */
  clearTaps(): void;
  /** What the taps held show, or null with too few. */
  result(): TapResult | null;
  dispose(): void;
}

/** Seconds ahead of the audio clock that clicks are handed to it. */
const LOOK_AHEAD = 0.15;
const LEAD_IN = 0.3;

/**
 * `onFrame` is called every frame while the click runs with where the player is between two
 * clicks (0 as one is heard, see `clickPhase`) given the delay `offsetMs()` returns.
 */
export function createCalibration(
  offsetMs: () => number,
  onFrame: (phase: number) => void,
): Calibration {
  const engine = createAudioEngine();
  const { context } = engine;
  const clock = createRenderClock();
  const period = CALIBRATION.periodSec;
  const taps: number[] = [];
  let frame = 0;
  let running = false;
  // Clicks are counted on the audio clock, which nothing has started: the engine's song time 0 is
  // wherever `whenAt(0)` says.
  let firstClick = 0;
  let next = 0;

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // The time the device says is being heard: what a ride's song time is made from.
    const heard = advanceClock(clock, now, context.currentTime - engine.outputLatency(), true);
    for (;;) {
      const at = firstClick + next * period;
      if (at >= context.currentTime + LOOK_AHEAD) break;
      // After a stall (the page was hidden) the clicks missed are left out, not played in a heap.
      if (at > context.currentTime) engine.click(at - engine.whenAt(0));
      next++;
    }
    onFrame(clickPhase(heard, firstClick, offsetMs(), period));
  };

  return {
    async start() {
      if (running) return;
      await engine.unlock();
      running = true;
      firstClick = context.currentTime + LEAD_IN;
      next = 0;
      frame = requestAnimationFrame(tick);
    },
    tap(timeStampMs) {
      if (running && clock.running) taps.push(clockAt(clock, timeStampMs));
      return taps.length;
    },
    clearTaps() {
      taps.length = 0;
    },
    result: () => tapOffset(taps, firstClick, period),
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      engine.dispose();
    },
  };
}
