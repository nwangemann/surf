import { expect, test, type CDPSession, type Page } from '@playwright/test';

// The ride on the fixture stretch. Sound is muted at the device; the song still runs in real
// time, and the game takes its clock from it.
test.use({
  launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] },
});

const game = (page: Page) => page.locator('main.game');
const across = async (page: Page) => Number(await game(page).getAttribute('data-across'));
const progress = async (page: Page) =>
  Number.parseFloat(
    ((await page.locator('.hud .meter-fill').getAttribute('style')) ?? '').replace('width:', ''),
  ) || 0;

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd';

/**
 * Touches sent through the DevTools protocol. Given `ms`, an event is stamped with its moment in
 * the gesture, counted from the touch that began it, rather than with when it arrives: on a busy
 * machine the round trips stretch a 90 ms flick past the flick's 300 ms, or a charge past the
 * resting thumb's 1.2 s, and the game, which reads the events' own times, then sees something
 * else. A stamp is never later than now.
 */
function toucher(cdp: CDPSession) {
  let began = 0;
  return (type: TouchType, points: [number, number][], ms?: number) => {
    const now = Date.now();
    if (type === 'touchStart') began = now;
    const at = ms === undefined ? now : Math.min(now, began + ms);
    return cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y]) => ({ x, y })),
      timestamp: at / 1000,
    });
  };
}

/** Opens the game at a song time and starts it. */
async function play(page: Page, query: string) {
  await page.goto(`/?${query}`);
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
}

test('a frozen frame draws the scene at its song time and stops', async ({ page }) => {
  await page.goto('/?t=30.2&freeze=1');
  await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
  // A blank canvas is one flat colour, which makes a PNG of a few kilobytes.
  const picture = await page.locator('canvas.game-canvas').screenshot();
  expect(picture.byteLength).toBeGreaterThan(12_000);
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
  // Nothing is counted: the only thing over the ride is how far through the song it is.
  await expect(page.getByRole('progressbar', { name: 'Song' })).toBeVisible();
  await expect(page.locator('.hud-score')).toHaveCount(0);
  expect(await progress(page)).toBeGreaterThan(25);
});

test('the song carries the ride on, and a pause resumes into it', async ({ page }) => {
  await play(page, 't=8');
  const started = await progress(page);
  await expect.poll(() => progress(page), { timeout: 20_000 }).toBeGreaterThan(started);
  const picture = await page.locator('canvas.game-canvas').screenshot();
  expect(picture.byteLength).toBeGreaterThan(12_000);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'paused');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const paused = await progress(page);
  await page.waitForTimeout(500);
  expect(await progress(page)).toBe(paused);

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing');
  // The resume goes back to the bar and counts in, then the ride carries on past where it was.
  await expect.poll(() => progress(page), { timeout: 30_000 }).toBeGreaterThan(paused);
});

test('a stop by the device, as for a phone call, pauses the ride; resume wakes the sound', async ({
  page,
}) => {
  // Keep every audio context the page makes, to stop the game's from outside it.
  await page.addInitScript({
    content: `{
      const Made = window.AudioContext;
      window.madeContexts = [];
      window.AudioContext = class extends Made {
        constructor(options) {
          super(options);
          window.madeContexts.push(this);
        }
      };
    }`,
  });
  await play(page, 't=8');
  await page.evaluate(`Promise.all(madeContexts.map((c) => c.suspend()))`);
  await expect(game(page)).toHaveAttribute('data-phase', 'paused');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const paused = await progress(page);

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => page.evaluate(`madeContexts.at(-1)?.state`)).toBe('running');
  await expect.poll(() => progress(page), { timeout: 30_000 }).toBeGreaterThan(paused);
});

test('the keys carve and pop', async ({ page }) => {
  await play(page, 't=1');
  const from = await across(page);
  await page.keyboard.down('ArrowLeft');
  await expect.poll(() => across(page)).toBeLessThan(from - 1);
  await page.keyboard.up('ArrowLeft');
  const left = await across(page);
  await page.keyboard.down('ArrowRight');
  await expect.poll(() => across(page)).toBeGreaterThan(left + 1);
  await page.keyboard.up('ArrowRight');
  // On the surface Space pops when it is let go, charged by how long it was held.
  await expect(async () => {
    await page.keyboard.down('Space');
    await page.waitForTimeout(400);
    await page.keyboard.up('Space');
    await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 10_000 });
});

