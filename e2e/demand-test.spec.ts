import { test, expect, type Page } from '@playwright/test';
import { bookly } from '../tests/fixtures/working-demos';

const OWNER = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(32);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const user = { id: OWNER, aud: 'authenticated', role: 'authenticated', email: 'founder@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const session = { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: OWNER, exp: 4102444800, role: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const signIn = (page: Page) => page.addInitScript((value) => { for (const host of ['dummy', 'example', 'rcjlaybjnozqbsoxzboa']) localStorage.setItem(`sb-${host}-auth-token`, value); }, JSON.stringify(session));
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

interface World { test: any; invites: any[]; visits: any[]; view: any }
async function serve(page: Page, world: Partial<World> = {}) {
  const w: World = { test: null, invites: [], visits: [], view: { name: 'Dana', sender: 'Maya', price: '$29 a month', answer: null, reason: null, ended: false, ownerView: false }, ...world };
  const demo = { id: 'd1', project_id: 'p1', owner_id: OWNER, title: 'Bookly', public_id: 'demo1234', status: 'published', theme: { collectEmail: true }, asset_mode: 'working_demo', prototype: bookly, created_at: '2026-12-25', updated_at: '2026-12-25' };
  await page.route(/supabase\.co/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const one = (request.headers().accept ?? '').includes('vnd.pgrst.object');
    const send = (value: unknown) => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(value) });
    if (method === 'OPTIONS') return send({});
    if (path.endsWith('/auth/v1/user')) return send(user);
    if (path.endsWith('/demo-studio-event')) {
      const body = request.postDataJSON();
      if (!body.invite) return send({ ok: true });
      w.visits.push(body);
      if (!['open', 'finish'].includes(body.step)) Object.assign(w.view, { answer: body.step, reason: body.reason ?? null });
      return send({ ok: true, view: w.view });
    }
    if (path.endsWith('/demo_tests')) {
      if (method === 'POST') w.test = { id: 't1', locked_at: null, closed_at: null, ...request.postDataJSON() };
      if (method === 'PATCH') Object.assign(w.test, request.postDataJSON());
      return send(one ? w.test : w.test ? [w.test] : []);
    }
    if (path.endsWith('/demo_test_invites')) {
      if (method === 'POST') { const added = request.postDataJSON().map((row: any, i: number) => ({ id: `n${i}`, token: `${i}`.repeat(32), opened_at: null, finished_at: null, answer: null, reason: null, ...row })); w.invites.push(...added); return send(added); }
      if (method === 'DELETE') { const id = new URL(request.url()).searchParams.get('id')!.slice(3); w.invites = w.invites.filter((row) => row.id !== id); return send([{ id }]); }
      return send(w.invites);
    }
    if (path.endsWith('/demo_studio_demos')) return send(one ? demo : [demo]);
    if (path.endsWith('/demo_studio_projects')) { const project = { id: 'p1', owner_id: OWNER, name: 'Bookly', slug: null, validation_context_id: 'case-1' }; return send(one ? project : [project]); }
    if (path.endsWith('/account_context')) return send({ userType: 'founder', approvalStatus: 'approved', hasCategoryAccess: true, roleProfile: {}, requiresProject: false, hasProject: true });
    if (path.endsWith('/demo_show_watermark_v1')) return send(true);
    return send(one ? null : []);
  });
  return w;
}
const PAGE = '/demo-studio/projects/p1/demos/d1/test';
const group = (yes: number, no: number, opened: number, total = opened) => Array.from({ length: total }, (_, i) => ({
  id: `i${i}`, name: `Person ${i + 1}`, token: `${i}`, opened_at: i < opened ? new Date(Date.now() - 1e6 + i).toISOString() : null, finished_at: null,
  answer: i < yes ? (i % 2 ? 'book_call' : 'reserve') : i < yes + no ? 'not_for_me' : null, reason: i >= yes && i < yes + no ? (i % 2 ? 'The price' : 'I have something that works') : null,
}));
const bet = (patch = {}) => ({ id: 't1', demo_id: 'd1', audience: 'salon owners', price: '$29 a month', people: 20, target: 4, ends_at: inDays(5), locked_at: inDays(-2), closed_at: null, ...patch });

