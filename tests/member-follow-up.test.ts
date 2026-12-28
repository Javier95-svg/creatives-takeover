import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FOLLOW_UP_STEPS, renderFollowUpEmail, type FollowUpFacts } from '../supabase/functions/_shared/member-follow-up.ts';
import { findVoiceViolations } from '../supabase/functions/_shared/email-voice.ts';
import { allNotificationChannelKeys, notificationChannelsForType } from '../src/lib/notificationChannels.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tracking = { logId: '11111111-1111-4111-8111-111111111111', unsubscribeUrl: 'https://creatives-takeover.com/unsubscribe?user_id=u&token=t' };
const facts: Record<string, FollowUpFacts> = {
  demo_test: { demo: { projectId: 'p1', demoId: 'd1', title: 'Shop "Lima"', hasTest: true }, icpId: 'i1' },
  demo: { demo: { projectId: 'p1', demoId: 'd1', title: null, hasTest: false }, icpId: 'i1' },
  icp: { icpId: 'i1', tool: 'pmf_lab' },
  tool: { tool: 'pmf_lab', projectTitle: 'Lima Clay' },
  project: { tool: 'directories', projectTitle: 'Lima Clay' },
  nothing: { projectTitle: 'My project' },
};

test('day 3 names the most useful unfinished thing', () => {
  for (const [key, value] of Object.entries(facts)) {
    assert.equal(renderFollowUpEmail({ name: 'Maya' }, 'follow_up_day3', value, tracking).key, key);
  }
  // A title we filled in ourselves is never quoted back.
  assert.doesNotMatch(renderFollowUpEmail({ name: null }, 'follow_up_day3', facts.nothing, tracking).text, /My project/);
});

test('every follow-up keeps the house voice, one tracked link and an unsubscribe link', () => {
  for (const step of FOLLOW_UP_STEPS) for (const value of Object.values(facts)) for (const name of ['Maya Torres', null]) {
    const email = renderFollowUpEmail({ name }, step, value, tracking);
    assert.deepEqual(findVoiceViolations(`${email.subject} ${email.text}`.replace(/https:\S+/g, '')), []);
    assert.equal(email.text.match(/retention_email_id=11111111/g)?.length, 1);
    assert.match(email.html, /unsubscribe\?user_id=u&amp;token=t/);
    assert.ok(email.subject.length < 90);
    assert.doesNotMatch(email.html + email.text, /undefined|null|Hi ,/);
  }
  const html = renderFollowUpEmail({ name: null }, 'follow_up_day3', { projectTitle: '<img src=x>' }, tracking).html;
  assert.doesNotMatch(html, /<img src=x>/);
});

test('the ICP Builder notes are from Javier, and founders are never sent to start an ICP draft', () => {
  for (const step of FOLLOW_UP_STEPS) for (const value of Object.values(facts)) {
    const email = renderFollowUpEmail({ name: 'Maya' }, step, value, tracking);
    const javier = step === 'follow_up_day21';
    assert.equal(email.sender.fromName, javier ? 'Javier from Creatives Takeover' : 'Creatives Takeover Team');
    assert.equal(/Javier/.test(email.html), javier);
    assert.match(email.html, /brand-wallpaper\.jpg/);
    if (step === 'follow_up_day3' && !value.icpId) assert.doesNotMatch(email.text, /icp-builder/);
  }
  assert.equal(renderFollowUpEmail({ name: 'Maya' }, 'follow_up_day3', { tool: 'icp_builder' }, tracking).sender.fromName, 'Creatives Takeover Team');
  for (const projectTitle of ['MimoAI', null]) {
    const email = renderFollowUpEmail({ name: 'Maya' }, 'follow_up_day3', { isBuilder: true, projectTitle }, tracking);
    assert.match(email.text, /icp-builder/);
    assert.equal(email.sender.fromName, 'Javier from Creatives Takeover');
    assert.match(email.html, /email-signature\/javier\.png/);
    assert.match(email.html, /brand-wallpaper\.jpg/);
  }
  const sql = read('supabase/migrations/20261228170000_block_accounts_and_builder_emails.sql');
  assert.match(sql, /p_step <> ''follow_up_day21'' OR p\.user_type = ''builder''/);
});

test('the series is checked again at send, and any return ends it', () => {
  const worker = read('supabase/functions/auth-email-worker/index.ts');
  const send = worker.slice(worker.indexOf('async function sendMemberFollowUp'), worker.indexOf('function sendOne('));
  assert.ok(send.indexOf('member_follow_up_due') < send.indexOf('retention_email_log'));
  assert.match(send, /if \(due !== true\) return \[\];/);
  const sql = read('supabase/migrations/20261228160000_member_follow_ups.sql');
  for (const step of FOLLOW_UP_STEPS) assert.match(sql, new RegExp(`'${step}'`));
  assert.match(sql, /member_last_activity\(p_user_id\)[^\n]*<= previous\.sent_at \+ rule\.grace/);
  assert.match(sql, /unsubscribed/);
});

test('alerts about other people are on by default and can be switched off', () => {
  const sql = read('supabase/migrations/20261228150000_activity_alerts_on_by_default.sql');
  const failClosed = sql.slice(sql.indexOf('p_channel <> ALL'), sql.indexOf('])', sql.indexOf('p_channel <> ALL')));
  const card = read('src/components/NotificationPreferencesCard.tsx');
  for (const key of ['dm_email_enabled', 'connection_request_email_enabled', 'rooms_reply_email_enabled',
    'listing_enquiry_email_enabled', 'investor_match_email_enabled', 'demo_test_email_enabled']) {
    assert.ok(allNotificationChannelKeys().includes(key));
    assert.doesNotMatch(failClosed, new RegExp(key));
    assert.doesNotMatch(card, new RegExp(`${key}: false`));
  }
  assert.match(failClosed, /product_updates/);
  assert.ok(notificationChannelsForType('founder').some((channel) => channel.key === 'demo_test_email_enabled'));
  assert.ok(!notificationChannelsForType('investor').some((channel) => channel.key === 'demo_test_email_enabled'));
  for (const fn of ['send-account-activity-email', 'send-connection-request-email', 'send-dm-notification-email']) {
    const source = read(`supabase/functions/${fn}/index.ts`);
    assert.match(source, /notif_pref_enabled/);
    assert.match(source, /account#notification-preferences/);
  }
});
