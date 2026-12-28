import { test, expect, type Page } from '@playwright/test';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
const row = (source_type: string, title: string, summary: string, snapshot: unknown) =>
  ({ id: 's1', source_type, slug: 'x', title, summary, snapshot, visibility: 'unlisted', published_at: '2026-12-28' });

const pmf = row('pmf', 'PMF Readiness Report: 64/100', 'Promising, with a PMF score of 64/100, plus the strongest buying signals, missing proof, and next experiments.', {
  generatedAt: '2026-12-28', overallScore: 64, verdict: 'promising', verdictLabel: 'Promising, not proven',
  summaryInsight: 'Café owners recognise the problem and three asked for a price. Nobody has paid yet.',
  strengths: ['The problem comes up every week'], gaps: ['No one has paid', 'Only one city tested'], buyingSignals: ['Three owners asked what it costs', 'Two shared their waste log'],
  commonObjections: [], missingFeatures: [],
  recommendations: [
    { priority: 'critical', title: 'Ask for a deposit', action: 'Offer five owners a paid two-week trial.', timeframe: 'This week' },
    { priority: 'important', title: 'Test a second city', action: 'Repeat the same ten interviews elsewhere.', timeframe: 'Next two weeks' },
  ], nextExperiment: 'Sell five paid trials before building anything else.',
});
const gtm = row('gtm', 'Launch plan for Leftover', 'Reach café owners where they already swap tips.', {
  generatedAt: '2026-12-28', planTitle: 'Launch plan for Leftover', summaryInsight: 'Reach café owners where they already swap tips.',
  positioning: { positioningStatement: 'For café owners who throw food away', uniqueValueProposition: 'Sell the last hour of stock without a delivery app', keyDifferentiators: ['No commission'] },
  messaging: { headline: 'Sell what you were about to bin', hookLine: 'Ten minutes before closing', proofPoint: '', ctaCopy: 'Try it tonight' },
  channels: [{ channel: 'Owner groups', fitScore: 8, fitReason: 'Owners already ask each other there', weekOneActions: ['Join three groups'], doNotDo: [] }],
  actionPlan: { week1: [], week2: [], weeks3to4: [] }, metrics: { primary: [], laggingIndicators: [] },
});

async function serve(page: Page, shared: unknown) {
  await page.route(/supabase\.co/, (route) => route.fulfill({
    status: 200, headers: cors,
    body: JSON.stringify(route.request().url().includes('get_shared_output_v1') ? shared : []),
  }));
}

for (const width of [1280, 375]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, record, text, path] of [
      ['pmf', pmf, 'Ask for a deposit', '/pmf-lab'],
      ['gtm', gtm, 'Sell what you were about to bin', '/go-to-market'],
    ] as const) {
      test(`a ${name} link opens signed out and leads to its tool`, async ({ page }, info) => {
        await serve(page, record);
        await page.goto(`/share/${name}-test`);
        await expect(page.getByText(text)).toBeVisible();
        await expect(page.locator('meta[name="robots"]').last()).toHaveAttribute('content', /noindex/);
        const links = page.locator(`a[href*="utm_campaign=shared-${name}"]`);
        await expect(links).toHaveCount(2);
        expect(await links.first().getAttribute('href')).toContain(`${path}?utm_source=public_artifact`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: info.outputPath(`${name}-${width}.png`), fullPage: true });
      });
    }
    test('a link that was turned off says so', async ({ page }, info) => {
      await serve(page, null);
      await page.goto('/share/gone');
      await expect(page.getByRole('heading', { name: 'This result is no longer shared.' })).toBeVisible();
      await page.screenshot({ path: info.outputPath(`gone-${width}.png`) });
    });
  });
}

test.describe('score share window', () => {
  test('opening it makes no link; copying makes one', async ({ page, context }, info) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/e2e/harness/score-share.html');
    // It opens by itself after 7 seconds.
    await expect(page.getByText('There is no public link until you copy it', { exact: false })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('links-made')).toHaveText('0');
    await expect(page.getByText('View score:')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('modal-before.png') });
    await page.getByRole('button', { name: 'Copy score link' }).click();
    await expect(page.getByText('View score:')).toBeVisible();
    await expect(page.getByTestId('links-made')).toHaveText('1');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/idea/harness');
    await page.screenshot({ path: info.outputPath('modal-after.png') });
  });

  test('LinkedIn makes the link and opens the post', async ({ page, context }) => {
    await context.route(/linkedin\.com/, (route) => route.fulfill({ status: 200, body: 'ok' }));
    await page.goto('/e2e/harness/score-share.html');
    const opened = context.waitForEvent('page');
    await page.getByRole('button', { name: 'LinkedIn' }).click();
    const tab = await opened;
    await tab.waitForURL(/linkedin\.com\/sharing/);
    expect(decodeURIComponent(tab.url())).toContain('/idea/harness');
    await expect(page.getByTestId('links-made')).toHaveText('1');
  });
});
