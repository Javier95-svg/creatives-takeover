import { test, expect, type Page } from '@playwright/test';

/**
 * Live verification of the 2026-06-21 Demo Studio route-audit fixes, run against
 * the dev server with dummy Supabase env (see playwright.config.ts). With dummy
 * env a real `subscription_tiers` boot query would still be *attempted* (and fail)
 * — so asserting that none is even initiated is a true before/after signal for the
 * fix that stops the anon try route from fetching tiers.
 */

// 1x1 transparent PNG — enough for the uploader + canvas downscale path.
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** The screenshot page stays for links emailed before the working demo replaced it. */
async function openOlderPage(page: Page) {
  await page.route('**/functions/v1/load-demo-try-draft', (route) => route.fulfill({
    status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: JSON.stringify({ success: true, artifact: { v: 2, steps: [] } }),
  }));
  await page.goto('/demo-studio/try?resume=older', { waitUntil: 'commit' });
}

/** The four required answers. Screenshots are added separately. */
async function fillBrief(page: Page, description: string) {
  await page.getByLabel(/Describe your product/i).fill(description);
  await page.getByLabel(/Who is this demo for/i).fill('Independent professionals who work alone');
  await page.getByLabel(/What does the problem cost them/i).fill('Four hours a week chasing messages');
  await page.getByLabel(/Product URL/i).fill('https://example.com');
}

test('#1 the hyphenated /demo-studio-try redirects to /demo-studio/try', async ({ page }) => {
  await page.goto('/demo-studio-try', { waitUntil: 'commit' });
  await expect(page).toHaveURL(/\/demo-studio\/try$/);
});

test('#4 no subscription_tiers request fires on the anonymous try route', async ({ page }) => {
  const tierRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('subscription_tiers')) tierRequests.push(req.url());
  });

  await page.goto('/demo-studio/try', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: 'Show it before you build it' })).toBeVisible();
  // Let any deferred boot queries fire before asserting none touched tiers.
  await page.waitForTimeout(2500);

  expect(tierRequests, `unexpected subscription_tiers calls: ${tierRequests.join(', ')}`).toHaveLength(0);
});

test('#3 generate -> preview -> start over -> regenerate loop is clean (mocked generator)', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // Mock the anonymous generator so we don't hit OpenAI / the dummy Supabase host.
  await page.route('**/functions/v1/demo-studio-generator', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        mode: 'storyboard',
        draft: true,
        kit: {
          storyboard: [
            { title: 'Welcome', caption: 'See the product at a glance', speaker_notes: 'Intro', hotspot_label: 'Start' },
            { title: 'Key feature', caption: 'This is the core workflow', speaker_notes: 'Feature', hotspot_label: 'Next' },
          ],
        },
      }),
    });
  });

  await openOlderPage(page);
  await expect(page.getByRole('heading', { name: /Create an interactive product demo/i })).toBeVisible();
  await fillBrief(page, 'A client feedback app for freelance designers that consolidates revisions and helps them deliver approved work faster.');

  const upload = async () =>
    page.locator('input[type="file"]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: PNG_1x1 },
      { name: 'b.png', mimeType: 'image/png', buffer: PNG_1x1 },
    ]);

  // First pass: upload -> generate -> preview.
  await upload();
  await page.getByRole('button', { name: /Build my interactive preview/i }).click();
  await expect(page.getByRole('button', { name: /Try different screenshots/i })).toBeVisible();

  // Start over returns to a clean uploader (runId bump invalidates in-flight work).
  await page.getByRole('button', { name: /Try different screenshots/i }).click();
  await expect(page.getByRole('button', { name: /Build my interactive preview/i })).toBeVisible();

  // Second pass works after reset (no stuck state).
  await upload();
  await page.getByRole('button', { name: /Build my interactive preview/i }).click();
  await expect(page.getByRole('button', { name: /Try different screenshots/i })).toBeVisible();

  expect(pageErrors, `try flow threw: ${pageErrors.join(' | ')}`).toHaveLength(0);
});

