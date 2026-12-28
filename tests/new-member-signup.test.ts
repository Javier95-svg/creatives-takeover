import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isNewMemberSignIn, isRecentSignup } from '../src/lib/newMember.ts';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

test('a first sign-in counts as a signup from the account dates alone', () => {
  // Google or LinkedIn: created and confirmed seconds before.
  assert.equal(isNewMemberSignIn({ created_at: ago(0.001), email_confirmed_at: ago(0.001) }, NOW), true);
  // Email confirmed three days after signing up.
  assert.equal(isNewMemberSignIn({ created_at: ago(72), email_confirmed_at: ago(0.1) }, NOW), true);
});

test('an existing member signing in is never a new signup', () => {
  assert.equal(isNewMemberSignIn({ created_at: ago(900), email_confirmed_at: ago(899) }, NOW), false);
  assert.equal(isNewMemberSignIn({ created_at: ago(900), email_confirmed_at: null }, NOW), false);
  assert.equal(isNewMemberSignIn({ created_at: 'not a date' }, NOW), false);
  assert.equal(isNewMemberSignIn({}, NOW), false);
  assert.equal(isRecentSignup(ago(25), NOW), false);
});

test('signup_completed does not depend on the browser signup marker', () => {
  const auth = readFileSync(new URL('../src/contexts/AuthContext.tsx', import.meta.url), 'utf8');
  const gate = auth.slice(auth.indexOf('const signupIntentMethod = consumeSignupIntent();'), auth.indexOf('trackSignupCompleted({'));
  assert.match(gate, /if \(isNewMemberSignIn\(signedInUser\)\) \{/);
  assert.doesNotMatch(gate, /if \(signupIntentMethod/);
  assert.match(gate, /signup_completed_tracked_\$\{userId\}/);
});
