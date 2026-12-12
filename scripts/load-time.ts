// Measures a first visit on a phone's network: builds the app, serves it, opens it in headless
// Chromium at phone size with a fresh device (so it opens on the first ride) and the network
// slowed, taps the start as soon as it can be tapped, and prints when each thing happened.
//
// Usage: npm run measure:load [-- --network=4g] [--runs=3]
//   --network  4g (9 Mbit/s down, 170 ms round trip; the default), 3g (1.6 Mbit/s, 560 ms) or off
//   --runs     how many fresh visits to time; the middle one of each figure is printed too
//   --no-build serve what is already in dist/
//
// "Screen" is the first paint with something in it. "Ready" is when the start can be tapped.
// "Riding" is when the song has started after that tap. Times are from the start of navigation.
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';

const PORT = 4189;
const args = process.argv.slice(2);
const option = (name: string, fallback: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const runs = Number(option('runs', '3'));
const NETWORKS = {
  '4g': { latency: 170, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9 },
  '3g': {
    latency: 562.5,
    downloadThroughput: (1.6e6 / 8) * 0.9,
    uploadThroughput: (0.75e6 / 8) * 0.9,
  },
  off: null,
} as const;
const network = NETWORKS[option('network', '4g') as keyof typeof NETWORKS];
if (network === undefined) throw new Error('--network is 4g, 3g or off');

if (!args.includes('--no-build')) await build({ logLevel: 'warn' });
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'warn' });
const browser = await chromium.launch({
  args: [
    '--use-angle=metal',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

interface Visit {
  screen: number;
  ready: number;
  riding: number;
  code: number;
  song: number;
}

async function visit(): Promise<Visit> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (network) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...network });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'commit' });
  // Every visit opens on the song list: the first song in it is the one ridden.
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button')
    .first()
    .tap({ timeout: 120_000 });
  const start = page.locator('main[data-phase=ready] button:enabled').first();
  await start.waitFor({ timeout: 120_000 });
  const ready = await page.evaluate('performance.now()');
  await start.tap();
  await page.locator('main[data-phase=playing]').waitFor({ timeout: 120_000 });
  const riding = await page.evaluate('performance.now()');
  const timings = (await page.evaluate(`(() => {
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    const bytes = (test) => performance.getEntriesByType('resource')
      .filter((entry) => test(entry.name))
      .reduce((sum, entry) => sum + entry.transferSize, 0);
    return {
      screen: paint ? paint.startTime : NaN,
      code: bytes((name) => /\\.(js|css)$/.test(name)),
      song: bytes((name) => /\\.(wav|m4a)$/.test(name)),
    };
  })()`)) as { screen: number; code: number; song: number };
  await context.close();
  return { ...timings, ready: ready as number, riding: riding as number };
}

const visits: Visit[] = [];
for (let i = 0; i < runs; i++) visits.push(await visit());
await browser.close();
await server.close();

const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;
for (const [i, v] of visits.entries()) {
  console.log(
    `visit ${i + 1}: screen ${s(v.screen)}, ready ${s(v.ready)}, riding ${s(v.riding)}` +
      ` (code ${mb(v.code)}, song ${mb(v.song)} before riding)`,
  );
}
const middle = (pick: (v: Visit) => number) =>
  visits.map(pick).toSorted((a, b) => a - b)[Math.floor(visits.length / 2)] ?? NaN;
console.log(
  `middle: screen ${s(middle((v) => v.screen))}, ready ${s(middle((v) => v.ready))},` +
    ` riding ${s(middle((v) => v.riding))}`,
);
