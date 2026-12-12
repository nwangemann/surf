/**
 * The creator's work, apart from the worker it runs in: one request in, its answers out through
 * `post`. Kept free of the worker's own globals so that it can be run and tested anywhere.
 */
import { analysisOfAudio } from '../analysis/gameAnalysis.ts';
import { checkRide } from '../core/compile/check.ts';
import { compile } from '../core/compile/index.ts';
import type { CreatorRequest, CreatorResponse } from './protocol.ts';

export function handle(request: CreatorRequest, post: (response: CreatorResponse) => void): void {
  const { job } = request;
  try {
    if (request.type === 'analyse') {
      const { left, right, sampleRate } = request;
      const analysis = analysisOfAudio(
        { left, ...(right ? { right } : {}), sampleRate },
        { onProgress: ({ stage, fraction }) => post({ type: 'progress', job, stage, fraction }) },
      );
      post({ type: 'analysed', job, analysis });
    } else {
      const ride = compile(request.analysis, request.options);
      post({ type: 'progress', job, stage: 'ride', fraction: 0.5 });
      const problems = checkRide(ride);
      post({ type: 'progress', job, stage: 'check', fraction: 1 });
      post({ type: 'compiled', job, ride, problems });
    }
  } catch (error) {
    post({ type: 'failed', job, message: error instanceof Error ? error.message : String(error) });
  }
}
