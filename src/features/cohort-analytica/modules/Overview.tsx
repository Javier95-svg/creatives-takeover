import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, CalendarClock, CheckCircle2 } from 'lucide-react';
import { useDemo } from '../state/DemoStore';
import {
  currentWeek, dateOfDay, decisionMix, DECISION_LABEL, founderStage, milestoneProgress, signalsFor, SIGNAL_THRESHOLDS, STAGE_LABEL, STAGE_TOOL, verifiedEvidence, weeklySeries,
} from '../model/kpis';
import { STATUS_LABEL } from '../model/status';
import type { FounderStatus, PmfDecision, Stage } from '../model/types';
import { Avatar, Card, Metric, ProgressBar, StatusPill } from '../ui/primitives';

const STATUS_TONE: Record<string, string> = {
  on_track: 'var(--ca-on-track)', needs_attention: 'var(--ca-needs)', at_risk: 'var(--ca-risk)', inactive: 'var(--ca-inactive)',
};

function PageHead({ title, sub }: { title: string; sub: string }) {
  return (
    <header className="mb-6">
      <h1 className="ca-page-title">{title}</h1>
      <p className="ca-page-sub">{sub}</p>
    </header>
  );
}

function StageFunnel() {
  const { cohort, founders, navigate } = useDemo();
  const stages: Stage[] = ['identity', 'prototype', 'validation'];
  const counts = stages.map((stage) => founders.filter((founder) => founderStage(founder, cohort) === stage).length);
  return (
    <Card title="Where founders are" action={<span className="text-xs text-muted-foreground">Stage from completed work, not self-declared</span>} tour="stage-funnel">
      <div className="grid gap-3">
        {stages.map((stage, index) => (
          <button key={stage} type="button" onClick={() => navigate('founders', { params: { stage } })} className="group grid grid-cols-[120px_minmax(0,1fr)_40px] items-center gap-3 rounded-xl p-2 text-left hover:bg-muted/60">
            <span>
              <span className="block text-sm font-semibold">{STAGE_LABEL[stage]}</span>
              <span className="block text-xs text-muted-foreground">{STAGE_TOOL[stage]}</span>
            </span>
            <ProgressBar value={counts[index]} max={founders.length} tone={['#38bdf8', '#818cf8', 'var(--ca-accent)'][index]} label={`${counts[index]} founders in ${STAGE_LABEL[stage]}`} />
            <span className="ca-num text-right text-sm font-bold">{counts[index]}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function ActivityChart() {
  const { cohort, founders } = useDemo();
  const series = weeklySeries(cohort, founders);
  return (
    <Card title="Weekly activity" action={<span className="text-xs text-muted-foreground">Interviews logged (bars) · check-in rate (line)</span>}>
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis dataKey="week" tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
            <YAxis yAxisId="left" tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <YAxis yAxisId="right" orientation="right" domain={[0, 100]} hide />
            <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', fontSize: 12 }} formatter={(value: number, name: string) => (name === 'checkinRate' ? [`${value}%`, 'Check-in rate'] : [value, name === 'interviews' ? 'Interviews' : name])} />
            <Bar yAxisId="left" dataKey="interviews" fill="var(--ca-accent)" radius={[6, 6, 0, 0]} />
            <Line yAxisId="right" dataKey="checkinRate" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function NeedsYou() {
  const { founders, reasonsOf, statusOf, navigate } = useDemo();
  const flagged = founders
    .map((founder) => ({ founder, reasons: reasonsOf(founder), status: statusOf(founder) }))
    .filter((item) => item.reasons.length > 0)
    .sort((a, b) => b.reasons.length - a.reasons.length);
  return (
    <Card title="Needs you this week" action={<button type="button" onClick={() => navigate('alerts')} className="text-xs font-semibold text-[var(--ca-accent-ink)]">All alerts →</button>} tour="needs-you">
      {flagged.length === 0 ? (
        <p className="text-sm text-muted-foreground">No founder triggered an alert rule this week.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {flagged.map(({ founder, reasons, status }) => (
            <li key={founder.id}>
              <button type="button" onClick={() => navigate('founders', { founderId: founder.id })} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md">
                <Avatar name={founder.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{founder.startup}</span><StatusPill status={status} /></span>
                  <span className="block truncate text-xs text-muted-foreground">{reasons.map((reason) => reason.label).join(' · ')}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MilestonesCard() {
  const { cohort, founders, navigate } = useDemo();
  const week = currentWeek(cohort);
  return (
    <Card title="Program milestones" action={<button type="button" onClick={() => navigate('founders', { params: { view: 'milestones' } })} className="text-xs font-semibold text-[var(--ca-accent-ink)]">Milestone view →</button>}>
      <ul className="grid gap-3">
        {cohort.milestones.map((milestone) => {
          const progress = founders.map((founder) => milestoneProgress(founder, milestone, cohort));
          const met = progress.filter((item) => item.state === 'met' || item.state === 'met_late').length;
          const overdue = progress.filter((item) => item.state === 'overdue').length;
          const past = week > milestone.dueWeek || cohort.status === 'completed';
          return (
            <li key={milestone.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
              <span className="text-sm font-semibold">{milestone.label} <span className="font-normal text-muted-foreground">· week {milestone.dueWeek}</span></span>
              <span className="ca-num text-sm">{met}/{founders.length}{overdue ? <span className="ml-2 text-xs font-bold text-[var(--ca-risk)]">{overdue} overdue</span> : null}</span>
              <span className="col-span-2"><ProgressBar value={met} max={founders.length} tone={past && overdue ? 'var(--ca-needs)' : undefined} /></span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ActiveOverview() {
  const { cohort, founders, statusOf, navigate, data } = useDemo();
  const week = currentWeek(cohort);
  const statuses: FounderStatus[] = ['on_track', 'needs_attention', 'at_risk', 'inactive'];
  const interviews = founders.reduce((sum, founder) => sum + founder.interviews.length, 0);
  const target = founders.length * cohort.interviewTargetPerFounder;
  const pace = Math.round((week / cohort.weeks) * target);
  const decisionGrade = founders.filter((founder) => signalsFor(founder) >= SIGNAL_THRESHOLDS.decisionGrade).length;
  const evidence = founders.reduce((acc, founder) => { const e = verifiedEvidence(founder); return { v: acc.v + e.verified, t: acc.t + e.total }; }, { v: 0, t: 0 });
  const due = cohort.milestones.filter((milestone) => milestone.dueWeek < week);
  const dueResults = due.flatMap((milestone) => founders.map((founder) => milestoneProgress(founder, milestone, cohort).state));
  const onTime = dueResults.length ? Math.round((dueResults.filter((state) => state === 'met').length / dueResults.length) * 100) : null;
  const asOf = new Date(`${data.today}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <>
      <PageHead title={`${cohort.name} overview`} sub={`${founders.length} founders · week ${week} of ${cohort.weeks} · as of ${asOf}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-tour="status-strip">
        {statuses.map((status) => {
          const count = founders.filter((founder) => statusOf(founder) === status).length;
          return <Metric key={status} label={STATUS_LABEL[status]} value={count} tone={STATUS_TONE[status]} sub={`${Math.round((count / founders.length) * 100)}% of the cohort`} onClick={() => navigate('founders', { params: { status } })} go="See founders" tour={`status-${status}`} />;
        })}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Customer interviews"
          value={<span>{interviews}<span className="text-base text-muted-foreground"> / {target}</span></span>}
          sub={<span className="grid gap-1.5"><ProgressBar value={interviews} max={target} marker={pace} label={`${interviews} of ${target}; pace marker at ${pace}`} /><span>Pace for week {week}: {pace}. Target {cohort.interviewTargetPerFounder} per founder.</span></span>}
          onClick={() => navigate('validation')}
          go="Validation"
          tour="kpi-interviews"
        />
        <Metric label="Decision-grade evidence" value={`${decisionGrade}/${founders.length}`} sub="Founders with 25+ weighted signals (PMF Lab rule)" onClick={() => navigate('validation')} go="See who" />
        <Metric label="Verified evidence" value={evidence.t ? `${Math.round((evidence.v / evidence.t) * 100)}%` : '—'} sub={`${evidence.v} of ${evidence.t} items platform-verified or customer-provided`} onClick={() => navigate('validation')} go="Evidence sources" />
        <Metric label="Milestones on time" value={onTime === null ? '—' : `${onTime}%`} sub={`${due.length} milestone${due.length === 1 ? '' : 's'} due so far`} onClick={() => navigate('founders', { params: { view: 'milestones' } })} go="Milestone view" />
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <StageFunnel />
        <ActivityChart />
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <NeedsYou />
        <MilestonesCard />
      </div>
    </>
  );
}

function CompletedOverview() {
  const { cohort, founders, navigate } = useDemo();
  const mix = decisionMix(founders);
  const decisions: PmfDecision[] = ['build', 'narrow', 'pivot', 'stop'];
  const tones = { build: 'var(--ca-on-track)', narrow: 'var(--ca-customer)', pivot: 'var(--ca-needs)', stop: 'var(--ca-risk)' };
  const interviews = founders.reduce((sum, founder) => sum + founder.interviews.length, 0);
  const decisionGrade = founders.filter((founder) => signalsFor(founder) >= SIGNAL_THRESHOLDS.decisionGrade).length;
  return (
    <>
      <PageHead title={`${cohort.name}: final outcomes`} sub={`${founders.length} founders · program completed after ${cohort.weeks} weeks`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {decisions.map((decision) => (
          <Metric key={decision} label={`Decision: ${DECISION_LABEL[decision]}`} value={mix[decision]} tone={tones[decision]} sub="Recorded with evidence and rationale" onClick={() => navigate('founders', { params: { decision } })} go="See founders" />
        ))}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <Metric label="Customer interviews" value={interviews} sub={`${(interviews / founders.length).toFixed(1)} per founder`} />
        <Metric label="Decision-grade evidence" value={`${decisionGrade}/${founders.length}`} sub="25+ weighted signals by the end" />
        <Metric label="Compare with the current cohort" value="Benchmark" sub="Same week, same rules" onClick={() => navigate('benchmarking')} go="Open benchmarking" />
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <StageFunnel />
        <ActivityChart />
      </div>
    </>
  );
}

function UpcomingOverview() {
  const { cohort, founders, navigate } = useDemo();
  const start = dateOfDay(cohort, 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <>
      <PageHead title={`${cohort.name}: onboarding`} sub={`${founders.length} founders · program starts ${start}`} />
      <div className="grid gap-3 md:grid-cols-3">
        <Metric label="Founders joined" value={founders.length} sub="All agreed to share progress" />
        <Metric label="Pre-work: ICP draft" value={`${founders.filter((founder) => founder.icp.ready).length}/${founders.length}`} sub="Started before day 1" />
        <Metric label="Milestones set" value={cohort.milestones.length} sub="Configured for this program" onClick={() => navigate('settings')} go="Program settings" />
      </div>
      <Card title="Onboarding checklist" className="mt-3">
        <ul className="grid gap-2">
          {founders.map((founder) => (
            <li key={founder.id}>
              <button type="button" onClick={() => navigate('founders', { founderId: founder.id })} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:bg-muted/50">
                <Avatar name={founder.name} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{founder.startup}</span><span className="block text-xs text-muted-foreground">{founder.name} · {founder.industry}</span></span>
                {founder.icp.ready ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ca-on-track)]"><CheckCircle2 className="h-4 w-4" />ICP pre-work done</span> : <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="h-4 w-4" />Starts week 1</span>}
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

export function Overview() {
  const { cohort } = useDemo();
  if (cohort.status === 'upcoming') return <UpcomingOverview />;
  if (cohort.status === 'completed') return <CompletedOverview />;
  return <ActiveOverview />;
}
