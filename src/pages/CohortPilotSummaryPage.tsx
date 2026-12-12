import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useCohortDashboard } from '@/hooks/useCohortContext';
import { captureEvent } from '@/lib/analytics';
import { COHORT_STAGE_LABELS, cohortPilotSummary } from '@/lib/cohorts';

const formatDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Printing shows only the summary, without the workspace frame around it.
const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .pilot-summary, .pilot-summary * { visibility: visible !important; }
  .pilot-summary { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 0 !important; }
  .pilot-summary [data-print-hide] { display: none !important; }
  .pilot-summary [data-print-only] { display: block !important; }
  .pilot-summary .pilot-summary__card { break-inside: avoid; box-shadow: none !important; }
}
`;

/**
 * The end-of-pilot summary (brief 2026-12-11, 5.5) for program staff and our
 * team: the same consented dashboard data as the CSV, printable as a PDF.
 * Our team writes the commentary; it isn't saved, only printed.
 */
export default function CohortPilotSummaryPage() {
  const { cohortId = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, error } = useCohortDashboard(cohortId);
  const [commentary, setCommentary] = useState('');

  useEffect(() => {
    if (cohortId) captureEvent('pilot_summary_viewed', { cohort_id: cohortId });
  }, [cohortId]);

  if (isLoading) return <Skeleton className="m-6 h-96 rounded-xl" />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Card className="border-border/60 bg-card/70">
          <CardContent className="p-6 text-sm text-muted-foreground">
            We couldn’t load this cohort. Only the program’s staff and the Creatives Takeover team can see its summary.
          </CardContent>
        </Card>
      </div>
    );
  }

  const { cohort, members } = data;
  const summary = cohortPilotSummary(members);
  const percent = Math.round(summary.activationRate * 100);
  const maxStage = Math.max(1, ...summary.stagesAtJoin, ...summary.stagesNow);

  const tiles = [
    { label: 'Founders', value: String(summary.founders) },
    { label: 'Activated: completed a stage result since joining', value: `${summary.activated}/${summary.founders}`, note: `${percent}%` },
    { label: 'Moved up at least one stage', value: `${summary.movedUp}/${summary.founders}` },
    { label: 'Interviews (verified / total)', value: `${summary.interviews.verified} / ${summary.interviews.total}` },
    { label: 'Evidence (verified / total)', value: `${summary.evidence.verified} / ${summary.evidence.total}` },
    { label: 'Experiments run', value: String(summary.experimentsRun) },
    { label: 'Decisions reached', value: String(summary.decisions) },
    { label: 'Weekly check-ins', value: String(summary.checkins) },
  ];

  return (
    <div className="pilot-summary mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Helmet><title>Pilot summary · {cohort.programName || cohort.cohortName}</title></Helmet>
      <style>{PRINT_CSS}</style>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3" data-print-hide>
        {/* Back to where it was opened: the program dashboard, or /admin/cohorts/:id for our team. */}
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/dashboard'))}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to the dashboard
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden="true" /> Print or save as PDF
        </Button>
      </div>

      <header className="mb-6">
        <Badge variant="secondary" className="mb-3 rounded-full">Pilot summary</Badge>
        <h1 className="font-space-grotesk text-3xl font-semibold tracking-tight text-foreground">
          {cohort.programName || cohort.cohortName}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {cohort.programName ? `${cohort.cohortName} · ` : ''}
          {formatDate(cohort.startDate)} – {formatDate(cohort.endDate)} · prepared {formatDate(data.generatedAt)}
        </p>
      </header>

      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Cohort numbers">
        {tiles.map((tile) => (
          <div key={tile.label} className="pilot-summary__card rounded-xl border border-border/60 bg-card/70 p-4">
            <p className="font-space-grotesk text-2xl font-semibold tabular-nums text-foreground">
              {tile.value}
              {tile.note ? <span className="ml-2 text-base font-medium text-muted-foreground">{tile.note}</span> : null}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{tile.label}</p>
          </div>
        ))}
      </section>

      <Card className="pilot-summary__card mb-6 border-border/60 bg-card/70">
        <CardContent className="p-5">
          <h2 className="font-space-grotesk text-lg font-semibold text-foreground">Stages: when they joined and now</h2>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-semibold">Stage</th>
                <th className="py-2 pr-4 font-semibold">At join</th>
                <th className="py-2 font-semibold">Now</th>
              </tr>
            </thead>
            <tbody>
              {COHORT_STAGE_LABELS.map((label, index) => (
                <tr key={label} className="border-t border-border/40">
                  <td className="py-2 pr-4 text-foreground">{label}</td>
                  {[summary.stagesAtJoin[index], summary.stagesNow[index]].map((count, column) => (
                    <td key={column} className="py-2 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="w-6 tabular-nums text-foreground">{count}</span>
                        <span
                          className={column === 0 ? 'h-2 rounded-full bg-muted-foreground/40' : 'h-2 rounded-full bg-primary'}
                          style={{ width: `${(count / maxStage) * 8}rem` }}
                          aria-hidden="true"
                        />
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-sm text-foreground">
            <span className="font-semibold">Reached Launch or Traction: </span>
            {summary.reachedMarket.length ? summary.reachedMarket.join(', ') : 'none yet.'}
          </p>
        </CardContent>
      </Card>

      <Card className="pilot-summary__card mb-6 border-border/60 bg-card/70">
        <CardContent className="p-5">
          <h2 className="font-space-grotesk text-lg font-semibold text-foreground">Our commentary</h2>
          <p className="mt-1 text-xs text-muted-foreground" data-print-hide>
            Written by the Creatives Takeover team: key findings, each startup’s decision and recommended next steps. It isn’t saved, so print or save as PDF when it’s ready.
          </p>
          <Textarea
            className="mt-3 min-h-48"
            value={commentary}
            onChange={(event) => setCommentary(event.target.value)}
            placeholder="Key findings, decisions and next steps."
            aria-label="Commentary"
            data-print-hide
          />
          <p className="mt-3 hidden whitespace-pre-wrap text-sm text-foreground" data-print-only>
            {commentary || ' '}
          </p>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Method: counts cover what each founder did since joining the cohort, for founders who agreed to share their progress. Verified means the platform observed it,
        or a customer action or payment backs it; the rest is reported by the founder. Thirty days won’t prove product-market fit, guarantee paying customers or make a
        startup investment-ready. They give every founder a disciplined process and documented evidence.
      </p>
    </div>
  );
}
