import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ mode: 'parallel' });
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(150); await page.screenshot({ path: `${process.env.SHOTS}/depth-${name}.jpg`, type: 'jpeg', quality: 85 }); } };
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const design of ['classic', 'console', 'studio', 'notebook', 'pop']) for (const width of [1200, 375]) test(`${design} at ${width}: open, change and search a record, and the numbers follow`, async ({ page }) => {
  await page.setViewportSize({ width, height: 780 });
  await page.goto(`/e2e/harness/working-demo.html?bare=1&design=${design}#studioflow`);
  const demo = page.locator('.wd');
  const total = demo.locator('.wd-stats .wd-card').filter({ hasText: 'Booked income' }).locator('b');

  await demo.getByRole('button', { name: 'Owner', exact: true }).click();
  await expect(total).toHaveText('$1,250');
  await shot(page, `${design}-${width}-list`);
  await demo.getByRole('searchbox').fill('studio 2');
  await expect(demo.locator('.wd-rows > *')).toHaveCount(2);
  await demo.getByRole('searchbox').fill('');
  await demo.getByRole('button', { name: /^Sort/ }).click();
  await expect(demo.locator('.wd-rows > *').first()).toContainText('Aya Mori');

  await demo.locator('.wd-rows').getByText('Lena Fischer').click();
  await expect(demo.getByRole('heading', { name: 'Lena Fischer' })).toBeVisible();
  await expect(demo.getByText('Studio 2')).toBeVisible();
  await shot(page, `${design}-${width}-record`);
  await demo.getByRole('button', { name: 'Edit' }).click();
  await demo.getByLabel('Price').fill('$500');
  await demo.getByRole('button', { name: 'Save' }).click();
  await demo.getByRole('button', { name: 'Confirmed', exact: true }).last().click();
  await demo.getByRole('button', { name: 'Write the quote' }).click();
  await expect(demo.locator('.wd-written')).toContainText('comes to $500, with edited photos three days later. Shall I hold the date for you?');
  await shot(page, `${design}-${width}-written`);
  expect(await fits(page)).toBe(true);
  await demo.getByRole('button', { name: 'Back' }).click();
  await expect(total).toHaveText('$1,750');

  // The other person sees the change.
  await demo.getByRole('button', { name: 'Client', exact: true }).click();
  await demo.locator('.wd-tabs').getByRole('button', { name: 'Confirmed' }).click();
  await expect(demo.locator('.wd-rows')).toContainText('Lena Fischer');
  await shot(page, `${design}-${width}-client`);
});

test('the tour crosses from the client to the owner, and shows the text being written', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/e2e/harness/working-demo.html?design=studio#studioflow');
  const tour = page.getByRole('group', { name: 'Tour' });
  const demo = page.locator('.wd');
  await demo.getByRole('button', { name: 'Send request' }).click();
  await expect(tour).toContainText('2 of 5');
  await expect(demo.getByRole('button', { name: 'Owner' })).toHaveAttribute('aria-pressed', 'true');
  await expect(demo.locator('.wd-rows')).toContainText('Ines Duarte');
  await shot(page, 'tour-2');
  await tour.getByRole('button', { name: 'Next' }).click();
  await demo.locator('.wd-rows').getByText('Lena Fischer').click();
  await expect(demo.getByRole('heading', { name: 'Lena Fischer' })).toBeVisible();
  await expect(tour).toContainText('3 of 5');
  await shot(page, 'tour-3');
  await tour.getByRole('button', { name: 'Next' }).click();
  await demo.getByRole('button', { name: 'Write the quote' }).click();
  await expect(tour).toContainText('5 of 5');
  await expect(demo.locator('.wd-written')).toContainText('Shall I hold the date for you?');
  await shot(page, 'tour-5');
  await demo.getByRole('button', { name: 'Send quote' }).click();
  await expect(page.getByText('Every request answered the same day.')).toBeVisible();
});
