import { readFileSync } from 'node:fs';
import { SAMPLE_ICP_PREVIEW_SAMPLES } from '../src/components/icp/sampleIcpPreviewData';
import { test, expect, type Page } from '@playwright/test';
import { bookly } from '../tests/fixtures/working-demos';

const description = 'A scheduling tool for independent hairdressers';
const token = 'a'.repeat(43);
const draft = { kind: 'demo_story', v: 1, description, productName: 'Hairdresser scheduling',
  brief: { audience: 'Independent hairdressers', problem: 'Missed appointments leave gaps', product_promise: 'Make scheduling easier', aha_moment: 'See the next appointment' },
  pitch: 'Keep appointments organized so you can focus on clients.',
  steps: ['Problem', 'Product action', 'Outcome'].map(title => ({ title, caption: `${title} for hairdressers`, speaker_notes: `Explain ${title.toLowerCase()} to the customer.`, hotspot_label: 'Continue', suggested_action: 'next' })) };
const compact = { personaName: 'Independent barber', roleLine: 'Runs their own shop', primarySegment: 'Barbers with recurring no-shows',
  urgentProblem: 'Empty appointment slots cost income', buyingTrigger: 'Another missed appointment', nonFitSegment: 'Large chains',
  messagingHook: 'Keep your chair booked', validationStep: 'Ask three barbers about their last missed appointment and what it cost them.' };
const ref = { artifactId: '20000000-0000-0000-0000-000000000001', resumeToken: token, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() };

