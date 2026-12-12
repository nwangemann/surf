/**
 * Taking in a player's own recording (ADR 11), in two parts with the player's review between
 * them. Making: the file is decoded and its length checked, and the creator's worker analyses
 * it and makes a ride at each intensity. Keeping: the device keeps the file, the analysis and
 * the rides. Nothing leaves the device.
 */
import { GAME_ANALYSIS_STAGES, shareDoneAfter } from '../analysis/gameAnalysis.ts';
import { corrected, firstCorrections, seedFor, type Corrections } from '../core/corrections.ts';
import type { SongEntry } from '../core/library.ts';
import {
  lengthProblem,
  NOT_SOUND,
  ownEntry,
  ownIdOf,
  titleOf,
  type OwnRides,
} from '../core/ownSongs.ts';
import { hashString } from '../core/rng.ts';
import type { Analysis, Intensity, RideCourse } from '../core/types.ts';
import { saveOwnSong } from '../store/ownSongs.ts';
import { Cancelled, createCreator, type Creator, type Job } from './client.ts';
import { decodeForAnalysis } from './decode.ts';

/** A recording that cannot be added, with the reason in plain words as its message. */
export class Refused extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'Refused';
  }
}

/** The share of the whole job each part is counted as. */
const SHARE = { reading: 0.05, analysis: 0.85, rides: 0.1 } as const;
const INTENSITIES: readonly Intensity[] = [0, 1, 2];

/**
 * Makes a song's ride at each intensity from its analysis with `corrections` applied: quick, and
 * done again for every correction (ADR 11). `onRide` is told how many are made.
 */
export async function makeRides(
  creator: Creator,
  entry: SongEntry,
  from: { readonly analysis: Analysis; readonly seed: number; readonly corrections: Corrections },
  onRide?: (count: number) => void,
): Promise<OwnRides> {
  const { analysis, seed, corrections } = from;
  const heard = corrected(analysis, corrections);
  const rides: RideCourse[] = [];
  const problems: (readonly string[])[] = [];
  for (const intensity of INTENSITIES) {
    const made = await creator.compile(heard, {
      id: entry.id,
      title: entry.title,
      artist: entry.artist,
      seed: seedFor(seed, corrections.remix),
      intensity,
    }).promise;
    rides.push(made.ride);
    problems.push(made.problems);
    onRide?.(rides.length);
  }
  return { id: entry.id, analysis, seed, corrections, rides, problems };
}

/** A song that has been made and is not yet kept: what the review shows and `keepSong` keeps. */
export interface MadeSong {
  /** Its place in the list, once it is kept. */
  readonly entry: SongEntry;
  /** The recording as it was picked. */
  readonly file: File;
  readonly rides: OwnRides;
}

/**
 * Makes a song of `file`, keeping nothing; `taken` are the ids of the own songs there already (or a promise of them).
 * `onProgress` is given the share of the job done, 0–1, as each part of it ends, and the share at
 * which it will next be called. The job's promise rejects with `Refused` when the file cannot be
 * a song, and with `Cancelled` when cancelled.
 */
export function makeSong(
  file: File,
  taken: readonly string[] | Promise<readonly string[]>,
  onProgress: (share: number, next: number) => void,
): Job<MadeSong> {
  const creator = createCreator();
  let cancelled = false;
  const live = () => {
    if (cancelled) throw new Cancelled();
  };
  const work = async (): Promise<MadeSong> => {
    onProgress(0, SHARE.reading);
    const mix = await decodeForAnalysis(await file.arrayBuffer()).catch(() => {
      throw new Refused(NOT_SOUND);
    });
    live();
    const durationSec = mix.left.length / mix.sampleRate;
    const problem = lengthProblem(durationSec);
    if (problem) throw new Refused(problem);
    const heard = (share: number) => SHARE.reading + SHARE.analysis * share;
    const made = (rides: number) => SHARE.reading + SHARE.analysis + (SHARE.rides * rides) / 3;
    onProgress(SHARE.reading, heard(shareDoneAfter('chroma')));

    const analysis = await creator.analyse(mix, (stage, fraction) => {
      const following = GAME_ANALYSIS_STAGES[GAME_ANALYSIS_STAGES.indexOf(stage as never) + 1];
      onProgress(heard(fraction), following ? heard(shareDoneAfter(following)) : made(1));
    }).promise;
    const id = ownIdOf(file.name, await taken);
    const title = titleOf(file.name);
    const seed = hashString(id);
    const entry = ownEntry(id, title, durationSec);
    const rides = await makeRides(
      creator,
      entry,
      { analysis, seed, corrections: firstCorrections(analysis) },
      (count) => onProgress(made(count), count < 3 ? made(count + 1) : 1),
    );
    live();
    onProgress(1, 1);
    return { entry, file, rides };
  };
  return {
    promise: work().finally(() => creator.dispose()),
    cancel() {
      cancelled = true;
      creator.dispose();
    },
  };
}

/** Keeps a made song on the device; rejects with `Refused` when the device will not keep it. */
export async function keepSong(made: MadeSong): Promise<SongEntry> {
  await saveOwnSong(made.entry, made.rides, made.file).catch(() => {
    throw new Refused('This device would not keep the song. It may be out of room.');
  });
  return made.entry;
}
