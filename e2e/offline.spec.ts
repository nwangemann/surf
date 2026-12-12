import { expect, test } from '@playwright/test';

// Sound is muted at the device.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
});

test('the app can be installed: a manifest with its icons', async ({ page, request }) => {
  await page.goto('/?list=1');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const response = await request.get(href ?? '');
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as {
    name: string;
    display: string;
    orientation: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.name).toBe('Surf a Song');
  expect(manifest.orientation).toBe('portrait');
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const image = await request.get(`/${icon.src}`);
    expect(image.ok(), icon.src).toBe(true);
    expect(image.headers()['content-type']).toBe('image/png');
  }
});

test('a song played once is there with no network', async ({ page, context }) => {
  await page.goto('/?list=1');
  const sunrise = page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: /Sunrise/ });
  const game = page.locator('main.game');
  await sunrise.click();
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  // The song's sound is fetched as the ride starts.
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  // The worker has taken charge and kept the list, the ride and the song.
  await expect
    .poll(() => page.evaluate('navigator.serviceWorker.controller !== null'), { timeout: 20_000 })
    .toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(
          "caches.open('surf-tracks').then((c) => c.keys()).then((keys) => keys.map((k) => new URL(k.url).pathname.split('/').pop()).filter((name) => name === 'index.json' || name.startsWith('synth-01-sunrise.')).sort().join())",
        ),
      { timeout: 20_000 },
    )
    // Picked from the list, Sunrise is ridden from its built ride; the ride behind the list (the
    // first song's) is kept as well, and not checked here.
    .toBe('index.json,synth-01-sunrise.2.json,synth-01-sunrise.m4a');

  await context.setOffline(true);
  await page.goto('/?list=1');
  await expect(page.getByRole('heading', { name: 'Surf a Song' })).toBeVisible();
  await sunrise.click();
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
});
