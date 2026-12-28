import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { beforeEach } from 'node:test';
import {
  hasShownInterest, hideReelPopup, isReelPopupPage, mayShowReelPopup, recordReelPopupShown,
  REEL_POPUP_GROUP_KEY, reelPopupGroup, resetReelPopupForTests,
} from '../src/lib/reelPopup.ts';
import { REEL_POPUP_KEY, reelPopupSignupProps } from '../src/lib/reelPopupRecord.ts';
import { setAnalyticsConsent } from '../src/lib/consent.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-28T12:00:00Z');

const store = new Map<string, string>();
const storage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); },
  removeItem: (key: string) => { store.delete(key); },
  key: (index: number) => [...store.keys()][index] ?? null,
  get length() { return store.size; },
};
(globalThis as Record<string, unknown>).window = { localStorage: storage, sessionStorage: storage };

beforeEach(() => {
  store.clear();
  resetReelPopupForTests();
});

test('it waits 30 seconds and for a sign of interest', () => {
  assert.equal(hasShownInterest({ seconds: 29, scroll: 1, pages: 5 }), false);
  assert.equal(hasShownInterest({ seconds: 300, scroll: 0.49, pages: 1 }), false);
  assert.equal(hasShownInterest({ seconds: 30, scroll: 0.5, pages: 1 }), true);
  assert.equal(hasShownInterest({ seconds: 30, scroll: 0, pages: 2 }), true);
});

test('it stays off signup, login, legal, enterprise, member pages and unknown routes', () => {
  for (const path of ['/', '/about/', '/newspaper', '/newspaper/some-story', '/startup-pedia/topics/programs', '/pricing']) assert.ok(isReelPopupPage(path), path);
  for (const path of ['/signup', '/sign-up', '/login', '/auth/callback', '/reset-password', '/onboarding', '/start', '/terms', '/privacy-policy', '/cookie-settings',
    '/enterprise', '/enterprise/cohort-tracking', '/demo', '/demo/abc', '/demo-studio/try', '/embed/demo/abc', '/p/shop', '/w/shop', '/profile/maya', '/@maya',
    '/share/x', '/icp-builder', '/subscription-success', '/contact', '/dashboard', '/newspaper/admin/new', '/made-up']) assert.ok(!isReelPopupPage(path), path);
});

test('closing or joining hides it for 30 days; ignoring it allows one more', () => {
  assert.ok(mayShowReelPopup(NOW));
  assert.equal(recordReelPopupShown(NOW), 1);
  assert.ok(mayShowReelPopup(NOW + DAY));
  assert.equal(recordReelPopupShown(NOW + DAY), 2);
  assert.ok(!mayShowReelPopup(NOW + 2 * DAY));
  assert.ok(mayShowReelPopup(NOW + 31 * DAY));
  hideReelPopup('closed', NOW + 31 * DAY);
  assert.ok(!mayShowReelPopup(NOW + 60 * DAY));
  assert.ok(mayShowReelPopup(NOW + 62 * DAY));
});

test('a damaged record never breaks the page', () => {
  store.set(REEL_POPUP_KEY, '{oops');
  assert.ok(mayShowReelPopup(NOW));
});

test('visitors split in half, and the half is stored only with consent', () => {
  assert.equal(reelPopupGroup(() => 0.49), 'popup');
  resetReelPopupForTests();
  assert.equal(reelPopupGroup(() => 0.5), 'none');
  assert.equal(reelPopupGroup(() => 0.1), 'none', 'kept for the visit');
  assert.equal(store.has(REEL_POPUP_GROUP_KEY), false);

  resetReelPopupForTests();
  setAnalyticsConsent('granted');
  assert.equal(reelPopupGroup(() => 0.9), 'none');
  resetReelPopupForTests();
  assert.equal(reelPopupGroup(() => 0.1), 'none', 'kept between visits');
  setAnalyticsConsent('denied');
  assert.equal(store.has(REEL_POPUP_GROUP_KEY), false, 'rejecting removes it');

  resetReelPopupForTests();
  recordReelPopupShown(NOW);
  assert.equal(reelPopupGroup(() => 0.9), 'popup', 'someone who saw it stays in that half');
});

test('a signup within a day is tied to the pop-up', () => {
  assert.deepEqual(reelPopupSignupProps(NOW), {});
  recordReelPopupShown(NOW);
  assert.deepEqual(reelPopupSignupProps(NOW + 1000), { reel_popup: 'shown' });
  hideReelPopup('clicked', NOW + 2000);
  assert.deepEqual(reelPopupSignupProps(NOW + 3000), { reel_popup: 'clicked' });
  assert.deepEqual(reelPopupSignupProps(NOW + 2 * DAY), {});
  assert.match(read('src/lib/analytics.ts'), /captureEvent\('signup_completed', \{[^}]*reelPopupSignupProps\(\)/);
});

test('members never load it, and what it stores is listed on the legal pages', () => {
  assert.match(read('src/App.tsx'), /if \(loading \|\| user\) return null;\n {2}return <ReelPopupHost \/>/);
  const legal = read('src/data/legal.ts');
  assert.match(legal, new RegExp(REEL_POPUP_KEY));
  assert.match(legal, new RegExp(REEL_POPUP_GROUP_KEY));
  assert.match(read('src/lib/consent.ts'), new RegExp(REEL_POPUP_GROUP_KEY));
});
