/**
 * What the page and the creator's worker say to each other (ADR 11). The worker turns a recording
 * into the game's analysis, and an analysis into a ride, with the same code as the build script
 * (`analysisOfAudio`, `compile`, `checkRide`). It keeps nothing between jobs: a correction sends
 * the analysis back with new options, and only the ride is made again.
 */
import type { GameAnalysisStage } from '../analysis/gameAnalysis.ts';
import type { CompileOptions } from '../core/compile/index.ts';
import type { Analysis, RideCourse } from '../core/types.ts';

/** The steps a job reports: the analysis's own, then the ride being made and checked. */
export type CreatorStage = GameAnalysisStage | 'ride' | 'check';

export type CreatorRequest =
  | {
      readonly type: 'analyse';
      readonly job: number;
      /** The recording's channels; the second is absent for a mono one. */
      readonly left: Float32Array;
      readonly right?: Float32Array;
      readonly sampleRate: number;
    }
  | {
      readonly type: 'compile';
      readonly job: number;
      readonly analysis: Analysis;
      readonly options: CompileOptions;
    };

/** A ride and what the ride check says of it: nothing, when it is good to ride. */
export interface Compiled {
  readonly ride: RideCourse;
  readonly problems: readonly string[];
}

export type CreatorResponse =
  | {
      readonly type: 'progress';
      readonly job: number;
      readonly stage: CreatorStage;
      /** The share of the job done, 0–1. */
      readonly fraction: number;
    }
  | { readonly type: 'analysed'; readonly job: number; readonly analysis: Analysis }
  | ({ readonly type: 'compiled'; readonly job: number } & Compiled)
  | { readonly type: 'failed'; readonly job: number; readonly message: string };
