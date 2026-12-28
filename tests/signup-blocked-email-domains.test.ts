import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CONFIRMATION_LINK_USED,
  isUsedOrExpiredLinkError,
  mapSignUpError,
  SIGNUP_EMAIL_BLOCKED,
  SIGNUP_EMAIL_BLOCKED_CODE,
} from "../src/lib/authErrors.ts";

test("a used or expired confirmation link is recognised in both forms Supabase reports it", () => {
  // Fragment from /verify after the token was consumed (seen in auth logs 2026-12-22).
  assert.equal(isUsedOrExpiredLinkError({ code: "otp_expired", message: "Email link is invalid or has expired" }), true);
  // verifyOtp on our callback with a spent token_hash.
  assert.equal(isUsedOrExpiredLinkError({ message: "Token has expired or is invalid" }), true);
  assert.equal(isUsedOrExpiredLinkError({ code: "access_denied", message: "User denied access" }), false);
  assert.equal(isUsedOrExpiredLinkError({}), false);
  assert.match(CONFIRMATION_LINK_USED, /sign in/i);
});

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

test("test accounts are refused, people whose name contains the word are not", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261228170000_block_accounts_and_builder_emails.sql", import.meta.url), "utf8");
  const [name, domain] = [...sql.matchAll(/~ '(\(\^\|[^']+)'/g)].map((match) => new RegExp(match[1]));
  const isTest = (email: string) => name.test(email.split("@")[0]) || domain.test(email.split("@")[1]);
  for (const email of ["test@gmail.com", "test123@gmail.com", "maya+test@gmail.com", "icp.e2e.1@x.com", "a@example.com", "a@b.mailosaur.net", "a@site.test"]) assert.ok(isTest(email), email);
  for (const email of ["contessa@gmail.com", "latest.news@x.com", "protest@x.org", "testa@gmail.com", "maya@testimonial.com", "a@latest.com"]) assert.ok(!isTest(email), email);
  // Blocked people's addresses are added in the database, never in the repo.
  assert.doesNotMatch(sql, /block_account\('(?!someone@x\.com)/);
});

test("enforcement runs before the account row exists and fails open on lookup errors", () => {
  assert.match(migration, /BEFORE INSERT ON auth\.users/);
  assert.match(migration, /EXCEPTION WHEN OTHERS THEN\s+v_blocked := false;/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.is_blocked_signup_email\(text\) TO anon, authenticated, service_role;/);
  assert.match(migration, /REVOKE ALL ON TABLE public\.signup_blocked_email_domains FROM anon, authenticated;/);
});
