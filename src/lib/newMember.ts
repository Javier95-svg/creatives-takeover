/** How long after an account appears (or is confirmed) a sign-in still counts as its signup. */
export const NEW_MEMBER_WINDOW_MS = 24 * 60 * 60 * 1000;

const isWithinWindow = (at: string | null | undefined, now: number): boolean => {
  if (!at) return false;
  const ms = new Date(at).getTime();
  return !Number.isNaN(ms) && now - ms <= NEW_MEMBER_WINDOW_MS;
};

export const isRecentSignup = (createdAt?: string | null, now = Date.now()): boolean =>
  isWithinWindow(createdAt, now);

/**
 * Whether this sign-in completes a signup, read from the account itself.
 *
 * Nothing kept in the browser can answer this: without cookie consent the signup
 * marker is lost on the trip to Google or LinkedIn, an account created from the
 * sign-in page never had one, and a confirmation link may open in another browser.
 * The confirmation date covers people who confirm their email days later.
 */
export const isNewMemberSignIn = (
  account: { created_at?: string | null; email_confirmed_at?: string | null },
  now = Date.now(),
): boolean => isWithinWindow(account.created_at, now) || isWithinWindow(account.email_confirmed_at, now);
