import { useState, type FormEvent } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ChevronDown, Circle, Lightbulb, Plus } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDemo } from '../state/DemoStore';
import { OBJECTION_LABELS, PAIN_LABELS } from '../demo/fixtures';
import {
  currentWeek, daysSinceActivity, evidenceBySource, formatDay, founderStage, ICP_BAND_LABEL, icpBand, interviewsUpTo, pmfDecision, signalGrade,
  SIGNAL_GRADE_LABEL, SIGNAL_THRESHOLDS, signalsFor, STAGE_LABEL, STAGE_TOOL, verifiedEvidence,
} from '../model/kpis';
import type { AlertReason } from '../model/status';
import type { Founder, Provenance, Stage } from '../model/types';
import { Avatar, Card, DecisionTag, IcpTag, Legend, Metric, ProgressBar, ProvenanceChip, StatusPill } from '../ui/primitives';

type Tab = 'overview' | 'identity' | 'prototype' | 'validation' | 'timeline';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'identity', label: 'Identity' },
  { key: 'prototype', label: 'Prototype' },
  { key: 'validation', label: 'Validation' },
  { key: 'timeline', label: 'Timeline' },
];

const ASSUMPTION_TONE = { confirmed: 'build', rejected: 'stop', testing: 'narrow', untested: '' } as const;

