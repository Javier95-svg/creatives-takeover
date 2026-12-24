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

test('sample pitch report is available before uploading a PDF', async ({ page }) => {
  await page.goto('/pitch-deck-analyzer');
  const link = page.getByRole('link', { name: 'Read a sample pitch deck report' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.locator('#sample-report')).toBeInViewport();
  await expect(page.locator('#sample-report')).toContainText('No deck was uploaded or analyzed');
  await expect(page.locator('#sample-report')).toContainText('Slide 5. Traction');
  await expect(page.locator('#sample-report')).toContainText('First three actions');
});
