/**
 * The page's side of the creator's worker (ADR 11): jobs as promises, with progress, that can be
 * cancelled. The analysis is one long calculation that cannot be interrupted from inside, so a
 * cancel stops the worker itself and the next job starts a fresh one; nothing is lost, since the
 * worker keeps nothing between jobs.
 */
import type { MixAudio } from '../analysis/spectral.ts';
import type { CompileOptions } from '../core/compile/index.ts';
import type { Analysis } from '../core/types.ts';
import type { Compiled, CreatorRequest, CreatorResponse, CreatorStage } from './protocol.ts';

/** A job was cancelled: by its own `cancel`, or by the creator being disposed of. */
export class Cancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'Cancelled';
  }
}

export interface Job<T> {
  /** Rejects with `Cancelled` when the job is cancelled, and with the worker's reason if it fails. */
  readonly promise: Promise<T>;
  cancel(): void;
}

export type OnProgress = (stage: CreatorStage, fraction: number) => void;

export interface Creator {
  /**
   * Analyses a recording. Its samples are handed over to the worker, not copied: the arrays are
   * empty afterwards, so pass copies of anything still wanted.
   */
  analyse(mix: MixAudio, onProgress?: OnProgress): Job<Analysis>;
  /** Makes a ride from an analysis and checks it: quick, and run again for every correction. */
  compile(analysis: Analysis, options: CompileOptions, onProgress?: OnProgress): Job<Compiled>;
  /** Stops the worker; any job still running is cancelled. */
  dispose(): void;
}

/** As much of a worker as the creator uses, so that a test can stand in for one. */
export interface WorkerLike {
  post(request: CreatorRequest, transfer: Transferable[]): void;
  terminate(): void;
}

/** Starts a worker that answers through `onMessage`, and through `onError` if it breaks. */
export type Spawn = (
  onMessage: (response: CreatorResponse) => void,
  onError: (message: string) => void,
) => WorkerLike;

interface Pending {
  readonly resolve: (value: never) => void;
  readonly reject: (reason: Error) => void;
  readonly onProgress: OnProgress | undefined;
}

const spawnWorker: Spawn = (onMessage, onError) => {
  const worker = new Worker(new URL('./creator.worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<CreatorResponse>) =>
    onMessage(event.data),
  );
  worker.addEventListener('error', (event) =>
    onError(event.message || 'The analysis stopped unexpectedly.'),
  );
  return {
    post: (request, transfer) => worker.postMessage(request, transfer),
    terminate: () => worker.terminate(),
  };
};

export function createCreator(spawn: Spawn = spawnWorker): Creator {
  let worker: WorkerLike | null = null;
  let jobs = 0;
  const pending = new Map<number, Pending>();

  /** Stops the worker and ends every job it had, with `reason`. */
  const stop = (reason: Error) => {
    worker?.terminate();
    worker = null;
    const ended = [...pending.values()];
    pending.clear();
    for (const job of ended) job.reject(reason);
  };

  const running = (): WorkerLike => {
    if (worker) return worker;
    const made = spawn(
      (data) => {
        const job = pending.get(data.job);
        if (!job) return;
        if (data.type === 'progress') return job.onProgress?.(data.stage, data.fraction);
        pending.delete(data.job);
        if (data.type === 'failed') job.reject(new Error(data.message));
        else if (data.type === 'analysed') job.resolve(data.analysis as never);
        else job.resolve({ ride: data.ride, problems: data.problems } as never);
      },
      // The worker itself broke (its script would not load, or it ran out of memory).
      (message) => stop(new Error(message)),
    );
    worker = made;
    return made;
  };

  function start<T>(
    request: (job: number) => CreatorRequest,
    transfer: Transferable[],
    onProgress: OnProgress | undefined,
  ): Job<T> {
    const job = ++jobs;
    const promise = new Promise<T>((resolve, reject) => {
      pending.set(job, { resolve: resolve as (value: never) => void, reject, onProgress });
    });
    try {
      running().post(request(job), transfer);
    } catch (error) {
      pending.get(job)?.reject(error instanceof Error ? error : new Error(String(error)));
      pending.delete(job);
    }
    return {
      promise,
      cancel() {
        if (pending.has(job)) stop(new Cancelled());
      },
    };
  }

  return {
    analyse(mix, onProgress) {
      const { left, right, sampleRate } = mix;
      return start(
        (job) => ({ type: 'analyse', job, left, ...(right ? { right } : {}), sampleRate }),
        [left.buffer, ...(right ? [right.buffer] : [])],
        onProgress,
      );
    },
    compile(analysis, options, onProgress) {
      return start((job) => ({ type: 'compile', job, analysis, options }), [], onProgress);
    },
    dispose() {
      stop(new Cancelled());
    },
  };
}
