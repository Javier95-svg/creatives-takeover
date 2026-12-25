import { test, expect, type Page } from '@playwright/test';

const open = async (page: Page, name: string) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`/e2e/harness/working-demo.html#${name}`);
  await expect(page.locator('.wd')).toBeVisible();
  return errors;
};

test('a viewer can do each step of the tour, and the result is their own', async ({ page }) => {
  const errors = await open(page, 'bookly');
  const wd = page.locator('.wd');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('[data-spot]')).toHaveAttribute('data-wd', 'new-booking');
  await wd.getByRole('button', { name: 'New booking' }).click();
  await wd.getByLabel('Client').fill('Mina Sato');
  await wd.getByRole('button', { name: 'Book it' }).click();
  await expect(wd.locator('.wd-row').first()).toContainText('Mina Sato');
  await expect(wd.locator('.wd-stats b').first()).toHaveText('4');
  await page.getByRole('button', { name: 'Next' }).click();
  await wd.getByRole('button', { name: 'Send reminder' }).click();
  await expect(page.getByText('Your chair stays full without the phone calls.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('exploring: menus, filters, checklist, board and chat all respond', async ({ page }) => {
  await open(page, 'bookly');
  const wd = page.locator('.wd');
  await wd.getByRole('button', { name: 'Colour', exact: true }).click();
  await expect(wd.locator('.wd-row')).toHaveCount(1);
  await wd.getByRole('button', { name: 'Prep' }).click();
  await wd.getByRole('checkbox').first().click();
  await expect(wd.getByRole('checkbox').first()).toBeChecked();
  await wd.getByRole('button', { name: /Foil, 100 m/ }).click();
  await expect(wd.locator('.wd-col').nth(1)).toContainText('Foil, 100 m');
  await wd.getByRole('button', { name: 'Clients' }).click();
  await wd.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(wd).toContainText('Perfect, see you at 16:00.');
});

for (const [name, width] of [['bookly', 390], ['mercado', 390], ['bookly', 1280]] as const) {
  test(`${name} at ${width}px: nothing spills out and the pointer is in view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, name);
    const steps = name === 'bookly' ? 5 : 4;
    for (let step = 0; step < steps; step += 1) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await expect.poll(() => page.evaluate(() => {
        const spot = document.querySelector('[data-spot]')?.getBoundingClientRect();
        const pane = document.querySelector('.wd-main')!.getBoundingClientRect();
        return Boolean(spot && spot.top < pane.bottom - 20 && spot.bottom > pane.top + 20);
      })).toBe(true);
      await page.getByRole('button', { name: /^(Next|Finish)$/ }).click();
    }
    await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
  });
}
