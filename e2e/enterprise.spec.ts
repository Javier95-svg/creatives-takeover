import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page, context }) => {
  // Never send test leads or analytics to external services.
  await context.route('https://cal.com/**', route => route.fulfill({ body: '<p>Mock calendar</p>', contentType: 'text/html' }));
  await context.route('https://form.typeform.com/**', route => route.fulfill({ body: '<p>Mock quiz</p>', contentType: 'text/html' }));
  await page.route('**/*.supabase.co/**', route => route.fulfill({ json: [] }));
  await page.route('**/*posthog.com/**', route => route.abort());
  await page.route('**/*amplitude.com/**', route => route.abort());
});

test('visual motion plays on entry, settles, and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/enterprise/cohort-tracking');
  const offscreenGraphic = page.locator('[data-visual-motion]:has(.ent-evidence-date)').last();
  await expect(offscreenGraphic).not.toHaveClass(/is-motion-visible/);
  const graphic = page.locator('.ent-outcome [data-visual-motion]').first();
  await graphic.scrollIntoViewIfNeeded();
  await expect(graphic).toHaveClass(/is-motion-visible/);
  const bar = graphic.locator('.ent-evidence-meter i').first();
  await expect(bar).toHaveCSS('animation-name', 'ent-graphic-fill');
  await bar.evaluate(async element => {
    await Promise.all(element.getAnimations().map(animation => animation.finished));
  });
  await expect(bar).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await expect(graphic.getByText('Delta', { exact: true })).toBeVisible();
  // Glow loops run only while a graphic is on screen.
  const report = page.locator('.ent-report');
  await report.scrollIntoViewIfNeeded();
  await expect(report).toHaveClass(/is-glow-live/);
  const ring = report.locator('.ent-glow-ring');
  await expect(ring).toHaveCSS('opacity', '1');
  expect(await ring.evaluate(element => getComputedStyle(element, '::before').animationPlayState)).toBe('running');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(report).not.toHaveClass(/is-glow-live/);
  expect(await ring.evaluate(element => getComputedStyle(element, '::before').animationPlayState)).toBe('paused');
  await graphic.scrollIntoViewIfNeeded();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(ring).toBeHidden();
  await expect(bar).toHaveCSS('animation-name', 'none');
  await expect(bar).toHaveCSS('transform', 'none');
  await expect(graphic).toBeVisible();
  await offscreenGraphic.scrollIntoViewIfNeeded();
  await expect(offscreenGraphic.locator('.ent-evidence-date')).toHaveCSS('animation-name', 'none');
});

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1440]) {
    test(`enterprise ${theme} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 960 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme as 'light' | 'dark' });
      await page.addInitScript(value => localStorage.setItem('theme-preference', value), theme);
      await page.goto('/enterprise/cohort-tracking');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Know who’s moving. Help who’s stuck.');
      await expect(page.getByText('Real product · Sample data', { exact: true }).first()).toBeVisible();
      await expect(page.getByText(/Free for our first/)).toHaveCount(0);
      await expect(page.locator('.ent main')).not.toContainText('—');
      for (const section of await page.locator('.ent main > section').all()) {
        // The approved FAQ is intentionally text-only.
        if (await section.locator('.ent-faq').count()) {
          await expect(section.locator('img, .ent-shot')).toHaveCount(0);
          continue;
        }
        expect(await section.locator('img, .ent-evidence-card, .ent-report, .ent-setup').count()).toBeGreaterThan(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Every "Book a pilot call" here is a link to the qualifying quiz, which then opens the calendar (2026-12-13).
      await expect(page.getByRole('button', { name: 'Book a pilot call' })).toHaveCount(0);
      const bookLinks = page.getByRole('link', { name: 'Book a pilot call' });
      expect(await bookLinks.count()).toBeGreaterThanOrEqual(2);
      for (const link of await bookLinks.all()) {
        await expect(link).toHaveAttribute('href', 'https://form.typeform.com/to/EPRRkJNV');
        await expect(link).toHaveAttribute('target', '_blank');
      }
      // The contact panel offers the Typeform as a quiet text link, not a second big button.
      const quizLink = page.locator('#talk').getByRole('link', { name: 'Answer 8 quick questions' });
      await expect(quizLink).toHaveAttribute('href', 'https://form.typeform.com/to/EPRRkJNV');
      await expect(quizLink).toHaveAttribute('target', '_blank');
      await expect(page.locator('#talk').getByRole('link', { name: 'Book a pilot call' })).toHaveCount(0);
      await expect(page.locator('#talk .ent-contact__steps li')).toHaveText([/Send your details/, /Pick a time/, /Talk for 30 minutes/]);
      const trigger = page.getByRole('button', { name: 'Enlarge dashboard' });
      await trigger.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(dialog).toBeHidden();
      // No public price (2026-12-11): the proposal card says what we fit and leads to a call.
      const pilotCard = page.locator('#pilot .ent-price');
      await expect(pilotCard).toContainText('Scoped to your program');
      await expect(pilotCard).toContainText('written proposal with the scope and price');
      await expect(pilotCard.getByRole('link', { name: 'Book a pilot call' })).toHaveAttribute('href', 'https://form.typeform.com/to/EPRRkJNV');
      await expect(page.locator('.ent').first()).not.toContainText(/USD\s?\d/);
      await expect(page.getByRole('link', { name: 'Start a pilot', exact: true })).toHaveCount(0);
      await page.getByRole('link', { name: 'See the sample report' }).click();
      await expect(page).toHaveURL(/#report$/);
      await expect(page.getByText('Illustrative report · Fictional data', { exact: true })).toBeVisible();
      await page.locator('.ent img').evaluateAll(async images => {
        await Promise.all(images.map(async image => {
          const img = image as HTMLImageElement;
          img.loading = 'eager';
          await img.decode();
        }));
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath('enterprise-full.png'), fullPage: true });
    });
  }
}

test('buyers returning from the Payment Link see who will contact them', async ({ page }) => {
  // The Payment Link still returns to /enterprise?pilot=paid; the overview forwards it to the pilot page.
  await page.goto('/enterprise?pilot=paid');
  await expect(page).toHaveURL(/\/enterprise\/cohort-tracking\?pilot=paid$/);
  const banner = page.locator('.ent-paid');
  await expect(banner).toContainText('Your pilot is booked');
  await expect(banner).toContainText('Javier Alonso will email you within one working day');
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
});

for (const success of [true, false]) {
  test(`contact submission ${success ? 'succeeds' : 'fails'} without sending a lead`, async ({ page, context }) => {
    let submissions = 0;
    await page.route('**/functions/v1/contact-form-submission', async route => {
      submissions++;
      const body = route.request().postDataJSON();
      expect(body.email).toBe('preview@example.com');
      expect(body.message).toContain('Organization: Preview Program');
      expect(body.message).toContain('Offer: Cohort Tracking System');
      await route.fulfill({ status: success ? 200 : 500, json: success ? { success: true } : { error: 'Mock failure' } });
    });
    // Old /enterprise#talk links are forwarded to the pilot page's form.
    await page.goto('/enterprise#talk');
    await expect(page).toHaveURL(/\/enterprise\/cohort-tracking#talk$/);
    await page.getByLabel('Your name').fill('Preview Tester');
    await page.getByLabel('Work email').fill('preview@example.com');
    await page.getByLabel('Organization', { exact: false }).fill('Preview Program');
    await page.getByRole('combobox', { name: 'Cohort or portfolio size' }).click();
    await page.getByRole('option', { name: 'Under 10 teams', exact: true }).click();
    await page.getByLabel('Anything we should know?').fill('Preview test only.');
    await page.getByRole('button', { name: 'Send details' }).click();
    if (success) {
      await expect(page.getByRole('status').filter({ hasText: 'Thanks' })).toContainText('got your details');
      await expect(page.getByRole('link', { name: /Book a time/ })).toHaveAttribute('href', 'https://cal.com/javier-creatives-takeover/30min');
    } else {
      await expect(page.getByRole('alert').filter({ hasText: 'send the form' })).toContainText('javier@creatives-takeover.com');
      await expect(page.getByRole('button', { name: 'Send details' })).toBeEnabled();
    }
    expect(submissions).toBe(1);
    for (const tab of context.pages()) if (tab !== page) await tab.close();
  });
}

test('Book a pilot call opens the qualifying quiz, and submitting it opens the calendar in a new tab', async ({ page }) => {
  await page.goto('/enterprise/cohort-tracking');
  await page.getByRole('button', { name: 'Reject All' }).click({ timeout: 3000 }).catch(() => {});
  await page.locator('.ent-hero__ctas').getByRole('link', { name: 'Book a pilot call' }).click();
  // The quiz opens over the page, not in a new tab.
  const frame = page.locator('iframe[src*="form.typeform.com/to/EPRRkJNV"]');
  await expect(frame).toBeVisible();
  expect(page.url()).toContain('/enterprise/cohort-tracking');
  // Typeform tells the embed the form was submitted; the calendar opens in a new tab and this page stays.
  const embedId = new URL((await frame.getAttribute('src')) ?? '').searchParams.get('typeform-embed-id');
  expect(embedId).toBeTruthy();
  const calendarTab = page.waitForEvent('popup');
  await page.evaluate((id) => window.postMessage({ type: 'form-submit', embedId: id, responseId: 'test' }, '*'), embedId);
  const tab = await calendarTab;
  await tab.waitForURL('https://cal.com/javier-creatives-takeover/30min');
  expect(page.url()).toContain('/enterprise/cohort-tracking');
  await expect(frame).toBeHidden();
});

test('the navbar "Book a pilot call" on Cohort Tracking opens the quiz too', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/enterprise/cohort-tracking');
  await page.getByRole('button', { name: 'Reject All' }).click({ timeout: 3000 }).catch(() => {});
  await page.locator('[data-nav-cta="enterprise"]').first().click();
  await expect(page.locator('iframe[src*="form.typeform.com/to/EPRRkJNV"]')).toBeVisible();
});
