import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { mapSignUpError, SIGNUP_EMAIL_BLOCKED, SIGNUP_EMAIL_BLOCKED_CODE } from "../src/lib/authErrors.ts";

const migration = readFileSync(
  new URL("../supabase/migrations/20261224090000_block_disposable_signup_emails.sql", import.meta.url),
  "utf8",
);

test("a refused throwaway domain explains itself instead of a generic failure", () => {
  const error = { name: "AuthApiError", message: SIGNUP_EMAIL_BLOCKED, status: 422, code: SIGNUP_EMAIL_BLOCKED_CODE };
  assert.equal(mapSignUpError(error as never), SIGNUP_EMAIL_BLOCKED);
  // What Auth returns when the auth.users trigger refuses the row (seen live on 2026-12-24).
  const fromTrigger = { name: "AuthApiError", message: "signup_email_domain_blocked", status: 500, code: "23514" };
  assert.equal(mapSignUpError(fromTrigger as never), SIGNUP_EMAIL_BLOCKED);
  // Its wording must not trip the "already registered" branch.
  assert.doesNotMatch(SIGNUP_EMAIL_BLOCKED.toLowerCase(), /already|registered|exists/);
});

test("the blocklist covers the domain used on 2026-12-23 and well-known throwaway inboxes", () => {
  for (const domain of ["archxry.biz.id", "mailinator.com", "yopmail.com", "guerrillamail.com"]) {
    assert.ok(migration.includes(`'${domain}'`), `${domain} should be blocked`);
  }
});

test("the blocklist never includes mainstream mail providers", () => {
  for (const domain of ["gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "proton.me", "protonmail.com"]) {
    assert.ok(!migration.includes(`'${domain}'`), `${domain} must not be blocked`);
  }
});

test("enforcement runs before the account row exists and fails open on lookup errors", () => {
  assert.match(migration, /BEFORE INSERT ON auth\.users/);
  assert.match(migration, /EXCEPTION WHEN OTHERS THEN\s+v_blocked := false;/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.is_blocked_signup_email\(text\) TO anon, authenticated, service_role;/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.signup_blocked_email_domains FROM anon, authenticated;/);
});