test('a thumb held still shows a filling bar and pops when let go', async ({ page, context }) => {
  await play(page, 't=1');
  const cdp = await context.newCDPSession(page);
  const touch = toucher(cdp);
  const ring = page.locator('.charge');
  await expect(async () => {
    await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 1000 });
    await touch('touchStart', [[195, 600]]);
    try {
      await expect(ring).toBeAttached();
      await page.waitForTimeout(500);
      await expect(ring).toHaveCSS('opacity', '1');
    } finally {
      await touch('touchEnd', [], 1000);
    }
    await expect(ring).not.toBeAttached();
    await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
});

test('a drag carves and a tap pops', async ({ page, context }) => {
  await play(page, 't=1');
  const cdp = await context.newCDPSession(page);
  const touch = toucher(cdp);

  const from = await across(page);
  await touch('touchStart', [[195, 600]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[195 + i * 10, 600]]);
  await expect.poll(() => across(page)).toBeGreaterThan(from + 1);
  const right = await across(page);
  for (let i = 1; i <= 12; i++) await touch('touchMove', [[255 - i * 10, 600]]);
  await expect.poll(() => across(page)).toBeLessThan(right - 1);
  await touch('touchEnd', []);

  // A tap reaches the game a frame or two after its moment and must still count.
  await expect(async () => {
    await page.touchscreen.tap(200, 500);
    await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
});

test('a flick on the surface pops the rider its way', async ({ page, context }) => {
  await play(page, 't=1');
  // Past the lead-in, so the first flick pops at once: one made earlier pops late and throws the
  // rider out to the sea, where later tries meet the swell carrying them back.
  const started = await progress(page);
  await expect.poll(() => progress(page), { timeout: 5000 }).toBeGreaterThan(started);
  const cdp = await context.newCDPSession(page);
  const touch = toucher(cdp);
  await expect(async () => {
    await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 1000 });
    const from = await across(page);
    // A flick to the right, lifted as it moves: 120 px in two quick moves, over 90 ms.
    await touch('touchStart', [[150, 600]]);
    for (let i = 1; i <= 2; i++) await touch('touchMove', [[150 + i * 60, 600]], i * 30);
    await touch('touchEnd', [], 90);
    await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
    await expect.poll(() => across(page), { timeout: 2000 }).toBeGreaterThan(from + 3);
  }).toPass({ timeout: 20_000 });
});

test('a flick in the air throws the rider its way (ADR 22)', async ({ page, context }) => {
  await play(page, 't=1');
  const started = await progress(page);
  await expect.poll(() => progress(page), { timeout: 5000 }).toBeGreaterThan(started);
  const cdp = await context.newCDPSession(page);
  const touch = toucher(cdp);
  await expect(async () => {
    await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 1000 });
    // A tap pops straight up; then, in the air, a flick to the left.
    await touch('touchStart', [[200, 600]]);
    await touch('touchEnd', [], 60);
    await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
    const from = await across(page);
    await touch('touchStart', [[250, 600]]);
    for (let i = 1; i <= 2; i++) await touch('touchMove', [[250 - i * 60, 600]], i * 30);
    await touch('touchEnd', [], 90);
    await expect.poll(() => across(page), { timeout: 1500 }).toBeLessThan(from - 3);
  }).toPass({ timeout: 20_000 });
});

