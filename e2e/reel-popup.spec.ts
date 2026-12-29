import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.REEL_SHOTS;
const popup = (page: Page) => page.getByTestId('reel-popup');
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Time is under the test's control. */
async function visit(page: Page, path: string, random = 0.1) {
  await page.addInitScript((value) => { Math.random = () => value; }, random);
  await page.route(/supabase\.co|posthog|creatives-takeover\.com/, (route) => route.fulfill({ contentType: 'application/json', body: '[]' }));
  await page.clock.install();
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.clock.runFor(2000);
}

test('appears on the homepage after 10 seconds without scrolling, then X keeps it away', async ({ page }) => {
  await visit(page, '/', 0.99);
  await page.clock.runFor(5000);
  await expect(popup(page)).toHaveCount(0);
  await page.clock.runFor(6000);
  await expect(popup(page)).toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  await expect(popup(page).getByRole('link', { name: 'Join Today' })).toHaveAttribute('href', '/signup?source=reel_popup');
  await page.clock.runFor(1000);
  await shot(page, 'desktop');
  await popup(page).getByRole('button', { name: 'Close video' }).click();
  await expect(popup(page)).toHaveCount(0);
  await page.reload();
  await page.clock.runFor(15_000);
  await expect(popup(page)).toHaveCount(0);
});

test('typing holds it back', async ({ page }) => {
  await visit(page, '/');
  const box = page.locator('textarea, input[type="text"]').first();
  await box.fill('A cleaning company');
  await page.clock.runFor(16_000);
  await expect(popup(page)).toHaveCount(0);
  await box.blur();
  await page.clock.runFor(5000);
  await expect(popup(page)).toBeVisible();
});

test('it never appears on other pages', async ({ page }) => {
  await visit(page, '/about');
  await page.clock.runFor(45_000);
  await expect(popup(page)).toHaveCount(0);
});

test('the preview link shows it at once and remembers nothing', async ({ page }) => {
  await visit(page, '/?reel=preview', 0.9);
  await expect(popup(page)).toBeVisible();
  await popup(page).getByRole('button', { name: 'Close video' }).click();
  await expect(popup(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ct_reel_popup_v1'))).toBeNull();
});

test('it sits in the middle, and a click outside closes it', async ({ page }) => {
  await visit(page, '/?reel=preview');
  await page.clock.runFor(1000);
  const card = (await popup(page).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(Math.abs(card.x + card.width / 2 - width / 2)).toBeLessThan(12);
  expect(Math.abs(card.y + card.height / 2 - height / 2)).toBeLessThan(12);
  await page.getByTestId('reel-popup-backdrop').click({ position: { x: 20, y: height / 2 } });
  await expect(popup(page)).toHaveCount(0);
});

const isMuted = (page: Page) => popup(page).locator('video').evaluate((element: HTMLVideoElement) => element.muted);

test('it plays with sound once the visitor has clicked on the page', async ({ page }) => {
  await visit(page, '/');
  await page.locator('h1').first().click();
  await page.clock.runFor(11_000);
  await expect(popup(page).getByRole('button', { name: 'Pause video' })).toBeVisible();
  expect(await isMuted(page)).toBe(false);
  await popup(page).getByRole('button', { name: 'Turn sound off' }).click();
  expect(await isMuted(page)).toBe(true);
});

test('when the browser blocks sound, the first click turns it on', async ({ page }) => {
  // Headless browsers allow sound, so this stands in for one that does not.
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      return this.muted ? play.call(this) : Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    };
  });
  for (const target of ['video', '[data-reel-sound]']) {
    await visit(page, '/?reel=preview');
    await expect(popup(page).getByRole('button', { name: 'Turn sound on' })).toBeVisible();
    expect(await isMuted(page)).toBe(true);
    await page.clock.runFor(1000);
    await popup(page).locator(target).click({ position: { x: 20, y: 20 } });
    expect(await isMuted(page)).toBe(false);
  }
});

test('joining opens signup without the pop-up', async ({ page }) => {
  await visit(page, '/');
  await page.clock.runFor(11_000);
  await popup(page).getByRole('link', { name: 'Join Today' }).click();
  await expect(page).toHaveURL(/\/signup\?source=reel_popup/);
  await page.clock.runFor(15_000);
  await expect(popup(page)).toHaveCount(0);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a small card opens the vertical reel on tap', async ({ page }) => {
    await visit(page, '/');
    await page.clock.runFor(11_000);
    await expect(popup(page)).toBeVisible();
    await expect(popup(page).locator('video')).toHaveCount(0);
    await page.clock.runFor(1000);
    expect((await popup(page).boundingBox())!.height).toBeLessThan(844 * 0.2);
    await shot(page, 'phone-small');
    await popup(page).getByRole('button', { name: 'Play video' }).click();
    await expect(popup(page).locator('video')).toBeVisible();
    expect(await popup(page).locator('video').evaluate((element: HTMLVideoElement) => element.muted)).toBe(false);
    await shot(page, 'phone-open');
    await popup(page).getByRole('button', { name: 'Close video' }).click();
    await expect(popup(page)).toHaveCount(0);
  });
});

test.describe('before the cookie question is answered', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the card sits above the cookie strip on desktop', async ({ page }) => {
    await visit(page, '/');
    await page.clock.runFor(11_000);
    const card = (await popup(page).boundingBox())!;
    const strip = (await page.getByTestId('cookie-consent').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(strip.y);
    await shot(page, 'desktop-cookies');
  });

  test('on a phone the small card sits above the strip too', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, '/');
    await page.clock.runFor(12_000);
    const card = (await popup(page).boundingBox())!;
    const strip = (await page.getByTestId('cookie-consent').boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(strip.y);
    await shot(page, 'phone-cookies');
  });
});
