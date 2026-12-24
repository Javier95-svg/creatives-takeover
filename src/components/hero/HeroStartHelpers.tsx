import { Suspense, lazy, useState, type MouseEvent } from "react";
import { captureEvent } from "@/lib/analytics";
import { type HeroMode } from "@/lib/heroFunnelRules";

// The samples and the report layout are heavy: load them only on click.
const SampleReportDialog = lazy(() => import("./HeroSampleReportDialog"));

/**
 * Common or currently trending business ideas (researched 2026-12-24): the
 * label shows on the chip, the sentence goes into the box. Idea mode mixes the
 * most-searched business types (cleaning tops Google search interest) with the
 * 2026 trends (AI agencies, UGC, social commerce). Product mode lists what
 * builders are shipping now (AI agents, vertical booking and invoicing apps,
 * content repurposing, AI-search visibility). Refresh when the trends move.
 */
const HERO_EXAMPLES: Record<HeroMode, readonly { label: string; text: string }[]> = {
  idea: [
    { label: "AI marketing agency", text: "an AI marketing agency that runs ads and social media for local businesses" },
    { label: "UGC video studio", text: "a studio that makes creator-style UGC videos for online brands" },
    { label: "Cleaning company", text: "a home and office cleaning company with online booking" },
    { label: "TikTok Shop brand", text: "a beauty brand that sells mainly through TikTok Shop and Instagram" },
    { label: "Online tutoring", text: "an online tutoring service that matches students with vetted tutors" },
  ],
  product: [
    { label: "AI support agent", text: "an AI agent that answers support chats and emails for online stores" },
    { label: "Podcast-to-posts tool", text: "a tool that turns one podcast episode into a week of social posts" },
    { label: "Clinic booking app", text: "a booking app with reminders that cuts no-shows for dental and physio clinics" },
    { label: "Trades invoicing app", text: "a quote-to-invoice app for plumbers, electricians and other trades" },
    { label: "AI search tracker", text: "a tool that shows brands how often ChatGPT and other AI assistants recommend them" },
  ],
};

function useSampleReport(mode: HeroMode) {
  const [open, setOpen] = useState(false);
  const show = (event: MouseEvent) => {
    event.stopPropagation();
    captureEvent("hero_sample_report_opened", { mode });
    setOpen(true);
  };
  const dialog = open ? (
    <Suspense fallback={null}>
      <SampleReportDialog open onOpenChange={setOpen} />
    </Suspense>
  ) : null;
  return { show, dialog };
}

/**
 * Inside the idea card while it is empty: example ideas that fill the box
 * without sending it. On phones, where the bottom bar has no room, the sample
 * report link sits at the end of this row instead.
 */
export function HeroStartExamples({ mode, onPick }: { mode: HeroMode; onPick: (text: string) => void }) {
  const sample = useSampleReport(mode);
  return (
    <div className="ct-start-help">
      <span className="ct-start-help__lead">Or start from one:</span>
      {/* A slow sideways loop: the set is drawn twice so the track can slide
          half its width and start over seamlessly. The copy is hidden from
          screen readers and the tab order; hover, focus or a tap pauses it,
          and reduced motion shows one still set. */}
      <div className="ct-start-help__chips">
        <div className="ct-start-help__track">
          {[0, 1].map((copy) => (
            <div key={copy} className="ct-start-help__set" aria-hidden={copy === 1 ? true : undefined}>
              {HERO_EXAMPLES[mode].map((example, index) => (
                <button
                  key={example.label}
                  type="button"
                  className="ct-start-help__chip"
                  title={example.text}
                  tabIndex={copy === 1 ? -1 : undefined}
                  onClick={(event) => {
                    event.stopPropagation();
                    captureEvent("hero_example_clicked", { mode, index, example: example.label });
                    onPick(example.text);
                  }}
                >
                  {example.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {mode === "idea" ? (
        <button type="button" className="ct-start-help__link ct-start-help__link--phone" onClick={sample.show}>
          Sample report
        </button>
      ) : null}
      {sample.dialog}
    </div>
  );
}

/** In the idea card's bottom bar, after the mode switch: the sample report. */
export function HeroSampleReportLink({ mode }: { mode: HeroMode }) {
  const sample = useSampleReport(mode);
  if (mode !== "idea") return null;
  return (
    <>
      <button type="button" className="ct-start-help__link ct-start-help__link--bar" onClick={sample.show}>
        Sample report
      </button>
      {sample.dialog}
    </>
  );
}
