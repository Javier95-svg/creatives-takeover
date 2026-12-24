import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { IcpScoreShareModal } from "@/components/icp/IcpScoreShareModal";
import { IcpFolioDocument } from "@/components/icp/IcpFolioDocument";
import { IcpSaveDraftCard } from "@/components/icp/IcpSaveDraftCard";
import type { StoredIcpArtifact } from "@/lib/icpBuilderSession";
import { ICP_GUEST_LOCKED_SECTIONS, ICP_GUEST_VISIBLE_SECTIONS } from "@/lib/icpUnlockFlow";
import { buildIcpScoreCard } from "@/lib/icpScoreCard";
import { getGuestScoreCardUrl, publishGuestScoreCard } from "@/lib/guestActivationArtifacts";
import { readHeroGuestArtifact } from "@/lib/heroIcpGeneration";

interface IcpGuestResultViewProps {
  artifact: StoredIcpArtifact;
  seed?: string;
  returnPath: string;
  onBeforeAuthContinue?: () => void;
  onEmailConfirmationPending?: (email: string) => void;
}

/**
 * Guests read the customer and the pain, then create an account to unlock the
 * rest of the report (what to build first, the moat and the decision brief).
 *
 * The unlock sits where the blur starts and signs up inline (Google or email).
 * Nothing hands the full draft to a guest: the "email me this draft" link was
 * removed on 2026-12-23. History of the gate is in src/lib/icpUnlockFlow.ts.
 */
export function IcpGuestResultView({
  artifact,
  seed = "",
  returnPath,
  onBeforeAuthContinue,
  onEmailConfirmationPending,
}: IcpGuestResultViewProps) {
  const [unlockOpen, setUnlockOpen] = useState(false);
  const scoreCard = useMemo(
    () =>
      buildIcpScoreCard(artifact.draftDocument, {
        idea: artifact.founderInputs.fastDescription ?? seed,
        generatedAt: artifact.generatedAt,
      }),
    [artifact, seed],
  );

  const openUnlock = () => {
    onBeforeAuthContinue?.();
    setUnlockOpen(true);
  };

  /*
   * Minting the link is what makes the loop run, and it has to happen here:
   * this is the one moment the founder is looking at their own number. Only
   * the score card is published, never the draft.
   */
  const handleShare = async (): Promise<string | null> => {
    const guest = readHeroGuestArtifact();
    if (!guest?.resumeToken) {
      toast.error("Could not create a share link for this result.");
      return null;
    }
    try {
      const slug = await publishGuestScoreCard(guest.resumeToken, scoreCard);
      return getGuestScoreCardUrl(slug);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create a share link.");
      return null;
    }
  };

  return (
    <div className="pb-20 md:pb-0">
      <IcpFolioDocument
        draft={artifact.draftDocument}
        tone="platformPreview"
        ideaDescription={artifact.founderInputs.fastDescription ?? seed}
        visibleSections={ICP_GUEST_VISIBLE_SECTIONS}
        lockedSections={ICP_GUEST_LOCKED_SECTIONS}
        lockedSectionBreak={
          <div id="icp-unlock" className="scroll-mt-24">
            <IcpSaveDraftCard
              artifact={artifact}
              seed={seed}
              returnPath={returnPath}
              onBeforeAuthContinue={onBeforeAuthContinue}
              onEmailConfirmationPending={onEmailConfirmationPending}
              open={unlockOpen}
              onOpenChange={setUnlockOpen}
            />
          </div>
        }
        scoreAction={
          <div className="flex flex-col flex-wrap gap-3 sm:flex-row sm:items-center">
            <Button type="button" size="lg" variant="outline" className="gap-2" onClick={openUnlock}>
              Unlock the full report
              <ArrowRight className="h-4 w-4" />
            </Button>
            <IcpScoreShareModal
              card={scoreCard}
              onResolveUrl={handleShare}
              autoOpenKey={artifact.generatedAt}
            />
          </div>
        }
      />
      <button
        type="button"
        onClick={openUnlock}
        className="fixed inset-x-4 bottom-4 z-40 flex min-h-12 items-center justify-center rounded-xl bg-primary px-4 text-center text-sm font-semibold text-primary-foreground shadow-xl md:hidden"
      >
        Unlock the full report
      </button>
    </div>
  );
}
