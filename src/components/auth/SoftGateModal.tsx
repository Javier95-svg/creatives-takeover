import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/contexts/AuthContext";
import { getSessionSafely } from "@/integrations/supabase/auth";
import { supabase } from "@/integrations/supabase/client";
import { confirmationSentMessage, mapSignUpError } from "@/lib/authErrors";
import {
  trackLandingViewed,
  trackSoftGateShown,
} from "@/lib/analytics";
import { persistOnboardingReturn } from "@/lib/authRedirect";
import { buildIcpSeedReturnPath, normalizeIcpSeed, persistIcpSeed } from "@/lib/icpSeed";
import { getPasswordValidationError } from "@/lib/passwordPolicy";
import {
  clearPendingReferralCode,
  getPendingReferralCode,
  persistPendingReferralCode,
} from "@/lib/referral";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  beginAttributedOAuthSignup,
  beginAttributedSignup,
  completeAttributedSignup,
} from "@/lib/signupAttribution";
import { applySignupActivationSource } from "@/lib/retentionSystem";
import { trackJourneyEvent, type JourneyTool } from "@/lib/journeyOutcomes";
import { buildAuthCallbackUrl } from "@/lib/attribution";
import {
  trackActivationEntry,
  trackActivationFunnelEvent,
  type ActivationEntryId,
  type ActivationTool,
} from "@/lib/activationEntry";

interface SoftGateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed?: string;
  trigger: string;
  title?: string;
  description?: string;
  returnPathOverride?: string;
  onBeforeAuthContinue?: () => void;
  /**
   * Email sign-up is waiting for the confirmation link, which opens in a new
   * tab. Lets the caller keep whatever that tab will need.
   */
  onEmailConfirmationPending?: (email: string) => void;
  signupSource?: string;
  entryId?: ActivationEntryId;
  activationTool?: ActivationTool;
  journeyTool?: JourneyTool;
  artifactType?: string;
}

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * This gate deliberately asks for two fields, so it has no name input — but an
 * empty full_name would leave the profile permanently nameless, because nothing
 * downstream (onboarding included) ever asks for it. Derive a readable
 * placeholder from the email local part; the user can change it in their profile.
 */
export function deriveDisplayNameFromEmail(email: string): string {
  const localPart = email.split("@")[0] ?? "";
  const firstToken = localPart.split(/[._+-]/).filter(Boolean)[0] ?? "";
  const letters = firstToken.replace(/[^a-zA-Z]/g, "");
  if (!letters) return "";
  return letters.charAt(0).toUpperCase() + letters.slice(1).toLowerCase();
}

