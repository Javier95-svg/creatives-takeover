import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isWorkspaceRoute, workspaceEligible, defaultWorkspaceDestination, platformUpdates, WORKSPACE_HOME_CONCEPT } from '../src/lib/workspacePolicy.ts';

test('the workspace is on for every signed-in account, independent of analytics, with no legacy switch', () => {
  assert.equal(workspaceEligible('account-a', false, true), true);
  assert.equal(workspaceEligible(undefined, false, true), false);
  const provider = readFileSync('src/contexts/WorkspaceRolloutContext.tsx', 'utf8');
  // 2026-12-03: the VITE_GUIDED_JOURNEY_ENABLED switch restored the old navbar; both are gone.
  assert.doesNotMatch(provider, /VITE_GUIDED_JOURNEY_ENABLED|released/);
  assert.doesNotMatch(provider, /onPosthogReady|reloadFeatureFlags|setTimeout/);
  assert.match(provider, /pending: loading/);
  // The per-account purge must skip the first resolved id. Without the guard on
  // the previous value it fired on every page load and threw away everything
  // fetched during the auth bootstrap.
  assert.match(provider, /previous\.current && previous\.current !== next/);
});

test('workspace routes do not reserve space for the suppressed legacy navigation', () => {
  // Navigation renders as null inside the frame, so the 6rem that pages reserve
  // for the fixed legacy bar is dead space under the workspace header.
  const nav = readFileSync('src/components/Navigation.tsx', 'utf8');
  assert.match(nav, /if \(inWorkspace \|\| loading \|\| user\) return null;/);
  const css = readFileSync('src/components/workspace-route-frame.css', 'utf8');
  assert.match(css, /\.workspace-route-content \.pt-header-offset \{ padding-top: 0; \}/);
  // Pages that size their own offset to the navbar height opt in with
  // nav-offset instead, so both forms of the compensation are neutralised.
  assert.match(css, /\.workspace-route-content \.nav-offset \{ padding-top: 0; \}/);
  for (const file of [
    'src/pages/StoryArticle.tsx',
    'src/pages/BizMapJourneyHubPage.tsx',
    'src/pages/AdminFirstCustomerSprintPage.tsx',
  ]) {
    assert.match(readFileSync(file, 'utf8'), /nav-offset/, `${file} must mark its navbar compensation`);
  }
});

test('approved Guided Journey uses live home services behind authenticated eligibility', () => {
  assert.equal(WORKSPACE_HOME_CONCEPT, 'guided-journey');
  const frame = readFileSync('src/components/WorkspaceRouteFrame.tsx', 'utf8');
  assert.match(frame, /if \(!user \|\| !enabled \|\| !applicable\) return/);
  assert.match(frame, /WorkspaceOnboardingGate><PulseHomeLive concept=\{WORKSPACE_HOME_CONCEPT\}/);
  assert.doesNotMatch(frame, /ProductGuidePrototype/);
});

