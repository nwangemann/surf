import { expect, test } from '@playwright/test';

test('the creator\u2019s worker analyses a song and makes a ride of it, off the page\u2019s thread', async ({
  page,
}) => {
  await page.goto('/?creatorcheck=synth-01-sunrise');
  const check = page.locator('main.creator-check');
  await expect(check).toHaveAttribute('data-stage', 'done', { timeout: 60_000 });
  await expect(check).toContainText('98 s of sound');
  await expect(check).toContainText('ribbons: drums, bass');
  await expect(check).toContainText('Good to ride.');
});

test('a song that is not there is answered plainly', async ({ page }) => {
  await page.goto('/?creatorcheck=nothing-here');
  await expect(page.getByRole('alert')).toContainText('There is no song called "nothing-here"');
});
