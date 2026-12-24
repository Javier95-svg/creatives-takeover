import { expect, test } from '@playwright/test';

for (const route of ['/build', '/demo-studio']) {
  test(`public product identity survives rendering at ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('#root main h1')).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(route + '$'));
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://creatives-takeover.com' + route);
  });
}
