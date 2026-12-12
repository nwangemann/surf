import { expect, test } from '@playwright/test';

// Sound is muted at the device. The offline worker is blocked: a request it serves never reaches
// `page.route`, and the song is picked from the list after the worker has had time to take over.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
  serviceWorkers: 'block',
});

/** A gate a route waits at until `letGo` is called. */
function hold() {
  const gate: { letGo?: () => void } = {};
  const held = new Promise<void>((resolve) => {
    gate.letGo = resolve;
  });
  return { held, letGo: () => gate.letGo?.() };
}

test('the loading screen is drawn before any script runs', async ({ page }) => {
  // Hold the page's scripts back: what shows is the markup in `index.html` alone.
  const { held, letGo } = hold();
  let asked = false;
  await page.route('**/assets/*.js', async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  const screen = page.locator('#root .loading');
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('heading', { name: 'Surf a Song' })).toBeVisible();
  await expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  expect(asked).toBe(true);
  letGo();
  await expect(page.getByRole('list', { name: 'Songs' })).toBeVisible({ timeout: 20_000 });
});

test('the loading screen shows while the song comes, then gives way to the ride', async ({
  page,
}) => {
  // A slow network for the song alone, so the screen stays long enough to be seen.
  const { held, letGo } = hold();
  let asked = false;
  await page.route('**/tracks/*.m4a', async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await page.goto('/');
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: /Sunrise/ })
    .click();
  const loading = page.locator('.game-loading');
  const bar = loading.getByRole('progressbar', { name: 'Loading' });
  await expect(bar).toBeVisible();
  // The code is in and the song is on its way: the line has moved but not filled.
  await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  expect(Number(await bar.getAttribute('aria-valuenow'))).toBeLessThan(100);
  // The line moves as the code and the ride come in, which on a slow machine can be before the
  // song is asked for.
  await expect.poll(() => asked).toBe(true);
  const game = page.locator('main.game');
  await expect(game).not.toHaveAttribute('data-phase', 'ready');
  letGo();
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await expect(loading).toBeHidden();
  await expect(page.getByRole('button', { name: /start/i })).toBeEnabled();
});