test('hero Product mode auto-builds once and restores the result on refresh', async ({ page }) => {
  let generatorCalls = 0;
  let guestDraft: unknown = null;
  await page.route('**/functions/v1/demo-studio-generator', (route) => {
    generatorCalls += 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        mode: 'storyboard',
        draft: true,
        kit: {
          storyboard: [
            { title: 'Customer problem', caption: 'Bookings are scattered.', speaker_notes: '', hotspot_label: 'See it' },
            { title: 'Core workflow', caption: 'Manage every booking in one place.', speaker_notes: '', hotspot_label: 'Next' },
            { title: 'Outcome', caption: 'The schedule stays full.', speaker_notes: '', hotspot_label: 'Finish' },
          ],
        },
      }),
    });
  });
  await page.route('**/functions/v1/guest-activation-artifacts', (route) => {
    const request = route.request().postDataJSON() as { operation?: string; draft?: unknown };
    if (request.operation === 'create_demo') guestDraft = request.draft;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        artifactId: 'demo-guest-e2e',
        resumeToken: 'e2e-resume-token-that-is-long-enough-1234567890',
        expiresAt: '2026-08-09T12:00:00.000Z',
        ...(request.operation === 'load_demo' ? { draft: guestDraft } : {}),
      }),
    });
  });

  const seed = 'A booking app for independent hairdressers';
  await page.goto('/', { waitUntil: 'commit' });
  await page.getByRole('tab', { name: 'Product' }).click();
  await page.locator('#hero-idea-input').fill(seed);
  await page.locator('#hero-idea-input').press('Enter');
  await expect(page).toHaveURL(/\/demo-studio\/try\?.*autostart=1.*source=hero-product/);
  await expect(page.getByRole('heading', { name: /Your three-step demo is ready/i })).toBeVisible();
  expect(generatorCalls).toBe(1);
  await expect.poll(() => page.evaluate(() => Boolean(sessionStorage.getItem('demo_studio_try_draft')))).toBe(true);
  await expect(page).toHaveURL(/guest=e2e-resume-token/);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByRole('heading', { name: /Your three-step demo is ready/i })).toBeVisible();
  expect(generatorCalls).toBe(1);
});

test('#2 a mid-save failure rolls back the project (no orphan; retries do not accumulate)', async ({ page }) => {
  // Seed an authenticated session in localStorage so AuthProvider (storage-based
  // getSession, key sb-<ref>-auth-token; ref = "dummy" from the test Supabase URL)
  // reports a signed-in user and the save takes the real `hydrate` path.
  const session = {
    access_token: 'e2e-fake-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'e2e-fake-refresh-token',
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e@example.com',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: 'E2E Tester' },
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  };
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: 'sb-dummy-auth-token', value: JSON.stringify(session) },
  );

  // Signed-in visitors get the workspace frame, which waits for the account's details.
  await page.route('**/rest/v1/rpc/account_context**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: JSON.stringify({ userType: 'founder', approvalStatus: 'approved', hasCategoryAccess: true, roleProfile: {}, requiresProject: false, hasProject: false, startupName: null, investorMatchVisible: false, investmentStage: null }),
  }));

  let createProjectCount = 0;
  const deletedProjectIds: string[] = [];

  await page.route('**/functions/v1/demo-studio-generator', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        mode: 'storyboard',
        draft: true,
        kit: {
          storyboard: [
            { title: 'Welcome', caption: 'See the product', speaker_notes: '', hotspot_label: 'Start' },
            { title: 'Feature', caption: 'Core workflow', speaker_notes: '', hotspot_label: 'Next' },
          ],
        },
      }),
    }),
  );

  // Project create succeeds; project delete (the rollback) is recorded.
  await page.route('**/rest/v1/demo_studio_projects**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      createProjectCount += 1;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: `proj-e2e-${createProjectCount}`,
          owner_id: session.user.id,
          name: 'My product',
          tagline: null,
          category: null,
          slug: null,
          status: 'draft',
          created_at: new Date().toISOString(),
        }),
      });
      return;
    }
    if (method === 'DELETE') {
      const match = /id=eq\.([^&]+)/.exec(route.request().url());
      if (match) deletedProjectIds.push(decodeURIComponent(match[1]));
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.continue();
  });

  // Demo create succeeds...
  await page.route('**/rest/v1/demo_studio_demos**', (route) =>
    route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'demo-e2e',
        project_id: 'proj-e2e',
        owner_id: session.user.id,
        title: 'My product demo',
        status: 'draft',
        created_at: new Date().toISOString(),
      }),
    }),
  );

  // ...but the step asset upload fails — the injected mid-hydrate failure.
  await page.route('**/storage/v1/object/demo-assets/**', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'injected upload failure' }) }),
  );

  await openOlderPage(page);
  await expect(page.getByRole('heading', { name: /Create an interactive product demo/i })).toBeVisible();
  await fillBrief(page, 'A client feedback app for freelance designers that consolidates revisions and helps them deliver approved work faster.');

  const upload = () =>
    page.locator('input[type="file"]').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: PNG_1x1 },
      { name: 'b.png', mimeType: 'image/png', buffer: PNG_1x1 },
    ]);

  await upload();
  await page.getByRole('button', { name: /Build my interactive preview/i }).click();
  const saveButton = page.getByRole('button', { name: /Publish free and get my share link/i });
  await expect(saveButton).toBeVisible();

  // Attempt 1: save -> create project -> mid-hydrate failure -> rollback.
  await saveButton.click();
  await expect.poll(() => deletedProjectIds.length).toBeGreaterThanOrEqual(1);
  expect(createProjectCount, 'took the authenticated hydrate path').toBe(1);
  expect(deletedProjectIds, 'the created project was rolled back').toContain('proj-e2e-1');
  await expect(page, 'did not navigate into the builder on failure').toHaveURL(/\/demo-studio\/try/);

  // Attempt 2 (retry): every created project is still rolled back — the dashboard
  // never accumulates orphaned/duplicate projects.
  await saveButton.click();
  await expect.poll(() => createProjectCount).toBe(2);
  await expect.poll(() => deletedProjectIds.length).toBe(2);
  expect(deletedProjectIds).toContain('proj-e2e-2');
});