test('workspace requires resolved authentication and configuration', () => {
  for (const user of [undefined, 'account-a']) for (const loading of [true, false]) for (const configured of [false, true]) {
    assert.equal(workspaceEligible(user, loading, configured), Boolean(user) && !loading && configured);
  }
  assert.equal(defaultWorkspaceDestination(false), '/dashboard');
  assert.equal(defaultWorkspaceDestination(true), '/');
});
test('every signed-in route inherits the workspace frame by default, including ones not listed anywhere', () => {
  for (const path of ['/', '/dashboard', '/dashboard/tasks', '/dashboard/routine', '/dashboard/files', '/dashboard/referral', '/icp-builder', '/demo-studio/projects/123/demos/456/edit', '/mentorship/mentors/123', '/co-founder/create', '/messages/name', '/profile/name', '/account', '/pricing', '/startup-pedia', '/startup-pedia/topics/validation', '/startup-pedia/minimum-viable-product',
    // Formerly fell back to the old signed-in navbar (2026-12-03).
    '/build', '/demo-studio/try', '/about', '/enterprise', '/for-founders', '/contact', '/faq', '/terms', '/subscription-success', '/insighta', '/bizmap-ai', '/launches', '/join/abc', '/cohort/abc', '/prototypes/find-customers', '/dashboard-unrelated', '/a-route-added-later',
    '/cohort-analytica', '/cohort-analytica/demo', '/cohort-analytica/some-program']) assert.ok(isWorkspaceRoute(path), path);
});
test('sign-in, onboarding, published outputs and own-shell pages keep their own layouts', () => {
  for (const path of ['/login', '/signup', '/sign-up', '/auth', '/auth/callback', '/forgot-password', '/reset-password', '/apply', '/unsubscribe', '/app-entry', '/onboarding', '/start', '/start/product', '/setup-quiz',
    '/p/slug', '/demo', '/demo/123', '/embed/demo/123', '/w/slug', '/icp/123/public', '/icp/draft/abc', '/idea/slug', '/pmf-survey/slug', '/talk/abc', '/investor-updates/share/token', '/newspaper/rss.xml', '/stories/rss.xml', '/prototypes/founder-guide', '/prototypes/command-center', '/prototypes/guided-journey']) assert.equal(isWorkspaceRoute(path), false, path);
  assert.equal(isWorkspaceRoute('/login/'), false, 'a trailing slash does not escape the exclusion');
});
test('every admin page opens inside the workspace frame', () => {
  // Admin list pages used to keep the old top bar; editors moved first (2026-10-18, 2026-11-30).
  for (const path of ['/mentorship/admin/new', '/mentorship/admin/edit/abc', '/investors/admin/new', '/investors/admin/edit/abc', '/marketplace/admin/new', '/marketplace/admin/edit/abc', '/newspaper/admin/new', '/newspaper/admin/edit/abc', '/stories/admin/edit/abc',
    '/admin/cohorts', '/admin/cohorts/abc', '/admin/analytics', '/admin/adoption', '/admin/account-requests', '/mentorship/admin/discovery-calls', '/admin/cofounder-marketplace']) assert.ok(isWorkspaceRoute(path), path);
});
test('updates are real, supported, ordered, deduplicated, capped and internal', () => {
  const row = (id: string, route = '/newspaper/article', type = 'platform_update') => ({ id, notification_type: type, created_at: `2026-09-${id.padStart(2, '0')}T12:00:00Z`, metadata: { title: `Update ${id}`, message: 'Details', route } });
  const updates = platformUpdates([row('1'), row('3', '/marketplace/item'), row('2', '/mentorship/mentors/abc'), row('3', '/marketplace/item'), row('4', '//evil.example'), row('5', '/\\evil.example'), row('6', '/messages', 'message')]);
  assert.deepEqual(updates.map(x => [x.id, x.section]), [['3', 'Marketplace'], ['2', 'Mentorship'], ['1', 'Newspaper']]);
  assert.equal(platformUpdates([row('1'), row('2'), row('3'), row('4')]).length, 3);
  assert.deepEqual(platformUpdates([]), []);
  assert.equal(platformUpdates([{ ...row('7', '/newspaper/story', 'newspaper_article_published') }])[0].section, 'Newspaper');
  assert.equal(platformUpdates([{ ...row('8', '/mentorship', 'mentor_banner_created'), metadata: { route: '/mentorship', mentor_name: 'Test mentor' } }])[0].title, 'New mentor: Test mentor');
});
test('production entry cannot be enabled by preview storage or sample identities', () => {
  for (const file of ['src/main.tsx', 'src/components/WorkspaceRouteFrame.tsx', 'src/contexts/WorkspaceRolloutContext.tsx', 'src/components/workspace/WorkspaceLive.tsx', 'src/components/workspace/WorkspaceLayout.tsx', 'src/components/workspace/WorkspaceSidebar.tsx']) {
    const source = readFileSync(file, 'utf8').replace(/try \{ if \(sessionStorage\.getItem\(key\)\) return; sessionStorage\.setItem\(key, '1'\); \}/, '');
    assert.doesNotMatch(source, /getWorkspacePreview|sessionStorage|javo95|\b680\b|\/profile\/javier/);
  }
});
test('additive isolation hardening prevents changing purpose, owner, session and message scope', () => {
  const sql = readFileSync('supabase/migrations/20260916120000_pulse_home_immutable_scope.sql', 'utf8');
  for (const field of ['purpose', 'user_id', 'session_id', 'id']) assert.ok(sql.includes(`OLD.${field} IS DISTINCT FROM NEW.${field}`));
  assert.match(sql, /BEFORE INSERT OR UPDATE OR DELETE ON public.chatbot_messages/);
  assert.match(sql, /auth.role\(\)/);
  assert.doesNotMatch(sql, /DROP TABLE|DELETE FROM|TRUNCATE/i);
});

test('Home validation precedes legacy fallback and does not log message previews', () => {
  const dispatcher = readFileSync('supabase/functions/chatbot-streaming/index.ts', 'utf8');
  assert.ok(dispatcher.indexOf("if (surface === 'pulse_home')") < dispatcher.indexOf('if (!message || !sessionId)'));
  const homeEntry = dispatcher.slice(dispatcher.indexOf('serve(async'), dispatcher.indexOf('if (!message || !sessionId)'));
  assert.doesNotMatch(homeEntry, /messagePreview:/);
  assert.match(readFileSync('src/components/pulse/PulseHomeView.tsx', 'utf8'), /data-telemetry-private/);
});
