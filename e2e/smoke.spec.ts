import { expect, test } from '@playwright/test';

// Sound is muted at the device.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
});

test('the song list loads', async ({ page }) => {
  await page.goto('/?list=1');
  await expect(page.getByRole('heading', { name: 'Surf a Song' })).toBeVisible();
});

test('the autopilot rides behind the song list, in silence', async ({ page }) => {
  await page.goto('/?list=1');
  const preview = page.locator('canvas.menu-preview');
  await expect(preview).toHaveAttribute('data-preview', 'riding', { timeout: 20_000 });
  // A blank canvas is one flat colour, which makes a PNG of a few kilobytes.
  await expect
    .poll(async () => (await preview.screenshot()).byteLength, { timeout: 20_000 })
    .toBeGreaterThan(12_000);
});

test('a song is picked from the list, ridden, and left for another', async ({ page }) => {
  await page.goto('/?list=1');
  // Nothing to choose before a ride: every song is ridden downhill (ADR 30).
  await expect(page.getByRole('radio', { name: 'Wild' })).toHaveCount(0);
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: /Sunrise/ })
    .click();
  const game = page.locator('main.game');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Pick another' }).click();
  await expect(page.getByRole('heading', { name: 'Surf a Song' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sunrise/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
});

test('every song in the list is ridden downhill, with no level rides', async ({ page }) => {
  // A library with the songs once kept as level rides and one other, whether or not this checkout
  // built the pack.
  await page.route('**/tracks/index.json', (route) =>
    route.fulfill({
      json: [
        { id: 'pack-01-sunset', title: 'Sunset', durationSec: 168, intensities: [0, 1, 2] },
        { id: 'pack-05-blues', title: 'Blues', durationSec: 150, intensities: [0, 1, 2] },
        { id: 'pack-10-dnb', title: 'Drum and bass', durationSec: 140, intensities: [0, 1, 2] },
      ],
    }),
  );
  await page.goto('/?list=1');
  const songs = page.getByRole('list', { name: 'Songs' });
  await expect(songs.getByRole('button', { name: /Sunset/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Level rides' })).toHaveCount(0);
  await expect(page.getByText(/^Level ·/)).toHaveCount(0);

  // Every song is ridden downhill, made from intensity 2.
  for (const [name, id] of [
    [/Drum and bass/, 'pack-10-dnb'],
    [/Sunset/, 'pack-01-sunset'],
  ] as const) {
    await page.goto('/?list=1');
    const downhill = page.waitForRequest(new RegExp(`tracks/${id}\\.2\\.json`));
    await page.getByRole('list', { name: 'Songs' }).getByRole('button', { name }).click();
    await downhill;
  }
});

test('the page does not scroll', async ({ page }) => {
  await page.goto('/?list=1');
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  await expect(page.locator('body')).toHaveCSS('touch-action', 'none');
});

test('settings are kept on the device', async ({ page }) => {
  await page.goto('/?list=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('checkbox', { name: 'Left-handed' }).check();
  await settings.getByRole('radio', { name: 'Less' }).check();
  await settings.getByRole('radio', { name: 'Vinyl record' }).check({ force: true });
  await settings.getByRole('button', { name: 'Done' }).click();
  await expect(settings).toBeHidden();
  // Less motion: the ride behind the list is one still frame.
  await expect(page.locator('canvas.menu-preview')).toHaveAttribute('data-preview', 'still', {
    timeout: 20_000,
  });

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settings.getByRole('checkbox', { name: 'Left-handed' })).toBeChecked();
  await expect(settings.getByRole('radio', { name: 'Less' })).toBeChecked();
  await expect(settings.getByRole('radio', { name: 'Vinyl record' })).toBeChecked();
  await settings.getByRole('button', { name: 'Done' }).click();

  // In the ride the pause button is on the left.
  await page.getByRole('button', { name: /Sunrise/ }).click();
  await expect(page.locator('main.game')).toHaveAttribute('data-hand', 'left');
});

test('each row of pictures in the settings scrolls sideways on its own', async ({
  page,
  context,
}) => {
  await page.goto('/?list=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  const read = () =>
    page.evaluate(`(() => {
      const dialog = document.querySelector('dialog.settings-panel');
      const body = dialog.querySelector('.settings-body');
      const strip = dialog.querySelector('.settings-strip');
      return {
        dialogWide: dialog.scrollWidth > dialog.clientWidth || body.scrollWidth > body.clientWidth,
        bodyLeft: body.scrollLeft,
        stripLeft: strip.scrollLeft,
        stripEnd: strip.scrollWidth - strip.clientWidth,
      };
    })()`) as Promise<{
      dialogWide: boolean;
      bodyLeft: number;
      stripLeft: number;
      stripEnd: number;
    }>;

  // The dialog fits the phone; the colours run past its edge in a strip of their own.
  const opened = await read();
  expect(opened.dialogWide).toBe(false);
  expect(opened.stripEnd).toBeGreaterThan(0);
  expect(opened.stripLeft).toBe(0);

  // A sideways swipe on the colours moves that strip and nothing else.
  const strip = settings.locator('.settings-strip').first();
  await strip.scrollIntoViewIfNeeded();
  const box = await strip.boundingBox();
  if (!box) throw new Error('no colour strip');
  const cdp = await context.newCDPSession(page);
  const y = box.y + box.height / 2;
  let at = Date.now() / 1000;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + 300, y }],
    timestamp: at,
  });
  for (let step = 1; step <= 8; step++) {
    at += 0.016;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: box.x + 300 - step * 30, y }],
      timestamp: at,
    });
  }
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
    timestamp: at + 0.016,
  });
  await expect.poll(async () => (await read()).stripLeft).toBeGreaterThan(100);
  expect((await read()).bodyLeft).toBe(0);

  // The last colour, chosen and reopened, is in view: the strip opens scrolled to its end.
  await settings.getByRole('radio', { name: 'Psychedelic' }).check({ force: true });
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  const reopened = await read();
  expect(reopened.stripLeft).toBeGreaterThan(reopened.stripEnd - 2);
});

