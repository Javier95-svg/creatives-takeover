/**
 * Rules for the reel pop-up shown to signed-out visitors (docs/reel-popup.md).
 * It asks once a visitor has shown interest: 30 seconds with the page in view,
 * plus half a page scrolled or a second page opened. Import-light so Node tests
 * can load it.
 */
import { hasAnalyticsConsent } from './consent.ts';
import { REEL_POPUP_KEY } from './reelPopupRecord.ts';
import { getSafeLocalStorage } from './safeStorage.ts';

export const REEL_POPUP_ID = 'reel_popup';
/** Cleared when a visitor rejects analytics (consent.ts). */
export const REEL_POPUP_GROUP_KEY = 'ct_reel_popup_group_v1';

/** Share of eligible visitors who see it. 1 = everyone, 0 = switched off. */
export const REEL_POPUP_SHARE = 0.5;
export const REEL_POPUP_SECONDS = 30;
export const REEL_POPUP_SCROLL = 0.5;
export const REEL_POPUP_QUIET_DAYS = 30;
export const REEL_POPUP_MAX_SHOWS = 2;
const DAY_MS = 86_400_000;

export type ReelPopupGroup = 'popup' | 'none';

interface ReelPopupRecord {
  shown: number[];
  hiddenUntil?: number;
  clickedAt?: number;
}

/**
 * Pages about Creatives Takeover or its content. Everything else is left alone:
 * signup and login, checkout, onboarding, legal, enterprise, forms, working
 * tools and the /demo tour with their own signup step, and members' public pages.
 */
const PAGES = new Set([
  '/', '/about', '/pricing', '/for-founders', '/build', '/founder-id', '/faq', '/resources', '/startup-guide',
  '/startup-pedia', '/mentorship', '/rooms', '/marketplace', '/co-founder', '/investors', '/podcast',
  '/newspaper', '/demo-studio', '/launches', '/directories', '/pmf-lab', '/tech-stack', '/mvp-builder',
  '/waitlist', '/go-to-market', '/vc-search', '/accelerator-hunt', '/pitch-deck-analyzer', '/insighta',
]);
const SECTIONS = ['/startup-pedia/', '/newspaper/'];
const NOT_IN_SECTIONS = ['/newspaper/admin'];

export function isReelPopupPage(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (PAGES.has(path)) return true;
  return SECTIONS.some((prefix) => path.startsWith(prefix)) && !NOT_IN_SECTIONS.some((prefix) => path.startsWith(prefix));
}

export function hasShownInterest(visit: { seconds: number; scroll: number; pages: number }): boolean {
  return visit.seconds >= REEL_POPUP_SECONDS && (visit.scroll >= REEL_POPUP_SCROLL || visit.pages >= 2);
}

// Used when storage is blocked: the limits then hold for this page load.
let memory: ReelPopupRecord = { shown: [] };

function read(): ReelPopupRecord {
  try {
    const value = JSON.parse(String(getSafeLocalStorage().getItem(REEL_POPUP_KEY) ?? 'null')) as Partial<ReelPopupRecord> | null;
    if (value && Array.isArray(value.shown)) return { ...value, shown: value.shown.filter((at) => typeof at === 'number') };
  } catch {
    // Unreadable record: start again.
  }
  return memory;
}

function write(record: ReelPopupRecord) {
  memory = record;
  try {
    getSafeLocalStorage().setItem(REEL_POPUP_KEY, JSON.stringify(record));
  } catch {
    // Storage blocked; `memory` still holds.
  }
}

/** False while it is hidden, or after two showings in 30 days. */
export function mayShowReelPopup(now = Date.now()): boolean {
  const record = read();
  if ((record.hiddenUntil ?? 0) > now) return false;
  return record.shown.filter((at) => now - at < REEL_POPUP_QUIET_DAYS * DAY_MS).length < REEL_POPUP_MAX_SHOWS;
}

export function recordReelPopupShown(now = Date.now()): number {
  const record = read();
  const shown = [...record.shown.filter((at) => now - at < REEL_POPUP_QUIET_DAYS * DAY_MS), now];
  write({ ...record, shown });
  return shown.length;
}

/** Closed or clicked: stay away for 30 days. */
export function hideReelPopup(reason: 'closed' | 'clicked', now = Date.now()) {
  write({ ...read(), hiddenUntil: now + REEL_POPUP_QUIET_DAYS * DAY_MS, ...(reason === 'clicked' ? { clickedAt: now } : {}) });
}

let visitGroup: ReelPopupGroup | null = null;

/**
 * Half of eligible visitors see it, half do not, so its effect can be measured.
 * Someone who has already seen it stays in that half. Otherwise the half is
 * kept on the device only with analytics consent, and for this visit without.
 */
export function reelPopupGroup(random: () => number = Math.random): ReelPopupGroup {
  if (REEL_POPUP_SHARE >= 1) return 'popup';
  if (REEL_POPUP_SHARE <= 0) return 'none';
  if (read().shown.length > 0) return 'popup';
  if (visitGroup) return visitGroup;
  const consent = hasAnalyticsConsent();
  const stored = consent ? getSafeLocalStorage().getItem(REEL_POPUP_GROUP_KEY) : null;
  visitGroup = stored === 'popup' || stored === 'none' ? stored : random() < REEL_POPUP_SHARE ? 'popup' : 'none';
  if (consent) {
    try {
      getSafeLocalStorage().setItem(REEL_POPUP_GROUP_KEY, visitGroup);
    } catch {
      // Kept for this visit only.
    }
  }
  return visitGroup;
}

/** Test hook: a fresh page load. */
export function resetReelPopupForTests() {
  memory = { shown: [] };
  visitGroup = null;
}
