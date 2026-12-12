/**
 * The song clock's arithmetic (ADR 4). The audio hardware knows what song time is being heard, but
 * it reports it in coarse steps; a display needs a time that moves smoothly every frame. The render
 * clock runs on the display's own timer and leans gently toward the audio clock, so it is smooth
 * and never drifts. Nothing here touches the browser: the audio engine feeds it.
 */
/** The most the render clock is corrected in one frame, and the error at which it gives up and jumps. */
export const CLOCK_SLEW = 0.001;
export const CLOCK_SNAP = 0.05;

export interface RenderClock {
  /** Song time, in seconds, as of `at`. */
  t: number;
  /** The display timer's reading, in milliseconds, when `t` was set. */
  at: number;
  running: boolean;
}

export function createRenderClock(): RenderClock {
  return { t: 0, at: 0, running: false };
}

/**
 * Moves the clock to the display timer's reading `nowMs`, given the audio clock's song time at
 * that moment. While `running`, it advances by the time that passed and corrects at most
 * `CLOCK_SLEW` toward the audio; an error over `CLOCK_SNAP` (a start, a seek, a resume, a stall)
 * makes it jump. While not running it holds the audio's time. Returns the song time.
 */
export function advanceClock(
  clock: RenderClock,
  nowMs: number,
  audioTime: number,
  running: boolean,
): number {
  if (!running || !clock.running) {
    clock.t = audioTime;
  } else {
    const predicted = clock.t + (nowMs - clock.at) / 1000;
    const error = audioTime - predicted;
    clock.t =
      Math.abs(error) > CLOCK_SNAP
        ? audioTime
        : predicted + Math.min(CLOCK_SLEW, Math.max(-CLOCK_SLEW, error));
  }
  clock.at = nowMs;
  clock.running = running;
  return clock.t;
}

/**
 * The song time at a reading of the display timer, such as an input event's `timeStamp`: where the
 * clock was, or will be, at that moment. This is what makes timing judgements independent of the
 * frame rate.
 */
export function clockAt(clock: RenderClock, timeMs: number): number {
  return clock.running ? clock.t + (timeMs - clock.at) / 1000 : clock.t;
}

/** Where play picks up after a pause. */
export interface ResumePoint {
  /** The song time the music restarts from: the start of a bar. */
  readonly from: number;
  /** Seconds of count-in before it. */
  readonly leadIn: number;
  /** Song times of the count-in's clicks, one per beat of a bar, all before `from`. */
  readonly clicks: readonly number[];
}

/**
 * A pause resumes from the start of the bar it happened in, after one bar of count-in at that
 * bar's tempo, so the player comes back in on the beat. `bars` are indices into `beats`.
 */
export function resumePoint(
  beats: readonly number[],
  bars: readonly number[],
  pausedAt: number,
): ResumePoint {
  let bar = -1;
  for (let i = 0; i < bars.length; i++) {
    if ((beats[bars[i] ?? 0] ?? Infinity) <= pausedAt) bar = i;
    else break;
  }
  if (bar < 0) return { from: 0, leadIn: 0, clicks: [] };
  const first = bars[bar] ?? 0;
  const from = beats[first] ?? 0;
  // Beats in a bar: as in this bar where the next one is known, else as in the bar before.
  const next = bars[bar + 1];
  const count = Math.max(
    1,
    next !== undefined ? next - first : first - (bars[bar - 1] ?? first - 4),
  );
  // The count-in runs at the tempo the bar starts with.
  const after = beats[first + 1];
  const beat = after !== undefined ? after - from : from - (beats[first - 1] ?? from - 0.5);
  const clicks: number[] = [];
  for (let k = count; k >= 1; k--) clicks.push(from - k * beat);
  return { from, leadIn: count * beat, clicks };
}
