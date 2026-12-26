import { test, expect } from '@playwright/test';

// The enterprise offer test (2026-12-12): /enterprise presents two offers, each
// with its own page. docs/enterprise/offer-test.md.

const CAL = 'https://cal.com/javier-creatives-takeover/30min';

test.beforeEach(async ({ page, context }) => {
  // Never send test leads or analytics to external services.
  await context.route('https://cal.com/**', route => route.fulfill({ body: '<p>Mock calendar</p>', contentType: 'text/html' }));
  await page.route('**/*.supabase.co/**', route => route.fulfill({ json: [] }));
  await page.route('**/*posthog.com/**', route => route.abort());
  await page.route('**/*amplitude.com/**', route => route.abort());
});

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1440]) {
    test(`overview ${theme} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 960 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme as 'light' | 'dark' });
      await page.addInitScript(value => localStorage.setItem('theme-preference', value), theme);
      await page.goto('/enterprise');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two ways we help cohort-based programs.');
      const cards = page.locator('.ent-offer');
      await expect(cards).toHaveCount(2);
      await expect(page.getByRole('link', { name: 'See Cohort Tracking' })).toHaveAttribute('href', '/enterprise/cohort-tracking');
      await expect(page.getByRole('link', { name: 'See Applicant Acquisition' })).toHaveAttribute('href', '/enterprise/applicant-acquisition');
      await expect(page.getByRole('link', { name: 'Book a call' }).last()).toHaveAttribute('href', CAL);
      await expect(page.locator('.ent main')).not.toContainText('—');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('overview-full.png'), fullPage: true });
    });

    test(`applicant acquisition ${theme} at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 960 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme as 'light' | 'dark' });
      await page.addInitScript(value => localStorage.setItem('theme-preference', value), theme);
      await page.goto('/enterprise/applicant-acquisition');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('More qualified applicants. Before your deadline.');
      await expect(page.getByText('We find founders who match your criteria and invite them to apply to your next intake.')).toBeVisible();
      // Concept visuals, never presented as the live product.
      expect(await page.getByText('Concept preview · Fictional data', { exact: true }).count()).toBeGreaterThanOrEqual(2);
      await expect(page.locator('.acq main')).not.toContainText('—');
      await expect(page.locator('.acq main')).not.toContainText(/guarantee/i);
      // Its own look (acquisition.css), not the Cohort Tracking page's.
      await expect(page.locator('.ent')).toHaveCount(0);
      // Every "Request early access" button opens the calendar directly (Cohort Tracking goes through its quiz first).
      const accessLinks = page.getByRole('link', { name: 'Request early access' });
      expect(await accessLinks.count()).toBeGreaterThanOrEqual(2);
      for (const link of await accessLinks.all()) {
        await expect(link).toHaveAttribute('href', CAL);
        await expect(link).toHaveAttribute('target', '_blank');
      }
      await expect(page.locator('#talk').getByRole('button', { name: 'Request early access' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: testInfo.outputPath('acquisition-full.png'), fullPage: true });
    });
  }
}

test('the Enterprise menu lists the overview, then Applicant Acquisition, then Cohort Tracking', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/enterprise/applicant-acquisition');
  await page.getByRole('navigation', { name: 'Visitor navigation' }).getByRole('button', { name: 'Enterprise' }).click();
  const menu = page.getByRole('menu');
  const items = menu.getByRole('menuitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('All enterprise solutions');
  await expect(items.nth(0)).toHaveAttribute('href', '/enterprise');
  await expect(items.nth(1)).toContainText('Applicant Acquisition');
  await expect(items.nth(1)).not.toContainText('CRM');
  await expect(items.nth(1)).toHaveAttribute('href', '/enterprise/applicant-acquisition');
  await expect(items.nth(2)).toContainText('Cohort Tracking System');
  await expect(items.nth(2)).toHaveAttribute('href', '/enterprise/cohort-tracking');
  await page.keyboard.press('Escape');
  // The main button follows the offer on screen.
  await expect(page.getByRole('navigation', { name: 'Visitor navigation' }).getByRole('link', { name: 'Contact Us' })).toHaveAttribute('href', CAL);
});

test('an early-access request is tagged with its offer', async ({ page, context }) => {
  let submissions = 0;
  await page.route('**/functions/v1/contact-form-submission', async route => {
    submissions++;
    const body = route.request().postDataJSON();
    expect(body.message).toContain('Offer: Applicant Acquisition Loop');
    expect(body.reason).toBe('Early access: Applicant Acquisition');
    await route.fulfill({ json: { success: true } });
  });
  await page.goto('/enterprise/applicant-acquisition#talk');
  await page.getByLabel('Your name').fill('Preview Tester');
  await page.getByLabel('Work email').fill('preview@example.com');
  await page.getByLabel('Organization', { exact: false }).fill('Preview Program');
  await page.getByRole('combobox', { name: 'Cohort or portfolio size' }).click();
  await page.getByRole('option', { name: 'Under 10 teams', exact: true }).click();
  await page.getByLabel('Anything we should know?').fill('Preview test only.');
  await page.locator('#talk').getByRole('button', { name: 'Request early access' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Thanks' })).toContainText('got your details');
  expect(submissions).toBe(1);
  for (const tab of context.pages()) if (tab !== page) await tab.close();
});
