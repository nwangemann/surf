// Audition candidate songs for the library (ADR 10): runs the analyser on each recording in a
// folder, makes its rides at the three intensities, and prints a report, a song a line, best
// first: how even the beat is, how well the tempo holds, the tempo, the sections found, the
// length, how many of the rides the ride check passed, and each layer with the share of the song
// it plays in and how much it changes. What the check said of a ride that did not pass follows
// the table. Nothing is written: to build a song's rides use npm run courses -- --from.
//
// A candidate is an audio file, or a folder of mix.<ext> and stems named by role
// (scripts/recordings.ts). The score and what goes into it are in src/core/audition.ts.
//
// Usage: npm run audition -- <folder or file> …
import { analysisOfAudio } from '../src/analysis/gameAnalysis.ts';
import {
  audition,
  AUDITION_HEADING,
  auditionLine,
  ranked,
  type Audition,
} from '../src/core/audition.ts';
import { checkRide } from '../src/core/compile/check.ts';
import { compile } from '../src/core/compile/index.ts';
import { songIdOf } from '../src/core/library.ts';
import { hashString } from '../src/core/rng.ts';
import type { Intensity } from '../src/core/types.ts';
import { readRecording, recordingsIn } from './recordings.ts';

const INTENSITIES: readonly Intensity[] = [0, 1, 2];

const places = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (places.length === 0) {
  console.error('Usage: npm run audition -- <folder or file> …');
  process.exit(1);
}

let failed = false;
const heard: Audition[] = [];
const complaints = new Map<string, string[]>();
for (const place of places) {
  let paths: string[] = [];
  try {
    paths = recordingsIn(place);
    if (paths.length === 0) throw new Error(`${place}: no recordings found`);
  } catch (error) {
    failed = true;
    console.error(error instanceof Error ? error.message : String(error));
  }
  for (const path of paths) {
    try {
      const recording = readRecording(path);
      const id = songIdOf(recording.name);
      const analysis = analysisOfAudio(
        recording.mix,
        recording.stems ? { stems: recording.stems } : {},
      );
      const said: string[] = [];
      const problems = INTENSITIES.map((intensity) => {
        const ride = compile(analysis, {
          id,
          title: recording.name,
          artist: '',
          seed: hashString(id),
          intensity,
          overrides: {},
        });
        const found = checkRide(ride);
        said.push(...found.map((problem) => `at intensity ${intensity}, ${problem}`));
        return found;
      });
      heard.push(audition(recording.name, analysis, problems));
      if (said.length > 0) complaints.set(recording.name, said);
      console.error(`heard ${path}`);
    } catch (error) {
      failed = true;
      console.error(error instanceof Error ? error.message : String(error));
    }
  }
}

if (heard.length > 0) {
  console.log(AUDITION_HEADING);
  for (const one of ranked(heard)) console.log(auditionLine(one));
  for (const one of ranked(heard)) {
    const said = complaints.get(one.name);
    if (said) console.log(`\n${one.name}: the ride check says\n  ${said.join('\n  ')}`);
  }
}
process.exit(failed ? 1 : 0);
