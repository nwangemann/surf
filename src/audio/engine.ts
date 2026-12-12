/**
 * The audio engine (ADR 4): it plays the song and is the source of song time. Everything that
 * sounds is scheduled on the audio clock, never on a timer, so it lands where the music is.
 *
 * Song time 0 is the first sample of the track. `zero` is the audio-clock time at which that
 * sample is (or would have been) handed to the hardware; song time is the audio clock less `zero`,
 * less the delay before the hardware makes it heard, less the player's own calibration offset.
 */
import { soundRequest } from '../native/shell.ts';
import { resumePoint } from '../core/songClock.ts';

/** Seconds between asking for a sound and the earliest moment it can be scheduled reliably. */
const SCHEDULE_AHEAD = 0.06;
const CLICK_SECONDS = 0.03;

export interface StartOptions {
  /** The song time the music starts from. */
  readonly from?: number;
  /** Seconds of silence (or count-in) before it; song time runs up to `from` through them. */
  readonly leadIn?: number;
  /** Song times at which to sound a count-in click. */
  readonly clicks?: readonly number[];
}

export interface AudioEngine {
  readonly context: AudioContext;
  /** Where everything the engine plays is mixed: tap it to measure or record. */
  readonly output: AudioNode;
  readonly buffer: AudioBuffer | null;
  readonly playing: boolean;
  /** Fetches and decodes a track. */
  load(url: string): Promise<AudioBuffer>;
  /**
   * Decodes a track's bytes (from `fetchSound`) and keeps it as the one to play. The context need
   * not be running, so a song can be decoded before the tap that starts it.
   */
  decode(bytes: ArrayBuffer): Promise<AudioBuffer>;
  /** Browsers start audio only from a touch or a click: call this from one. */
  unlock(): Promise<void>;
  start(options?: StartOptions): void;
  /** Stops the music and holds song time where it was heard. */
  pause(): void;
  /** Picks up from the start of the bar the pause fell in, after one bar of count-in. */
  resume(beats: readonly number[], bars: readonly number[]): void;
  /** The song time being heard now, in seconds. Negative during a lead-in. */
  songTime(): number;
  /** The audio-clock time at which a sound must be scheduled to be heard at a song time. */
  whenAt(songTime: number): number;
  /** Sounds a short click at a song time: the count-in, and a metronome for checking sync. */
  click(songTime: number, accent?: boolean): void;
  /**
   * Calls `listener` when the device stops the sound while the song plays: the context leaves
   * `running` (iOS's `interrupted` for a phone call or an alarm, or a suspend nobody here asked
   * for). The engine has already paused, holding song time where it was heard.
   */
  onInterrupted(listener: () => void): void;
  /** The player's calibration: positive when they hear the music later than the device reports. */
  setUserOffset(seconds: number): void;
  /** Seconds between scheduling a sound and hearing it, as far as the device reports it. */
  outputLatency(): number;
  dispose(): void;
}

/**
 * Tells the phone that this is music to be played, not a page's incidental sound, so that the
 * silent switch of an iPhone does not mute the song (ADR 3). Only Safari and iOS web views have
 * `navigator.audioSession`; the native shell sets the same category itself before the page loads.
 */
function playThroughSilentSwitch(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = 'playback';
  } catch {
    // An older Safari that knows the object but not the type: the song plays as before.
  }
}

/**
 * Fetches a track's bytes, reporting the share fetched as they arrive: NaN while the server has
 * not said the size. A sound the device kept (a player's own song) is not the shell's to answer for.
 */
