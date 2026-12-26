import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'parallel' });

/** Plays the whole tour in every design, at both widths: the card, its control and the page must all fit. */
for (const design of ['classic', 'console', 'studio', 'notebook', 'pop']) test(`${design}: the tour works on a computer and a phone`, async ({ page }) => {
  for (const [width, height] of [[1280, 860], [375, 760]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`/e2e/harness/working-demo.html?w=${width}&design=${design}#latepay`);
    await expect(page.locator('.wd')).toHaveAttribute('data-design', design);
    const tour = page.getByRole('group', { name: 'Tour' });
    for (let step = 1; step <= 5; step += 1) {
      await expect(tour).toContainText(`${step} of 5`);
      await expect(page.locator('.wd [data-spot]')).toBeVisible();
      if (process.env.SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: `${process.env.SHOTS}/tour-${design}-${width}-${step}.jpg`, type: 'jpeg', quality: 80 }); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll').toBe(true);
      await tour.getByRole('button', { name: /Next|Finish/ }).click();
    }
    await page.getByRole('button', { name: 'Explore it yourself' }).click();
    // Every menu item can really be pressed, also where the menu floats.
    for (const label of ['Income', 'Reminders', 'Invoices']) {
      const item = page.locator('.wd-tabs').getByRole('button', { name: label });
      await item.click();
      await expect(item).toHaveAttribute('aria-current', 'page');
    }
  }
});

for (const design of ['studio', 'notebook', 'pop']) test(`${design}: downloads as a GIF`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(`/e2e/harness/working-demo.html?export=1&design=${design}#latepay`);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'gif' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('latepay.gif');
  if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/${design}.gif`);
});
