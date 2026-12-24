import { IcpFolioDocument } from "@/components/icp/IcpFolioDocument";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  SAMPLE_ICP_PREVIEW_SAMPLES,
  SAMPLE_ICP_SECTION_EXPLAINERS,
} from "@/components/icp/sampleIcpPreviewData";

/**
 * A finished ICP report on a made-up idea, opened from the homepage idea box
 * so a visitor can see what they get before writing their own. Loaded only on
 * click: the samples and the folio are far too heavy for the homepage bundle.
 */
export default function HeroSampleReportDialog({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const sample = SAMPLE_ICP_PREVIEW_SAMPLES[0];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto p-0 sm:rounded-3xl">
        <div className="px-5 pt-5 sm:px-7 sm:pt-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Sample report</p>
          <DialogTitle className="mt-1 text-xl font-semibold sm:text-2xl">{sample.label}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            A made-up idea, written out in full. Yours shows the customer and the pain first; an account unlocks the rest.
          </DialogDescription>
        </div>
        {/* The report's section rail sits outside it, beyond a dialog's edge. */}
        <div className="px-3 pb-4 sm:px-5 sm:pb-6 [&_.icp-folio-shell_aside]:!hidden">
          <IcpFolioDocument
            draft={sample.draft}
            documentLabel={`Sample: ${sample.label}`}
            tone="landingPreview"
            layout="embedded"
            sectionExplainers={SAMPLE_ICP_SECTION_EXPLAINERS}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
