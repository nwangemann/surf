/**
 * Hearing the beat at a song's review (ADR 11): the recording played with a click on every beat
 * of the grid as corrected, so that a nudge is judged by ear. The click and the music leave by
 * the same output, so no delay of the device's comes between them.
 */
import { createAudioEngine, type AudioEngine } from './engine.ts';

export interface BeatCheck {
  readonly playing: boolean;
  /**
   * Plays the recording from song time `from` with the click. Browsers start audio only from a
   * touch or a click: call this from one.
   */
  start(from: number): Promise<void>;
  stop(): void;
  /** The beats to click on from now, and which of them start a bar (indices into `beats`). */
  setBeats(beats: readonly number[], bars: readonly number[]): void;
  dispose(): void;
}

/** Seconds ahead of the audio clock that clicks are handed to it. */
const LOOK_AHEAD = 0.15;
const LEAD_IN = 0.2;

/**
 * `onClick` is told each time a click is handed to the audio clock, and `onEnd` when the playing
 * stops by itself (the recording is over, or it could not be played).
 */
export function createBeatCheck(
  recording: Blob,
  onClick: (count: number) => void,
  onEnd: () => void,
): BeatCheck {
  let engine: AudioEngine | null = null;
  let loading: Promise<unknown> | null = null;
  let beats: readonly number[] = [];
  let bars: ReadonlySet<number> = new Set();
  let next = 0;
  let count = 0;
  let frame = 0;
  let playing = false;
  let disposed = false;

  /** The first beat later than song time `t`. */
  const beatAfter = (t: number) => {
    const i = beats.findIndex((beat) => beat > t);
    return i < 0 ? beats.length : i;
  };

  const halt = () => {
    cancelAnimationFrame(frame);
    if (playing) engine?.pause();
    playing = false;
  };

  const tick = () => {
    if (!engine || !playing) return;
    frame = requestAnimationFrame(tick);
    // Clicks are counted on the audio clock itself, not on what is heard: both leave together.
    const now = engine.context.currentTime - engine.whenAt(0);
    if (now >= (engine.buffer?.duration ?? 0)) {
      halt();
      onEnd();
      return;
    }
    for (;;) {
      const at = beats[next];
      if (at === undefined || at >= now + LOOK_AHEAD) break;
      // After a stall the clicks missed are left out, not played in a heap.
      if (at > now) {
        engine.click(at, bars.has(next));
        onClick(++count);
      }
      next++;
    }
  };

  return {
    get playing() {
      return playing;
    },
    async start(from) {
      if (playing || disposed) return;
      playing = true;
      try {
        engine ??= createAudioEngine();
        // Asked for inside the touch, before anything is waited for.
        const unlocked = engine.unlock();
        if (!loading) {
          const url = URL.createObjectURL(recording);
          loading = engine.load(url).finally(() => URL.revokeObjectURL(url));
        }
        await Promise.all([unlocked, loading]);
      } catch {
        loading = null;
        playing = false;
        if (!disposed) onEnd();
        return;
      }
      // Stopped, or done with, while the recording was being read.
      if (!playing || disposed) return;
      engine.start({ from, leadIn: LEAD_IN });
      next = beatAfter(from);
      frame = requestAnimationFrame(tick);
    },
    stop: halt,
    setBeats(to, starts) {
      beats = to;
      bars = new Set(starts);
      if (engine && playing) next = beatAfter(engine.context.currentTime - engine.whenAt(0));
    },
    dispose() {
      halt();
      disposed = true;
      engine?.dispose();
      engine = null;
    },
  };
}
