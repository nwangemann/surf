import { describe, expect, it } from 'vitest';
import { GAME_ANALYSIS_STAGES } from '../analysis/gameAnalysis';
import { checkCourse } from '../core/course';
import { renderSong } from '../testset/song';
import { SONGS } from '../testset/songs';
import { Cancelled, createCreator, type Spawn } from './client';
import { handle } from './creator';
import type { CreatorRequest, CreatorResponse } from './protocol';

const song = SONGS[0];
if (!song) throw new Error('no synthetic song');
const rendered = renderSong(song);
const OPTIONS = { id: 'mine', title: 'Mine', artist: '', seed: 7, intensity: 1 } as const;

/** A stand-in worker: answers on a later turn, as a real one does, unless stopped first. */
function fake(log: { spawned: number; stopped: number; requests: CreatorRequest[] }): Spawn {
  return (onMessage) => {
    log.spawned++;
    let live = true;
    return {
      post(request) {
        log.requests.push(request);
        setTimeout(() => {
          if (live) handle(request, (response) => live && onMessage(response));
        }, 0);
      },
      terminate() {
        live = false;
        log.stopped++;
      },
    };
  };
}

const newLog = () => ({ spawned: 0, stopped: 0, requests: [] as CreatorRequest[] });
const mix = () => ({ left: rendered.mix.slice(), sampleRate: rendered.sampleRate });

describe('the creator\u2019s work', () => {
  it('analyses a recording step by step, then makes a ride of it that is good to ride', () => {
    const said: CreatorResponse[] = [];
    handle({ type: 'analyse', job: 1, ...mix() }, (response) => said.push(response));
    const steps = said.filter((r) => r.type === 'progress');
    expect(steps.map((r) => r.stage)).toEqual([...GAME_ANALYSIS_STAGES]);
    expect(steps.map((r) => r.fraction)).toEqual(steps.map((r) => r.fraction).toSorted());
    expect(steps.at(-1)?.fraction).toBe(1);
    const last = said.at(-1);
    if (last?.type !== 'analysed') throw new Error('no analysis');
    expect(Math.abs(last.analysis.tempo - 100)).toBeLessThan(1);

    const made: CreatorResponse[] = [];
    handle({ type: 'compile', job: 2, analysis: last.analysis, options: OPTIONS }, (response) =>
      made.push(response),
    );
    const compiled = made.at(-1);
    if (compiled?.type !== 'compiled') throw new Error('no ride');
    expect(compiled.job).toBe(2);
    expect(checkCourse(compiled.ride)).toEqual([]);
    expect(compiled.problems).toEqual([]);
    expect(compiled.ride.id).toBe('mine');
  });

  it('answers with the reason when a job cannot be done', () => {
    const said: CreatorResponse[] = [];
    const broken = { type: 'compile', job: 3, analysis: null, options: OPTIONS };
    handle(broken as unknown as CreatorRequest, (response) => said.push(response));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ type: 'failed', job: 3 });
  });
});

describe('the page\u2019s side', () => {
  it('runs jobs as promises with progress, on one worker', async () => {
    const log = newLog();
    const creator = createCreator(fake(log));
    const stages: string[] = [];
    const analysis = await creator.analyse(mix(), (stage) => stages.push(stage)).promise;
    expect(stages).toEqual([...GAME_ANALYSIS_STAGES]);
    const { ride, problems } = await creator.compile(analysis, OPTIONS).promise;
    expect(problems).toEqual([]);
    expect(ride.intensity).toBe(1);
    // A correction: the same analysis, another seed, only the ride made again.
    const again = await creator.compile(analysis, { ...OPTIONS, seed: 8 }).promise;
    expect(again.ride.seed).toBe(8);
    expect(log.spawned).toBe(1);
    expect(log.requests.map((r) => r.type)).toEqual(['analyse', 'compile', 'compile']);
  });

  it('hands the samples over to the worker', () => {
    const transfers: Transferable[][] = [];
    const creator = createCreator(() => ({
      post: (_request, transfer) => transfers.push(transfer),
      terminate() {},
    }));
    const audio = mix();
    void creator.analyse(audio).promise.catch(() => {});
    expect(transfers).toEqual([[audio.left.buffer]]);
    creator.dispose();
  });

  it('cancels by stopping the worker, and starts a fresh one for the next job', async () => {
    const log = newLog();
    const creator = createCreator(fake(log));
    const stages: string[] = [];
    const job = creator.analyse(mix(), (stage) => stages.push(stage));
    job.cancel();
    await expect(job.promise).rejects.toBeInstanceOf(Cancelled);
    expect(log.stopped).toBe(1);
    // Nothing of the cancelled job arrives afterwards, and cancelling again does nothing.
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(stages).toEqual([]);
    job.cancel();
    expect(log.stopped).toBe(1);

    const analysis = await creator.analyse(mix()).promise;
    expect(analysis.beats.length).toBeGreaterThan(100);
    expect(log.spawned).toBe(2);
  });

  it('fails a job with the worker\u2019s reason, and every job when the worker breaks', async () => {
    const creator = createCreator(fake(newLog()));
    const bad = creator.compile(null as never, OPTIONS);
    await expect(bad.promise).rejects.toThrow();

    const broke: ((message: string) => void)[] = [];
    const breaking = createCreator((_onMessage, onError) => {
      broke.push(onError);
      return { post() {}, terminate() {} };
    });
    const lost = breaking.analyse(mix());
    broke[0]?.('out of memory');
    await expect(lost.promise).rejects.toThrow('out of memory');
  });

  it('cancels what is running when disposed of', async () => {
    const creator = createCreator(fake(newLog()));
    const job = creator.analyse(mix());
    creator.dispose();
    await expect(job.promise).rejects.toBeInstanceOf(Cancelled);
  });
});
