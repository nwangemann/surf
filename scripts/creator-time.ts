// Measures what the course creator's analysis costs (ADR 11): builds the app, serves it, and has
// the creator's worker analyse recordings of several lengths in headless Chromium, with the
// processor slowed. Prints, for each, the time to decode, the time each step of the analysis
// takes, the time to make the ride, and the most memory the page's process held.
//
// Usage: npm run measure:creator [-- --minutes=1,4,8] [--throttle=1,4,6]
//   --minutes   the lengths to try. Each is synthetic song 1 (`npm run songs`) repeated to that
//               length, in stereo at 44.1 kHz, as a player's own file would arrive
//   --throttle  the factors to slow the processor by (4 is roughly a mid-range phone)
//
// The recordings are handed to the page as it asks for them and are never written to
// `public/tracks`. Chromium's processor throttle slows a page and cannot be set on a worker, so
// a slowed run does the worker's work on the page's own thread (`&onpage=1`: the same code);
// the run at full speed uses the real worker. A fixed sum is timed before and after the
// throttle is set, to show that it took hold. Memory is the resident size of the browser's
// renderer processes, read from the system ten times a second: it counts everything the page
// holds, the decoded sound included, which the script's own heap figures would not.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { decodeWav } from '../src/testset/wav.ts';

const PORT = 4188;
const SOURCE = 'testset/synth-01-sunrise/mix.wav';
const args = process.argv.slice(2);
const list = (name: string, fallback: string) =>
  (args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback)
    .split(',')
    .map(Number);
const lengths = list('minutes', '1,4,8');
const throttles = list('throttle', '1,4,6');

/** A 16-bit stereo WAV of `seconds`, made of `mono` over and over. */
function repeated(mono: Float32Array, sampleRate: number, seconds: number): Buffer {
  const frames = Math.round(seconds * sampleRate);
  const bytes = Buffer.alloc(44 + frames * 4);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(36 + frames * 4, 4);
  bytes.write('WAVEfmt ', 8, 'ascii');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(2, 22); // stereo
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 4, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const value = Math.round(Math.max(-1, Math.min(1, mono[i % mono.length] ?? 0)) * 32767);
    bytes.writeInt16LE(value, 44 + i * 4);
    // The right channel a little quieter, so the two are not one.
    bytes.writeInt16LE(Math.round(value * 0.8), 46 + i * 4);
  }
  return bytes;
}

/** What the check page leaves in `data-times`. */
interface Times {
  decodeMs: number;
  seconds: number;
  steps: [string, number][];
  compileMs: number;
  summary: string;
  problems: string[];
}

interface Run {
  minutes: number;
  throttle: number;
  spin: number;
  times: Times;
  /** Megabytes: before the recording is fetched, the most while decoding, the most while analysing. */
  idle: number;
  decoding: number;
  analysing: number;
}

// A fixed piece of arithmetic, timed in the page to see the throttle at work.
const SPIN = `(() => {
  const start = performance.now();
  let x = 0;
  for (let i = 0; i < 2e7; i++) x += Math.sqrt(i);
  return performance.now() - start + (x > 0 ? 0 : 1);
})()`;

if (!existsSync(SOURCE)) throw new Error(`${SOURCE} is missing: run "npm run songs" first.`);
const source = decodeWav(readFileSync(SOURCE));
const mono = source.channels[0] ?? new Float32Array(1);
const sounds = new Map(
  lengths.map((minutes) => [minutes, repeated(mono, source.sampleRate, minutes * 60)]),
);

await build({ logLevel: 'warn' });
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'warn' });
const browser = await chromium.launch();
const runs: Run[] = [];
try {
  const system = await browser.newBrowserCDPSession();
  /** The megabytes the browser's renderer processes hold now. */
  const held = async (): Promise<number> => {
    const { processInfo } = (await system.send('SystemInfo.getProcessInfo')) as {
      processInfo: { type: string; id: number }[];
    };
    const pids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
    if (pids.length === 0) return 0;
    let out = '';
    try {
      out = execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' });
    } catch {
      return 0; // A process ended between the two questions.
    }
    return out.split('\n').reduce((sum, line) => sum + (Number(line) || 0), 0) / 1024;
  };

  for (const minutes of lengths) {
    for (const throttle of throttles) {
      // A context each: nothing of the run before is left in the page's process.
      const context = await browser.newContext({ serviceWorkers: 'block' });
      // The check page asks for a song's AAC; it is handed a WAV, as a player's own file may be.
      // The decoder reads what the bytes are, not the address they came from.
      await context.route('**/tracks/creator-time.m4a', (route) =>
        route.fulfill({ contentType: 'audio/wav', body: sounds.get(minutes) ?? Buffer.alloc(0) }),
      );
      const page = await context.newPage();
      await page.goto(`http://localhost:${PORT}/?list=1`);
      await page.waitForTimeout(500);
      const idle = await held();
      const plain = (await page.evaluate(SPIN)) as number;
      if (throttle > 1) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      }
      const spin = ((await page.evaluate(SPIN)) as number) / plain;

      // Memory is read on its own clock: the page cannot be asked anything while it works.
      const samples: { at: number; mb: number }[] = [];
      const watching = { on: true };
      const watch = (async () => {
        while (watching.on) {
          samples.push({ at: Date.now(), mb: await held() });
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      })();
      await page.goto(
        `http://localhost:${PORT}/?creatorcheck=creator-time${throttle > 1 ? '&onpage=1' : ''}`,
      );
      const main = page.locator('main.creator-check');
      await main.and(page.locator('[data-stage=done]')).waitFor({ timeout: 900_000 });
      const ended = Date.now();
      watching.on = false;
      await watch;
      const times = JSON.parse((await main.getAttribute('data-times')) ?? '{}') as Times;
      // The analysis began this long before the page said it was done.
      const began = ended - times.seconds * 1000 - times.compileMs;
      const most = (from: number, to: number) =>
        samples.reduce((top, s) => (s.at >= from && s.at < to ? Math.max(top, s.mb) : top), 0);
      const decoding = most(0, began);
      const analysing = most(began, Infinity);
      runs.push({ minutes, throttle, spin, times, idle, decoding, analysing });
      console.log(
        `${minutes} min ×${throttle}: analysed in ${times.seconds.toFixed(1)} s (${times.summary})`,
      );
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
}

const pad = (text: string | number, width: number) => String(text).padStart(width);
console.log(
  '\nlength  processor (measured)   decode   analysis   ride    memory: idle, decoding, analysing',
);
for (const run of runs) {
  const real = `×${run.spin.toFixed(1)}`;
  console.log(
    `${pad(run.minutes, 2)} min  ×${pad(run.throttle, 2)} (${pad(real, 5)})        ` +
      `${pad((run.times.decodeMs / 1000).toFixed(2), 6)} s ${pad(run.times.seconds.toFixed(1), 6)} s ` +
      `${pad((run.times.compileMs / 1000).toFixed(2), 6)} s   ` +
      `${pad(Math.round(run.idle), 5)} ${pad(Math.round(run.decoding), 5)} ${pad(Math.round(run.analysing), 5)} MB` +
      (run.times.problems.length > 0 ? `   ride: ${run.times.problems.join('; ')}` : ''),
  );
}
console.log('\nshare of the analysis by step:');
for (const run of runs) {
  const shares = run.times.steps
    .map(([step, took]) => `${step} ${Math.round((100 * took) / run.times.seconds)}%`)
    .join('  ');
  console.log(`${pad(run.minutes, 2)} min ×${run.throttle}: ${shares}`);
}
