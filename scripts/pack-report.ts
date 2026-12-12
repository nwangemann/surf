// The sample pack's report (ADR 23): measures that stand in for ears. For every song
// (the two old synthetic ones and the pack) it renders the song, builds its rides at the three
// intensities, checks them, and writes into dev/review/pack/:
//   - <id>-spectrogram.png: 1,200 × 256, log frequency from 40 Hz, 70 dB of range;
//   - strips.png: one row per song, its ribbons over time in its theme's colours, launches marked;
//   - report.md: per song its length, render time, AAC size, audition score, ride checks, the
//     brief against the ride, the audio checks; then the fingerprint distances, with every pair
//     closer than the two old songs are to each other marked.
// The AAC size is read from public/tracks (npm run courses first); a song not built there shows
// none. Nothing here is written to public/tracks.
//
// Usage: npm run pack:report
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { audition } from '../src/core/audition.ts';
import { checkRide } from '../src/core/compile/check.ts';
import { compile } from '../src/core/compile/index.ts';
import { interactionsPerMinute, longestBareSeconds } from '../src/core/interactions.ts';
import { themePalette, toHex } from '../src/core/palette.ts';
import { reviewStrip } from '../src/core/reviewStrip.ts';
import { themeOf } from '../src/core/theme.ts';
import type { Intensity, RideCourse } from '../src/core/types.ts';
import {
  airShare,
  audioChecks,
  briefChecks,
  distance,
  fingerprint,
  spectrogram,
} from '../src/testset/measure.ts';
import { renderSong } from '../src/testset/song.ts';
import { SONGS } from '../src/testset/songs.ts';
import { analysisOfSong } from '../src/testset/truthAnalysis.ts';
import { encodePng } from './png.ts';

const OUT = 'dev/review/pack';
const INTENSITIES: readonly Intensity[] = [0, 1, 2];
const SPECTRUM = { width: 1200, height: 256 };
const STRIP = { width: 1200, row: 72, gap: 6 };

mkdirSync(OUT, { recursive: true });

interface Row {
  readonly id: string;
  readonly title: string;
  readonly theme: string;
  readonly course: RideCourse;
  readonly lines: string[];
  readonly print: number[];
}

const rows: Row[] = [];
for (const song of SONGS) {
  const started = performance.now();
  const rendered = renderSong(song);
  const renderSeconds = (performance.now() - started) / 1000;
  const analysis = analysisOfSong(rendered);
  const theme = song.style?.theme;
  const rides = INTENSITIES.map((intensity) =>
    compile(analysis, {
      id: song.id,
      title: song.title,
      artist: song.style?.artist ?? 'Surf a Song',
      seed: song.seed,
      intensity,
      ...(theme === undefined ? {} : { theme }),
    }),
  );
  const problems = rides.map((ride) => checkRide(ride));
  const heard = audition(song.id, analysis, problems);
  const course = rides[1]!;
  const air = airShare(course);
  const aac = `public/tracks/${song.id}.m4a`;
  const lines = [
    `## ${song.title} (\`${song.id}\`, ${theme ?? 'open-sea'})`,
    '',
    `- Length ${rendered.truth.duration.toFixed(1)} s; rendered in ${renderSeconds.toFixed(1)} s`,
    `- AAC: ${existsSync(aac) ? `${(statSync(aac).size / 1e6).toFixed(2)} MB` : 'not built'}`,
    `- Audition score ${heard.score.toFixed(2)}`,
    ...INTENSITIES.map(
      (intensity, i) =>
        `- Ride at ${intensity}: ${problems[i]!.length === 0 ? 'good' : problems[i]!.join('; ')}`,
    ),
    `- Autopilot in the air: ${(air * 100).toFixed(1)} %`,
    `- Interaction points a minute (lifts and ledges), longest bare stretch: ${INTENSITIES.map(
      (intensity, i) =>
        `${intensity}: ${interactionsPerMinute(rides[i]!.lifts, rides[i]!.durationSec).toFixed(1)}, ${longestBareSeconds(rides[i]!.lifts, rides[i]!.durationSec).toFixed(0)} s`,
    ).join('; ')}`,
  ];
  if (song.style) {
    const brief = briefChecks(song.style.brief, course);
    lines.push(`- Brief: ${brief.length === 0 ? 'met' : brief.join('; ')}`);
    const audio = audioChecks(rendered);
    lines.push(`- Audio checks: ${audio.length === 0 ? 'pass' : audio.join('; ')}`);
  }
  lines.push('');
  rows.push({
    id: song.id,
    title: song.title,
    theme: theme ?? 'open-sea',
    course,
    lines,
    print: fingerprint(rendered, course, air, song.style?.swing ?? 0),
  });

  const grey = spectrogram(rendered.mix, rendered.sampleRate, SPECTRUM.width, SPECTRUM.height);
  const rgb = new Uint8Array(grey.length * 3);
  for (let i = 0; i < grey.length; i++) rgb.fill(grey[i] ?? 0, i * 3, i * 3 + 3);
  writeFileSync(
    `${OUT}/${song.id}-spectrogram.png`,
    encodePng(SPECTRUM.width, SPECTRUM.height, rgb),
  );
  console.log(`${song.id}: rendered in ${renderSeconds.toFixed(1)} s`);
}

