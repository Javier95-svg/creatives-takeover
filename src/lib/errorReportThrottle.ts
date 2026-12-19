// Limits how many app errors are sent to the activity log. On 2026-12-19 a
// signed-in browser raised a silent window error several times a second; each
// report asked Supabase Auth for the user (a network call inside the auth lock),
// ~260 a minute, which kept the lock busy so a banner upload waiting for it never
// started. Repeats of one error now go out once a minute, and at most
// MAX_PER_WINDOW reports in any minute. Pure: no "@/" imports, so node tests load it.

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;

// Browser noise rather than app bugs: layout observers that could not deliver
// every notification in one frame, and cross-origin scripts the browser hides.
const BENIGN = /ResizeObserver loop|^Script error\.?$/i;

export function isBenignErrorMessage(message: string | null | undefined): boolean {
  return BENIGN.test((message ?? "").trim());
}

export function createErrorReportThrottle(windowMs = WINDOW_MS, maxPerWindow = MAX_PER_WINDOW) {
  const lastSentByKey = new Map<string, number>();
  let sentAt: number[] = [];
  return function shouldSend(key: string, now = Date.now()): boolean {
    sentAt = sentAt.filter((t) => now - t < windowMs);
    const last = lastSentByKey.get(key);
    if (last !== undefined && now - last < windowMs) return false;
    if (sentAt.length >= maxPerWindow) return false;
    lastSentByKey.set(key, now);
    sentAt.push(now);
    return true;
  };
}