async function mocks(page: Page, options: { failFirst?: boolean; delay?: number } = {}) {
  let generations = 0;
  const calls: Array<Record<string, unknown>> = [];
  await page.route('**/functions/v1/**', async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    const body = route.request().postDataJSON() ?? {};
    calls.push({ name, ...body });
    if (name === 'demo-studio-generator' && body.mode === 'working_demo') {
      generations++;
      if (options.delay) await new Promise(resolve => setTimeout(resolve, options.delay));
      if (options.failFirst && generations === 1) return route.fulfill({ status: 502, json: { success: false, error: 'Demos are temporarily unavailable.' } });
      return route.fulfill({ headers: { 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ success: true, demo: bookly, meta: {} })}\n\n` });
    }
    if (body.operation === 'create_demo') return route.fulfill({ json: { success: true, ...ref } });
    if (name === 'icp-analyzer' && body.operation === 'build_draft') return route.fulfill({ json: {
      success: true, status: 'draft_ready', resumeToken: token, guestArtifactId: ref.artifactId, expiresAt: ref.expiresAt,
      artifact: { version: 5, generatedAt: new Date().toISOString(), founderInputs: { mode: 'fast', fastDescription: body.fastInput.description, guided: null },
        draftDocument: SAMPLE_ICP_PREVIEW_SAMPLES[0].draft, dashboardContext: { tasks: [], recommendations: [] }, enrichment: null },
    } });
    if (body.operation === 'start_hero_generation') return route.fulfill({ json: { success: true, ...ref, compact, generationStatus: 'deep_running' } });
    if (body.operation === 'load_guest_artifact') return route.fulfill({ json: { success: true, ...ref, compact, generationStatus: 'deep_failed' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.route('**/rest/v1/**', route => route.fulfill({ json: [] }));
  return { calls, generations: () => generations };
}

const build = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Product', exact: true }).click();
  await page.getByRole('textbox', { name: 'What are you building?', exact: true }).fill(description);
  await page.getByRole('button', { name: 'Build my demo', exact: true }).dblclick();
};

test('one Product sentence becomes a playable demo, once, and signup keeps it', async ({ page }) => {
  const api = await mocks(page, { delay: 350 });
  await build(page);
  await expect(page.getByRole('status')).toContainText('Designing the screens');
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  await expect(page).toHaveURL(/\/demo-studio\/try\?source=hero-product$/);
  expect(api.generations()).toBe(1);
  expect(api.calls.find(call => call.mode === 'working_demo')?.description).toBe(description);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  expect(api.generations()).toBe(1);
  await page.getByRole('button', { name: 'Save and share' }).click();
  await expect(page.getByRole('dialog')).toContainText('Get your share link');
  await page.getByRole('link', { name: 'I already have an account' }).click();
  await expect(page).toHaveURL(/\/login\?.*return=/);
  expect(new URL(page.url()).searchParams.get('return')).toBe(`/demo-studio/try?hydrate=1&guest=${token}`);
});

test('a second Product sentence makes a new demo, not the last one again', async ({ page }) => {
  const api = await mocks(page);
  await build(page);
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  await build(page);
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  expect(api.generations()).toBe(2);
});

test('a failed demo keeps the description and can be tried again', async ({ page }) => {
  const api = await mocks(page, { failFirst: true });
  await build(page);
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await expect(page.getByLabel('Describe your product')).toHaveValue(description);
  await page.getByRole('button', { name: 'Make my demo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  expect(api.generations()).toBe(2);
});

test('Idea returns to the existing free ICP Builder analysis with the description carried over', async ({ page }) => {
  const api = await mocks(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Assess viability', exact: true }).click();
  await expect(page.locator('#hero-idea-input')).toBeFocused();
  const idea = 'An app that helps barbers reduce no-shows';
  await page.locator('#hero-idea-input').fill(idea);
  await page.getByRole('button', { name: 'Assess viability', exact: true }).click();
  await expect(page).toHaveURL(/\/icp-builder/);
  await expect(page.getByRole('button', { name: 'Generate my free draft', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox').first()).toHaveValue(idea);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Generate my free draft', exact: true }).click();
  await expect(page.locator('[data-icp-tab-nav]')).toBeVisible({ timeout: 35000 });
  await expect(page.locator('[data-icp-tab-panel="score"]')).toBeVisible();
  await page.locator('[data-icp-tab-nav]').getByRole('button').nth(1).click();
  await expect(page.locator('[data-icp-tab-panel="draft"]')).toBeVisible();
  const requests = api.calls.filter(call => call.operation === 'build_draft');
  expect(requests).toHaveLength(1);
  expect(requests[0].mode).toBe('preview');
  expect((requests[0].fastInput as { description: string }).description).toBe(idea);
  expect(api.calls.some(call => call.operation === 'start_hero_generation')).toBe(false);
});

test('original single input and toggle fit mobile, keyboard submits, and Join Today opens signup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mocks(page);
  await page.goto('/');
  await expect(page.locator('.ct-hero__idea-card')).toHaveCount(1);
  await expect(page.locator('.ct-start__card')).toHaveCount(0);
  await expect(page.locator('#hero-idea-input')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('.ct-hero__idea-card').screenshot({ path: '.cache/starting-experiences-mobile.png', animations: 'disabled' });
  await page.getByRole('tab', { name: 'Product', exact: true }).click();
  await page.getByRole('textbox', { name: 'What are you building?', exact: true }).fill(description);
  await page.getByRole('textbox', { name: 'What are you building?', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  // Join Today goes to signup, on mobile and desktop (restored 2026-10-17).
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('link', { name: 'Join Today', exact: true }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await page.goto('/');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('link', { name: 'Join Today', exact: true }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
});

for (const authMethod of ['email', 'google'] as const) {
  test(`${authMethod} auth return automatically saves the exact Product story without another generation`, async ({ page }) => {
    const user = { id: '10000000-0000-0000-0000-000000000001', email: 'test@example.invalid', aud: 'authenticated',
      role: 'authenticated', created_at: '2025-01-01T00:00:00Z', app_metadata: { provider: authMethod === 'email' ? 'email' : 'google', providers: [authMethod] }, user_metadata: {} };
    const jwt = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.fake`;
    const returnPath = `/start/product?guest=${token}`;
    await page.addInitScript(({ user, jwt, returnPath, authMethod }) => {
      localStorage.setItem('sb-dummy-auth-token', JSON.stringify({ access_token: jwt, refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user }));
      if (authMethod === 'google') {
        localStorage.setItem('oauth_return_url', returnPath);
        localStorage.setItem('oauth_source', 'hero-product-story');
        localStorage.setItem('oauth_signup_method', 'google');
      }
    }, { user, jwt, returnPath, authMethod });
    await page.route('**/auth/v1/user', route => route.fulfill({ json: user }));
    let claims = 0;
    let generations = 0;
    const projectId = '30000000-0000-0000-0000-000000000001';
    await page.route('**/functions/v1/**', route => {
      const body = route.request().postDataJSON() ?? {};
      if (body.mode === 'story') generations++;
      if (body.operation === 'load_story') return route.fulfill({ json: { success: true, draft, ...ref } });
      if (body.operation === 'claim_story') { claims++; return route.fulfill({ json: { success: true, projectId } }); }
      return route.fulfill({ json: { success: true } });
    });
    await page.route('**/rest/v1/**', route => {
      const path = new URL(route.request().url()).pathname;
      const single = route.request().headers().accept?.includes('application/vnd.pgrst.object');
      let row: unknown;
      if (path.endsWith('/profiles')) row = { id: user.id, created_at: user.created_at, username: 'test', user_type: 'founder', approval_status: 'approved',
        onboarding_completed: false, user_preferences: { requires_guided_onboarding: true, ...(claims ? { firstArtifactType: 'demo_studio_draft' } : {}) }, subscription_tier: 'rookie' };
      if (path.endsWith('/demo_studio_projects')) row = { id: projectId, owner_id: user.id, name: draft.productName, tagline: draft.pitch };
      if (path.endsWith('/demo_studio_briefs')) row = { id: projectId, project_id: projectId, owner_id: user.id, ...draft.brief, ai_storyboard: draft.steps, ai_launch_copy: {}, ai_vsl_scripts: [], primary_cta_label: 'Try it', tone: 'conversational', product_stage: 'prototype', demo_goal: 'collect_signups' };
      return route.fulfill({ json: single ? row ?? {} : row ? [row] : [] });
    });
    await page.goto(authMethod === 'google' ? '/auth/callback?code=mock-code' : `/auth/callback?return=${encodeURIComponent(returnPath)}`);
    await expect(page).toHaveURL(new RegExp(`/demo-studio/projects/${projectId}/brief`), { timeout: 35000 });
    expect(claims).toBe(1);
    expect(generations).toBe(0);
  });
}

