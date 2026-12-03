import { useState } from 'react';
import { useDemo } from '../state/DemoStore';
import { OBJECTION_LABELS, PAIN_LABELS } from '../demo/fixtures';
import {
  evidenceBySource, patterns, pmfDecision, signalGrade, SIGNAL_GRADE_LABEL, SIGNAL_THRESHOLDS, signalsFor, type SignalGrade,
} from '../model/kpis';
import type { PmfDecision, Provenance } from '../model/types';
import { Avatar, Card, DecisionTag, Legend, Metric, ProgressBar, ProvenanceChip } from '../ui/primitives';

const GRADE_TONE: Record<SignalGrade, string> = {
  decision_grade: 'var(--ca-on-track)', emerging: 'var(--ca-customer)', directional: '#818cf8', insufficient: 'var(--ca-inactive)',
};

export function Validation() {
  const { cohort, founders, navigate } = useDemo();
  const [grade, setGrade] = useState<SignalGrade | null>(null);
  const rows = founders
    .map((founder) => ({ founder, signals: signalsFor(founder), grade: signalGrade(signalsFor(founder)), sources: evidenceBySource(founder) }))
    .sort((a, b) => b.signals - a.signals);
  const grades: SignalGrade[] = ['decision_grade', 'emerging', 'directional', 'insufficient'];
  const shown = grade ? rows.filter((row) => row.grade === grade) : rows;
  const max = Math.max(SIGNAL_THRESHOLDS.decisionGrade, ...rows.map((row) => row.signals));
  const totals = rows.reduce<Record<Provenance, number>>((acc, row) => ({ platform: acc.platform + row.sources.platform, customer: acc.customer + row.sources.customer, founder: acc.founder + row.sources.founder, ai: 0 }), { platform: 0, customer: 0, founder: 0, ai: 0 });
  const allEvidence = totals.platform + totals.customer + totals.founder;
  const pains = patterns(founders, 'painTag').slice(0, 6);
  const objections = patterns(founders, 'objectionTag').slice(0, 6);
  const assumptions = founders.flatMap((founder) => founder.assumptions.map((assumption) => ({ ...assumption, founder })));
  const counts = { confirmed: 0, rejected: 0, testing: 0, untested: 0 };
  assumptions.forEach((assumption) => { counts[assumption.status] += 1; });
  const analysed = founders.filter((founder) => founder.pmf);
  const decisionCounts: Record<PmfDecision, number> = { build: 0, narrow: 0, pivot: 0, stop: 0 };
  analysed.forEach((founder) => { decisionCounts[pmfDecision(founder.pmf!.score)] += 1; });
  const learnings = assumptions.filter((assumption) => assumption.status === 'rejected' || assumption.status === 'confirmed').slice(0, 8);
  const segmentChanges = founders.filter((founder) => founder.icp.previousSegments.length || founder.decisions.some((decision) => decision.changedVariable));

  return (
    <>
      <header className="mb-5">
        <h1 className="ca-page-title">Validation Intelligence</h1>
        <p className="ca-page-sub">{cohort.name} · what founders have learned about their customers, and how strong the evidence is. Same rules as PMF Lab.</p>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-tour="validation-grades">
        {grades.map((item) => (
          <Metric key={item} label={SIGNAL_GRADE_LABEL[item]} value={rows.filter((row) => row.grade === item).length} tone={GRADE_TONE[item]}
            sub={item === 'decision_grade' ? `${SIGNAL_THRESHOLDS.decisionGrade}+ weighted signals` : item === 'emerging' ? `${SIGNAL_THRESHOLDS.emerging}–${SIGNAL_THRESHOLDS.decisionGrade - 1} signals` : item === 'directional' ? `${SIGNAL_THRESHOLDS.directional}–${SIGNAL_THRESHOLDS.emerging - 1} signals` : `Under ${SIGNAL_THRESHOLDS.directional} signals`}
            onClick={() => setGrade(grade === item ? null : item)} go={grade === item ? 'Show all' : 'Filter'} />
        ))}
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="Evidence toward a decision" action={<span className="text-xs text-muted-foreground">Markers at 5 · 10 · 25 weighted signals</span>} tour="signals-chart">
          <ul className="grid gap-2">
            {shown.map((row) => (
              <li key={row.founder.id}>
                <button type="button" onClick={() => navigate('founders', { founderId: row.founder.id, params: { tab: 'validation' } })} className="grid w-full grid-cols-[minmax(0,170px)_minmax(0,1fr)_88px] items-center gap-3 rounded-lg p-1.5 text-left hover:bg-muted/60">
                  <span className="flex min-w-0 items-center gap-2"><Avatar name={row.founder.name} size={26} /><span className="truncate text-sm font-semibold">{row.founder.startup}</span></span>
                  <span className="relative">
                    <ProgressBar value={row.signals} max={max} tone={GRADE_TONE[row.grade]} label={`${row.signals} signals`} />
                    {[SIGNAL_THRESHOLDS.directional, SIGNAL_THRESHOLDS.emerging, SIGNAL_THRESHOLDS.decisionGrade].map((mark) => <span key={mark} className="absolute -top-0.5 h-3 w-px bg-foreground/40" style={{ left: `${(mark / max) * 100}%` }} aria-hidden="true" />)}
                  </span>
                  <span className="ca-num text-right text-xs"><span className="font-semibold">{row.signals}</span> · {SIGNAL_GRADE_LABEL[row.grade]}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <div className="grid content-start gap-3">
          <Card title="Where the cohort’s evidence comes from" action={<span className="text-xs text-muted-foreground">{allEvidence ? `${Math.round(((totals.platform + totals.customer) / allEvidence) * 100)}% verified` : ''}</span>}>
            <div className="grid gap-2">
              {(['platform', 'customer', 'founder'] as Provenance[]).map((p) => (
                <div key={p} className="grid grid-cols-[150px_minmax(0,1fr)_40px] items-center gap-3 text-sm">
                  <ProvenanceChip p={p} />
                  <ProgressBar value={totals[p]} max={Math.max(allEvidence, 1)} tone={`var(--ca-${p})`} />
                  <span className="ca-num text-right font-semibold">{totals[p]}</span>
                </div>
              ))}
            </div>
            {rows.filter((row) => row.sources.platform + row.sources.customer === 0 && row.sources.founder > 0).length ? (
              <p className="mt-3 rounded-lg bg-[color-mix(in_srgb,var(--ca-needs)_12%,transparent)] p-2 text-xs">
                Only founder-reported evidence: {rows.filter((row) => row.sources.platform + row.sources.customer === 0 && row.sources.founder > 0).map((row) => row.founder.startup).join(', ')}.
              </p>
            ) : null}
          </Card>
          <Card title="PMF Lab decisions" action={<ProvenanceChip p="ai" />}>
            {analysed.length ? (
              <div className="flex flex-wrap gap-2">{(Object.keys(decisionCounts) as PmfDecision[]).map((decision) => <span key={decision} className="flex items-center gap-1.5"><DecisionTag decision={decision} /><span className="ca-num text-sm font-semibold">{decisionCounts[decision]}</span></span>)}</div>
            ) : <p className="text-sm text-muted-foreground">No founder has run the PMF Lab analysis yet.</p>}
            <p className="mt-2 text-xs text-muted-foreground">{analysed.length} of {founders.length} analysed. Build ≥75 · Narrow ≥60 · Pivot ≥40 · Stop &lt;40.</p>
          </Card>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Recurring customer pains" action={<span className="text-xs text-muted-foreground">Across all interviews</span>} tour="pains">
          <ul className="grid gap-2">
            {pains.map((item) => (
              <li key={item.tag} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
                <span className="font-semibold">{PAIN_LABELS[item.tag] ?? item.tag}</span>
                <span className="ca-num text-xs text-muted-foreground">{item.founders} founders · {item.interviews} interviews</span>
                <span className="col-span-2"><ProgressBar value={item.founders} max={founders.length} /></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Recurring objections" action={<span className="text-xs text-muted-foreground">What stops customers buying</span>} tour="objections">
          <ul className="grid gap-2">
            {objections.map((item) => (
              <li key={item.tag} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
                <span className="font-semibold">{OBJECTION_LABELS[item.tag] ?? item.tag}</span>
                <span className="ca-num text-xs text-muted-foreground">{item.founders} founders · {item.interviews} interviews</span>
                <span className="col-span-2"><ProgressBar value={item.founders} max={founders.length} tone="var(--ca-needs)" /></span>
              </li>
            ))}
          </ul>
          {objections[0] ? <p className="mt-3 text-xs text-muted-foreground">Cohort-wide pattern worth a workshop: “{OBJECTION_LABELS[objections[0].tag]}” came up for {objections[0].founders} founders.</p> : null}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card title="What founders have learned" action={<span className="text-xs text-muted-foreground">{counts.confirmed} confirmed · {counts.rejected} rejected · {counts.testing} testing · {counts.untested} untested</span>}>
          <ul className="grid gap-2">
            {learnings.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => navigate('founders', { founderId: item.founder.id, params: { tab: 'identity' } })} className="w-full rounded-xl border p-3 text-left text-sm hover:bg-muted/50">
                  <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{item.statement}</span><span className="ca-tag" data-tone={item.status === 'confirmed' ? 'build' : 'stop'}>{item.status === 'confirmed' ? 'Confirmed' : 'Rejected'}</span></span>
                  <span className="mt-1 block text-xs text-muted-foreground">{item.founder.startup} · {item.evidence}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Changes in target customer">
          {segmentChanges.length ? (
            <ul className="grid gap-2 text-sm">
              {segmentChanges.map((founder) => {
                const change = founder.decisions.find((decision) => decision.changedVariable);
                return (
                  <li key={founder.id} className="rounded-xl border p-3">
                    <span className="font-semibold">{founder.startup}</span>
                    {founder.icp.previousSegments.map((previous) => <span key={previous.segment} className="block text-xs text-muted-foreground"><s>{previous.segment}</s> → {founder.icp.segment}</span>)}
                    {change ? <span className="mt-1 flex flex-wrap items-center gap-2 text-xs"><DecisionTag decision={change.decision} /><span>{change.changedVariable}</span></span> : null}
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No segment changes recorded.</p>}
        </Card>
      </div>
      <div className="mt-4"><Legend /></div>
    </>
  );
}