/** Taps the calibration's pad `count` times, 0.8 s apart, timed inside the page. */
const tapAlong = (count: number) => `new Promise((done) => {
  const pad = document.querySelector('.calibration-pad');
  const from = performance.now() + 100;
  let taps = 0;
  const tap = () => {
    pad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    taps += 1;
    if (taps >= ${count}) done(taps);
    else setTimeout(tap, from + taps * 800 - performance.now());
  };
  setTimeout(tap, 100);
})`;

test('the sound delay is set by tapping along with a click, then by eye', async ({ page }) => {
  test.slow();
  await page.goto('/?list=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Set by ear' }).click();
  const calibration = page.getByRole('dialog', { name: 'Sound delay' });
  await calibration.getByRole('button', { name: 'Start' }).click();
  await expect(calibration.locator('p[role=status]')).toHaveText('0 of 12');
  await page.evaluate(tapAlong(12));

  // Even taps are taken, and the ring moves with the click.
  const found = calibration.locator('output');
  await expect(found).toHaveText(/^[+−]?\d+ ms$/);
  const ring = calibration.locator('.calibration-ring');
  const phase = () => ring.getAttribute('style');
  const before = await phase();
  await expect.poll(phase).not.toBe(before);

  const ms = async () => Number.parseInt(((await found.textContent()) ?? '').replace('−', '-'), 10);
  const tapped = await ms();
  expect(tapped).toBeGreaterThanOrEqual(-300);
  expect(tapped).toBeLessThan(500);
  // One press moves it by 10 ms, either way, inside the range.
  const later = tapped <= 490;
  await calibration.getByRole('button', { name: later ? 'Ring later' : 'Ring earlier' }).click();
  const kept = tapped + (later ? 10 : -10);
  await expect.poll(ms).toBe(kept);
  await calibration.getByRole('button', { name: 'Use this' }).click();
  await expect(calibration).toBeHidden();
  await expect(settings.getByRole('spinbutton')).toHaveValue(String(kept));

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settings.getByRole('spinbutton')).toHaveValue(String(kept));
});

test('every visit opens on the song list; the first song picked shows the thumb what to do', async ({
  page,
}) => {
  test.slow();
  await page.goto('/');
  await expect(page.getByRole('list', { name: 'Songs' })).toBeVisible();
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: /Sunrise/ })
    .click();
  const game = page.locator('main.game');
  await expect(game).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });

  // The carve is shown until it is made, then the pop.
  await expect(page.getByRole('img', { name: 'Drag sideways to carve' })).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await expect(page.getByRole('img', { name: 'Tap to pop' })).toBeVisible();
  await page.keyboard.up('ArrowRight');
  // The keys cannot spin: after enough pops the marks are done with.
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(game).toHaveAttribute('data-taught', 'true', { timeout: 300 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator('.hint')).toHaveCount(0);

  // It was the first ride only: leaving it goes to the list, and the next visit's rides show no
  // marks.
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Pick another' }).click();
  await expect(page.getByRole('list', { name: 'Songs' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Songs' })).toBeVisible();
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: /Sunrise/ })
    .click();
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect(game).not.toHaveAttribute('data-taught');
  await expect(page.locator('.hint')).toHaveCount(0);
});
