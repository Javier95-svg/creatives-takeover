import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.REEL_SHOTS;
const popup = (page: Page) => page.getByTestId('reel-popup');
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Everyone lands in the half named by `random`; time is under the test's control. */
async function visit(page: Page, path: string, random = 0.1) {
  await page.addInitScript((value) => { Math.random = () => value; }, random);
  await page.route(/supabase\.co|posthog|creatives-takeover\.com/, (route) => route.fulfill({ contentType: 'application/json', body: '[]' }));
  await page.clock.install();
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.clock.runFor(2000);
}
const scrollTo = async (page: Page, share: number) => {
  await page.evaluate((value) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * value, behavior: 'instant' }), share);
  await page.waitForTimeout(150);
};

test('appears after 30 seconds and half a page, then X keeps it away', async ({ page }) => {
  await visit(page, '/about');
  await scrollTo(page, 0.6);
  await page.clock.runFor(20_000);
  await expect(popup(page)).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(popup(page)).toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  await expect(popup(page).getByRole('link', { name: 'Join Today' })).toHaveAttribute('href', '/signup?source=reel_popup');
  await page.clock.runFor(1000);
  await shot(page, 'desktop');
  await popup(page).getByRole('button', { name: 'Close video' }).click();
  await expect(popup(page)).toHaveCount(0);
  await page.reload();
  await scrollTo(page, 0.6);
  await page.clock.runFor(60_000);
  await expect(popup(page)).toHaveCount(0);
});

test('time alone is not enough, and typing holds it back', async ({ page }) => {
  test.setTimeout(90_000); // The fake clock steps through every frame of an animated homepage.
  await visit(page, '/');
  await page.clock.runFor(40_000);
  await expect(popup(page)).toHaveCount(0);
  const box = page.locator('textarea, input[type="text"]').first();
  await box.fill('A cleaning company');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight * 0.7, behavior: 'instant' }));
  await page.clock.runFor(20_000);
  await expect(popup(page)).toHaveCount(0);
  await box.blur();
  await page.clock.runFor(20_000);
  await expect(popup(page)).toBeVisible();
  await page.clock.runFor(1000);
  await shot(page, 'desktop-home');
});

test('the other half of the test never sees it', async ({ page }) => {
  await visit(page, '/about', 0.9);
  await scrollTo(page, 0.8);
  await page.clock.runFor(60_000);
  await expect(popup(page)).toHaveCount(0);
});

test('the preview link shows it at once and remembers nothing', async ({ page }) => {
  await visit(page, '/about?reel=preview', 0.9);
  await expect(popup(page)).toBeVisible();
  await popup(page).getByRole('button', { name: 'Close video' }).click();
  await expect(popup(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ct_reel_popup_v1'))).toBeNull();
});

test('it sits in the middle, and a click outside closes it', async ({ page }) => {
  await visit(page, '/about?reel=preview');
  await page.clock.runFor(1000);
  const card = (await popup(page).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(Math.abs(card.x + card.width / 2 - width / 2)).toBeLessThan(12);
  expect(Math.abs(card.y + card.height / 2 - height / 2)).toBeLessThan(12);
  await page.getByTestId('reel-popup-backdrop').click({ position: { x: 20, y: height / 2 } });
  await expect(popup(page)).toHaveCount(0);
});

test('joining opens signup without the pop-up', async ({ page }) => {
  await visit(page, '/about');
  await scrollTo(page, 0.6);
  await page.clock.runFor(35_000);
  await popup(page).getByRole('link', { name: 'Join Today' }).click();
  await expect(page).toHaveURL(/\/signup\?source=reel_popup/);
  await page.clock.runFor(60_000);
  await expect(popup(page)).toHaveCount(0);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a small card opens the vertical reel on tap', async ({ page }) => {
    await visit(page, '/about');
    await scrollTo(page, 0.6);
    await page.clock.runFor(35_000);
    await expect(popup(page)).toBeVisible();
    await expect(popup(page).locator('video')).toHaveCount(0);
    await page.clock.runFor(1000);
    expect((await popup(page).boundingBox())!.height).toBeLessThan(844 * 0.2);
    await shot(page, 'phone-small');
    await popup(page).getByRole('button', { name: 'Play video' }).click();
    await expect(popup(page).locator('video')).toBeVisible();
    await shot(page, 'phone-open');
    await popup(page).getByRole('button', { name: 'Close video' }).click();
    await expect(popup(page)).toHaveCount(0);
  });
});

test.describe('before the cookie question is answered', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the card sits above the cookie strip on desktop', async ({ page }) => {
    await visit(page, '/about');
    await scrollTo(page, 0.6);
    await page.clock.runFor(36_000);
    const card = (await popup(page).boundingBox())!;
    const strip = (await page.getByTestId('cookie-consent').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(strip.y);
    await shot(page, 'desktop-cookies');
  });
});
