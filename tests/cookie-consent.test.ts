import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// ─── Source-level: the gate is present at every entry point ──────────────────

test('without consent PostHog only counts visits cookieless; everything that stores or identifies stays gated', () => {
  const source = read('../src/lib/analytics.ts');

  assert.match(source, /import \{ hasAnalyticsConsent, onConsentChange \} from '@\/lib\/consent'/);

  // PostHog loads for everyone, cookieless until the visitor accepts.
  const initPosthog = source.slice(source.indexOf('export const initPosthog'), source.indexOf('export const bootstrapPosthog'));
  assert.match(initPosthog, /cookieless_mode: 'on_reject'/);
  assert.match(initPosthog, /applyPosthogConsent\(posthogClient\);\s*registerFirstTouchUtms\(\)/);
  // Recorded clicks and interactions are dropped without consent.
  assert.match(initPosthog, /!hasAnalyticsConsent\(\) && CONSENT_ONLY_EVENTS\.has\(captureResult\.event\)/);
  assert.match(source, /CONSENT_ONLY_EVENTS = new Set\(\['\$autocapture'/);

  // Undecided or rejected: opted out, which on_reject turns into cookieless.
  const apply = source.slice(source.indexOf('const applyPosthogConsent'), source.indexOf('export const initPosthog'));
  assert.match(apply, /if \(hasAnalyticsConsent\(\)\) \{\s*if \(client\.get_explicit_consent_status\(\) !== 'granted'\) client\.opt_in_capturing/);
  // Re-applied on every load: it sends the first pageview of a cookieless page load.
  assert.match(apply, /\} else \{\s*client\.opt_out_capturing\(\);/);

  // A rejecting visitor never rehydrates a previous session's queued events.
  const bootstrap = source.slice(source.indexOf('export const bootstrapPosthog'), source.indexOf('export const bootstrapPosthog') + 400);
  assert.match(bootstrap, /if \(hasAnalyticsConsent\(\)\) restoreDurableEventOutbox\(\)/);

  // Without consent an event goes to PostHog only: no Amplitude, no durable outbox.
  const captureEvent = source.slice(source.indexOf('export const captureEvent'), source.indexOf('export const identify'));
  const unconsented = captureEvent.slice(captureEvent.indexOf('if (!hasAnalyticsConsent())'), captureEvent.indexOf('restoreDurableEventOutbox()'));
  assert.ok(unconsented.length > 0);
  assert.doesNotMatch(unconsented, /captureAmplitudeEvent|persistDurableEvent/);

  const identify = source.slice(source.indexOf('export const identify'), source.indexOf('export const captureAuthenticatedEvent'));
  assert.match(identify, /!hasAnalyticsConsent\(\)/);

  const amplitude = source.slice(source.indexOf('export const initAmplitudeWithUser'), source.indexOf('export const initAmplitudeWithUser') + 200);
  assert.match(amplitude, /!hasAnalyticsConsent\(\)/);

  const guestRecording = source.slice(source.indexOf('export const recordGuestSession'), source.indexOf('export const onPosthogReady'));
  assert.match(guestRecording, /if \(!hasAnalyticsConsent\(\)\) return/);

  // Withdrawing consent resets the identity first, then goes cookieless.
  assert.match(source, /onConsentChange\(\(status\) => \{[\s\S]*?teardownAnalyticsVendors\(\)/);
  const teardown = source.slice(source.indexOf('const teardownAnalyticsVendors'), source.indexOf('const teardownAnalyticsVendors') + 600);
  assert.ok(teardown.indexOf('resetAnalyticsIdentity()') < teardown.indexOf('applyPosthogConsent'), 'reset must precede the cookieless switch');
});

test('first-touch attribution is gated before it writes', () => {
  const source = read('../src/lib/attribution.ts');
  assert.match(source, /from "\.\/consent\.ts"/);

  const capture = source.slice(source.indexOf('export function captureFirstTouch'), source.indexOf('/** The stored first touch'));
  assert.ok(
    capture.indexOf('hasAnalyticsConsent') < capture.indexOf('safeGet()'),
    'consent gate must come before the first storage read/write',
  );
  // Without consent the touch lives in memory only: no storage read or write.
  const unconsented = capture.slice(capture.indexOf('if (!hasAnalyticsConsent())'), capture.indexOf('const existing = safeGet()'));
  assert.match(unconsented, /return resolveVisitTouch\(false\)/);
  assert.doesNotMatch(unconsented, /safeGet|safeSet|localStorage|readLegacyPosthogUtms/);
  // The in-memory path reads the legacy stored UTMs only when asked to (consent).
  assert.match(source, /withLegacyUtms \? readLegacyPosthogUtms\(\) : \{\}/);
  const resolve = source.slice(source.indexOf('const resolveVisitTouch'), source.indexOf('export function captureFirstTouch'));
  assert.doesNotMatch(resolve, /safeGet|safeSet|localStorage/);
});

test('the CSP allows only the analytics we actually load', () => {
  const vercel = read('../vercel.json');
  // The Privacy Policy names PostHog, Amplitude and Vercel; anything else would be undeclared.
  assert.match(read('../src/pages/PrivacyPolicy.tsx'), /PostHog and Amplitude store an identifier[\s\S]*?Vercel Web Analytics/);
  for (const host of ['googletagmanager', 'google-analytics', 'analytics.google', 'doubleclick', 'contentsquare', 'umami', 'cdn.amplitude', 'eu.posthog', 'app.posthog', 'api.posthog']) {
    assert.ok(!vercel.includes(host), `${host} is not loaded and should not be allowed`);
  }
  assert.match(vercel, /connect-src[^;]*https:\/\/e\.creatives-takeover\.com/);
});

test('Vercel Analytics only mounts once consent is granted', () => {
  const source = read('../src/App.tsx');
  assert.match(source, /analyticsConsent === 'granted' && \(\s*<Suspense fallback=\{null\}>\s*<Analytics \/>/);
});

test('accepting takes effect without a reload, and undecided visitors are still counted', () => {
  const source = read('../src/main.tsx');
  assert.match(source, /onConsentChange\(\(status\) => \{\s*if \(status === 'granted'\) start\(\)/);
  // Undecided visitors are counted, and their landing page is held in memory.
  assert.match(source, /if \(hasAnalyticsConsent\(\)\) start\(\);\s*else \{[\s\S]*?captureFirstTouch\(\);\s*bootstrapPosthog\(\);/);
});

test('banner is non-modal, links to the privacy policy, and only reports accepts', () => {
  const source = read('../src/components/consent/CookieConsentBanner.tsx');

  assert.match(source, /role="region"/);
  assert.doesNotMatch(source, /role="dialog"/);
  // A Radix dialog would trap focus and become a centered modal on desktop.
  assert.doesNotMatch(source, /from ['"][^'"]*bottom-sheet['"]|DialogContent/);
  assert.match(source, /to="\/privacy-policy"/);
  assert.match(source, /Reject All/);
  assert.match(source, /Accept All/);
  assert.match(source, /z-\[70\]/);
  assert.match(source, /env\(safe-area-inset-bottom,0px\)/);

  // A *_rejected or *_shown event would be dropped by the gate itself.
  assert.match(source, /cookie_consent_accepted/);
  assert.doesNotMatch(source, /cookie_consent_rejected|cookie_consent_shown/);
});

// ─── Runtime: consent.ts is React-free and directly importable ───────────────

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
}

const local = new MemoryStorage();
const session = new MemoryStorage();

Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { localStorage: local, sessionStorage: session },
});

const {
  getAnalyticsConsent, getConsentDecision, hasAnalyticsConsent, setAnalyticsConsent, clearAnalyticsConsent, onConsentChange,
  openCookieSettings, onCookieSettingsRequest, CONSENT_STORAGE_KEY, CONSENT_VERSION, CONSENT_MAX_AGE_DAYS,
} = await import('../src/lib/consent.ts');

beforeEach(() => {
  local.clear();
  session.clear();
  clearAnalyticsConsent();
  local.clear();
});

test('undecided visitors are not consented', () => {
  assert.equal(getAnalyticsConsent(), 'unknown');
  assert.equal(hasAnalyticsConsent(), false);
});

test('a decision round-trips through storage', () => {
  setAnalyticsConsent('granted');
  assert.equal(hasAnalyticsConsent(), true);
  assert.match(local.getItem(CONSENT_STORAGE_KEY) as string, /"analytics":"granted"/);

  setAnalyticsConsent('denied');
  assert.equal(hasAnalyticsConsent(), false);
});

test('rejecting purges the event outbox and stored attribution', () => {
  session.setItem('ct_analytics_event_outbox_v1', '[{"eventName":"x"}]');
  local.setItem('ct_first_touch_v1', '{"utm_source":"twitter"}');
  local.setItem('ct_posthog_first_touch_utms', '{"utm_source":"twitter"}');
  local.setItem('ph_phc_abc_posthog', '{"distinct_id":"1"}');

  setAnalyticsConsent('denied');

  assert.equal(session.getItem('ct_analytics_event_outbox_v1'), null);
  assert.equal(local.getItem('ct_first_touch_v1'), null);
  assert.equal(local.getItem('ct_posthog_first_touch_utms'), null);
  assert.equal(local.getItem('ph_phc_abc_posthog'), null);
});

test('listeners are notified and can unsubscribe', () => {
  const seen: string[] = [];
  const off = onConsentChange((status) => seen.push(status));

  setAnalyticsConsent('granted');
  setAnalyticsConsent('denied');
  off();
  setAnalyticsConsent('granted');

  assert.deepEqual(seen, ['granted', 'denied']);
});

test('a corrupt record is treated as undecided rather than consented', () => {
  local.setItem(CONSENT_STORAGE_KEY, 'not json');
  assert.equal(getAnalyticsConsent(), 'unknown');
});

test('a decision under an older policy, or over 12 months old, is asked again but remembered', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  local.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: 'granted', decided_at: daysAgo(1), version: 1 }));
  assert.equal(getAnalyticsConsent(), 'unknown');
  assert.equal(hasAnalyticsConsent(), false);
  // The banner uses the old decision to say why it is asking again.
  assert.equal(getConsentDecision()?.status, 'granted');

  local.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: 'granted', decided_at: daysAgo(CONSENT_MAX_AGE_DAYS + 1), version: CONSENT_VERSION }));
  assert.equal(getAnalyticsConsent(), 'unknown');

  local.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: 'granted', decided_at: daysAgo(CONSENT_MAX_AGE_DAYS - 1), version: CONSENT_VERSION }));
  assert.equal(getAnalyticsConsent(), 'granted');

  setAnalyticsConsent('denied');
  assert.match(local.getItem(CONSENT_STORAGE_KEY) as string, new RegExp(`"version":${CONSENT_VERSION}`));
  clearAnalyticsConsent();
  assert.equal(getConsentDecision(), null);
});

