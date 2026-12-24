import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {
  ATTRIBUTION_STORAGE_KEY,
  buildAuthCallbackUrl,
  captureFirstTouch,
  decodeCarriedTouch,
  getSignupMetadata,
  getDiscoveryTouch,
  persistAttributionAfterAuth,
  resetVisitTouchForTests,
  type AttributionRpcClient,
} from "../src/lib/attribution.ts";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}

const storage = new MemoryStorage();
const replacedUrls: string[] = [];
const withoutConsent = () => storage.removeItem("ct_cookie_consent_v1");

const installBrowser = ({
  href,
  referrer = "",
}: {
  href: string;
  referrer?: string;
}) => {
  const url = new URL(href);
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: storage,
      location: {
        href: url.href,
        origin: url.origin,
        host: url.host,
        hostname: url.hostname,
        pathname: url.pathname,
        search: url.search,
        hash: url.hash,
      },
      history: {
        state: null,
        replaceState: (_state: unknown, _title: string, next: string) => { replacedUrls.push(next); },
      },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { referrer },
  });
  // captureFirstTouch() is gated on analytics consent. These cases exercise the
  // capture logic, so grant it; the gate itself is covered by cookie-consent.test.ts.
  storage.setItem(
    "ct_cookie_consent_v1",
    JSON.stringify({ analytics: "granted", decided_at: new Date().toISOString(), version: 2 }),
  );
};

beforeEach(() => {
  storage.clear();
  replacedUrls.length = 0;
  // Each test is a fresh page load.
  resetVisitTouchForTests();
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
});

test("captures and preserves the first campaign touch", () => {
  installBrowser({
    href: "https://creatives-takeover.com/pricing?utm_source=twitter&utm_medium=social&utm_campaign=launch&email=private@example.com",
    referrer: "https://x.com/some-post?token=private",
  });

  assert.deepEqual(captureFirstTouch(), {
    utm_source: "twitter",
    utm_medium: "social",
    utm_campaign: "launch",
    referrer: "https://x.com/some-post",
    landing_page: "/pricing?utm_source=twitter&utm_medium=social&utm_campaign=launch",
    captured_at: JSON.parse(storage.getItem(ATTRIBUTION_STORAGE_KEY) as string).captured_at,
  });

  installBrowser({ href: "https://creatives-takeover.com/?utm_source=google" });
  assert.equal(captureFirstTouch()?.utm_source, "twitter");
});

test("signup keeps the organic landing page and strips the referral path", () => {
  installBrowser({ href: "https://creatives-takeover.com/build?draft=private", referrer: "https://www.google.co.uk/search?q=private" });
  captureFirstTouch();
  installBrowser({ href: "https://creatives-takeover.com/signup" });
  assert.deepEqual(getDiscoveryTouch(), { first_landing_path: "/build", first_referring_host: "www.google.co.uk", first_touch_channel: "google_organic" });
});

test("an assistant referral stays separate from Google organic", () => {
  installBrowser({ href: "https://creatives-takeover.com/insighta", referrer: "https://gemini.google.com/app/example" });
  assert.equal(getDiscoveryTouch().first_touch_channel, "ai_referral");
});

test("maps ad click identifiers and excludes internal referrers", () => {
  installBrowser({
    href: "https://www.creatives-takeover.com/signup?gclid=abc123",
    referrer: "https://creatives-takeover.com/pricing?secret=value",
  });

  const touch = captureFirstTouch();
  assert.equal(touch?.utm_source, "google");
  assert.equal(touch?.referrer, undefined);
  assert.equal(touch?.landing_page, "/signup");
});

test("migrates legacy PostHog UTMs into signup metadata", () => {
  storage.setItem("ct_posthog_first_touch_utms", JSON.stringify({
    utm_source: "producthunt",
    utm_campaign: "launch_day",
  }));
  installBrowser({ href: "https://creatives-takeover.com/signup" });

  assert.deepEqual(getSignupMetadata(), {
    utm_source: "producthunt",
    utm_campaign: "launch_day",
    landing_page: "/signup",
  });
});

test("persists direct attribution and never rejects authentication", async () => {
  installBrowser({ href: "https://creatives-takeover.com/signup" });
  captureFirstTouch();

  let capturedArgs: Record<string, unknown> | null = null;
  const client: AttributionRpcClient = {
    rpc: async (fn, args) => {
      assert.equal(fn, "capture_my_attribution");
      capturedArgs = args;
      return { error: null };
    },
  };
  await persistAttributionAfterAuth(client);
  assert.equal(capturedArgs?.p_utm_source, null);
  assert.equal(capturedArgs?.p_landing_page, "/signup");

  await assert.doesNotReject(() => persistAttributionAfterAuth({
    rpc: async () => { throw new Error("offline"); },
  }));
});

