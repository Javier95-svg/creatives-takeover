import { AuthError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getSignupMetadata } from "@/lib/attribution";
import { SIGNUP_EMAIL_BLOCKED, SIGNUP_EMAIL_BLOCKED_CODE } from "@/lib/authErrors";
import { getOnboardingReturn } from "@/lib/authRedirect";

/**
 * Asks the database whether the address is on a throwaway inbox domain, so the
 * form can say why. The BEFORE INSERT trigger on auth.users enforces the same
 * list for anyone calling Auth directly; if this lookup fails, signup goes on
 * and the trigger still decides.
 */
async function isBlockedSignupEmail(email: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("is_blocked_signup_email" as never, { p_email: email } as never);
    return !error && data === true;
  } catch {
    return false;
  }
}

interface SignUpParams {
  email: string;
  password: string;
  fullName: string;
  dateOfBirth?: string;
  username?: string;
  referralCode?: string | null;
  stageGuidanceOptIn?: boolean;
}

// Keep the existing interface while callers move to the confirmation-aware UI.
// A failed confirmation email must leave signup failed, not create a confirmed
// account through a service-role function.
export async function signUpWithFallback({
  email,
  password,
  fullName,
  dateOfBirth,
  username,
  referralCode,
  stageGuidanceOptIn = false,
}: SignUpParams): Promise<{ error: AuthError | null; usedDirectSignupFallback: false }> {
  if (await isBlockedSignupEmail(email)) {
    return { error: new AuthError(SIGNUP_EMAIL_BLOCKED, 422, SIGNUP_EMAIL_BLOCKED_CODE), usedDirectSignupFallback: false };
  }

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback?return=${encodeURIComponent(getOnboardingReturn('/onboarding'))}`,
      data: {
        ...getSignupMetadata(),
        full_name: fullName || "",
        date_of_birth: dateOfBirth || null,
        username: (username || "").trim().toLowerCase() || null,
        referral_code: referralCode || null,
        stage_guidance_email_opt_in: stageGuidanceOptIn === true,
      },
    },
  });

  return { error, usedDirectSignupFallback: false };
}