test('the song ends, with nothing counted and a way to ride again', async ({ page }) => {
  test.slow();
  await play(page, 't=95');
  await expect(game(page)).toHaveAttribute('data-phase', 'ended', { timeout: 60_000 });
  await expect(page.getByText('The song is over')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sunrise' })).toBeVisible();
  // Riding again starts the song from the top, in the same page.
  await page.getByRole('button', { name: 'Ride again' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing');
  await expect(page.getByRole('progressbar', { name: 'Song' })).toHaveAttribute(
    'aria-valuenow',
    /^[0-5]$/,
  );
  await expect(page.locator('.hud .meter-mark').first()).toBeAttached();
});

test('a ride by its address is always downhill: an old `level=1` changes nothing', async ({
  page,
}) => {
  const frame = async (query: string) => {
    await page.goto(`/?bot=1&t=30.2&freeze=1${query}`);
    await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
    return {
      across: await across(page),
      shot: await page.locator('canvas.game-canvas').screenshot(),
    };
  };
  const downhill = await frame('');
  const asked = await frame('&level=1');
  // The same song, the same autopilot and the same ride.
  expect(asked.across).toBe(downhill.across);
  expect(asked.shot.equals(downhill.shot)).toBe(true);
});

test('a ride that is not there is answered plainly', async ({ page }) => {
  await page.goto('/?course=no-such-song');
  await expect(page.getByRole('alert')).toContainText('There is no ride called "no-such-song"');
});

test('the autopilot rides with no one touching, and gives the same frame each time', async ({
  page,
}) => {
  // With no input the rider is left where the surface takes them; the autopilot is somewhere else.
  await page.goto('/?t=30.2&freeze=1');
  await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
  const idle = await across(page);
  await page.goto('/?bot=1&t=30.2&freeze=1');
  await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
  const ridden = await across(page);
  expect(ridden).not.toBe(idle);
  await page.reload();
  await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
  expect(await across(page)).toBe(ridden);

  await play(page, 'bot=1&t=12');
  const from = await across(page);
  await expect.poll(() => across(page), { timeout: 20_000 }).not.toBe(from);
  await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 20_000 });
  // The player's thumb is not taken while it rides.
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.up('ArrowLeft');
  await expect(game(page)).toHaveAttribute('data-phase', 'playing');
});

test('spins linked through a grind warm the counter and show their bonus', async ({ page }) => {
  // The autopilot on the fixture spins into rails and off them from t=12 (ADR 39).
  await play(page, 'bot=1&t=12');
  const chained = page.locator('.turns[data-chain]');
  await expect(chained).toBeVisible({ timeout: 40_000 });
  await expect(chained).toHaveAttribute('data-chain', /^[123]$/);
  await expect(chained.locator('.turns-bonus')).toHaveText(/^\+\d+$/);
});

test('the world answers: ripples from the drums, unless less motion is asked for', async ({
  page,
}) => {
  const frame = async () => {
    await page.goto('/?bot=1&t=40&freeze=1');
    await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
    return page.locator('canvas.game-canvas').screenshot();
  };
  const first = await frame();
  // A frame is a function of the ride and its song time: the same picture again.
  expect((await frame()).equals(first)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await frame()).equals(first)).toBe(false);
});

test('a landing on a ribbon sounds a tone', async ({ page }) => {
  // Count the notes started: the song itself is a buffer, and the held notes of free rotation's
  // heightened moment and of an upper rail's grind are two oscillators each, started with the
  // ride: any more is an answer.
  await page.addInitScript(`
    window.__tones = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.__tones++;
      return start.apply(this, args);
    };
  `);
  await play(page, 'bot=1&t=12');
  expect(await page.evaluate('window.__tones')).toBe(4);
  await expect.poll(() => page.evaluate('window.__tones'), { timeout: 30_000 }).toBeGreaterThan(5);
});

test('a landing splashes', async ({ page }) => {
  // The song, the carve's hiss and a rail's grind are a buffer each, started with the ride: any
  // more is a splash (or a rail's clink).
  await page.addInitScript(`
    window.__buffers = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__buffers++;
      return start.apply(this, args);
    };
  `);
  await play(page, 'bot=1&t=12');
  expect(await page.evaluate('window.__buffers')).toBe(3);
  await expect
    .poll(() => page.evaluate('window.__buffers'), { timeout: 30_000 })
    .toBeGreaterThan(3);
});

test('the autopilot comes down onto an upper rail and grinds it to its end (ADR 31)', async ({
  page,
}) => {
  await play(page, 'bot=1&t=12');
  // It leaves the rail it may be on, and catches the next one after a launch.
  await expect(game(page)).toHaveAttribute('data-grinding', 'false', { timeout: 20_000 });
  await expect(game(page)).toHaveAttribute('data-grinding', 'true', { timeout: 20_000 });
  await expect(game(page)).toHaveAttribute('data-airborne', 'false');
  await expect(game(page)).toHaveAttribute('data-grinding', 'false', { timeout: 20_000 });
});

test('the tuning panel changes a value and exports what changed', async ({ page }) => {
  await page.goto('/?tune=1&t=30.2&freeze=1');
  await expect(game(page)).toHaveAttribute('data-phase', 'frozen', { timeout: 20_000 });
  const before = await page.locator('canvas.game-canvas').screenshot();
  await page.locator('details.tuning summary').click();
  const height = page.locator('label', { hasText: /^cameraUp$/ }).locator('input');
  await height.fill('12');
  await height.press('Enter');
  const crest = page.locator('label', { hasText: /^drums crest$/ }).locator('input');
  await crest.fill('2');
  await crest.press('Enter');
  const changed = page.getByLabel('Changed values as JSON');
  await expect(changed).toHaveValue(/"cameraUp": 12/);
  await expect(changed).toHaveValue(/"drums": \{\s+"crest": 2/);
  await page.locator('details.tuning summary').click();
  const after = await page.locator('canvas.game-canvas').screenshot();
  expect(after.equals(before)).toBe(false);

  await page.locator('details.tuning summary').click();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(changed).toHaveValue('{}');
});

test('terrain: Enhanced by default, "Calm" kept and a Calm ride plays', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('radio', { name: 'Enhanced' })).toBeChecked();
  await settings.getByRole('radio', { name: 'Calm' }).check();
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settings.getByRole('radio', { name: 'Calm' })).toBeChecked();
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Sunrise/ }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await expect(game(page)).toHaveAttribute('data-terrain', 'calm');
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect.poll(() => progress(page), { timeout: 10_000 }).toBeGreaterThan(0.03);
  await expect(game(page)).toHaveAttribute('data-phase', 'playing');
});