test("a Google sign-in keeps the page the visitor arrived on, without storing it", async () => {
  // Landing: a visitor from a LinkedIn post, no cookie consent.
  installBrowser({ href: "https://creatives-takeover.com/icp-builder?utm_campaign=dec", referrer: "https://www.linkedin.com/" });
  withoutConsent();
  const redirectTo = buildAuthCallbackUrl();
  assert.match(redirectTo, /^https:\/\/creatives-takeover\.com\/auth\/callback\?ft=[A-Za-z0-9_-]+$/);

  // Back from Google: a new page load whose referrer is Google's sign-in page.
  resetVisitTouchForTests();
  installBrowser({ href: `${redirectTo}&code=abc`, referrer: "https://accounts.google.com/" });
  withoutConsent();
  const calls: Array<Record<string, unknown>> = [];
  await persistAttributionAfterAuth({ rpc: async (_fn, args) => { calls.push(args); return { error: null }; } });
  assert.equal(calls[0]?.p_landing_page, "/icp-builder?utm_campaign=dec");
  assert.equal(calls[0]?.p_referrer, "https://www.linkedin.com/");
  assert.equal(calls[0]?.p_utm_campaign, "dec");
  // The carried value leaves the address bar; the auth code stays.
  assert.deepEqual(replacedUrls, ["/auth/callback?code=abc"]);
  assert.equal(storage.getItem(ATTRIBUTION_STORAGE_KEY), null);
});

test("a callback without a carried touch records nothing rather than the sign-in page", async () => {
  installBrowser({ href: "https://creatives-takeover.com/auth/callback?code=abc", referrer: "https://www.linkedin.com/" });
  withoutConsent();
  assert.equal(captureFirstTouch(), null);
  // Later pages of the same load do not invent a landing page either.
  installBrowser({ href: "https://creatives-takeover.com/onboarding" });
  withoutConsent();
  const calls: Array<Record<string, unknown>> = [];
  await persistAttributionAfterAuth({ rpc: async (_fn, args) => { calls.push(args); return { error: null }; } });
  assert.equal(calls.length, 0);
});

test("with consent, the callback stores the carried touch, never /auth/callback", () => {
  installBrowser({ href: "https://creatives-takeover.com/pricing", referrer: "https://news.ycombinator.com/item?id=1" });
  const redirectTo = buildAuthCallbackUrl();
  // A different browser profile could have no stored touch; the carried one fills it.
  storage.removeItem(ATTRIBUTION_STORAGE_KEY);
  resetVisitTouchForTests();
  installBrowser({ href: redirectTo, referrer: "https://accounts.google.com/" });
  const touch = captureFirstTouch();
  assert.equal(touch?.landing_page, "/pricing");
  assert.equal(touch?.referrer, "https://news.ycombinator.com/item");
  assert.equal(JSON.parse(storage.getItem(ATTRIBUTION_STORAGE_KEY) as string).landing_page, "/pricing");
});

test("sign-in pages are never a referrer, on any page", () => {
  installBrowser({ href: "https://creatives-takeover.com/", referrer: "https://accounts.google.com/" });
  assert.equal(captureFirstTouch()?.referrer, undefined);
});

test("a tampered, oversized or callback-only carried touch is ignored", () => {
  assert.equal(decodeCarriedTouch("not-base64!!"), null);
  assert.equal(decodeCarriedTouch("e30"), null); // {}
  assert.equal(decodeCarriedTouch("a".repeat(2_001)), null);
  const callbackOnly = Buffer.from(JSON.stringify({ landing_page: "/auth/callback" })).toString("base64url");
  assert.equal(decodeCarriedTouch(callbackOnly), null);
  const injected = Buffer.from(JSON.stringify({ landing_page: "/x", referrer: 42, evil: "<script>" })).toString("base64url");
  assert.deepEqual(decodeCarriedTouch(injected), { landing_page: "/x" });
});

test("without consent, a sign-up is still credited to its channel and nothing is stored", async () => {
  installBrowser({
    href: "https://creatives-takeover.com/?utm_source=x&utm_medium=social",
    referrer: "https://t.co/abc",
  });
  storage.removeItem("ct_cookie_consent_v1");

  assert.equal(captureFirstTouch()?.utm_source, "x");
  // The visitor browses on: the landing page stays the one they arrived on.
  installBrowser({ href: "https://creatives-takeover.com/pricing" });
  storage.removeItem("ct_cookie_consent_v1");
  const metadata = getSignupMetadata();
  assert.equal(metadata.utm_source, "x");
  assert.equal(metadata.utm_medium, "social");
  assert.equal(metadata.signup_referrer, "https://t.co/abc");
  assert.equal(metadata.landing_page, "/?utm_source=x&utm_medium=social");

  const calls: Array<Record<string, unknown>> = [];
  const client: AttributionRpcClient = { rpc: async (_fn, args) => { calls.push(args); return { error: null }; } };
  await persistAttributionAfterAuth(client);
  assert.equal(calls[0]?.p_utm_source, "x");
  assert.equal(calls[0]?.p_referrer, "https://t.co/abc");

  // Nothing about the visit was written to the device.
  assert.equal(storage.getItem(ATTRIBUTION_STORAGE_KEY), null);
});
