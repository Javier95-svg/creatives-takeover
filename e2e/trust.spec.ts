import { expect, test, type Page } from '@playwright/test';

/** Trust and reports on invented data: nothing here reaches a real database. */
const ADMIN = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const SHOTS = process.env.TRUST_SHOTS;
const now = '2026-12-28T10:00:00Z';

const flag = {
  id: 'f1', source: 'content_report', subject_user_id: MEMBER, target_type: 'demo', target_id: 'd1', target_path: '/demo/sample', category: 'scam',
  details: 'It asks for a card number before showing anything.', severity: 3, status: 'open', snapshot: { title: 'QuickPay Rewards', text: 'Enter your card to claim your reward.' },
  created_at: now, resolved_at: null, subject_name: 'Sam Rivers', subject_username: 'samrivers', subject_restriction: null, reporter_name: 'Noor Haddad', reporter_level: 'member', hidden: true, open_reports: 2,
};
const message = {
  ...flag, id: 'f2', source: 'message_report', target_type: 'message', target_id: 'm1', target_path: null, category: 'spam', details: null, severity: 1, hidden: false, open_reports: 1, reporter_name: 'Leo Marsh', reporter_level: 'new',
  snapshot: { text: 'Buy my growth course, 70% off today only.', around: [{ from_reported: true, text: 'Hi, quick question', at: now }, { from_reported: false, text: 'Sure, what is it?', at: now }] },
};
const account = {
  id: MEMBER, full_name: 'Sam Rivers', username: 'samrivers', email: 'sam@example.com', user_type: 'founder', provider: 'google', email_confirmed: true, created_at: '2026-12-20T10:00:00Z',
  last_sign_in_at: now, came_back: true, level: 'new', level_source: 'auto', label: null, restriction: null as string | null, restricted_until: null as string | null, restriction_reason: null as string | null, is_admin: false,
  activity: { profile_posts: 2, messages_sent: 14, connections_sent: 5, connections_declined: 3, public_demos: 1, reports_against: 2 },
  recent_public: [{ kind: 'Profile post', text: 'Launching QuickPay Rewards this week.', at: now }], history: [] as unknown[],
};
const profile = {
  id: MEMBER, username: 'samrivers', full_name: 'Sam Rivers', positioning_line: 'Building simple payments for small shops', bio: 'I run a corner shop and build tools for people like me.', user_type: 'founder',
  website_url: 'https://example.com', linkedin_url: 'https://www.linkedin.com/in/example', startup_name: 'QuickPay', startup_tagline: 'Payments for small shops', seo_indexable: false, followers_count: 0, following_count: 0,
};

async function setup(page: Page, user: 'admin' | 'member' | null) {
  const calls: Array<{ name: string; body: Record<string, unknown> }> = [];
  const state = { reportError: null as string | null, account: { ...account } };
  if (user) {
    const id = user === 'admin' ? ADMIN : '33333333-3333-4333-8333-333333333333';
    const session = { access_token: 'sample', refresh_token: 'sample', token_type: 'bearer', expires_in: 86400, expires_at: 4102444800, user: { id, aud: 'authenticated', role: 'authenticated', email: 'someone@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
    await page.addInitScript((stored) => window.localStorage.setItem('sb-dummy-auth-token', JSON.stringify(stored)), session);
    await page.route('**/auth/v1/**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(session.user) }));
  }
  await page.route('**/rest/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split('/').pop()!;
    let body: unknown = [];
    if (url.pathname.includes('/rpc/')) {
      calls.push({ name, body: route.request().postDataJSON() ?? {} });
      if (name === 'report_content_v1' && state.reportError) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: state.reportError }) });
      if (name === 'admin_trust_act_v1') {
        const input = route.request().postDataJSON();
        if (input.p_action === 'suspend') Object.assign(state.account, { restriction: 'suspended', restricted_until: '2027-01-04T10:00:00Z', restriction_reason: input.p_reason, history: [{ action: 'suspend', reason: input.p_reason, details: { days: input.p_days }, created_at: now, actor: 'Admin' }] });
        return route.fulfill({ status: 204, body: '' });
      }
      body = name === 'admin_trust_queue_v1' ? [flag, message] : name === 'admin_trust_account_v1' ? state.account
        : name === 'admin_trust_find_v1' ? [{ ...account, restriction: 'limited' }]
        : name === 'account_context' ? { userType: 'founder', approvalStatus: 'approved', hasCategoryAccess: true, roleProfile: {}, requiresProject: false, hasProject: true }
        : name === 'get_shared_output_v1' ? { id: 's1', source_type: 'pmf', slug: 'sample', title: 'QuickPay fit check', summary: 'Shop owners want faster payments.', visibility: 'unlisted', published_at: now, snapshot: { generatedAt: now, overallScore: 62, verdict: 'promising', verdictLabel: 'Promising', summaryInsight: 'Shop owners want faster payments.', strengths: [], gaps: [], buyingSignals: [], commonObjections: [], missingFeatures: [], recommendations: [] } }
        : name === 'demo_show_watermark_v1' ? true : null;
    } else if (name === 'user_roles') body = user === 'admin' ? [{ role: 'admin' }] : [];
    else if (name === 'public_profiles') body = [profile];
    else if (name === 'profiles' && user) body = [{ id: user === 'admin' ? ADMIN : '33333333-3333-4333-8333-333333333333', full_name: 'Someone', username: 'someone', user_type: 'founder', onboarding_completed: true, approval_status: 'approved' }];
    else if (name === 'demo_studio_projects') body = [{ id: 'p1', owner_id: MEMBER, slug: 'sample', name: 'QuickPay', tagline: 'Payments for small shops', launch_published: true, theme: {} }];
    else if (name === 'demo_studio_launch_pages') body = [{ id: 'l1', project_id: 'p1', headline: 'Payments for small shops', subheadline: 'Take a card payment in ten seconds.', cta_label: 'Join the waitlist', theme: {} }];
    else if (name === 'demo_studio_demos' && url.searchParams.has('public_id')) body = [{ id: 'd1', project_id: 'p1', owner_id: MEMBER, public_id: 'sample', title: 'QuickPay', status: 'published', theme: {}, prototype: null }];
    if (route.request().headers().accept?.includes('vnd.pgrst.object') && Array.isArray(body)) body = body[0] ?? null;
    await route.fulfill({ contentType: 'application/json', headers: { 'content-range': '0-0/0' }, body: route.request().method() === 'HEAD' ? '' : JSON.stringify(body) });
  });
  await page.route('**/functions/v1/**', (route) => route.fulfill({ contentType: 'application/json', body: '{}' }));
  return { calls, state };
}

