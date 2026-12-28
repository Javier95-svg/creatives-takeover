import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Facebook, Linkedin, Loader2, Share2, X as XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trackArtifactShared } from "@/lib/artifactReferral";
import { getSafeLocalStorage } from "@/lib/safeStorage";
import { buildIcpShareText, buildIcpXShareUrl, type IcpScoreCard } from "@/lib/icpScoreCard";

/**
 * Sharing, moved out of the page footer.
 *
 * The share bar sat at the bottom of a long document, which meant the people
 * most likely to share - the ones who just read their score and felt something
 * about it - had to scroll past the entire draft to find it. Most never did.
 *
 * What gets shared is always the score card, never the ICP draft. The score is
 * the part a stranger can react to in one glance; the draft is a working
 * document that means nothing without context, and giving it away costs the
 * thing an account is for.
 */

const AUTO_OPEN_DELAY_MS = 7_000;
const AUTO_OPEN_KEY_PREFIX = "ct_icp_score_share_prompted_";

function linkedinShareUrl(url: string) {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
}

function facebookShareUrl(url: string) {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export interface IcpScoreShareModalProps {
  card: IcpScoreCard;
  /** Mints (or returns) the public score-card URL. */
  onResolveUrl: () => Promise<string | null>;
  /**
   * Identifies this idea for the auto-open guard, so a founder is prompted at
   * most once per result rather than on every visit.
   */
  autoOpenKey?: string | null;
}

export function IcpScoreShareModal({ card, onResolveUrl, autoOpenKey }: IcpScoreShareModalProps) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const hasAutoOpened = useRef(false);

  /*
   * Opens once, after a dwell long enough that the founder has actually read
   * the number. Prompting the instant the score renders covers the one thing
   * that makes someone want to share it. Dismissal is remembered, so this never
   * becomes a nag on a result they come back to.
   */
  useEffect(() => {
    if (!autoOpenKey || hasAutoOpened.current) return;
    const storage = getSafeLocalStorage();
    const key = `${AUTO_OPEN_KEY_PREFIX}${autoOpenKey}`;
    if (storage?.getItem(key)) return;

    const timer = setTimeout(() => {
      hasAutoOpened.current = true;
      storage?.setItem(key, "1");
      setOpen(true);
    }, AUTO_OPEN_DELAY_MS);

    return () => clearTimeout(timer);
  }, [autoOpenKey]);

  /*
   * The public link is made only when someone asks for it: Copy score link,
   * LinkedIn or Facebook. This window opens by itself, so making the link on
   * open published every guest's idea without a choice.
   */
  const ensureUrl = async (): Promise<string | null> => {
    if (url) return url;
    setResolving(true);
    try {
      const resolved = await onResolveUrl();
      if (resolved) {
        setUrl(resolved);
        trackArtifactShared("icp");
      }
      return resolved;
    } catch {
      toast.error("Could not create the score link. You can still download the PNG or share on X.");
      return null;
    } finally {
      setResolving(false);
    }
  };

  const shareText = buildIcpShareText(card);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      toast.success("Post copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the post");
    }
  };

  const handleCopyLink = async () => {
    const resolved = await ensureUrl();
    if (!resolved) return;
    try {
      await navigator.clipboard.writeText(resolved);
      toast.success("Score link copied");
    } catch {
      // Safari refuses a copy that follows a wait. The link now shows above the button.
      toast.message("Your link is ready. Press Copy score link again.");
    }
  };

  const handleNetwork = async (network: "x" | "linkedin" | "facebook") => {
    if (network === "x") {
      window.open(buildIcpXShareUrl(card), "_blank", "noopener,noreferrer");
      return;
    }
    // The tab opens inside the click, before the link exists: browsers block a
    // window that opens after a wait.
    const tab = url ? null : window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const resolved = await ensureUrl();
    if (!resolved) {
      tab?.close();
      return;
    }
    const target = network === "linkedin" ? linkedinShareUrl(resolved) : facebookShareUrl(resolved);
    if (tab) tab.location.replace(target);
    else window.open(target, "_blank", "noopener,noreferrer");
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { downloadIcpScoreCardPng } = await import("@/lib/icpScoreCardExport");
      await downloadIcpScoreCardPng(card);
    } catch {
      toast.error("Could not download the score image. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  const downloadButton = (
    <Button type="button" size="lg" variant="outline" className="gap-2" disabled={downloading} onClick={() => void handleDownload()}>
      {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      {downloading ? "Preparing PNG…" : "Download score PNG"}
    </Button>
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {downloadButton}
        <Button type="button" size="lg" className="gap-2" onClick={() => setOpen(true)}>
          <Share2 className="h-4 w-4" />
          Share your {card.displayScore}/100
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Share your {card.displayScore}/100</DialogTitle>
          </DialogHeader>

          <p className="text-sm leading-6 text-muted-foreground">
            There is no public link until you copy it or post to LinkedIn or Facebook. Anyone with that link sees your idea, score, market, competitors and biggest risk. Your full draft stays private.
          </p>

          <div className="rounded-2xl border border-border bg-muted/40 p-4">
            <p className="whitespace-pre-line text-sm leading-6 text-foreground/80">{shareText}</p>
          </div>

          {downloadButton}
          <p className="text-xs leading-5 text-muted-foreground">
            Download your score image and attach it to your post. X opens with the text ready; add the PNG in its composer.
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => void handleCopy()}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy post"}
            </Button>
            <Button type="button" variant="outline" className="gap-1.5" onClick={() => void handleNetwork("x")}>
              <XIcon className="h-3.5 w-3.5" />X
            </Button>
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 text-[#0a66c2]"
              onClick={() => void handleNetwork("linkedin")}
            >
              <Linkedin className="h-3.5 w-3.5 fill-current" />
              LinkedIn
            </Button>
            <Button
              type="button"
              variant="outline"
              className="gap-1.5 text-[#1877f2]"
              onClick={() => void handleNetwork("facebook")}
            >
              <Facebook className="h-3.5 w-3.5 fill-current" />
              Facebook
            </Button>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {url ? (
              <a href={url} className="min-w-0 flex-1 truncate text-xs text-muted-foreground underline" title={url} target="_blank" rel="noreferrer">
                View score: {url}
              </a>
            ) : null}
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={resolving} onClick={() => void handleCopyLink()}>
              {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Copy score link
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
