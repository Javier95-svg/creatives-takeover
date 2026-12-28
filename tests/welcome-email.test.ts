import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { firstName, nextWelcomeDesign, renderWelcomeEmail, TEAM, WELCOME_DESIGNS } from '../supabase/functions/_shared/welcome-email.ts';
import { findVoiceViolations } from '../supabase/functions/_shared/email-voice.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const member = { name: 'Maya Torres', username: 'maya_torres', founderNumber: 512 };
const tracking = { logId: '11111111-1111-4111-8111-111111111111', unsubscribeUrl: 'https://creatives-takeover.com/unsubscribe?user_id=u&token=t' };

test('the welcome email keeps the house voice, with or without a name', () => {
  for (const design of WELCOME_DESIGNS) for (const who of [member, { name: null, username: null, founderNumber: null }]) {
    const email = renderWelcomeEmail(who, design, tracking);
    // The privacy policy promises an unsubscribe link in every such email.
    assert.match(email.html, /unsubscribe\?user_id=u&amp;token=t/);
    assert.match(email.text, /unsubscribe\?user_id=u&token=t/);
    // Every link back is tied to this send, or the designs cannot be compared.
    for (const url of email.text.match(/https:\S+utm_\S+/g) ?? assert.fail('no link')) assert.match(url, /retention_email_id=11111111/);
    assert.deepEqual(findVoiceViolations(`${email.subject} ${email.text}`.replace(/https:\S+/g, '')), []);
    assert.ok(email.subject.length < 60);
    assert.doesNotMatch(email.html + email.text, /undefined|null|Hi ,/);
  }
});

test('names are used only when they look like one, and are escaped', () => {
  assert.equal(firstName('Maya Torres'), 'Maya');
  assert.equal(firstName('José'), 'José');
  for (const odd of ['maya@x.com', 'user123', '<b>x</b>', '', null]) assert.equal(firstName(odd), null);
  for (const design of WELCOME_DESIGNS) {
    assert.doesNotMatch(renderWelcomeEmail({ ...member, name: '<script>alert(1)</script>' }, design, tracking).html, /<script>/);
  }
});

test('the designs take turns, and only builders get the one that opens ICP Builder', () => {
  const sent: string[] = [];
  for (let i = 0; i < 9; i += 1) sent.push(nextWelcomeDesign(sent, 'builder'));
  assert.deepEqual(sent.slice(0, 5), [...WELCOME_DESIGNS, 'note']);
  for (const type of ['founder', null, undefined]) {
    assert.equal(nextWelcomeDesign(['note', 'paths', 'founder_id', 'note'], type), 'paths');
  }
  assert.equal(nextWelcomeDesign(['note', 'paths', 'founder_id', 'note'], 'builder'), 'first_step');
});

test('welcomes come from the team, on the brand wallpaper', () => {
  assert.equal(TEAM.fromName, 'Creatives Takeover Team');
  for (const design of WELCOME_DESIGNS) {
    const email = renderWelcomeEmail(member, design, tracking);
    assert.doesNotMatch(email.html + email.text, /Javier|\bI\b(?! (have|want|already))/);
    for (const [, file] of email.html.matchAll(/creatives-takeover\.com\/(email-signature\/[\w.-]+)/g)) {
      assert.ok(existsSync(new URL(`../public/${file}`, import.meta.url)), file);
    }
    assert.doesNotMatch(email.html, /brand-header/); // Removed 2026-12-28: the wallpaper is enough.
    assert.match(email.html, /brand-wallpaper\.jpg/);
  }
});

test('it is queued once, on confirmation, and can never block a signup', () => {
  const sql = read('supabase/migrations/20261228140000_member_welcome_email.sql');
  assert.match(sql, /AFTER INSERT OR UPDATE OF email_confirmed_at ON auth\.users/);
  assert.match(sql, /TG_OP = 'UPDATE' AND OLD\.email_confirmed_at IS NOT NULL THEN\s+RETURN NEW;/);
  assert.match(sql, /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
  const worker = read('supabase/functions/auth-email-worker/index.ts');
  assert.match(worker, /row\.email_action_type === WELCOME_EMAIL_TYPE\) return sendMemberWelcome\(row, db\)/);
});

test('the username rule in the database accepts what the signup form accepts', () => {
  const sql = read('supabase/migrations/20261228130000_username_allows_underscores.sql');
  const rule = new RegExp(sql.match(/CHECK \(username ~ '([^']+)'\)/)![1]);
  for (const ok of ['daniel_vahab', 'maya_hq', 'founder_123', 'JavierForge', 'a__b']) assert.match(ok, rule);
  for (const bad of ['_maya', 'maya_', 'maya-t', 'maya t', '']) assert.doesNotMatch(bad, rule);
});

test('the unsubscribe page can read the reply to its request', () => {
  const source = read('supabase/functions/email-sequences/index.ts');
  const handler = source.slice(source.indexOf('async function handleUnsubscribe'), source.indexOf('serve(async'));
  assert.match(handler, /const headers = \{[^}]*\.\.\.corsHeaders/);
  assert.equal(handler.match(/new Response\(/g)?.length, handler.match(/headers( \}|,\s*\})/g)?.length);
});
