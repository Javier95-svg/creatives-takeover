/**
 * First-touch signup attribution for Creatives Takeover.
 *
 * `captureFirstTouch()` runs when the browser application starts.
 * `getSignupMetadata()` supplies metadata to Supabase email signup.
 * `persistAttributionAfterAuth()` covers OAuth and the direct-signup fallback.
 */
import { hasAnalyticsConsent } from "./consent.ts";

export const ATTRIBUTION_STORAGE_KEY = "ct_first_touch_v1";
const LEGACY_POSTHOG_STORAGE_KEY = "ct_posthog_first_touch_utms";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

const CLICK_SOURCE_KEYS = [
  ["gclid", "google"],
  ["fbclid", "meta"],
  ["twclid", "twitter"],
  ["msclkid", "bing"],
  ["ttclid", "tiktok"],
  ["li_fat_id", "linkedin"],
] as const;

export interface FirstTouch {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  referrer?: string;
  landing_page?: string;
  captured_at?: string;
}

export interface AttributionRpcClient {
  rpc: (
    fn: "capture_my_attribution",
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: unknown }>;
}

const truncate = (value: string | null | undefined, maxLength: number): string | undefined => {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
};

const normalizeStoredTouch = (value: unknown): FirstTouch | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const touch: FirstTouch = {};

  for (const key of UTM_KEYS) {
    if (typeof candidate[key] === "string") {
      const value = truncate(candidate[key] as string, 255);
      if (value) touch[key] = value;
    }
  }
  if (typeof candidate.referrer === "string") touch.referrer = truncate(candidate.referrer, 500);
  if (typeof candidate.landing_page === "string") touch.landing_page = truncate(candidate.landing_page, 500);
  if (typeof candidate.captured_at === "string") touch.captured_at = truncate(candidate.captured_at, 50);

  return Object.values(touch).some(Boolean) ? touch : null;
};

const safeGet = (): FirstTouch | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    return raw ? normalizeStoredTouch(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
};

const safeSet = (value: FirstTouch): void => {
  try {
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Attribution is best-effort when browser storage is unavailable.
  }
};

const readLegacyPosthogUtms = (): FirstTouch => {
  try {
    const raw = window.localStorage.getItem(LEGACY_POSTHOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = normalizeStoredTouch(JSON.parse(raw));
    if (!parsed) return {};
    return Object.fromEntries(
      UTM_KEYS.flatMap((key) => parsed[key] ? [[key, parsed[key]]] : []),
    ) as FirstTouch;
  } catch {
    return {};
  }
};

const isSameSiteHostname = (left: string, right: string): boolean =>
  left === right || left.endsWith(`.${right}`) || right.endsWith(`.${left}`);

/**
 * Sign-in pages that only ever appear as a referrer because the visitor is
 * coming back from signing in, never because they sent anyone. Before
 * 2026-12-24, 8 Google sign-ups were stored as organic search this way.
 * LinkedIn and X are not listed: their posts are a real channel and send the
 * same bare origin as their sign-in pages. The callback rule below covers them.
 */
const SIGN_IN_REFERRER_HOSTS = ["accounts.google.com", "appleid.apple.com", "supabase.co"];

const isSignInHost = (hostname: string) =>
  SIGN_IN_REFERRER_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));

export const AUTH_CALLBACK_PATH = "/auth/callback";
/** Carries this visit's first touch through the sign-in round trip. */
export const FIRST_TOUCH_PARAM = "ft";
const MAX_CARRIED_TOUCH_LENGTH = 2_000;

const isAuthCallbackPage = () => window.location.pathname === AUTH_CALLBACK_PATH;

const getExternalReferrer = (): string | undefined => {
  const raw = truncate(document.referrer, 2_000);
  if (!raw) return undefined;

  try {
    const referrer = new URL(raw);
    const hostname = referrer.hostname.toLowerCase();
    if (isSameSiteHostname(hostname, window.location.hostname.toLowerCase()) || isSignInHost(hostname)) {
      return undefined;
    }
    // Query strings can contain email addresses or tokens. Origin + path is enough
    // for channel classification without persisting those values to the profile.
    return truncate(`${referrer.origin}${referrer.pathname}`, 500);
  } catch {
    return undefined;
  }
};