test('Cookie settings is a page linked from the footer and account settings, and the banner can still be reopened', () => {
  let opened = 0;
  const off = onCookieSettingsRequest(() => { opened += 1; });
  openCookieSettings();
  off();
  openCookieSettings();
  assert.equal(opened, 1);

  const banner = read('../src/components/consent/CookieConsentBanner.tsx');
  assert.match(banner, /onCookieSettingsRequest\(\(\) => setSettingsOpen\(true\)\)/);
  // Both choices carry the same weight.
  const buttons = [...banner.matchAll(/<Button\s+variant="(\w+)"\s+onClick=\{(accept|reject)\}\s+className="([^"]+)"/g)];
  assert.equal(buttons.length, 2);
  assert.equal(buttons[0][1], buttons[1][1]);
  assert.equal(buttons[0][3], buttons[1][3]);

  assert.match(read('../src/components/Footer.tsx'), /to="\/cookie-settings"[^>]*>\s*Cookie settings/);
  assert.match(read('../src/pages/DashboardSettingsPage.tsx'), /to="\/cookie-settings"/);
  assert.match(read('../src/App.tsx'), /<Route path="\/cookie-settings" element=\{<CookieSettings \/>\} \/>/);

  // The page offers both choices with the same weight, as the banner does.
  const page = read('../src/pages/CookieSettings.tsx');
  const choices = [...page.matchAll(/<Button\s+variant="(\w+)"\s+onClick=\{\(\) => choose\("(granted|denied)"\)\}\s+className="([^"]+)"/g)];
  assert.deepEqual(choices.map((match) => match[2]), ['granted', 'denied']);
  assert.equal(choices[0][1], choices[1][1]);
  assert.equal(choices[0][3], choices[1][3]);
  assert.match(page, /setAnalyticsConsent\(status\)/);
  assert.match(page, /useAnalyticsConsent\(\)/);
});

test('the privacy policy carries the Art. 12/13 signals a scanner looks for', () => {
  const policy = read('../src/pages/PrivacyPolicy.tsx');
  assert.match(policy, /right to lodge a complaint with a data protection supervisory authority/);
  assert.match(policy, /Information Commissioner&apos;s Office/);
  assert.match(policy, /within one month of receiving your request/);
  assert.match(policy, /Creatives Takeover Ltd is the controller/);
  // Withdrawing consent must be reachable from the served HTML, not only from JS.
  assert.match(policy, /<LegalSection id="cookies"[\s\S]*?to="\/cookie-settings"/);
  assert.match(read('../scripts/generate-prerendered-pages.mjs'), /href: "\/privacy-policy#cookies", label: "Cookie settings"/);
  // The page is a control, kept out of search but reachable by the SPA rewrite.
  assert.match(read('../src/components/RouteRobots.tsx'), /"\/cookie-settings",/);
  assert.match(read('../vercel.json'), /\|cookie-settings\|/);
});
