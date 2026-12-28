import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { firstName, renderWelcomeEmail } from '../supabase/functions/_shared/welcome-email.ts';
import { findVoiceViolations } from '../supabase/functions/_shared/email-voice.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const member = { name: 'Maya Torres', username: 'maya_torres', founderNumber: 512 };

test('the welcome email keeps the house voice, with or without a name', () => {
  for (const who of [member, { name: null, username: null, founderNumber: null }]) {
    const email = renderWelcomeEmail(who);
    assert.deepEqual(findVoiceViolations(`${email.subject} ${email.text}`), []);
    assert.ok(email.subject.length < 60);
    assert.doesNotMatch(email.html + email.text, /undefined|null|Hi ,/);
  }
});

test('names are used only when they look like one, and are escaped', () => {
  assert.equal(firstName('Maya Torres'), 'Maya');
  assert.equal(firstName('José'), 'José');
  for (const odd of ['maya@x.com', 'user123', '<b>x</b>', '', null]) assert.equal(firstName(odd), null);
  assert.doesNotMatch(renderWelcomeEmail({ ...member, name: '<script>alert(1)</script>' }).html, /<script>/);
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
