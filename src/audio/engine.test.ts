import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from './engine.ts';

/** Just enough of an AudioContext for the engine: a clock set by hand and a state that can change. */
class FakeContext extends EventTarget {
  state: AudioContextState = 'suspended';
  currentTime = 0;
  outputLatency = 0;
  baseLatency = 0;
  readonly destination = {};
  createGain() {
    return { connect: () => {}, disconnect: () => {}, gain: {} };
  }
  createBufferSource() {
    return {
      buffer: null,
      connect: () => {},
      disconnect: () => {},
      start: () => {},
      stop: () => {},
    };
  }
  decodeAudioData() {
    return Promise.resolve({ duration: 100 });
  }
  resume() {
    this.become('running');
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
  become(state: string) {
    this.state = state as AudioContextState;
    this.dispatchEvent(new Event('statechange'));
  }
}

let context: FakeContext;

beforeEach(() => {
  vi.stubGlobal(
    'AudioContext',
    class extends FakeContext {
      constructor() {
        super();
        // oxlint-disable-next-line typescript/no-this-alias
        context = this;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function playing() {
  const engine = createAudioEngine();
  const heard = vi.fn();
  engine.onInterrupted(heard);
  await engine.decode(new ArrayBuffer(0));
  await engine.unlock();
  engine.start({ from: 10 });
  context.currentTime = 2.06;
  return { engine, heard };
}

describe('an interruption', () => {
  it("pauses the song where it was heard when the device stops the context (iOS's interrupted)", async () => {
    const { engine, heard } = await playing();
    context.become('interrupted');
    expect(heard).toHaveBeenCalledOnce();
    expect(engine.playing).toBe(false);
    // The clock stands still; song time stays where it was heard.
    context.currentTime = 30;
    expect(engine.songTime()).toBeCloseTo(12);
  });

  it('counts a suspend nobody asked for as one too', async () => {
    const { heard } = await playing();
    context.become('suspended');
    expect(heard).toHaveBeenCalledOnce();
  });

  it('is not heard while the song is not playing, nor when the context starts running', async () => {
    const { engine, heard } = await playing();
    context.become('running');
    engine.pause();
    context.become('interrupted');
    expect(heard).not.toHaveBeenCalled();
  });

  it('is no longer heard once the engine is disposed', async () => {
    const { engine, heard } = await playing();
    engine.dispose();
    context.become('interrupted');
    expect(heard).not.toHaveBeenCalled();
  });
});
