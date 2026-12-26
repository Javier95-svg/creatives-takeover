import { test, expect, type Page } from '@playwright/test';
import { bookly } from '../tests/fixtures/working-demos';

const OWNER = '11111111-1111-4111-8111-111111111111';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const user = { id: OWNER, aud: 'authenticated', role: 'authenticated', email: 'founder@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: OWNER, exp: 4102444800, role: 'authenticated' })}.sig`;
const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };

/** A stand-in database holding one demo. */
async function serve(page: Page, status: 'draft' | 'published') {
  const row: Record<string, any> = { id: 'd1', project_id: 'p1', owner_id: OWNER, title: 'Bookly', public_id: 'demo1234', status, theme: { collectEmail: true }, asset_mode: 'working_demo', prototype: bookly, created_at: '2026-12-25', updated_at: '2026-12-25' };
  const writes: any[] = [];
  await page.route(/supabase\.co/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const one = (request.headers().accept ?? '').includes('vnd.pgrst.object');
    const send = (value: unknown) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(value) });
    if (request.method() === 'OPTIONS') return send({});
    if (path.endsWith('/auth/v1/user')) return send(user);
    if (path.endsWith('/demo_studio_demos')) {
      if (request.method() === 'PATCH') { const body = request.postDataJSON(); writes.push(body); Object.assign(row, body); }
      return send(one ? row : [row]);
    }
    if (path.endsWith('/demo_studio_projects')) { const project = { id: 'p1', owner_id: OWNER, name: 'Bookly', slug: null }; return send(one ? project : [project]); }
    if (path.endsWith('/account_context')) return send({ userType: 'founder', approvalStatus: 'approved', hasCategoryAccess: true, roleProfile: {}, requiresProject: false, hasProject: true });
    if (path.endsWith('/demo_show_watermark_v1')) return send(true);
    return send(one ? null : []);
  });
  return { row, writes };
}
const signIn = (page: Page) => page.addInitScript((value) => { for (const host of ['dummy', 'example', 'rcjlaybjnozqbsoxzboa']) localStorage.setItem(`sb-${host}-auth-token`, value); }, JSON.stringify(session));

test('a saved demo is edited, saved and published by its owner', async ({ page }) => {
  await signIn(page);
  const { writes } = await serve(page, 'draft');
  await page.goto('/demo-studio/projects/p1/demos/d1/build');
  await expect(page.getByRole('heading', { level: 1, name: 'Your demo is saved' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.wd').getByText('Sam Okoye').click();
  await page.getByLabel('Selected text').fill('Ana Ruiz');
  await expect.poll(() => JSON.stringify(writes)).toContain('Ana Ruiz');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your demo is live' })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/saved.png`, fullPage: true });
});

test('a published demo opens with its link and what to do next', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page);
  await serve(page, 'published');
  await page.goto('/demo-studio/projects/p1/demos/d1/build');
  await expect(page.locator('#demo-link')).toHaveValue(/\/demo\/demo1234$/, { timeout: 30000 });
  await expect(page.getByText('Now find people to show it to')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/share-page.jpg`, type: 'jpeg', quality: 86 });
  expect(errors).toEqual([]);
});

test('a stranger opens the link, plays to the end and sees the mark', async ({ page }) => {
  await serve(page, 'published');
  await page.goto('/demo/demo1234');
  await expect(page.locator('.wd')).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('Creatives Takeover').first()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/public.png`, fullPage: true });
  for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: /^(Next|Finish)$/ }).click();
  await expect(page.getByPlaceholder(/email/i).or(page.getByLabel(/email/i)).first()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/public-end.png`, fullPage: true });
});

test('a signed-in founder makes a demo inside the workspace, with one menu', async ({ page }) => {
  await signIn(page);
  await serve(page, 'draft');
  await page.goto('/demo-studio/try');
  await expect(page.getByRole('heading', { name: 'Show it before you build it' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('link', { name: 'Join Today' })).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/try-in.png`, fullPage: true });
});

for (const [name, theirs] of [['made from their ICP joins that ICP’s case', true], ['carrying someone else’s ICP gets a case of its own', false]] as const) {
  test(`a demo ${name}`, async ({ page }) => {
    await signIn(page);
    await serve(page, 'published');
    const made: Record<string, any> = {};
    await page.route(/\/rest\/v1\/(prebuild_validation_contexts|icp_analysis_results|demo_studio_projects)/, async (route) => {
      const request = route.request();
      const table = new URL(request.url()).pathname.split('/').pop()!;
      const send = (value: unknown) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(value) });
      if (request.method() === 'POST') { made[table] = [request.postDataJSON()].flat()[0]; return send({ id: table === 'demo_studio_projects' ? 'p1' : 'case-1', ...made[table] }); }
      if (request.method() === 'GET' && table === 'icp_analysis_results') return send(theirs ? { id: 'icp-1', analysis_data: { nicheProfile: { nicheName: 'Salon owners' } }, target_audience: 'Salon owners', business_description: 'A booking app' } : null);
      return request.method() === 'GET' && table === 'prebuild_validation_contexts' ? send(null) : route.fallback();
    });
    await page.addInitScript((value) => sessionStorage.setItem('ct_working_demo_draft', value), JSON.stringify({ kind: 'working_demo', description: 'A booking app', demo: bookly, icpAnalysisId: 'icp-1' }));
    await page.goto('/demo-studio/try?hydrate=1');
    await expect(page).toHaveURL(/\/demos\/d1\/build/, { timeout: 30000 });
    expect(made.prebuild_validation_contexts).toMatchObject({ label: 'Bookly', icp_analysis_id: theirs ? 'icp-1' : null, is_explicitly_unscoped: !theirs });
    expect(made.demo_studio_projects).toMatchObject({ validation_context_id: 'case-1', source_icp_analysis_id: theirs ? 'icp-1' : null });
  });
}