function StageStepper({ founder }: { founder: Founder }) {
  const { cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  const stage = founderStage(founder, cohort);
  const order: Stage[] = ['identity', 'prototype', 'validation'];
  const doneDay: Record<Stage, number | null> = {
    identity: founder.icp.readyDay,
    prototype: founder.demo.publishedDay,
    validation: founder.pmf?.analysedDay ?? founder.decisions.find((decision) => decision.decision !== 'continue')?.day ?? null,
  };
  return (
    <ol className="grid gap-2 sm:grid-cols-3" aria-label="Stage progress">
      {order.map((item, index) => {
        const reached = order.indexOf(stage) >= index;
        const done = doneDay[item] !== null && doneDay[item]! <= Math.max(cohort.todayDay, 0);
        return (
          <li key={item} className={`flex items-center gap-3 rounded-xl border p-3 ${stage === item ? 'border-[var(--ca-accent)] bg-[var(--ca-accent-soft)]' : ''}`}>
            {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--ca-on-track)]" /> : <Circle className={`h-5 w-5 shrink-0 ${reached ? 'text-[var(--ca-accent)]' : 'text-muted-foreground'}`} />}
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{STAGE_LABEL[item]} <span className="font-normal text-muted-foreground">· {STAGE_TOOL[item]}</span></span>
              <span className="block text-xs text-muted-foreground">{done ? `Outcome on ${formatDay(cohort, doneDay[item]!)}` : stage === item ? 'In progress' : reached ? 'Started' : 'Not started'}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function AlertPanel({ founder, reasons }: { founder: Founder; reasons: AlertReason[] }) {
  const { cohortOf, logIntervention, addAction } = useDemo();
  const cohort = cohortOf(founder);
  const [logged, setLogged] = useState<string | null>(null);
  if (!reasons.length) return null;
  return (
    <section className="rounded-2xl border border-[color-mix(in_srgb,var(--ca-risk)_35%,transparent)] bg-[color-mix(in_srgb,var(--ca-risk)_5%,transparent)] p-4" data-tour="alert-panel" aria-label="Why this founder is flagged">
      <h2 className="flex items-center gap-2 text-base font-semibold"><AlertTriangle className="h-5 w-5 text-[var(--ca-risk)]" />Why {founder.startup} is flagged</h2>
      <p className="mt-1 text-xs text-muted-foreground">Rule-based. Each line is a rule the program agreed on, with the data behind it.</p>
      <ul className="mt-3 grid gap-3">
        {reasons.map((reason) => (
          <li key={reason.label} className="rounded-xl border bg-card p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{reason.label}</span>
              {reason.sinceDay !== null ? <span className="text-xs text-muted-foreground">Since {formatDay(cohort, Math.max(1, reason.sinceDay))} · {Math.max(0, cohort.todayDay - reason.sinceDay)} days</span> : null}
            </div>
            <p className="mt-1 text-sm"><span className="text-muted-foreground">Data: </span>{reason.data}</p>
            {reason.milestone ? <p className="mt-1 text-sm"><span className="text-muted-foreground">Milestone affected: </span>{reason.milestone}</p> : null}
            <p className="mt-2 flex gap-2 rounded-lg bg-muted/60 p-2 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ca-accent)]" /><span><span className="font-semibold">Suggested intervention: </span>{reason.suggestion}</span></p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => { logIntervention(founder.id, reason.key === 'milestone' ? 'Milestone support' : 'Check-in', reason.label, reason.suggestion); setLogged(reason.label); }} className="min-h-9 rounded-lg bg-[var(--ca-accent)] px-3 text-xs font-semibold text-[var(--ca-on-accent)]" data-tour="log-intervention">
                {logged === reason.label ? 'Intervention logged ✓' : 'Log this intervention'}
              </button>
              <button type="button" onClick={() => addAction(founder.id, reason.suggestion, new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10))} className="min-h-9 rounded-lg border px-3 text-xs font-semibold">Add as action item</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EvidenceBars({ founder }: { founder: Founder }) {
  const counts = evidenceBySource(founder);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  return (
    <div className="grid gap-2">
      {(['platform', 'customer', 'founder'] as Provenance[]).map((p) => (
        <div key={p} className="grid grid-cols-[150px_minmax(0,1fr)_36px] items-center gap-3 text-sm">
          <ProvenanceChip p={p} />
          <ProgressBar value={counts[p]} max={Math.max(total, 1)} tone={`var(--ca-${p})`} />
          <span className="ca-num text-right font-semibold">{counts[p]}</span>
        </div>
      ))}
    </div>
  );
}

function OverviewTab({ founder }: { founder: Founder }) {
  const { cohortOf, reasonsOf } = useDemo();
  const cohort = cohortOf(founder);
  const signals = signalsFor(founder);
  const evidence = verifiedEvidence(founder);
  const tasksByStage = (['identity', 'prototype', 'validation'] as Stage[]).map((stage) => ({ stage, done: founder.tasks.filter((task) => task.stage === stage && task.done).length, total: founder.tasks.filter((task) => task.stage === stage).length }));
  const pending = founder.tasks.filter((task) => !task.done).slice(0, 5);
  const reasons = reasonsOf(founder);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="ICP viability" value={founder.icp.score ?? '—'} sub={founder.icp.score != null ? `${ICP_BAND_LABEL[icpBand(founder.icp.score)]} (of 100)` : 'No ICP draft yet'} />
        <Metric label="Demo signups" value={founder.demo.published ? founder.demo.signups : '—'} sub={founder.demo.published ? `${founder.demo.verifiedSignups} verified · ${founder.demo.visitors} visitors` : 'Not published'} />
        <Metric label="Interviews" value={founder.interviews.length} sub={`${founder.interviews.filter((i) => i.provenance !== 'founder').length} verified · target ${cohort.interviewTargetPerFounder}`} />
        <Metric label="Weighted signals" value={signals} sub={SIGNAL_GRADE_LABEL[signalGrade(signals)]} />
        <Metric label="PMF score" value={founder.pmf ? founder.pmf.score : '—'} sub={founder.pmf ? <DecisionTag decision={pmfDecision(founder.pmf.score)} /> : 'Not analysed yet'} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Where the evidence comes from" action={<span className="text-xs text-muted-foreground">{evidence.share === null ? 'No evidence yet' : `${Math.round(evidence.share * 100)}% verified`}</span>}>
          <EvidenceBars founder={founder} />
          <p className="mt-3 text-xs text-muted-foreground">Interviews, demo signups and commitments, counted by source. Task completion is shown separately: finishing tasks is not validation.</p>
        </Card>
        <Card title="Tasks" action={<span className="text-xs text-muted-foreground">{founder.tasks.filter((task) => task.done).length} of {founder.tasks.length} done</span>}>
          <div className="grid gap-2">
            {tasksByStage.map((item) => (
              <div key={item.stage} className="grid grid-cols-[90px_minmax(0,1fr)_44px] items-center gap-3 text-sm">
                <span>{STAGE_LABEL[item.stage]}</span>
                <ProgressBar value={item.done} max={item.total} />
                <span className="ca-num text-right text-xs">{item.done}/{item.total}</span>
              </div>
            ))}
          </div>
          {pending.length ? (
            <>
              <p className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Next pending</p>
              <ul className="grid gap-1 text-sm">{pending.map((task) => <li key={task.id} className="flex items-center gap-2"><Circle className="h-3.5 w-3.5 text-muted-foreground" />{task.label}</li>)}</ul>
            </>
          ) : null}
        </Card>
      </div>
      <Card title="Recommended next steps">
        <ul className="grid gap-2 text-sm">
          {reasons.map((reason) => <li key={reason.label} className="flex gap-2"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ca-accent)]" /><span>{reason.suggestion} <span className="text-muted-foreground">(rule: {reason.label})</span></span></li>)}
          <li className="flex flex-wrap items-start gap-2"><ProvenanceChip p="ai" /><span className="min-w-0 flex-1">{founder.icp.aiRecommendation}</span></li>
        </ul>
      </Card>
    </div>
  );
}

function IdentityTab({ founder }: { founder: Founder }) {
  const { cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card title="Ideal customer profile" action={<ProvenanceChip p="platform" />} tour="icp-card">
        <dl className="grid gap-3 text-sm">
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target segment</dt><dd className="mt-1 font-semibold">{founder.icp.segment}</dd>
            {founder.icp.previousSegments.map((previous) => <dd key={previous.segment} className="mt-1 text-xs text-muted-foreground">Before: <s>{previous.segment}</s></dd>)}
          </div>
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ranked pains</dt>
            <dd><ol className="mt-1 grid gap-1.5">{founder.icp.pains.map((pain) => <li key={pain.text} className="flex gap-2"><span className="ca-num font-bold text-[var(--ca-accent)]">{pain.rank}</span><span>{pain.text} <span className="ca-tag ml-1">{PAIN_LABELS[pain.tag] ?? pain.tag}</span></span></li>)}</ol></dd>
          </div>
          <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Value proposition</dt><dd className="mt-1">{founder.icp.valueProposition}</dd></div>
        </dl>
        <p className="mt-4 flex flex-wrap items-start gap-2 rounded-xl bg-muted/50 p-3 text-sm"><ProvenanceChip p="ai" /><span className="min-w-0 flex-1">{founder.icp.aiRecommendation}</span></p>
      </Card>
      <div className="grid gap-3">
        <Card title="ICP viability over time" action={<IcpTag score={founder.icp.score} />}>
          {founder.icp.history.length > 1 ? (
            <div className="h-[150px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={founder.icp.history.map((item) => ({ day: formatDay(cohort, Math.max(1, item.day)), score: item.score }))} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                  <Line dataKey="score" stroke="var(--ca-accent)" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : null}
          <ul className="mt-2 grid gap-1 text-sm">
            {founder.icp.history.map((item) => <li key={item.day} className="flex justify-between gap-3"><span>{item.note}</span><span className="ca-num text-muted-foreground">{item.score}/100 · {item.day < 1 ? 'pre-program' : formatDay(cohort, item.day)}</span></li>)}
            {!founder.icp.history.length ? <li className="text-muted-foreground">No ICP draft yet.</li> : null}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Bands from ICP Builder: promising from 50, strong from 80.</p>
        </Card>
        <Card title="Assumptions">
          <ul className="grid gap-2">
            {founder.assumptions.map((assumption) => (
              <li key={assumption.id} className="rounded-xl border p-3 text-sm">
                <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{assumption.statement}</span><span className="ca-tag" data-tone={ASSUMPTION_TONE[assumption.status] || undefined}>{assumption.status[0].toUpperCase() + assumption.status.slice(1)}</span></span>
                {assumption.evidence ? <span className="mt-1 block text-xs text-muted-foreground">{assumption.evidence}</span> : <span className="mt-1 block text-xs text-muted-foreground">No evidence logged yet</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function PrototypeTab({ founder }: { founder: Founder }) {
  const { cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  const { demo } = founder;
  if (!demo.published) return <Card title="Demo page"><p className="text-sm text-muted-foreground">No demo page published in Demo Studio yet.</p></Card>;
  const steps = [
    { label: 'Visitors', value: demo.visitors, p: 'platform' as Provenance },
    { label: 'Signups', value: demo.signups, p: 'founder' as Provenance },
    { label: 'Verified signups', value: demo.verifiedSignups, p: 'customer' as Provenance },
  ];
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card title="Demo page funnel" action={<span className="text-xs text-muted-foreground">Published {formatDay(cohort, demo.publishedDay!)}</span>}>
        <div className="grid gap-3">
          {steps.map((step) => (
            <div key={step.label} className="grid grid-cols-[130px_minmax(0,1fr)_48px] items-center gap-3 text-sm">
              <span>{step.label}</span>
              <ProgressBar value={step.value} max={Math.max(demo.visitors, 1)} tone={`var(--ca-${step.p})`} />
              <span className="ca-num text-right font-semibold">{step.value}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm">{demo.visitors ? `${((demo.signups / demo.visitors) * 100).toFixed(1)}% of visitors signed up.` : ''} {demo.signups ? `${Math.round((demo.verifiedSignups / Math.max(demo.signups, 1)) * 100)}% of signups are verified.` : 'No signups yet.'}</p>
      </Card>
      <Card title="What visitors said">
        <ul className="grid gap-2">
          {demo.responses.map((response) => (
            <li key={response.quote} className="rounded-xl border p-3 text-sm">
              <span className="block">“{response.quote}”</span>
              <span className="mt-2 flex flex-wrap items-center gap-2">{response.objectionTag ? <span className="ca-tag">{OBJECTION_LABELS[response.objectionTag]}</span> : null}<ProvenanceChip p={response.provenance} /></span>
            </li>
          ))}
          {!demo.responses.length ? <li className="text-sm text-muted-foreground">No responses yet.</li> : null}
        </ul>
      </Card>
      {demo.positioningChanges.length ? (
        <Card title="Positioning changes" className="lg:col-span-2">
          <ul className="grid gap-2 text-sm">{demo.positioningChanges.map((change) => <li key={change.day}><span className="text-muted-foreground">{formatDay(cohort, change.day)}: </span><s className="text-muted-foreground">{change.from}</s> → <span className="font-semibold">{change.to}</span></li>)}</ul>
        </Card>
      ) : null}
    </div>
  );
}

function InterviewRow({ interview, cohortDay }: { interview: Founder['interviews'][number]; cohortDay: (day: number) => string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr onClick={() => setOpen(!open)} aria-expanded={open}>
        <td className="ca-num text-xs">{cohortDay(interview.day)}</td>
        <td><span className="font-semibold">{interview.intervieweeRole}</span><span className="block text-xs text-muted-foreground">{PAIN_LABELS[interview.painTag] ?? interview.painTag}</span></td>
        <td className="text-xs"><span className="ca-num font-semibold">{interview.interest}/5</span> <span className="capitalize text-muted-foreground">· {interview.buyingIntent}</span></td>
        <td className="text-xs">{interview.offeredToPay ? <span className="font-semibold text-[var(--ca-on-track)]">Offered to pay</span> : interview.askedAboutPrice ? 'Asked price' : '—'}</td>
        <td><ProvenanceChip p={interview.provenance} short /></td>
        <td><ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} /></td>
      </tr>
      {open ? (
        <tr><td colSpan={6} className="whitespace-normal bg-muted/40 text-sm"><span className="block">“{interview.quote}”</span><span className="mt-1 block text-xs text-muted-foreground">Segment: {interview.segment}</span>{interview.objectionTag ? <span className="mt-1 block text-xs text-muted-foreground">Objection: {OBJECTION_LABELS[interview.objectionTag]}</span> : null}</td></tr>
      ) : null}
    </>
  );
}

function ValidationTab({ founder }: { founder: Founder }) {
  const { cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  const signals = signalsFor(founder);
  const survey = founder.survey;
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="Evidence toward a decision" action={<span className="ca-tag">{SIGNAL_GRADE_LABEL[signalGrade(signals)]}</span>} tour="signals-card">
          <div className="flex items-end gap-2"><span className="ca-display text-4xl font-semibold">{signals}</span><span className="pb-1 text-sm text-muted-foreground">of {SIGNAL_THRESHOLDS.decisionGrade} weighted signals for a decision-grade read</span></div>
          <div className="mt-3"><ProgressBar value={signals} max={SIGNAL_THRESHOLDS.decisionGrade} marker={SIGNAL_THRESHOLDS.emerging} /></div>
          <ul className="mt-3 grid gap-1 text-sm">
            <li className="flex justify-between"><span>Interviews × 1</span><span className="ca-num">{founder.interviews.length}</span></li>
            <li className="flex justify-between"><span>Survey responses × 0.75</span><span className="ca-num">{survey?.responses ?? 0}</span></li>
            <li className="flex justify-between"><span>Verified demo actions × 0.75 (max 10)</span><span className="ca-num">{founder.demo.published ? Math.min(10, founder.demo.verifiedSignups) : 0}</span></li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Same weights and thresholds as PMF Lab: 5 directional, 10 emerging, 25 decision-grade.</p>
        </Card>
        <Card title="PMF Lab analysis" action={founder.pmf ? <ProvenanceChip p="ai" /> : undefined}>
          {founder.pmf ? (
            <>
              <div className="flex items-center gap-3"><span className="ca-display text-4xl font-semibold">{founder.pmf.score}</span><DecisionTag decision={pmfDecision(founder.pmf.score)} /><span className="text-xs text-muted-foreground">Build ≥75 · Narrow ≥60 · Pivot ≥40 · Stop &lt;40</span></div>
              <div className="mt-3 grid gap-2">
                {[['Demand', founder.pmf.demand], ['Differentiation', founder.pmf.differentiation], ['Timing', founder.pmf.timing], ['Execution risk', founder.pmf.executionRisk]].map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[120px_minmax(0,1fr)_34px] items-center gap-3 text-sm"><span>{label}</span><ProgressBar value={value as number} max={100} /><span className="ca-num text-right">{value}</span></div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">An AI reading of the evidence on {formatDay(cohort, founder.pmf.analysedDay)}. Check it against the interviews below.</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Not run yet. The program milestone is week {cohort.milestones.find((m) => m.metric === 'pmf_analysed')?.dueWeek}.</p>}
        </Card>
      </div>
      <Card title={`Customer interviews (${founder.interviews.length})`} action={<Legend />} tour="interviews">
        {founder.interviews.length ? (
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>Date</th><th>Who · main pain</th><th>Interest · intent</th><th>Price</th><th>Source</th><th aria-label="Expand" /></tr></thead>
              <tbody>{[...founder.interviews].reverse().map((interview) => <InterviewRow key={interview.id} interview={interview} cohortDay={(day) => formatDay(cohort, day)} />)}</tbody>
            </table>
          </div>
        ) : <p className="text-sm text-muted-foreground">No interviews logged.</p>}
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Sean Ellis survey" action={survey ? <ProvenanceChip p="customer" /> : undefined}>
          {survey ? (
            <>
              <div className="flex items-end gap-2"><span className="ca-display text-4xl font-semibold">{survey.veryDisappointedPct}%</span><span className="pb-1 text-sm text-muted-foreground">“very disappointed” · {survey.responses} responses</span></div>
              <div className="mt-3"><ProgressBar value={survey.veryDisappointedPct} max={100} marker={40} tone={survey.veryDisappointedPct >= 40 ? 'var(--ca-on-track)' : undefined} /></div>
              <p className="mt-2 text-xs text-muted-foreground">Marker: the common 40% benchmark.</p>
            </>
          ) : <p className="text-sm text-muted-foreground">No survey sent yet.</p>}
        </Card>
        <Card title="Commitments and payments">
          {founder.commitments.length ? (
            <ul className="grid gap-2 text-sm">{founder.commitments.map((item) => <li key={item.label} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"><span><span className="font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{formatDay(cohort, item.day)}</span></span><ProvenanceChip p={item.provenance} /></li>)}</ul>
          ) : <p className="text-sm text-muted-foreground">None yet. Verified commitments are the strongest demand evidence.</p>}
        </Card>
      </div>
      <Card title="Decisions and the reasoning behind them">
        {founder.decisions.length ? (
          <ol className="grid gap-3">
            {founder.decisions.map((decision) => (
              <li key={decision.id} className="rounded-xl border p-3 text-sm">
                <span className="flex flex-wrap items-center gap-2"><DecisionTag decision={decision.decision} /><span className="text-xs text-muted-foreground">{formatDay(cohort, decision.day)}</span>{decision.changedVariable ? <span className="ca-tag">Changed: {decision.changedVariable}</span> : null}</span>
                <span className="mt-2 block"><span className="text-muted-foreground">Experiment: </span>{decision.experiment}</span>
                <span className="block"><span className="text-muted-foreground">Result: </span>{decision.result}</span>
                <span className="mt-1 block font-semibold">{decision.rationale}</span>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted-foreground">No decision recorded yet.</p>}
      </Card>
    </div>
  );
}

function TimelineTab({ founder }: { founder: Founder }) {
  const { cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  return (
    <Card title="Activity timeline" action={<Legend />}>
      <ol className="ca-timeline">
        {founder.timeline.map((event) => (
          <li key={event.id}>
            <span className="ca-timeline__when">{event.day < 1 ? 'Pre-program' : formatDay(cohort, event.day)}</span>
            <span className="ca-timeline__dot" aria-hidden="true" />
            <span className="min-w-0 pl-4">
              <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{event.title}</span><ProvenanceChip p={event.provenance} short /><span className="text-xs text-muted-foreground">{event.stage === 'program' ? 'Program' : STAGE_LABEL[event.stage]}</span></span>
              <span className="block text-sm text-muted-foreground">{event.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function SideRail({ founder }: { founder: Founder }) {
  const { local, addNote, addAction, toggleAction, resolveIntervention, cohortOf } = useDemo();
  const cohort = cohortOf(founder);
  const [note, setNote] = useState('');
  const [action, setAction] = useState('');
  const [due, setDue] = useState('');
  const notes = local.notes.filter((item) => item.founderId === founder.id);
  const actions = local.actions.filter((item) => item.founderId === founder.id);
  const interventions = local.interventions.filter((item) => item.founderId === founder.id);
  const submitNote = (event: FormEvent) => { event.preventDefault(); if (note.trim()) { addNote(founder.id, note.trim()); setNote(''); } };
  const submitAction = (event: FormEvent) => { event.preventDefault(); if (action.trim()) { addAction(founder.id, action.trim(), due); setAction(''); setDue(''); } };
  return (
    <aside className="grid content-start gap-3" aria-label="Program manager workspace">
      <Card title="Action items" tour="actions">
        <form onSubmit={submitAction} className="grid gap-2">
          <label htmlFor="ca-action" className="sr-only">New action</label>
          <input id="ca-action" value={action} onChange={(event) => setAction(event.target.value)} placeholder="e.g. Mentor intro to 3 buyers" className="h-10 rounded-xl border bg-background px-3 text-sm" />
          <div className="flex gap-2">
            <label htmlFor="ca-due" className="sr-only">Due date</label>
            <input id="ca-due" type="date" value={due} onChange={(event) => setDue(event.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm" />
            <button type="submit" className="inline-flex h-10 items-center gap-1 rounded-xl bg-[var(--ca-accent)] px-3 text-sm font-semibold text-[var(--ca-on-accent)]"><Plus className="h-4 w-4" />Add</button>
          </div>
        </form>
        <ul className="mt-3 grid gap-2">
          {actions.map((item) => (
            <li key={item.id} className="flex items-start gap-2 text-sm">
              <button type="button" onClick={() => toggleAction(item.id)} aria-label={item.done ? 'Mark not done' : 'Mark done'} className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${item.done ? 'border-[var(--ca-on-track)] bg-[var(--ca-on-track)] text-white' : ''}`}>{item.done ? <Check className="h-3.5 w-3.5" /> : null}</button>
              <span className={item.done ? 'text-muted-foreground line-through' : ''}>{item.text}{item.due ? <span className="block text-xs text-muted-foreground">Due {new Date(`${item.due}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span> : null}</span>
            </li>
          ))}
          {!actions.length ? <li className="text-xs text-muted-foreground">No actions yet.</li> : null}
        </ul>
      </Card>
      <Card title="Interventions">
        <ul className="grid gap-2">
          {interventions.map((item) => (
            <li key={item.id} className="rounded-xl border p-2.5 text-sm">
              <span className="flex items-center justify-between gap-2"><span className="font-semibold">{item.type}</span>{item.outcome === 'open' ? <button type="button" onClick={() => resolveIntervention(item.id)} className="text-xs font-semibold text-[var(--ca-accent-ink)]">Mark resolved</button> : <span className="text-xs font-semibold text-[var(--ca-on-track)]">Resolved</span>}</span>
              <span className="block text-xs text-muted-foreground">For: {item.reason}</span>
            </li>
          ))}
          {!interventions.length ? <li className="text-xs text-muted-foreground">None logged. Use “Log this intervention” on an alert.</li> : null}
        </ul>
      </Card>
      <Card title="Internal notes">
        <form onSubmit={submitNote} className="grid gap-2">
          <label htmlFor="ca-note" className="sr-only">New note</label>
          <textarea id="ca-note" value={note} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Visible to the program team only" className="rounded-xl border bg-background p-3 text-sm" />
          <button type="submit" className="h-10 rounded-xl border text-sm font-semibold hover:bg-muted">Save note</button>
        </form>
        <ul className="mt-3 grid gap-2">
          {notes.map((item) => <li key={item.id} className="rounded-xl bg-muted/50 p-2.5 text-sm"><span className="block">{item.text}</span><span className="text-xs text-muted-foreground">{item.author} · {new Date(item.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></li>)}
        </ul>
      </Card>
      <Card title="Weekly check-ins">
        <ul className="grid gap-2">
          {[...founder.checkins].reverse().slice(0, 3).map((checkin) => (
            <li key={checkin.week} className="rounded-xl border p-2.5 text-sm">
              <span className="text-xs font-semibold text-muted-foreground">Week {checkin.week}</span>
              <span className="block"><span className="text-muted-foreground">Wins: </span>{checkin.wins}</span>
              {checkin.blockers ? <span className="block text-[var(--ca-risk)]"><span className="text-muted-foreground">Blocker: </span>{checkin.blockers}</span> : null}
              {checkin.helpNeeded ? <span className="block text-[var(--ca-needs)]"><span className="text-muted-foreground">Help: </span>{checkin.helpNeeded}</span> : null}
            </li>
          ))}
          {!founder.checkins.length ? <li className="text-xs text-muted-foreground">{cohort.status === 'upcoming' ? 'Check-ins start in week 1.' : 'No check-ins submitted.'}</li> : null}
        </ul>
      </Card>
    </aside>
  );
}

export function FounderProfile({ founderId }: { founderId: string }) {
  const { allFounders, navigate, route, statusOf, reasonsOf, cohortOf, mentorOf, assignMentor, mentors } = useDemo();
  const founder = allFounders.find((item) => item.id === founderId);
  if (!founder) return <p className="text-sm text-muted-foreground">Founder not found.</p>;
  const cohort = cohortOf(founder);
  const tab = (route.params.get('tab') as Tab) ?? 'overview';
  const reasons = reasonsOf(founder);
  const days = daysSinceActivity(founder, cohort);
  const mentor = mentorOf(founder);

  return (
    <>
      <button type="button" onClick={() => navigate('founders', { params: { c: cohort.id } })} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />All founders</button>
      <header className="mb-4 flex flex-wrap items-start gap-4" data-tour="founder-header">
        <Avatar name={founder.name} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h1 className="ca-page-title">{founder.startup}</h1><StatusPill status={statusOf(founder)} /></div>
          <p className="mt-1 text-base">{founder.oneLiner}</p>
          <p className="mt-1 text-sm text-muted-foreground">{founder.name} · {founder.industry} · {founder.model} · {founder.country} · {cohort.name} · {founder.lastActivityDay === null ? 'no activity yet' : days === 0 ? 'active today' : `last active ${days} days ago`}</p>
        </div>
        <div className="w-full sm:w-56">
          <label className="mb-1 block text-xs font-semibold text-muted-foreground" htmlFor="ca-mentor">Mentor</label>
          <Select value={mentor ?? 'none'} onValueChange={(value) => value !== 'none' && assignMentor(founder.id, value)}>
            <SelectTrigger id="ca-mentor" className="h-10 rounded-xl"><SelectValue placeholder="Assign a mentor" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none" disabled>Unassigned</SelectItem>
              {mentors.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </header>
      <StageStepper founder={founder} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-4">
          <AlertPanel founder={founder} reasons={reasons} />
          <div className="flex flex-wrap gap-1 rounded-xl border bg-card p-1" role="tablist" aria-label="Founder sections">
            {TABS.map((item) => (
              <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => navigate('founders', { founderId: founder.id, params: { tab: item.key === 'overview' ? null : item.key } })} className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${tab === item.key ? 'bg-[var(--ca-accent-soft)] text-[var(--ca-accent-ink)]' : 'text-muted-foreground hover:text-foreground'}`} data-tour={`tab-${item.key}`}>
                {item.label}
              </button>
            ))}
          </div>
          {tab === 'overview' && <OverviewTab founder={founder} />}
          {tab === 'identity' && <IdentityTab founder={founder} />}
          {tab === 'prototype' && <PrototypeTab founder={founder} />}
          {tab === 'validation' && <ValidationTab founder={founder} />}
          {tab === 'timeline' && <TimelineTab founder={founder} />}
        </div>
        <SideRail founder={founder} />
      </div>
      <p className="mt-6 text-xs text-muted-foreground">Fictional founder, synthetic data · {interviewsUpTo(founder, cohort.todayDay).length} interviews by week {currentWeek(cohort)}.</p>
    </>
  );
}