const getSafeLandingPage = (params: URLSearchParams): string => {
  const safeParams = new URLSearchParams();
  for (const key of UTM_KEYS) {
    const value = truncate(params.get(key), 255);
    if (value) safeParams.set(key, value);
  }
  const query = safeParams.toString();
  return `${window.location.pathname}${query ? `?${query}` : ""}`.slice(0, 500);
};

/**
 * This visit's first touch, held in memory only. Every visitor gets one, so a
 * sign-up from someone who declined cookies is still credited to the channel
 * that brought them (the account record is ours to keep). Nothing about it is
 * stored on the device; only consent turns it into a stored first touch that
 * outlives the visit. Captured on the landing page, before any navigation, and
 * decided once per page load.
 */
let visitTouch: FirstTouch | null = null;
let visitResolved = false;

/** Test hook: forget this page load's touch, as a fresh page load would. */
export function resetVisitTouchForTests() {
  visitTouch = null;
  visitResolved = false;
}

const touchFromPage = (params: URLSearchParams, withLegacyUtms: boolean): FirstTouch => {
  const touch: FirstTouch = withLegacyUtms ? readLegacyPosthogUtms() : {};
  if (!UTM_KEYS.some((key) => touch[key])) {
    for (const key of UTM_KEYS) {
      const value = truncate(params.get(key), 255);
      if (value) touch[key] = value;
    }
  }
  if (!touch.utm_source) {
    const clickSource = CLICK_SOURCE_KEYS.find(([key]) => params.has(key));
    if (clickSource) touch.utm_source = clickSource[1];
  }
  touch.referrer = getExternalReferrer();
  touch.landing_page = getSafeLandingPage(params);
  touch.captured_at = new Date().toISOString();
  return touch;
};

const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (value: string) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
};

/** Decodes a carried touch, or null when it is missing, oversized or malformed. */
export function decodeCarriedTouch(value: string | null | undefined): FirstTouch | null {
  if (!value || value.length > MAX_CARRIED_TOUCH_LENGTH) return null;
  try {
    const touch = normalizeStoredTouch(JSON.parse(fromBase64Url(value)));
    if (!touch) return null;
    // The callback is never where anyone arrived.
    if (touch.landing_page?.startsWith(AUTH_CALLBACK_PATH)) delete touch.landing_page;
    return Object.values(touch).some(Boolean) ? touch : null;
  } catch {
    return null;
  }
}

/**
 * On the sign-in callback, the page itself says nothing about how the visitor
 * found us: its referrer is the sign-in provider and its path is ours. Only
 * the touch carried in the redirect counts; without one, nothing is recorded,
 * so the account reads as unknown instead of crediting the wrong channel.
 */
const readCarriedTouch = (): FirstTouch | null => {
  const params = new URLSearchParams(window.location.search);
  const touch = decodeCarriedTouch(params.get(FIRST_TOUCH_PARAM));
  if (params.has(FIRST_TOUCH_PARAM)) {
    try {
      // Read the live address: the auth client may already have removed ?code.
      const live = new URL(window.location.href);
      live.searchParams.delete(FIRST_TOUCH_PARAM);
      window.history.replaceState(window.history.state, "", `${live.pathname}${live.search}${live.hash}`);
    } catch {
      // Leaving the parameter in the address bar is harmless.
    }
  }
  return touch;
};

const resolveVisitTouch = (withLegacyUtms: boolean): FirstTouch | null => {
  if (!visitResolved) {
    visitResolved = true;
    visitTouch = isAuthCallbackPage()
      ? readCarriedTouch()
      : touchFromPage(new URLSearchParams(window.location.search), withLegacyUtms);
  }
  return visitTouch;
};

