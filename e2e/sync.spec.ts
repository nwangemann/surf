import { expect, test, type Page } from '@playwright/test';

// The sound check page plays the fixture song with the render clock running and measures both.
// Sound is muted at the device; the audio graph still runs in real time.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
});

interface Report {
  playing: boolean;
  songTime: number;
  audioTime: number;
  frames: number;
  meanError: number;
  maxError: number;
  beatsCrossed: number;
  meanBeatError: number;
  backwards: number;
}

const report = (page: Page) => page.evaluate<Report>('window.surfSoundCheck.report()');

/** The middle one of several measurements of how far the sound is from the song clock. */
async function soundLag(page: Page): Promise<{ lag: number; strength: number }> {
  const found: { lag: number; strength: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const one = await page.evaluate<{ lag: number; strength: number } | null>(
      'window.surfSoundCheck.measureLag()',
    );
    if (one && one.strength > 0.5) found.push(one);
    await page.waitForTimeout(150);
  }
  expect(found.length, 'measurements with enough sound to tell').toBeGreaterThanOrEqual(3);
  return found.toSorted((a, b) => a.lag - b.lag)[Math.floor(found.length / 2)]!;
}

async function open(page: Page) {
  await page.goto('/?soundcheck=1');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect
    .poll(async () => (await report(page)).songTime, { timeout: 20_000 })
    .toBeGreaterThan(4);
}

test('the render clock stays within 10 ms of the audio clock, and never runs backwards', async ({
  page,
}) => {
  await open(page);
  const now = await report(page);
  expect(now.frames).toBeGreaterThan(60);
  expect(now.beatsCrossed).toBeGreaterThanOrEqual(5);
  expect(now.meanBeatError).toBeLessThan(0.01);
  expect(now.meanError).toBeLessThan(0.01);
  expect(now.backwards).toBe(0);
});

test('what is sounding is where the song clock says the song is', async ({ page }) => {
  await open(page);
  const { lag, strength } = await soundLag(page);
  expect(strength).toBeGreaterThan(0.8);
  expect(Math.abs(lag)).toBeLessThan(0.01);
});

test('a pause holds the clock, and resuming counts in from the start of the bar', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  // A frame later the clock has settled on the time the sound stopped at.
  await page.waitForTimeout(100);
  const paused = await report(page);
  expect(paused.playing).toBe(false);
  await page.waitForTimeout(300);
  expect((await report(page)).songTime).toBe(paused.songTime);

  await page.getByRole('button', { name: 'Resume' }).click();
  // The fixture's bars are 2.4 s: the clock goes back to a bar before the one the pause fell in.
  await expect.poll(async () => (await report(page)).songTime).toBeLessThan(paused.songTime - 2.3);
  const back = await report(page);
  expect(back.playing).toBe(true);
  expect(back.songTime).toBeGreaterThan(paused.songTime - 4.9);

  // Once the count-in is over the music is back, in time with the clock.
  await expect
    .poll(async () => (await report(page)).songTime, { timeout: 20_000 })
    .toBeGreaterThan(paused.songTime);
  const { lag, strength } = await soundLag(page);
  expect(strength).toBeGreaterThan(0.8);
  expect(Math.abs(lag)).toBeLessThan(0.01);
  const after = await report(page);
  expect(after.meanError).toBeLessThan(0.01);
  expect(after.backwards).toBe(0);
});
