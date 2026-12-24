import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Lock } from "lucide-react";

import SoftGateModal from "@/components/auth/SoftGateModal";
import { Button } from "@/components/ui/button";
import { trackActivationFunnelEvent } from "@/lib/activationEntry";
import { trackICPLoginClicked, trackICPUnlockClicked, trackICPUnlockGateShown } from "@/lib/analytics";
import { persistOnboardingReturn } from "@/lib/authRedirect";
import type { StoredIcpArtifact } from "@/lib/icpBuilderSession";
import { normalizeIcpSeed, persistIcpSeed } from "@/lib/icpSeed";

/**
 * The unlock, shown where the guest draft starts to blur.
 *
 * From 2026-11-22 to 2026-12-23 the draft was free to read and this card only
 * offered to save it; a guest could take two full drafts and leave without an
 * account. Now what to build first, the moat and the decision brief open once
 * the account exists. Sign-up still opens inline (Google or email) rather than
 * sending the reader to /signup, where most of the few who started never
 * finished; an email account opens the report after its confirmation link.
 *
 * Event names are the gate's, so every regime stays comparable in PostHog.
 */

const WHAT_UNLOCKING_GETS_YOU = [
  "What to build: the core features and the outcome",
  "Your edge, and the competition you are up against",
  "A five-interview plan to test it this week",
] as const;

interface IcpSaveDraftCardProps {
  artifact: StoredIcpArtifact;
  seed?: string;
  returnPath: string;
  onBeforeAuthContinue?: () => void;
  /** Email sign-up waits for its confirmation link, which opens a new tab. */
  onEmailConfirmationPending?: (email: string) => void;
  /** Opened from the button beside the score and the mobile bar as well. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function IcpSaveDraftCard({
  artifact,
  seed = "",
  returnPath,
  onBeforeAuthContinue,
  onEmailConfirmationPending,
  open,
  onOpenChange,
}: IcpSaveDraftCardProps) {
  const navigate = useNavigate();
  const normalizedSeed = useMemo(() => normalizeIcpSeed(seed), [seed]);

  useEffect(() => {
    trackICPUnlockGateShown({
      page_path: "/icp-builder",
      has_seed: Boolean(normalizedSeed),
      confidence: artifact.draftDocument.confidence.level,
      layout: "unlock_card",
      locked_after: "pain",
    });
    trackActivationFunnelEvent("activation_gate_shown", {
      entry_id: "icp_draft_unlock",
      tool: "icp_builder",
      source: "icp-draft-save",
      step: "signup_gate",
      is_authenticated: false,
      return_path: returnPath,
    });
  }, [artifact.draftDocument.confidence.level, normalizedSeed, returnPath]);

  const prepareAuth = () => {
    onBeforeAuthContinue?.();
    persistIcpSeed(normalizedSeed);
    persistOnboardingReturn(returnPath);
  };

  const handleUnlock = () => {
    trackICPUnlockClicked({ page_path: "/icp-builder", method: "save_modal", surface: "unlock_card" });
    trackActivationFunnelEvent("activation_gate_clicked", {
      entry_id: "icp_draft_unlock", tool: "icp_builder", source: "icp-draft-save",
      step: "signup_modal", is_authenticated: false, return_path: returnPath,
    });
    prepareAuth();
    onOpenChange(true);
  };

  const handleLogin = () => {
    trackICPLoginClicked({ page_path: "/icp-builder", source: "unlock_card" });
    prepareAuth();
    navigate(`/login?source=icp-draft-save&return=${encodeURIComponent(returnPath)}`);
  };

  return (
    <section
      aria-labelledby="icp-unlock-title"
      className="mx-auto my-10 w-full max-w-xl overflow-hidden rounded-3xl border border-primary/25 bg-background shadow-[0_24px_70px_-40px_hsl(var(--primary)/0.5)]"
    >
      <div className="h-1 w-full bg-gradient-to-r from-primary via-accent-teal to-primary" aria-hidden="true" />
      <div className="px-6 py-8 sm:px-10">
        <div className="space-y-2 text-center">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="icp-unlock-title" className="text-2xl font-semibold tracking-tight">
            Unlock your full report
          </h2>
          <p className="mx-auto max-w-sm text-sm leading-6 text-muted-foreground">
            Your report is ready. Create a free account to read the rest and keep it.
          </p>
        </div>

        <ul className="mx-auto mt-6 max-w-sm space-y-2.5">
          {WHAT_UNLOCKING_GETS_YOU.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-foreground">
              <Check className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <Button type="button" className="mt-7 h-14 w-full text-base font-semibold" onClick={handleUnlock}>
          Unlock the full report
        </Button>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Free. No credit card. Google, or an email address you'll keep.
        </p>

        <div className="mt-4 flex flex-col items-center gap-2 text-sm">
          <button type="button" className="font-medium text-primary transition-opacity hover:opacity-80" onClick={handleLogin}>
            I already have an account
          </button>
        </div>
      </div>

      <SoftGateModal
        open={open}
        onOpenChange={onOpenChange}
        seed={normalizedSeed}
        trigger="icp-save-card"
        title="Unlock your full report"
        description="Create your free account. The report opens and is saved to it automatically. With email, it opens once you click the confirmation link."
        returnPathOverride={returnPath}
        onBeforeAuthContinue={prepareAuth}
        onEmailConfirmationPending={onEmailConfirmationPending}
        signupSource="icp-draft-save"
        entryId="icp_draft_unlock"
        activationTool="icp_builder"
        journeyTool="icp_builder"
        artifactType="customer_decision_brief"
      />
    </section>
  );
}