export async function fetchSound(
  url: string,
  onProgress: (fraction: number) => void = () => {},
): Promise<ArrayBuffer> {
  const response = await fetch(url, url.startsWith('blob:') ? {} : soundRequest());
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  const size = Number(response.headers.get('Content-Length'));
  const reader = response.body?.getReader();
  if (!reader) {
    const bytes = await response.arrayBuffer();
    onProgress(1);
    return bytes;
  }
  const known = Number.isFinite(size) && size > 0;
  // Written in place while the bytes fit the size given; anything else is gathered and joined.
  const whole = new Uint8Array(known ? size : 0);
  let filled = 0;
  const pieces: Uint8Array[] = [];
  let got = 0;
  onProgress(known ? 0 : Number.NaN);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (pieces.length === 0 && filled + value.length <= whole.length) {
      whole.set(value, filled);
      filled += value.length;
    } else pieces.push(value);
    got += value.length;
    onProgress(known ? got / size : Number.NaN);
  }
  onProgress(1);
  if (pieces.length === 0)
    return filled === whole.length ? whole.buffer : whole.slice(0, filled).buffer;
  // No size, or more bytes than it said (an answer compressed on the way): join what came.
  const joined = new Uint8Array(got);
  joined.set(whole.subarray(0, filled));
  let at = filled;
  for (const piece of pieces) {
    joined.set(piece, at);
    at += piece.length;
  }
  return joined.buffer;
}

export function createAudioEngine(): AudioEngine {
  playThroughSilentSwitch();
  const context = new AudioContext({ latencyHint: 'interactive' });
  const output = context.createGain();
  output.connect(context.destination);

  let buffer: AudioBuffer | null = null;
  let source: AudioBufferSourceNode | null = null;
  let playing = false;
  let zero = 0;
  let pausedAt = 0;
  let userOffset = 0;
  const clicks = new Set<OscillatorNode>();
  const interrupted = new Set<() => void>();

  const outputLatency = () => {
    // Safari reports no output latency; the base latency is the best it offers.
    const reported = context.outputLatency;
    if (Number.isFinite(reported) && reported > 0) return reported;
    return Number.isFinite(context.baseLatency) ? context.baseLatency : 0;
  };

  const songTime = () =>
    playing ? context.currentTime - zero - outputLatency() - userOffset : pausedAt;

  const whenAt = (t: number) => zero + t;

  const click = (t: number, accent = false) => {
    const when = Math.max(context.currentTime, whenAt(t));
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.frequency.value = accent ? 1760 : 1320;
    level.gain.setValueAtTime(0.5, when);
    level.gain.exponentialRampToValueAtTime(0.001, when + CLICK_SECONDS);
    tone.connect(level).connect(output);
    tone.start(when);
    tone.stop(when + CLICK_SECONDS);
    clicks.add(tone);
    tone.addEventListener('ended', () => {
      clicks.delete(tone);
      level.disconnect();
    });
  };

  const silence = () => {
    if (source) {
      source.stop();
      source.disconnect();
      source = null;
    }
    for (const tone of clicks) tone.stop();
    clicks.clear();
  };

  const start = ({ from = 0, leadIn = 0, clicks: countIn = [] }: StartOptions = {}) => {
    if (!buffer) throw new Error('No track is loaded');
    silence();
    const begin = context.currentTime + SCHEDULE_AHEAD + leadIn;
    zero = begin - from;
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    // A start before the first sample waits for it; one after it starts part-way in.
    source.start(Math.max(begin, zero), Math.max(0, from));
    playing = true;
    countIn.forEach((t, i) => click(t, i === 0));
  };

  const pause = () => {
    if (!playing) return;
    pausedAt = songTime();
    playing = false;
    silence();
  };

  const onStateChange = () => {
    if (!playing || context.state === 'running') return;
    pause();
    for (const listener of interrupted) listener();
  };
  context.addEventListener('statechange', onStateChange);

  return {
    context,
    output,
    get buffer() {
      return buffer;
    },
    get playing() {
      return playing;
    },
    async load(url) {
      buffer = await context.decodeAudioData(await fetchSound(url));
      return buffer;
    },
    async decode(bytes) {
      buffer = await context.decodeAudioData(bytes);
      return buffer;
    },
    async unlock() {
      if (context.state !== 'running') await context.resume();
    },
    start,
    pause,
    resume(beats, bars) {
      if (playing) return;
      const point = resumePoint(beats, bars, pausedAt);
      start({ from: point.from, leadIn: point.leadIn, clicks: point.clicks });
    },
    songTime,
    whenAt,
    click,
    onInterrupted(listener) {
      interrupted.add(listener);
    },
    setUserOffset(seconds) {
      userOffset = seconds;
    },
    outputLatency,
    dispose() {
      context.removeEventListener('statechange', onStateChange);
      interrupted.clear();
      silence();
      playing = false;
      void context.close();
    },
  };
}
