import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { memberErrorMessage } from '../src/lib/memberError.ts';
import { ACCOUNT_SUSPENDED, mapSignInError } from '../src/lib/authErrors.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const holes = read('supabase/migrations/20261229100000_trust_holes.sql');
const core = read('supabase/migrations/20261229110000_trust_system.sql');

test('members cannot read or change trust data, and admin functions check the role themselves', () => {
  for (const table of ['account_trust', 'trust_limits', 'member_action_log', 'trust_flags', 'hidden_content', 'moderation_actions']) {
    assert.match(core, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} `));
  }
  assert.match(core, /REVOKE ALL ON public\.%I FROM PUBLIC, anon, authenticated/);
  for (const name of ['admin_trust_queue_v1', 'admin_trust_find_v1', 'admin_trust_account_v1', 'admin_trust_act_v1']) {
    const body = core.slice(core.indexOf(`FUNCTION public.${name}(`));
    assert.match(body.slice(0, 900), /IF NOT public\.is_admin_user\(\) THEN RAISE EXCEPTION 'Admin access required'/, name);
  }
});

test('public reading rules never call a function signed-out visitors may not run', () => {
  const policy = core.slice(core.indexOf('CREATE POLICY hidden_by_moderation'), core.indexOf('CREATE POLICY hidden_by_moderation') + 400);
  assert.match(policy, /has_role/);
  assert.doesNotMatch(policy, /is_admin_user/);
});

test('every member write that reaches other people passes the guard', () => {
  for (const table of ['friend_requests', 'user_follows', 'profile_posts', 'community_posts', 'post_comments', 'profile_post_comments', 'community_reports', 'message_reports']) {
    assert.match(core, new RegExp(`b_guard_member_write BEFORE INSERT ON public\\.${table} `), table);
  }
  assert.match(core, /b_guard_message_write BEFORE INSERT ON public\.messages/);
  assert.match(holes, /a_guard_friend_request/);
  assert.match(holes, /a_guard_user_follow/);
});

test('software never restricts an account: only the admin action and the owner command do', () => {
  const nightly = core.slice(core.indexOf('FUNCTION public.trust_nightly'), core.indexOf('cron.schedule'));
  assert.doesNotMatch(nightly, /restriction/);
  const report = core.slice(core.indexOf('FUNCTION public.report_content_v1'), core.indexOf('-- Three brand-new accounts'));
  assert.doesNotMatch(report, /restriction|block_account/);
  assert.match(report, /IF p_target_type <> 'profile' THEN/);
});

test('launch pages of new accounts stay out of Google, the sitemap and the gallery', () => {
  assert.match(read('api/_launch.ts'), /launch_listed === true && project\.search_approved === true/);
  assert.match(read('api/sitemap-entities.ts'), /launch_listed=eq\.true&search_approved=eq\.true/);
  assert.match(read('api/public-entity.ts'), /launch_listed=eq\.true&search_approved=eq\.true/);
  assert.match(read('src/lib/demoStudio/api.ts'), /\.eq\('search_approved', true\)/);
});

test('links typed by members carry nofollow ugc', () => {
  const links = read('src/components/profile/ProfileLinks.tsx');
  assert.equal(links.match(/target="_blank"/g)?.length, links.match(/rel="noopener noreferrer nofollow ugc"/g)?.length);
});

test('the admin page is behind the admin gate', () => {
  assert.match(read('src/App.tsx'), /path="\/admin\/trust" element=\{<AdminRoute><AdminTrust \/><\/AdminRoute>\}/);
});

test('members read the reason for a refusal, and only that kind of database message', () => {
  const limit = { code: 'P0001', message: 'You have reached the limit of 5 connection requests in 24 hours. Please try again later.' };
  assert.equal(memberErrorMessage(limit, 'x'), limit.message);
  assert.equal(memberErrorMessage({ code: '42501', message: 'You shall not pass' }, 'x'), 'x');
  assert.equal(memberErrorMessage({ code: 'P0001', message: 'internal detail' }, 'x'), 'x');
  assert.equal(memberErrorMessage(null, 'x'), 'x');
  assert.equal(mapSignInError({ message: 'User is banned', code: 'user_banned' } as never), ACCOUNT_SUSPENDED);
});

const gaps = read('supabase/migrations/20261229150000_trust_gaps.sql');
const attacks = read('supabase/tests/trust_attacks.sql');

test('the attack file always undoes itself and never creates an account', () => {
  assert.match(attacks, /RAISE EXCEPTION 'TRUST ATTACKS: ALL PASSED \(undone\)/);
  assert.match(attacks, /RAISE EXCEPTION 'TRUST ATTACKS: % passed, these FAILED \(undone\)/);
  assert.doesNotMatch(attacks, /INSERT INTO auth\.users/);
  assert.doesNotMatch(attacks, /^\s*COMMIT/im);
});

test('only the publish functions can put an MVP online, and they ask before charging', () => {
  assert.match(gaps, /a_guard_mvp_address_update BEFORE UPDATE ON public\.mvp_projects/);
  for (const name of ['mvp-builder-publish', 'mvp-builder-deploy']) {
    const source = read(`supabase/functions/${name}/index.ts`);
    const asked = source.indexOf('rpc("mvp_publish_refusal"');
    assert.ok(asked > 0 && asked < source.indexOf('await reserveMVPBuilderCredits('), name);
  }
});

test('waitlist signups use their own fields, hide suspended owners and escape the email', () => {
  const source = read('supabase/functions/waitlist-public-api/index.ts');
  const signup = source.slice(source.indexOf('async function handleSignup'));
  assert.ok(signup.indexOf('const customFields =') > 0 && signup.indexOf('const customFields =') < signup.indexOf('custom_fields: customFields'));
  assert.match(source, /rpc\("is_account_hidden"/);
  assert.match(source, /Thanks for joining, \$\{escapeHtml\(name\)\}/);
});
