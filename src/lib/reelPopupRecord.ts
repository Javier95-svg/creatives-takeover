/** The part of the pop-up that analytics.ts needs, kept tiny because it is in the first script every page loads. */
export const REEL_POPUP_KEY = 'ct_reel_popup_v2';

/** Added to `signup_completed`: did this person see or click the pop-up in the last day? */
export function reelPopupSignupProps(now = Date.now()): { reel_popup?: 'shown' | 'clicked' } {
  try {
    const record = JSON.parse(window.localStorage.getItem(REEL_POPUP_KEY) ?? '{}');
    const recent = (at: number) => now - at < 86_400_000;
    if (recent(record.clickedAt)) return { reel_popup: 'clicked' };
    if (record.shown?.some(recent)) return { reel_popup: 'shown' };
  } catch {
    // No storage or a damaged record.
  }
  return {};
}