const shot = async (page: Page, name: string, fullPage = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); };

test('admin reviews a report, opens the account and suspends it with a reason', async ({ page }) => {
  const { calls } = await setup(page, 'admin');
  await page.goto('/admin/trust');
  await expect(page.getByText('Scam: demo by Sam Rivers')).toBeVisible();
  await expect(page.getByText('Urgent')).toBeVisible();
  await shot(page, 'admin-queue', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'admin-queue-phone', true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.getByRole('button', { name: 'Open account' }).first().click();
  await expect(page.getByText('Counts only. Private work is not shown.')).toBeVisible();
  await shot(page, 'admin-account', true);
  await page.getByRole('button', { name: 'Suspend', exact: true }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Suspend' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Reason').fill('The demo asks visitors for card numbers.');
  await shot(page, 'admin-decision');
  await confirm.click();
  await expect(page.getByText('Write the email that tells them why')).toBeVisible();
  await shot(page, 'admin-suspended', true);
  expect(calls.find((call) => call.name === 'admin_trust_act_v1')?.body).toMatchObject({ p_action: 'suspend', p_days: 7, p_user_id: MEMBER, p_reason: 'The demo asks visitors for card numbers.' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, 'admin-account-phone', true);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await expect(page.getByText('Restricted accounts')).toBeVisible();
});

test('a member who is not an admin is turned away', async ({ page }) => {
  await setup(page, 'member');
  await page.goto('/admin/trust');
  await expect(page).not.toHaveURL(/admin\/trust/);
});

test('a signed-in member reports a profile and reads the real reason when refused', async ({ page }) => {
  const { calls, state } = await setup(page, 'member');
  await page.goto('/profile/samrivers');
  const link = page.getByRole('button', { name: 'Report this profile' });
  await link.scrollIntoViewIfNeeded();
  await shot(page, 'profile-report-link');
  await link.click();
  await page.getByLabel('Pretending to be someone else').click();
  await shot(page, 'report-dialog');
  state.reportError = 'You have reached the limit of 10 reports in 24 hours. Please try again later.';
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText(state.reportError)).toBeVisible();
  if (SHOTS) await page.waitForTimeout(600); // let the notice finish sliding in
  await shot(page, 'limit-message');
  state.reportError = null;
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Thanks. The team will review it.')).toBeVisible();
  expect(calls.filter((call) => call.name === 'report_content_v1').at(-1)?.body).toMatchObject({ p_target_type: 'profile', p_target: 'samrivers', p_category: 'impersonation' });
  for (const anchor of await page.getByRole('region', { name: /links/ }).getByRole('link').all()) await expect(anchor).toHaveAttribute('rel', /nofollow ugc/);
});

test('visitors without an account get an email with the page filled in', async ({ page }) => {
  await setup(page, null);
  for (const [path, noun] of [['/p/sample', 'page'], ['/demo/sample', 'demo'], ['/share/sample', 'result']]) {
    await page.goto(path);
    const link = page.getByRole('link', { name: `Report this ${noun}` });
    await expect(link).toHaveAttribute('href', new RegExp(`^mailto:admin@creatives-takeover\\.com.*${encodeURIComponent(path)}`));
    await link.scrollIntoViewIfNeeded();
    await shot(page, `visitor-${noun}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await link.scrollIntoViewIfNeeded();
    await shot(page, `visitor-${noun}-phone`);
    await page.setViewportSize({ width: 1280, height: 860 });
  }
});

test('the terms explain reports, limits and appeals', async ({ page }) => {
  await setup(page, null);
  await page.goto('/terms#community');
  const clause = page.getByText(/We answer appeals within 7 days/);
  await expect(clause).toBeVisible();
  await clause.scrollIntoViewIfNeeded();
  await shot(page, 'terms');
});
