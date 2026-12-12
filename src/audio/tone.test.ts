import { describe, expect, it } from 'vitest';
import { createHeldNote } from './tone.ts';

const node = () => ({ connect: () => {}, disconnect: () => {} });

/** Records the calls a held note makes on its master gain. */
function fake() {
  const calls: string[] = [];
  const param = (name: string) => ({
    value: 0,
    setTargetAtTime: (v: number) => calls.push(`${name}:target:${v}`),
    setValueAtTime: (v: number) => calls.push(`${name}:set:${v}`),
    cancelScheduledValues: () => calls.push(`${name}:cancel`),
  });
  let n = 0;
  const context = {
    currentTime: 1,
    createGain: () => ({ ...node(), gain: param(`g${n++}`) }),
    createOscillator: () => ({
      ...node(),
      frequency: param('f'),
      type: 'sine',
      start: () => {},
      stop: () => {},
    }),
  };
  return { calls, engine: { context, output: node() } as never };
}

describe('a held note', () => {
  it('is cut to nothing at once by silence, with its pending ramp cancelled', () => {
    const { calls, engine } = fake();
    const note = createHeldNote(engine, 0.2);
    note.hold(0.3, 440);
    calls.length = 0;
    note.silence();
    expect(calls).toEqual(['g0:cancel', 'g0:set:0']);
  });

  it('comes in again from silence after a silence, taking the pitch afresh', () => {
    const { calls, engine } = fake();
    const note = createHeldNote(engine, 0.2);
    note.hold(0.3, 440);
    note.silence();
    calls.length = 0;
    note.hold(0.3, 660);
    expect(calls).toContain('f:set:660');
  });
});
