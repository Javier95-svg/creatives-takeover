import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useDemo, type ModuleKey } from '../state/DemoStore';
import { benchmarkAt, currentWeek, signalsFor, SIGNAL_THRESHOLDS } from '../model/kpis';
import { OBJECTION_LABELS } from '../demo/fixtures';
import { patterns } from '../model/kpis';

interface Step {
  title: string;
  body: string;
  module: ModuleKey;
  founderId?: string;
  params?: Record<string, string | null | undefined>;
  target: string;
}

/**
 * The five-minute sales journey (plan §17). Every number in the copy is read
 * from the demo data, so the tour can never disagree with the screen.
 */
export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, navigate, statusOf, reasonsOf } = useDemo();
  const [index, setIndex] = useState(0);

  const steps = useMemo<Step[]>(() => {
    const fall = data.cohorts.find((cohort) => cohort.id === 'fall-2026')!;
    const spring = data.cohorts.find((cohort) => cohort.id === 'spring-2026')!;
    const founders = data.founders.filter((founder) => founder.cohortId === fall.id);
    const count = (status: string) => founders.filter((founder) => statusOf(founder) === status).length;
    const risk = founders.find((founder) => statusOf(founder) === 'at_risk') ?? founders[0];
    const reasons = reasonsOf(risk);
    const objection = patterns(founders, 'objectionTag')[0];
    const decisionGrade = founders.filter((founder) => signalsFor(founder) >= SIGNAL_THRESHOLDS.decisionGrade).length;
    const week = currentWeek(fall);
    const a = benchmarkAt(fall, founders, week);
    const b = benchmarkAt(spring, data.founders.filter((founder) => founder.cohortId === spring.id), week);
    return [
      { title: 'The cohort at a glance', body: `${fall.name}, week ${week} of ${fall.weeks}: ${count('on_track')} on track, ${count('needs_attention')} need attention, ${count('at_risk')} at risk, ${count('inactive')} inactive. Every number opens the founders behind it.`, module: 'overview', params: { c: fall.id }, target: 'status-strip' },
      { title: 'Filter to who needs you', body: 'One click on "At risk" filters the founder list. Search, sort and filter by stage, industry or mentor.', module: 'founders', params: { c: fall.id, status: 'at_risk' }, target: 'founder-table' },
      { title: `Open ${risk.startup}`, body: `${risk.name}'s profile: stage, status, mentor and everything recorded since joining.`, module: 'founders', founderId: risk.id, params: { c: fall.id }, target: 'founder-header' },
      { title: 'Why it is flagged', body: `${reasons.length} rules triggered: ${reasons.map((reason) => reason.label.toLowerCase()).join('; ')}. Each shows the data, how long, the milestone affected and a suggested intervention. No AI score.`, module: 'founders', founderId: risk.id, params: { c: fall.id }, target: 'alert-panel' },
      { title: 'Identity: the customer profile', body: `ICP viability ${risk.icp.score}/100 with a broad segment ("${risk.icp.segment}"). The AI recommendation is labelled as AI, never presented as fact.`, module: 'founders', founderId: risk.id, params: { c: fall.id, tab: 'identity' }, target: 'icp-card' },
      { title: 'Validation: the evidence', body: `${signalsFor(risk)} of ${SIGNAL_THRESHOLDS.decisionGrade} weighted signals, all founder-reported. Every interview shows its source: platform-verified, customer-provided or founder-reported.`, module: 'founders', founderId: risk.id, params: { c: fall.id, tab: 'validation' }, target: 'signals-card' },
      { title: 'Intervene', body: 'Log the intervention, add an action with a due date, assign a mentor. The program keeps a history of what it did and whether it worked.', module: 'founders', founderId: risk.id, params: { c: fall.id }, target: 'actions' },
      { title: 'Patterns across the cohort', body: `${decisionGrade} founders already have decision-grade evidence. The most common objection across the cohort is "${objection ? OBJECTION_LABELS[objection.tag] : '—'}" (${objection?.founders ?? 0} founders): a topic for the next workshop.`, module: 'validation', params: { c: fall.id }, target: 'objections' },
      { title: 'A report in one click', body: `The weekly cohort report for week ${week}: preview, change the period, export to PDF or CSV. Figures come from the same records as the dashboard.`, module: 'reports', params: { c: fall.id }, target: 'report-preview' },
      { title: 'Is the program improving?', body: `At week ${week}, ${fall.name} founders averaged ${a.interviewsPerFounder.toFixed(1)} interviews each, against ${b.interviewsPerFounder.toFixed(1)} in ${spring.name}, and reached an ICP draft in ${a.avgDaysToIcp?.toFixed(0)} days on average (vs ${b.avgDaysToIcp?.toFixed(0)}).`, module: 'benchmarking', params: { c: fall.id }, target: 'benchmark-table' },
    ];
  }, [data, statusOf, reasonsOf]);

  const step = steps[index];
  const stepRef = useRef(step);
  stepRef.current = step;

  // Runs only when the step changes: navigating re-renders the store, and the
  // step objects are rebuilt then, so they must not be dependencies here.
  useEffect(() => {
    if (!open) return;
    const step = stepRef.current;
    navigate(step.module, { founderId: step.founderId ?? null, params: step.params });
    let element: Element | null = null;
    const timer = window.setTimeout(() => {
      element = document.querySelector(`[data-tour="${step.target}"]`);
      element?.classList.add('ca-tour-target');
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      element?.classList.remove('ca-tour-target');
    };
  }, [open, index, navigate]);

  useEffect(() => { if (open) setIndex(0); }, [open]);

  if (!open) return null;
  return (
    <div className="ca-tour" role="dialog" aria-label="Guided tour" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-wide text-[var(--ca-accent-ink)]">Guided tour · {index + 1} of {steps.length}</span>
        <button type="button" onClick={onClose} aria-label="Close tour" className="rounded-lg p-1 hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      <h2 className="mt-1 text-lg font-semibold">{step.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-[var(--ca-accent)] transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-sm font-semibold disabled:opacity-40"><ArrowLeft className="h-4 w-4" />Back</button>
        {index < steps.length - 1 ? (
          <button type="button" onClick={() => setIndex(index + 1)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--ca-accent)] px-3 text-sm font-semibold text-[var(--ca-on-accent)]">Next<ArrowRight className="h-4 w-4" /></button>
        ) : (
          <button type="button" onClick={onClose} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--ca-accent)] px-3 text-sm font-semibold text-[var(--ca-on-accent)]">Finish</button>
        )}
      </div>
    </div>
  );
}