const SoftGateModal = ({
  open,
  onOpenChange,
  seed = "",
  trigger,
  title = "Save your ICP and keep building",
  description = "Create your founder profile in 10 seconds. Free forever. No credit card.",
  returnPathOverride,
  onBeforeAuthContinue,
  onEmailConfirmationPending,
  signupSource = "icp-draft-unlock",
  entryId = "icp_draft_unlock",
  activationTool = "icp_builder",
  journeyTool = "icp_builder",
  artifactType = "customer_decision_preview",
}: SoftGateModalProps) => {
  const navigate = useNavigate();
  const { signUp } = useAuth();
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const ignoreDismissTrackingRef = useRef(false);
  const hasTrackedOpenRef = useRef(false);

  const normalizedSeed = useMemo(() => normalizeIcpSeed(seed), [seed]);
  const returnPath = useMemo(
    () => returnPathOverride || buildIcpSeedReturnPath(normalizedSeed),
    [normalizedSeed, returnPathOverride],
  );

  useEffect(() => {
    if (!open) {
      hasTrackedOpenRef.current = false;
      return;
    }

    if (hasTrackedOpenRef.current) {
      return;
    }

    trackSoftGateShown({ trigger });
    trackActivationEntry("activation_gate_shown", {
      entry_id: entryId,
      tool: activationTool,
      source: signupSource,
      step: "gate_shown",
      is_authenticated: false,
      return_path: returnPath,
      artifact_type: artifactType,
    });
    hasTrackedOpenRef.current = true;
  }, [activationTool, artifactType, entryId, open, returnPath, signupSource, trigger]);

  const closeWithoutExitTracking = () => {
    ignoreDismissTrackingRef.current = true;
    onOpenChange(false);
  };

  const handleDismiss = () => {
    if (ignoreDismissTrackingRef.current) {
      ignoreDismissTrackingRef.current = false;
      onOpenChange(false);
      return;
    }

    trackLandingViewed({ page: "/", exit_intent: true });
    onOpenChange(false);
  };

  const handleGoogleContinue = async () => {
    try {
      onBeforeAuthContinue?.();
      if (normalizedSeed) persistIcpSeed(normalizedSeed);
      beginAttributedOAuthSignup({
        method: "google",
        source: signupSource,
        returnUrl: returnPath,
        entryId,
      });
      trackActivationEntry("activation_gate_clicked", {
        entry_id: entryId,
        tool: activationTool,
        source: signupSource,
        step: "signup_started",
        is_authenticated: false,
        return_path: returnPath,
        artifact_type: artifactType,
        method: "google",
      });
      const pendingReferralCode = getPendingReferralCode();
      if (pendingReferralCode) {
        persistPendingReferralCode(pendingReferralCode);
      }

      toast("Redirecting to Google...");

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: buildAuthCallbackUrl(),
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });

      if (error) {
        console.error("Google OAuth error:", error);
        toast.error(`Google sign-up error: ${error.message}`);
      }
    } catch (error) {
      console.error("Google OAuth sign-up failed", error);
      toast.error(`Google sign-up failed: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  };

  const handleEmailSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      nextErrors.email = "Email is required";
    } else if (!emailRegex.test(email)) {
      nextErrors.email = "Please enter a valid email address";
    }

    if (!password.trim()) {
      nextErrors.password = "Password is required";
    } else {
      nextErrors.password = getPasswordValidationError(password) || undefined;
    }

    setErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) {
      return;
    }

    setIsLoading(true);

    try {
      onBeforeAuthContinue?.();
      if (normalizedSeed) persistIcpSeed(normalizedSeed);
      persistOnboardingReturn(returnPath);
      beginAttributedSignup({
        method: "email",
        source: signupSource,
        returnUrl: returnPath,
        entryId,
      });
      trackActivationEntry("activation_gate_clicked", {
        entry_id: entryId,
        tool: activationTool,
        source: signupSource,
        step: "signup_started",
        is_authenticated: false,
        return_path: returnPath,
        artifact_type: artifactType,
        method: "email",
      });
      const pendingReferralCode = getPendingReferralCode();

      const { error } = await signUp(
        email.trim(),
        password,
        deriveDisplayNameFromEmail(email.trim()),
        undefined,
        undefined,
        pendingReferralCode,
      );
      if (error) {
        toast.error(mapSignUpError(error));
        return;
      }
      clearPendingReferralCode();

      let session = await getSessionSafely();
      if (!session) {
        const { error: autoSignInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (autoSignInError) {
          // With "Confirm email" on, the account waits for the link we just sent.
          if (/not confirmed|not verified/i.test(autoSignInError.message ?? "")) {
            onEmailConfirmationPending?.(email.trim());
            toast.success(confirmationSentMessage(email), { duration: 10000 });
          } else {
            toast.error("Account created, but automatic sign in failed. Please sign in manually.");
          }
          navigate(
            `/login?source=soft-gate-email&return=${encodeURIComponent(returnPath)}`,
            { replace: true },
          );
          return;
        }

        session = await getSessionSafely();
      }

      if (!session) {
        toast.error("Account created, but session initialization is delayed. Please sign in.");
        navigate(
          `/login?source=soft-gate-email&return=${encodeURIComponent(returnPath)}`,
          { replace: true },
        );
        return;
      }

      completeAttributedSignup();
      await applySignupActivationSource({
        userId: session.user.id,
        source: signupSource,
        returnUrl: returnPath,
      }).catch((activationError) => {
        console.warn("Soft-gate activation source tracking failed", activationError);
      });
      trackJourneyEvent("journey_account_created_from_output", {
        tool: journeyTool,
        artifact_type: artifactType,
        outcome_status: "draft",
        source: signupSource,
        return_path: returnPath,
      });
      trackActivationFunnelEvent("activation_step_completed", {
        entry_id: entryId,
        tool: activationTool,
        source: signupSource,
        step: "signup_completed",
        is_authenticated: true,
        return_path: returnPath,
        artifact_type: artifactType,
        method: "email",
      });
      closeWithoutExitTracking();
      navigate(returnPath, { replace: true });
    } catch (error) {
      console.error("Soft-gate email signup failed", error);
      toast.error(error instanceof Error ? error.message : "Sign-up failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : handleDismiss())}>
      <DialogContent className="max-w-md overflow-hidden border border-border/60 bg-background p-0 shadow-[0_24px_80px_-36px_rgba(15,23,42,0.45)]">
        <div className="relative px-6 pb-6 pt-7 sm:px-7">
          <button
            aria-label="Close"
            className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={handleDismiss}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>

          <DialogHeader className="space-y-3 text-left">
            <DialogTitle className="pr-10 text-2xl font-semibold tracking-tight">
              {title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-6 text-muted-foreground">
              {description}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-6 space-y-3">
            <Button
              className="h-12 w-full text-base font-semibold"
              disabled={isLoading}
              onClick={() => void handleGoogleContinue()}
              type="button"
            >
              Continue with Google
            </Button>

            <button
              className="w-full px-2 py-2 text-sm font-medium text-primary transition-opacity hover:opacity-80"
              disabled={isLoading}
              onClick={() => setShowEmailForm((previous) => !previous)}
              type="button"
            >
              Use email instead
            </button>
          </div>

          {showEmailForm ? (
            <form className="mt-4 space-y-3 rounded-2xl border border-border/60 bg-muted/25 p-4" onSubmit={handleEmailSubmit}>
              <div className="space-y-2">
                <Input
                  autoComplete="email"
                  aria-label="Email address"
                  disabled={isLoading}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (errors.email) {
                      setErrors((previous) => ({ ...previous, email: undefined }));
                    }
                  }}
                  placeholder="you@company.com"
                  type="email"
                  value={email}
                />
                {errors.email ? <p className="text-sm text-destructive">{errors.email}</p> : null}
              </div>

              <div className="space-y-2">
                <Input
                  autoComplete="new-password"
                  aria-label="Create a password"
                  disabled={isLoading}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (errors.password) {
                      setErrors((previous) => ({ ...previous, password: undefined }));
                    }
                  }}
                  placeholder="Create a password"
                  type="password"
                  value={password}
                />
                {errors.password ? <p className="text-sm text-destructive">{errors.password}</p> : null}
              </div>

              <Button className="h-11 w-full font-semibold" disabled={isLoading} type="submit">
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  "Continue with email"
                )}
              </Button>
            </form>
          ) : null}

          <p className="mt-5 text-center text-sm">
            <Link onClick={onBeforeAuthContinue} to={`/login?source=${encodeURIComponent(signupSource)}&return=${encodeURIComponent(returnPath)}`}>
              I already have an account
            </Link>
          </p>
          <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">
            We'll never post anything. Unsubscribe anytime.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SoftGateModal;