// The strips: each song's ribbons seen from above, song time to the right.
const height = rows.length * (STRIP.row + STRIP.gap);
const strip = new Uint8Array(STRIP.width * height * 3).fill(24);
const rgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
rows.forEach((row, r) => {
  const top = r * (STRIP.row + STRIP.gap);
  const view = reviewStrip(row.course);
  const palette = themePalette(themeOf(row.theme), row.course.hue);
  const put = (x: number, y: number, [red, green, blue]: number[]) => {
    if (x < 0 || x >= STRIP.width || y < top || y >= top + STRIP.row) return;
    const at = (y * STRIP.width + x) * 3;
    strip[at] = red ?? 0;
    strip[at + 1] = green ?? 0;
    strip[at + 2] = blue ?? 0;
  };
  const yOf = (across: number) =>
    Math.round(top + ((across / view.reach + 1) / 2) * (STRIP.row - 1));
  for (const ribbon of view.ribbons) {
    const colour = rgbOf(toHex(palette.roles[ribbon.role].body));
    for (const span of ribbon.spans) {
      for (let i = 0; i < span.times.length; i++) {
        const x = Math.round(((span.times[i] ?? 0) / view.durationSec) * (STRIP.width - 1));
        for (let y = yOf(span.low[i] ?? 0); y <= yOf(span.high[i] ?? 0); y++) put(x, y, colour);
      }
    }
  }
  for (const lift of row.course.lifts ?? []) {
    if (lift.kind !== 'launch') continue;
    const x = Math.round((lift.t / view.durationSec) * (STRIP.width - 1));
    for (let y = top; y < top + STRIP.row; y++) put(x, y, [255, 255, 255]);
  }
});
writeFileSync(`${OUT}/strips.png`, encodePng(STRIP.width, height, strip));

// The distances between fingerprints; the floor is the two old songs'.
const floor = distance(rows[0]!.print, rows[1]!.print);
const matrix = [
  `| | ${rows.map((row) => row.id).join(' | ')} |`,
  `| --- | ${rows.map(() => '---').join(' | ')} |`,
  ...rows.map(
    (a, i) =>
      `| ${a.id} | ${rows
        .map((b, j) => {
          if (i === j) return '';
          const d = distance(a.print, b.print);
          const pack = i > 1 || j > 1;
          return `${d.toFixed(3)}${pack && d <= floor ? ' **close**' : ''}`;
        })
        .join(' | ')} |`,
  ),
];
const report = [
  '# Sample pack report',
  '',
  'Strips: `strips.png`, one row per song in this order. Spectrograms: `<id>-spectrogram.png`.',
  '',
  ...rows.flatMap((row) => row.lines),
  '## Fingerprint distances',
  '',
  `The floor is the two old songs' distance, ${floor.toFixed(3)}; a pack pair at or under it is marked.`,
  '',
  ...matrix,
  '',
];
writeFileSync(`${OUT}/report.md`, report.join('\n'));
console.log(`Wrote ${OUT}/report.md, strips.png and ${rows.length} spectrograms.`);