test('a founder places the bet, adds people and copies a message with a personal link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page);
  const world = await serve(page);
  await page.goto('/demo-studio/projects/p1/demos/d1/build');
  await page.getByRole('link', { name: 'Test it with 20 people' }).click({ timeout: 30000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Should you build Bookly?' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Place the bet' }).click();
  await expect(page.getByRole('alert')).toContainText('Say who it is for');
  await page.getByLabel('Who it is for').fill('salon owners');
  await page.getByLabel('Price they will see').fill('$29 a month');
  await shot(page, 'bet-setup');
  await page.getByRole('button', { name: 'Place the bet' }).click();
  await page.getByLabel(/Who will you ask/).fill('Dana Ortiz\nTom Becker\nDana Ortiz');
  await page.getByRole('button', { name: 'Make 2 links' }).click();
  await page.getByRole('button', { name: 'Copy message for Dana Ortiz' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Hi Dana,');
  expect(copied).toContain(`/demo/demo1234?for=${'0'.repeat(32)}`);
  await shot(page, 'bet-people');
  await page.getByRole('button', { name: 'Remove Tom Becker' }).click();
  await expect(page.getByText('Tom Becker')).toHaveCount(0);
  expect(world.test).toMatchObject({ demo_id: 'd1', target: 4, people: 20, audience: 'salon owners' });
  expect(errors).toEqual([]);
});

for (const [name, setup, stamp, action] of [
  ['build', { test: bet(), invites: group(5, 4, 20) }, 'Build', 'Start the MVP'],
  ['change', { test: bet({ ends_at: inDays(-1) }), invites: group(2, 7, 20) }, 'Change', 'Change the demo'],
  ['stop', { test: bet({ ends_at: inDays(-1) }), invites: group(0, 9, 20) }, 'Stop', 'Try a new idea'],
  ['too-few', { test: bet({ ends_at: inDays(-1) }), invites: group(2, 3, 9, 20) }, 'No answer yet', 'Place a new bet'],
] as const) {
  test(`the settled bet says ${name} and offers the matching next step`, async ({ page }) => {
    await signIn(page);
    await serve(page, setup as any);
    await page.goto(PAGE);
    const result = page.getByRole('region', { name: 'Result' });
    await expect(result.getByText(stamp, { exact: true })).toBeVisible({ timeout: 30000 });
    await expect(result.getByRole('button', { name: action }).or(result.getByRole('link', { name: action }))).toBeVisible();
    await expect(result.getByRole('button', { name: 'Start the MVP' })).toHaveCount(name === 'build' ? 1 : 0);
    await shot(page, `bet-${name}`);
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `bet-${name}-phone`);
  });
}

test('an open bet shows progress and no verdict', async ({ page }) => {
  await signIn(page);
  await serve(page, { test: bet(), invites: group(2, 1, 8, 20) });
  await page.goto(PAGE);
  await expect(page.getByText('8 of 20')).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('region', { name: 'Result' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change the bet' })).toHaveCount(0);
});

const toTheEnd = async (page: Page) => { for (let i = 0; i < 5; i += 1) await page.getByRole('button', { name: /^(Next|Finish)$/ }).click(); };

test('an invited person sees the price, says no, and why', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await serve(page);
  await page.goto(`/demo/demo1234?for=${TOKEN}`);
  await expect(page.locator('.wd')).toBeVisible({ timeout: 30000 });
  await toTheEnd(page);
  await expect(page.getByText('Dana, would you take Bookly at $29 a month?')).toBeVisible();
  await expect(page.getByText(/not available yet. Reserving is free/)).toBeVisible();
  await shot(page, 'bet-viewer-phone');
  await page.getByRole('button', { name: 'Not for me' }).click();
  await page.getByRole('button', { name: 'The price' }).click();
  await expect(page.getByText('Thank you. That is useful to know.')).toBeVisible();
  // React runs effects twice in development, so "open" may arrive twice. The server keeps the first.
  expect(world.visits.slice(world.visits.findLastIndex((visit) => visit.step === 'open')).map((visit) => [visit.step, visit.reason])).toEqual([['open', undefined], ['finish', undefined], ['not_for_me', undefined], ['not_for_me', 'The price']]);
  await page.getByRole('button', { name: 'Change my answer' }).click();
  await page.getByRole('button', { name: 'Reserve my place' }).click();
  await expect(page.getByText('Your place is reserved at $29 a month.')).toBeVisible();
});

test('an ended test takes no answers, and an ordinary link still asks for an email', async ({ page }) => {
  const world = await serve(page);
  world.view.ended = true;
  await page.goto(`/demo/demo1234?for=${TOKEN}`);
  await expect(page.locator('.wd')).toBeVisible({ timeout: 30000 });
  await toTheEnd(page);
  await expect(page.getByText(/This test has ended/)).toBeVisible();
  await shot(page, 'bet-ended');
  await page.goto('/demo/demo1234');
  await expect(page.locator('.wd')).toBeVisible();
  await toTheEnd(page);
  await expect(page.getByPlaceholder(/email|company/i)).toBeVisible();
});