export function captureFirstTouch(): FirstTouch | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  if (!hasAnalyticsConsent()) return resolveVisitTouch(false);

  const existing = safeGet();
  if (existing) return existing;

  const touch = resolveVisitTouch(true);
  if (touch) safeSet(touch);
  return touch;
}

/** The stored first touch with consent, otherwise this visit's in-memory one. */
const currentTouch = (): FirstTouch | null =>
  hasAnalyticsConsent() ? safeGet() ?? captureFirstTouch() : captureFirstTouch();

/**
 * Where sign-in providers send the visitor back to. The first touch rides
 * along in the address, so it survives the round trip without being written
 * to the device of someone who declined cookies.
 */
export function buildAuthCallbackUrl(): string {
  const base = `${window.location.origin}${AUTH_CALLBACK_PATH}`;
  let touch: FirstTouch | null = null;
  try {
    touch = currentTouch();
  } catch {
    touch = null;
  }
  if (!touch) return base;
  const { captured_at: _capturedAt, ...carried } = touch;
  if (carried.landing_page?.startsWith(AUTH_CALLBACK_PATH)) delete carried.landing_page;
  if (!Object.values(carried).some(Boolean)) return base;
  const encoded = toBase64Url(JSON.stringify(carried));
  return encoded.length <= MAX_CARRIED_TOUCH_LENGTH ? `${base}?${FIRST_TOUCH_PARAM}=${encoded}` : base;
}

/** Report first acquisition on signup without sending referral paths or query strings. */
export function getDiscoveryTouch() {
  const touch = currentTouch();
  let host = "";
  if (touch?.referrer) {
    try { host = new URL(touch.referrer).hostname.toLowerCase(); } catch { /* Legacy malformed URL. */ }
  }
  const medium = touch?.utm_medium?.toLowerCase();
  const source = touch?.utm_source?.toLowerCase();
  let channel = "unknown";
  if (medium && /^(cpc|ppc|paid.*|display|cpm)$/.test(medium)) channel = "paid";
  else if (/^(chatgpt\.com|chat\.openai\.com|claude\.ai|(?:www\.)?perplexity\.ai|gemini\.google\.com)$/.test(host)) channel = "ai_referral";
  else if (medium === "organic" && source === "google") channel = "google_organic";
  else if (!source && !medium && /^(?:www\.)?google\.(?:com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(host)) channel = "google_organic";
  else if (source || medium) channel = "campaign";
  else if (host) channel = "other_referral";
  return { first_landing_path: touch?.landing_page?.split("?")[0], first_referring_host: host || undefined, first_touch_channel: channel };
}

export function getSignupMetadata(): Record<string, string> {
  const touch = currentTouch() ?? {};
  const data: Record<string, string> = {};

  for (const key of UTM_KEYS) {
    if (touch[key]) data[key] = touch[key] as string;
  }
  if (touch.referrer) data.signup_referrer = touch.referrer;
  if (touch.landing_page) data.landing_page = touch.landing_page;
  return data;
}

export async function persistAttributionAfterAuth(client: AttributionRpcClient): Promise<void> {
  const touch = currentTouch();
  if (!touch) return;

  try {
    // Call for direct visits too: the database derives signup_channel="direct"
    // from an empty source/referrer while preserving the landing page.
    const { error } = await client.rpc("capture_my_attribution", {
      p_utm_source: touch.utm_source ?? null,
      p_utm_medium: touch.utm_medium ?? null,
      p_utm_campaign: touch.utm_campaign ?? null,
      p_utm_term: touch.utm_term ?? null,
      p_utm_content: touch.utm_content ?? null,
      p_referrer: touch.referrer ?? null,
      p_landing_page: touch.landing_page?.startsWith(AUTH_CALLBACK_PATH) ? null : touch.landing_page ?? null,
    });
    if (error) console.warn("[attribution] Failed to persist first-touch attribution");
  } catch {
    // Attribution must never block authentication or profile initialization.
    console.warn("[attribution] First-touch persistence was unavailable");
  }
}