test('an unreadable screenshot is named and left without a caption', async ({ page }) => {
  await page.route('**/functions/v1/demo-studio-generator', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        mode: 'storyboard',
        draft: true,
        kit: {
          storyboard: [
            { title: 'Open your bookings', caption: 'Every booking for the week is on one calendar.', speaker_notes: '', hotspot_label: 'Open Tuesday', screenshot_index: 0, hotspot: { x: 0.1, y: 0.2, w: 0.2, h: 0.1 } },
            { title: 'Growth soars', caption: 'Revenue is climbing fast.', speaker_notes: '', hotspot_label: 'Next', screenshot_index: 1, legible: false },
          ],
        },
      }),
    }),
  );
  await openOlderPage(page);
  await fillBrief(page, 'A booking app for independent hairdressers who lose track of appointments across three calendars.');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: PNG_1x1 },
    { name: 'b.png', mimeType: 'image/png', buffer: PNG_1x1 },
  ]);
  await page.getByRole('button', { name: /Build my interactive preview/i }).click();
  await expect(page.getByText(/We could not read screen 2 clearly/i)).toBeVisible();
  await expect(page.getByText('Every booking for the week is on one calendar.').first()).toBeVisible();
  await expect(page.getByText('Revenue is climbing fast.')).toHaveCount(0);

  // Replacing keeps what was typed.
  await page.getByRole('button', { name: 'Replace screenshots' }).click();
  await expect(page.getByLabel(/Describe your product/i)).toHaveValue(/independent hairdressers/);
});

for (const [answer, visible] of [['true', true], ['false', false], ['error', true]] as const) {
  test(`shared demo: watermark when the database answers ${answer}`, async ({ page }) => {
    const pixel = `data:image/png;base64,${PNG_1x1.toString('base64')}`;
    await page.route('**/rest/v1/demo_studio_demos**', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      // The saved copy claims Pro with no mark; only the database's answer counts.
      body: JSON.stringify({ id: 'd1', project_id: 'p1', owner_id: 'o1', public_id: 'abc', title: 'Bookly', status: 'published', theme: { watermark: false, ownerPlan: 'pro' } }),
    }));
    await page.route('**/rest/v1/demo_studio_demo_steps**', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([{ id: 's1', demo_id: 'd1', position: 0, asset_mode: 'image', asset_url: pixel, title: 'Open', caption: 'One calendar.' }]),
    }));
    await page.route('**/rest/v1/demo_studio_demo_hotspots**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await page.route('**/rest/v1/rpc/demo_show_watermark_v1', (route) => route.fulfill(
      answer === 'error' ? { status: 500, contentType: 'application/json', body: '{"message":"down"}' } : { status: 200, contentType: 'application/json', body: answer },
    ));
    for (const path of ['/demo/abc', '/embed/demo/abc']) {
      await page.goto(path, { waitUntil: 'commit' });
      await expect(page.getByText('One calendar.').first(), path).toBeVisible();
      await expect(page.locator('[data-demo-watermark]'), path).toHaveCount(visible ? 1 : 0);
      if (visible) {
        // The site's 44px touch rule must not inflate it over a phone-sized demo.
        await page.setViewportSize({ width: 390, height: 844 });
        const box = await page.locator('[data-demo-watermark]').boundingBox();
        expect(box!.height, path).toBeLessThanOrEqual(24);
        expect(box!.width, path).toBeLessThanOrEqual(150);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
    }
  });
}