test('an expired resume link explains recovery without asking for screenshots or account details', async ({ page }) => {
  await page.route('**/functions/v1/guest-activation-artifacts', route => route.fulfill({ status: 404, json: { success: false, error: 'This demo story has expired or is unavailable.' } }));
  await page.goto(`/start/product?guest=${token}`);
  await expect(page.getByRole('alert')).toContainText('expired');
  await expect(page.getByRole('link', { name: 'Back to the starting experiences' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

 test('mode switching keeps the original input and carries the selected mode into generation', async ({ page }) => {
  const api = await mocks(page);
  await page.goto('/');
  const field = page.locator('#hero-idea-input');
  await field.fill(description);
  await page.getByRole('tab', { name: 'Product', exact: true }).click();
  await expect(field).toHaveValue(description);
  await page.getByRole('tab', { name: 'Idea', exact: true }).click();
  await expect(field).toHaveValue(description);
  await expect(page.getByRole('button', { name: 'Assess viability', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Product', exact: true }).click();
  await page.getByRole('button', { name: 'Build my demo', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: bookly.productName })).toBeVisible();
  expect(api.generations()).toBe(1);
  expect(api.calls.some(call => call.operation === 'start_hero_generation')).toBe(false);
 });

for (const mobile of [false, true]) {
  test(`Idea score shares the submitted idea and downloads a PNG before signup (${mobile ? 'mobile' : 'desktop'})`, async ({ page, context }) => {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    const api = await mocks(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const idea = 'A service that helps small restaurants sell leftover food to nearby customers.';
    await page.goto('/');
    await page.locator('#hero-idea-input').fill(idea);
    await page.getByRole('button', { name: 'Assess viability', exact: true }).click();
    await page.getByRole('button', { name: 'Generate my free draft', exact: true }).click();
    await expect(page.locator('[data-icp-tab-panel="score"]')).toBeVisible({ timeout: 35000 });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download score PNG', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^idea-score-\d+-creatives-takeover\.png$/);
    await download.saveAs(`.cache/idea-score-${mobile ? 'mobile' : 'desktop'}.png`);
    const png = readFileSync(await download.path());
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBeGreaterThan(500);
    expect(api.calls.some(call => call.operation === 'publish_score')).toBe(false);
    await expect(page).toHaveURL(/\/icp-builder/);
    await page.getByRole('button', { name: /Share your \d+\/100/ }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toContainText(idea);
    await expect(modal).toContainText('@Creatives_Rule');
    await expect(modal).toContainText('Test yours: https://creatives-takeover.com');
    await modal.getByRole('button', { name: 'Copy post', exact: true }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(idea);
    expect(copied).toContain('Test yours: https://creatives-takeover.com');
    await page.evaluate(() => { window.open = (target?: string | URL) => { (window as Window & { sharedTarget?: string }).sharedTarget = String(target); return null; }; });
    await modal.getByRole('button', { name: 'X', exact: true }).click();
    const target = new URL(await page.evaluate(() => (window as Window & { sharedTarget: string }).sharedTarget));
    expect(target.searchParams.get('text')).toBe(copied.replace(/\r\n/g, '\n'));
    expect(target.searchParams.has('url')).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
