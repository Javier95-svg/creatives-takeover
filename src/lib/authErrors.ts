import type { AuthError } from "@supabase/supabase-js";
import { PASSWORD_REQUIREMENTS } from "./passwordPolicy.ts";

function normalizeMessage(message?: string): string {
  return (message || "").toLowerCase();
}

/**
 * Shown when Supabase Auth could not send the confirmation email (on
 * 2026-11-16 the SMTP login was rejected and every email signup failed).
 * No account is created, so say that, and point to the paths that still work.
 */
export const EMAIL_DELIVERY_FAILED =
  "We couldn't send your confirmation email, so your account wasn't created. Continue with Google, LinkedIn or X instead, or try again in a few minutes. If it keeps happening, contact us.";

/** After an email signup that needs confirmation (the email is queued, not sent inline). */
export function confirmationSentMessage(email: string): string {
  const address = email.trim();
  return `We sent a confirmation link to ${address || "your email"}. It can take a minute, and it may land in spam.`;
}

/**
 * A confirmation link that was already used or has expired. Usually the email
 * is confirmed already (an earlier click, or a mail scanner opening the link
 * first), so the way forward is signing in, where a new link can be sent too.
 */
export const CONFIRMATION_LINK_USED =
  "This confirmation link was already used or has expired. If you confirmed your email, sign in with your password. If not, you can send yourself a new link from the sign-in page.";

/** Supabase reports it as error_code otp_expired, or with this description. */
export function isUsedOrExpiredLinkError(details: { code?: string | null; message?: string | null }): boolean {
  return details.code === "otp_expired" || /invalid or has expired|token has expired|token not found/i.test(details.message ?? "");
}

/** Auth's project-wide email limit (Authentication > Rate Limits), not this person's fault. */
export const EMAIL_RATE_LIMITED =
  "A lot of people are signing up right now. Try again in a few minutes, or continue with Google, LinkedIn or X.";

/**
 * Throwaway inbox domains are refused at signup (public.signup_blocked_email_domains).
 * On 2026-12-23 two accounts were made 29 seconds apart on one such domain and
 * never confirmed; an address nobody keeps lets one person open account after account.
 */
export const SIGNUP_EMAIL_BLOCKED_CODE = "email_domain_blocked";
export const SIGNUP_EMAIL_BLOCKED =
  "Please use your own email address, one you'll keep. Temporary and test addresses can't be used to create an account.";

export function isEmailRateLimitError(error: Pick<AuthError, "message"> & { code?: string } | null): boolean {
  return error?.code === "over_email_send_rate_limit" || normalizeMessage(error?.message).includes("email rate limit");
}

export function isEmailDeliveryError(error: Pick<AuthError, "message"> | null): boolean {
  const message = normalizeMessage(error?.message);
  return message.includes("confirm email") || message.includes("confirmation email") || message.includes("sending email");
}

export function mapSignUpError(error: AuthError | null): string {
  if (!error) return "Failed to create account. Please try again.";

  const message = normalizeMessage(error.message);

  // The code comes from the form's own check; the message from the auth.users
  // trigger when that check could not run (Auth returns it with status 500).
  if ((error as { code?: string }).code === SIGNUP_EMAIL_BLOCKED_CODE || message.includes("signup_email_domain_blocked")) {
    return SIGNUP_EMAIL_BLOCKED;
  }

  if (message.includes("already") || message.includes("registered") || message.includes("exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (message.includes("username") && message.includes("taken")) {
    return "That username is already taken. Please choose another one.";
  }

  if (isEmailRateLimitError(error)) {
    return EMAIL_RATE_LIMITED;
  }

  if (message.includes("too many") || message.includes("rate limit")) {
    return "Too many signup attempts. Please wait a few minutes and try again.";
  }

  if (message.includes("invalid email")) {
    return "Please enter a valid email address.";
  }

  if (message.includes("password")) {
    return PASSWORD_REQUIREMENTS;
  }

  if (message.includes("database error") || message.includes("saving new user") || message.includes("profile")) {
    return "There was an issue creating your profile. Your account may have been created - please try signing in.";
  }

  if (isEmailDeliveryError(error)) {
    return EMAIL_DELIVERY_FAILED;
  }

  return error.message || "Failed to create account. Please try again.";
}

/** A suspended or banned account. Say it plainly and say how to appeal (Terms, section 8). */
export const ACCOUNT_SUSPENDED =
  "This account is suspended. If you think this is a mistake, email admin@creatives-takeover.com and we'll review it within 7 days.";

export function isSuspendedAccountError(details: { code?: string | null; message?: string | null }): boolean {
  return details.code === "user_banned" || /user is banned/i.test(details.message ?? "");
}

export function mapSignInError(error: AuthError | null): string {
  if (!error) return "Login failed. Please check your credentials.";

  if (isSuspendedAccountError(error)) return ACCOUNT_SUSPENDED;

  const message = normalizeMessage(error.message);

  if (
    message.includes("invalid login credentials") ||
    message.includes("invalid credentials") ||
    message.includes("email not found")
  ) {
    return "Email or password is incorrect.";
  }

  if (message.includes("email not confirmed") || message.includes("email not verified")) {
    return "Your email has not been confirmed yet. Please check your inbox.";
  }

  if (message.includes("too many") || message.includes("rate limit")) {
    return "Too many login attempts. Please wait a few minutes and try again.";
  }

  return error.message || "Login failed. Please check your credentials.";
}
