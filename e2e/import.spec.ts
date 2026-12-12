import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Sound is muted at the device.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
});

/** In the page: how many own songs the device's database still keeps (`src/store/database.ts`). */
const keptSongs = `new Promise((resolve, reject) => {
  const open = indexedDB.open('surf');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const count = open.result.transaction('songs').objectStore('songs').count();
    count.onsuccess = () => { open.result.close(); resolve(count.result); };
    count.onerror = () => reject(count.error);
  };
})`;

/** A 16-bit mono WAV of silence. */
function silence(seconds: number): Buffer {
  const rate = 8000;
  const bytes = Buffer.alloc(44 + seconds * rate * 2);
  bytes.write('RIFF', 0, 'ascii');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8, 'ascii');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'ascii');
  bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}

test('a player’s own song is added, kept, ridden and removed', async ({ page }) => {
  // The whole of the creator in one go: three times the usual time.
  test.slow();
  await page.goto('/?list=1');
  const list = page.getByRole('list', { name: 'Songs' });
  await page.getByLabel('Add your own song').setInputFiles({
    name: 'My_Tune.wav',
    mimeType: 'audio/wav',
    buffer: readFileSync('public/tracks/synth-01-sunrise.wav'),
  });
  // The wave is painted while the song is listened to.
  const painting = page.getByRole('progressbar', { name: 'Painting your wave' });
  await expect(painting).toBeVisible();
  await expect(page.getByText('My Tune')).toBeVisible();
  await expect
    .poll(async () => Number(await painting.getAttribute('aria-valuenow')), { timeout: 20_000 })
    .toBeGreaterThan(30);

  // Then the ride is looked over before anything is kept: the autopilot rides it, the whole of
  // it lies under that as a strip, and how wild can be changed.
  const keep = page.getByRole('button', { name: 'Keep it' });
  await expect(keep).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'My Tune' })).toBeVisible();
  await expect(page.getByText('1:38 · 100 beats a minute')).toBeVisible();
  await expect(page.locator('canvas[data-preview]')).toHaveAttribute('data-preview', 'riding');
  const strip = page.getByRole('img', { name: /whole ride seen from above/ });
  expect(await strip.evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
  await page.getByText('Wild', { exact: true }).click();
  await expect(page.locator('canvas[data-preview]')).toHaveAttribute('data-preview', 'riding');

  // What was heard wrong is put right, and the ride is made again without a second listening.
  await page.getByText('Put the beat right').click();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: 'Later' }).click();
  await expect(page.getByLabel('The beat is moved by')).toHaveText('+20 ms');

  // The beat is heard as a click on the song, and follows a nudge while it sounds.
  const hear = page.getByRole('button', { name: /^Hear the beat/ });
  await hear.click();
  const stop = page.getByRole('button', { name: 'Stop the click' });
  const clicks = async () => Number(await stop.getAttribute('data-clicks'));
  await expect.poll(clicks, { timeout: 15_000 }).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Earlier' }).click();
  await expect(page.getByLabel('The beat is moved by')).toHaveText('+10 ms');
  const before = await clicks();
  await expect.poll(clicks, { timeout: 15_000 }).toBeGreaterThan(before + 2);
  await stop.click();
  await expect(hear).toBeVisible();
  await page.getByText('Half', { exact: false }).first().click();
  await expect(page.getByText('1:38 · 50 beats a minute')).toBeVisible();
  await page.getByRole('button', { name: /^Remix/ }).click();
  await expect(page.locator('.review')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('canvas[data-preview]')).toHaveAttribute('data-preview', 'riding');
  await page.getByText('As heard').click();
  await expect(page.getByText('1:38 · 100 beats a minute')).toBeVisible();
  await expect(keep).toBeEnabled();
  await keep.click();
  const song = list.getByRole('button', { name: /^My Tune/ });
  await expect(song).toContainText('1:38');

  // It is still there on the next visit, and rides with its own sound.
  await page.reload();
  await song.click();
  const game = page.locator('main.game');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Pick another' }).click();

  // Removing it asks first, and then it is gone for good.
  await page.getByRole('button', { name: 'Remove My Tune' }).click();
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(song).toBeVisible();
  await page.getByRole('button', { name: 'Remove My Tune' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(song).toHaveCount(0);
  // The list drops it at once; the device forgets it a moment later. Reload after that.
  await expect.poll(() => page.evaluate<number>(keptSongs)).toBe(0);
  await page.reload();
  await expect(list.getByRole('button', { name: /Sunrise/ })).toBeVisible();
  await expect(song).toHaveCount(0);
});

test('a file that cannot be a song is refused with a plain reason', async ({ page }) => {
  await page.goto('/?list=1');
  const pick = page.getByLabel('Add your own song');
  const refusal = page.getByRole('list', { name: 'Songs' }).getByRole('alert');
  await pick.setInputFiles({ name: 'short.wav', mimeType: 'audio/wav', buffer: silence(5) });
  await expect(refusal).toContainText('too short');
  await pick.setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: silence(500) });
  await expect(refusal).toContainText('too long');
  await pick.setInputFiles({
    name: 'notes.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('these are words, not sound'),
  });
  await expect(refusal).toContainText('not sound this device can read');
  await expect(page.getByRole('button', { name: /^(short|long|notes)/ })).toHaveCount(0);
});

test('adding a song can be given up part way', async ({ page }) => {
  await page.goto('/?list=1');
  await page.getByLabel('Add your own song').setInputFiles({
    name: 'My_Tune.wav',
    mimeType: 'audio/wav',
    buffer: readFileSync('public/tracks/synth-01-sunrise.wav'),
  });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Add your own song')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Sunrise/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^My Tune/ })).toHaveCount(0);
});

test('a song that was made can be discarded at its review', async ({ page }) => {
  await page.goto('/?list=1');
  await page.getByLabel('Add your own song').setInputFiles({
    name: 'My_Tune.wav',
    mimeType: 'audio/wav',
    buffer: readFileSync('public/tracks/synth-01-sunrise.wav'),
  });
  await page.getByRole('button', { name: 'Discard' }).click({ timeout: 60_000 });
  await expect(page.getByLabel('Add your own song')).toBeVisible();
  await expect(page.getByRole('button', { name: /^My Tune/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Sunrise/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^My Tune/ })).toHaveCount(0);
});

test('a recording with no beat to find is laid out on an even count, and says so', async ({
  page,
}) => {
  await page.goto('/?list=1');
  await page
    .getByLabel('Add your own song')
    .setInputFiles({ name: 'quiet.wav', mimeType: 'audio/wav', buffer: silence(60) });
  await expect(page.getByText(/No steady beat was found.*even count/)).toBeVisible({
    timeout: 60_000,
  });
  await page.getByText('Put the beat right').click();
  const free = page.getByLabel(/^Free-flow/);
  await expect(free).toBeChecked();
  await expect(page.getByRole('button', { name: 'Later' })).toBeDisabled();
  await free.uncheck();
  await expect(page.getByRole('button', { name: 'Later' })).toBeEnabled();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByLabel('Add your own song')).toBeVisible();
});
