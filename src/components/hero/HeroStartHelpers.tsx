import { Suspense, lazy, useState, type MouseEvent } from "react";
import { captureEvent } from "@/lib/analytics";
import { HERO_MODES, type HeroMode } from "@/lib/heroFunnelRules";

// The samples and the report layout are heavy: load them only on click.
const SampleReportDialog = lazy(() => import("./HeroSampleReportDialog"));

/**
 * Short labels for HERO_MODES[mode].placeholders, in the same order. The full
 * placeholder sentence is what goes into the box; the label is what shows.
 */
const HERO_EXAMPLE_LABELS: Record<HeroMode, readonly string[]> = {
  idea: ["Barber no-shows", "Client revisions", "Law firm bookings", "Crew expenses", "Lapsed gym members"],
  product: ["Hairdresser scheduling", "Photographer invoicing", "Detailer CRM", "Dog groomer bookings", "Crew expense tracker"],
};

const EXAMPLE_COUNT = 3;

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
  const texts = HERO_MODES[mode].placeholders.slice(0, EXAMPLE_COUNT);
  return (
    <div className="ct-start-help">
      <span className="ct-start-help__lead">Or start from one:</span>
      {texts.map((text, index) => (
        <button
          key={text}
          type="button"
          className="ct-start-help__chip"
          title={text}
          onClick={(event) => {
            event.stopPropagation();
            captureEvent("hero_example_clicked", { mode, index });
            onPick(text);
          }}
        >
          {HERO_EXAMPLE_LABELS[mode][index]}
        </button>
      ))}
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