test('the rotation counter turned off is kept and no counter shows', async ({ page }) => {
  await page.goto('/?list=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const counter = settings.getByRole('checkbox', { name: 'Rotation counter' });
  await expect(counter).toBeChecked();
  await counter.uncheck();
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(counter).not.toBeChecked();
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Sunrise/ }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
  await expect(game(page)).toHaveAttribute('data-counter', 'off');
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect.poll(() => progress(page), { timeout: 10_000 }).toBeGreaterThan(0.03);
  await expect(page.locator('.turns')).toHaveCount(0);
});

for (const [choice, rotation, motion] of [
  ['Set', 'tricks', 'Full'],
  ['Free', 'free', 'Full'],
  ['Free', 'free', 'Less'],
] as const) {
  test(`spins "${choice}" with ${motion.toLowerCase()} motion: a flick pops, turns and lands`, async ({
    page,
    context,
  }) => {
    // The setting reaches the ride: chosen in the dialog, kept, and the ride made in that mode.
    await page.goto('/?list=1');
    await page.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('radio', { name: choice }).check();
    await settings.getByRole('radio', { name: motion }).check();
    await settings.getByRole('button', { name: 'Done' }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(settings.getByRole('radio', { name: choice })).toBeChecked();
    await settings.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: /Sunrise/ }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'ready', { timeout: 20_000 });
    await expect(game(page)).toHaveAttribute('data-rotation', rotation);
    if (motion === 'Less') await expect(game(page)).toHaveAttribute('data-motion', 'less');
    await page.getByRole('button', { name: 'Tap to start' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
    // Past the lead-in, as in the flick test above.
    await expect.poll(() => progress(page), { timeout: 8000 }).toBeGreaterThan(0.02);

    const cdp = await context.newCDPSession(page);
    const touch = toucher(cdp);
    await expect(async () => {
      await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 1000 });
      // A flick up and to the right: a spin and a flip in either mode.
      await touch('touchStart', [[150, 650]]);
      for (let i = 1; i <= 3; i++) await touch('touchMove', [[150 + i * 40, 650 - i * 50]], i * 30);
      await touch('touchEnd', [], 120);
      await expect(game(page)).toHaveAttribute('data-airborne', 'true', { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    // Down again, and riding on: free rotation settles the rider straight onto the surface.
    await expect(game(page)).toHaveAttribute('data-airborne', 'false', { timeout: 10_000 });
    await expect(game(page)).toHaveAttribute('data-phase', 'playing');
  });
}

test('three round trips between the list and a ride give each context back', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (/too many active webgl contexts|context lost/i.test(message.text()))
      warnings.push(message.text());
  });
  const preview = page.locator('canvas.menu-preview');
  await page.goto('/?list=1');
  await expect(preview).toHaveAttribute('data-preview', 'riding', { timeout: 30_000 });
  for (let trip = 0; trip < 3; trip++) {
    await page.getByRole('button', { name: /Sunrise/ }).click();
    await page.getByRole('button', { name: 'Tap to start' }).click();
    await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Pick another' }).click();
    // The preview is a new game on a new canvas each time, and it rides.
    await expect(preview).toHaveAttribute('data-preview', 'riding', { timeout: 30_000 });
  }
  // Only the list's preview is left in the page.
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(warnings).toEqual([]);
});

test('a paused ride draws nothing more, and still shows the ride', async ({ page }) => {
  // Counts the page's draw calls (a string: these tests have no DOM types).
  await page.addInitScript(`
    window.draws = 0;
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        window.draws++;
        return original.apply(this, args);
      };
    }
  `);
  await page.goto('/?list=1');
  await page.getByRole('button', { name: /Sunrise/ }).click();
  await page.getByRole('button', { name: 'Tap to start' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(game(page)).toHaveAttribute('data-phase', 'paused');
  const draws = () => page.evaluate('window.draws');
  await page.waitForTimeout(500);
  const before = await draws();
  await page.waitForTimeout(2000);
  expect(await draws()).toBe(before);
  // The picture is still the ride's, not blank.
  const shot = await page.locator('canvas.game-canvas').screenshot();
  expect(shot.length).toBeGreaterThan(5000);
});
