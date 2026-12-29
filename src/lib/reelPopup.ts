/**
 * Rules for the reel pop-up shown to signed-out visitors (docs/reel-popup.md).
 * It appears on the homepage after 10 seconds with the page in view.
 * Import-light so Node tests can load it.
 */
import { hasAnalyticsConsent } from './consent.ts';
import { REEL_POPUP_KEY } from './reelPopupRecord.ts';
import { getSafeLocalStorage } from './safeStorage.ts';

export const REEL_POPUP_ID = 'reel_popup';
/** Cleared when a visitor rejects analytics (consent.ts). */
export const REEL_POPUP_GROUP_KEY = 'ct_reel_popup_group_v1';

/** Share of eligible visitors who see it. 1 = everyone, 0 = switched off. */
export const REEL_POPUP_SHARE: number = 1;
export const REEL_POPUP_SECONDS = 10;
/** After it was shown or closed, and after Join Today was clicked. */
export const REEL_POPUP_QUIET_DAYS = 1;
export const REEL_POPUP_JOINED_QUIET_DAYS = 30;
const DAY_MS = 86_400_000;

export type ReelPopupGroup = 'popup' | 'none';

interface ReelPopupRecord {
  shown: number[];
  hiddenUntil?: number;
  clickedAt?: number;
}

/** The homepage only. */
export function isReelPopupPage(pathname: string): boolean {
  return pathname === '/';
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

/** At most once a day, and not for 30 days after Join Today. */
export function mayShowReelPopup(now = Date.now()): boolean {
  const record = read();
  if ((record.hiddenUntil ?? 0) > now) return false;
  return !record.shown.some((at) => now - at < REEL_POPUP_QUIET_DAYS * DAY_MS);
}

export function recordReelPopupShown(now = Date.now()): number {
  const record = read();
  const shown = [...record.shown.filter((at) => now - at < REEL_POPUP_JOINED_QUIET_DAYS * DAY_MS), now];
  write({ ...record, shown });
  return shown.length;
}

export function hideReelPopup(reason: 'closed' | 'clicked', now = Date.now()) {
  write({ ...read(), hiddenUntil: now + (reason === 'clicked' ? REEL_POPUP_JOINED_QUIET_DAYS : REEL_POPUP_QUIET_DAYS) * DAY_MS, ...(reason === 'clicked' ? { clickedAt: now } : {}) });
}

let visitGroup: ReelPopupGroup | null = null;

/**
 * With a share below 1, the rest are held back so its effect can be compared.
 * Someone who has already seen it stays in that group. Otherwise the group is
 * kept on the device only with analytics consent, and for this visit without.
 */
export function reelPopupGroup(random: () => number = Math.random, share = REEL_POPUP_SHARE): ReelPopupGroup {
  if (share >= 1) return 'popup';
  if (share <= 0) return 'none';
  if (read().shown.length > 0) return 'popup';
  if (visitGroup) return visitGroup;
  const consent = hasAnalyticsConsent();
  const stored = consent ? getSafeLocalStorage().getItem(REEL_POPUP_GROUP_KEY) : null;
  visitGroup = stored === 'popup' || stored === 'none' ? stored : random() < share ? 'popup' : 'none';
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
