import { useState } from 'react';
import { ArrowRight, ChevronDown, ShieldCheck } from 'lucide-react';
import { useDemo } from '../state/DemoStore';
import { INACTIVE_DAYS, QUIET_DAYS, STATUS_LABEL } from '../model/status';
import type { FounderStatus } from '../model/types';
import { Avatar, Card, Empty, StatusPill } from '../ui/primitives';

const SEVERITY: Record<FounderStatus, number> = { at_risk: 0, inactive: 1, needs_attention: 2, on_track: 3, onboarding: 4, completed: 5 };

export function Alerts() {
  const { cohort, founders, reasonsOf, statusOf, navigate, local, allFounders, resolveIntervention, logIntervention } = useDemo();
  const [showRules, setShowRules] = useState(false);
  const flagged = founders
    .map((founder) => ({ founder, status: statusOf(founder), reasons: reasonsOf(founder) }))
    .filter((item) => item.reasons.length)
    .sort((a, b) => SEVERITY[a.status] - SEVERITY[b.status] || b.reasons.length - a.reasons.length);
  const interventions = local.interventions;

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ca-page-title">Alerts & Interventions</h1>
          <p className="ca-page-sub">{cohort.name} · {flagged.length} of {founders.length} founders triggered a rule this week.</p>
        </div>
        <button type="button" onClick={() => setShowRules(!showRules)} aria-expanded={showRules} className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-3 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-[var(--ca-accent)]" />How alerts work<ChevronDown className={`h-4 w-4 transition ${showRules ? 'rotate-180' : ''}`} />
        </button>
      </header>

      {showRules ? (
        <Card className="mb-4" title="The rules (no AI scoring)">
          <ul className="grid gap-1.5 text-sm md:grid-cols-2">
            <li><span className="font-semibold">Quiet:</span> no recorded activity for {QUIET_DAYS}+ days.</li>
            <li><span className="font-semibold">Inactive:</span> no recorded activity for {INACTIVE_DAYS}+ days.</li>
            <li><span className="font-semibold">Missed check-in:</span> no check-in for last week (from week 2).</li>
            <li><span className="font-semibold">Blocker / help:</span> raised in the latest weekly check-in.</li>
            <li><span className="font-semibold">Behind a milestone:</span> a program milestone is past its due week and not met.</li>
            <li><span className="font-semibold">No verified evidence:</span> from week 5, all interviews and signups are founder-reported.</li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Status: {STATUS_LABEL.needs_attention} = 1 rule · {STATUS_LABEL.at_risk} = 2+ rules · {STATUS_LABEL.inactive} = {INACTIVE_DAYS}+ quiet days. Nothing is flagged before it is due, and missing data is never treated as poor performance. Each program can change the thresholds.</p>
        </Card>
      ) : null}

      {cohort.status !== 'active' ? (
        <Empty>{cohort.status === 'completed' ? 'This cohort has finished. Alerts run while a program is live.' : 'Alerts start in week 1.'}</Empty>
      ) : flagged.length === 0 ? (
        <Empty>No founder triggered an alert rule this week.</Empty>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2" data-tour="alert-list">
          {flagged.map(({ founder, status, reasons }) => (
            <Card key={founder.id}>
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={founder.name} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{founder.startup}</span><span className="block text-xs text-muted-foreground">{founder.name} · {founder.industry}</span></span>
                <StatusPill status={status} />
              </div>
              <ul className="mt-3 grid gap-2">
                {reasons.map((reason) => (
                  <li key={reason.label} className="rounded-xl bg-muted/50 p-2.5 text-sm">
                    <span className="font-semibold">{reason.label}</span>
                    <span className="block text-xs text-muted-foreground">{reason.data}{reason.sinceDay !== null ? ` · ${Math.max(0, cohort.todayDay - reason.sinceDay)} days` : ''}{reason.milestone ? ` · affects ${reason.milestone}` : ''}</span>
                    <span className="mt-1 block text-xs"><span className="font-semibold">Consider: </span>{reason.suggestion}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('founders', { founderId: founder.id })} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--ca-accent)] px-3 text-xs font-semibold text-[var(--ca-on-accent)]">Review evidence<ArrowRight className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => logIntervention(founder.id, 'Check-in', reasons[0].label, reasons[0].suggestion)} className="min-h-9 rounded-lg border px-3 text-xs font-semibold">Log a check-in</button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card title="Intervention log" className="mt-4" action={<span className="text-xs text-muted-foreground">What the team did, and whether it worked</span>}>
        {interventions.length ? (
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>Logged</th><th>Founder</th><th>Type</th><th>Why</th><th>Outcome</th></tr></thead>
              <tbody>
                {interventions.map((item) => {
                  const founder = allFounders.find((entry) => entry.id === item.founderId);
                  return (
                    <tr key={item.id} onClick={() => founder && navigate('founders', { founderId: founder.id, params: { c: founder.cohortId } })}>
                      <td className="text-xs">{new Date(item.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="font-semibold">{founder?.startup}</td>
                      <td className="text-xs">{item.type}</td>
                      <td className="text-xs">{item.reason}</td>
                      <td>{item.outcome === 'open' ? <button type="button" onClick={(event) => { event.stopPropagation(); resolveIntervention(item.id); }} className="text-xs font-semibold text-[var(--ca-accent-ink)]">Mark resolved</button> : <span className="text-xs font-semibold text-[var(--ca-on-track)]">Resolved</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-muted-foreground">No interventions logged yet. Log one from an alert to start the history.</p>}
      </Card>
    </>
  );
}
