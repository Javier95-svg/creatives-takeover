import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Clock, LayoutGrid, ListChecks, Rows3, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDemo } from '../state/DemoStore';
import {
  daysSinceActivity, founderStage, milestoneProgress, nextMilestone, signalGrade, SIGNAL_GRADE_LABEL, signalsFor, STAGE_LABEL, STAGE_TOOL,
} from '../model/kpis';
import { STATUS_LABEL } from '../model/status';
import type { Founder, FounderStatus, Stage } from '../model/types';
import { Avatar, DecisionTag, Empty, IcpTag, StatusPill } from '../ui/primitives';

const PAGE_SIZE = 10;
const STATUS_ORDER: Record<FounderStatus, number> = { at_risk: 0, inactive: 1, needs_attention: 2, on_track: 3, onboarding: 4, completed: 5 };

type SortKey = 'name' | 'status' | 'stage' | 'icp' | 'interviews' | 'signals' | 'pmf' | 'activity';

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <Select value={value || 'all'} onValueChange={(next) => onChange(next === 'all' ? '' : next)}>
      <SelectTrigger className="h-10 w-auto min-w-[150px] rounded-xl" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All {label.toLowerCase()}</SelectItem>
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function lastActivityLabel(founder: Founder, days: number | null) {
  if (founder.lastActivityDay === null) return 'No activity yet';
  if (days === 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function Founders() {
  const { route, navigate, cohort, founders, statusOf, mentorOf, reasonsOf } = useDemo();
  const p = route.params;
  const view = p.get('view') ?? 'table';
  const q = p.get('q') ?? '';
  const status = p.get('status') ?? '';
  const stage = p.get('stage') ?? '';
  const industry = p.get('industry') ?? '';
  const mentor = p.get('mentor') ?? '';
  const decision = p.get('decision') ?? '';
  const sort = (p.get('sort') as SortKey) ?? 'status';
  const dir = p.get('dir') === 'desc' ? -1 : 1;
  const page = Math.max(1, Number(p.get('page') ?? 1));

  const set = (params: Record<string, string | null>) => navigate('founders', { keep: true, params: { page: null, ...params } });

  const rows = useMemo(() => founders.map((founder) => ({
    founder,
    status: statusOf(founder),
    stage: founderStage(founder, cohort),
    signals: signalsFor(founder),
    days: daysSinceActivity(founder, cohort),
    mentor: mentorOf(founder),
    next: nextMilestone(founder, cohort),
    latestDecision: [...founder.decisions].reverse().find((item) => item.decision !== 'continue')?.decision ?? null,
  })), [founders, cohort, statusOf, mentorOf]);

  const filtered = rows
    .filter((row) => !q || `${row.founder.name} ${row.founder.startup} ${row.founder.industry} ${row.founder.oneLiner}`.toLowerCase().includes(q.toLowerCase()))
    .filter((row) => !status || row.status === status)
    .filter((row) => !stage || row.stage === stage)
    .filter((row) => !industry || row.founder.industry === industry)
    .filter((row) => !mentor || (mentor === 'none' ? !row.mentor : row.mentor === mentor))
    .filter((row) => !decision || row.latestDecision === decision)
    .sort((a, b) => {
      const value = (row: typeof a): number | string => {
        switch (sort) {
          case 'name': return row.founder.startup;
          case 'status': return STATUS_ORDER[row.status];
          case 'stage': return ['identity', 'prototype', 'validation'].indexOf(row.stage);
          case 'icp': return row.founder.icp.score ?? -1;
          case 'interviews': return row.founder.interviews.length;
          case 'signals': return row.signals;
          case 'pmf': return row.founder.pmf?.score ?? -1;
          case 'activity': return row.days ?? 999;
        }
      };
      const left = value(a);
      const right = value(b);
      return (typeof left === 'string' ? left.localeCompare(right as string) : left - (right as number)) * dir;
    });

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const industries = [...new Set(founders.map((founder) => founder.industry))].sort();
  const mentors = [...new Set(rows.map((row) => row.mentor).filter(Boolean) as string[])].sort();
  const activeFilters = [status && STATUS_LABEL[status as FounderStatus], stage && STAGE_LABEL[stage as Stage], industry, mentor, decision].filter(Boolean);

  const SortHead = ({ k, children }: { k: SortKey; children: string }) => (
    <th scope="col" aria-sort={sort === k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => set({ sort: k, dir: sort === k && dir === 1 ? 'desc' : 'asc' })}>
        {children}
        {sort === k ? (dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );

  const open = (founder: Founder) => navigate('founders', { founderId: founder.id });

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="ca-page-title">Founders</h1>
          <p className="ca-page-sub">{cohort.name} · {filtered.length} of {founders.length} founders{activeFilters.length ? ` · filtered by ${activeFilters.join(', ')}` : ''}</p>
        </div>
        <div className="inline-flex rounded-xl border bg-card p-1" role="tablist" aria-label="View">
          {[{ key: 'table', label: 'Table', icon: Rows3 }, { key: 'board', label: 'Stage board', icon: LayoutGrid }, { key: 'milestones', label: 'Milestones', icon: ListChecks }].map((item) => (
            <button key={item.key} type="button" role="tab" aria-selected={view === item.key} onClick={() => set({ view: item.key === 'table' ? null : item.key })} className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${view === item.key ? 'bg-[var(--ca-accent-soft)] text-[var(--ca-accent-ink)]' : 'text-muted-foreground hover:text-foreground'}`}>
              <item.icon className="h-4 w-4" />{item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2" data-tour="founder-filters">
        <input value={q} onChange={(event) => set({ q: event.target.value || null })} placeholder="Search name, startup, industry" aria-label="Search founders" className="h-10 w-full max-w-xs rounded-xl border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-[var(--ca-accent)]" />
        {cohort.status === 'active' && <FilterSelect label="Statuses" value={status} onChange={(value) => set({ status: value || null })} options={(['on_track', 'needs_attention', 'at_risk', 'inactive'] as FounderStatus[]).map((value) => ({ value, label: STATUS_LABEL[value] }))} />}
        {cohort.status === 'completed' && <FilterSelect label="Decisions" value={decision} onChange={(value) => set({ decision: value || null })} options={['build', 'narrow', 'pivot', 'stop'].map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} />}
        <FilterSelect label="Stages" value={stage} onChange={(value) => set({ stage: value || null })} options={(['identity', 'prototype', 'validation'] as Stage[]).map((value) => ({ value, label: STAGE_LABEL[value] }))} />
        <FilterSelect label="Industries" value={industry} onChange={(value) => set({ industry: value || null })} options={industries.map((value) => ({ value, label: value }))} />
        <FilterSelect label="Mentors" value={mentor} onChange={(value) => set({ mentor: value || null })} options={[...mentors.map((value) => ({ value, label: value })), { value: 'none', label: 'No mentor' }]} />
        {activeFilters.length || q ? <button type="button" onClick={() => navigate('founders', { params: { view: view === 'table' ? null : view } })} className="inline-flex h-10 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:text-foreground"><X className="h-4 w-4" />Clear</button> : null}
      </div>

      {filtered.length === 0 ? <Empty>No founder matches these filters.</Empty> : view === 'board' ? (
        <div className="ca-board">
          {(['identity', 'prototype', 'validation'] as Stage[]).map((column) => (
            <section key={column} className="ca-board__col" aria-label={STAGE_LABEL[column]}>
              <h2 className="flex items-center justify-between px-1 text-sm font-semibold">{STAGE_LABEL[column]} <span className="text-xs font-normal text-muted-foreground">{STAGE_TOOL[column]} · {filtered.filter((row) => row.stage === column).length}</span></h2>
              {filtered.filter((row) => row.stage === column).map((row) => (
                <button key={row.founder.id} type="button" className="ca-board__card" onClick={() => open(row.founder)}>
                  <span className="flex items-center gap-2"><Avatar name={row.founder.name} size={28} /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{row.founder.startup}</span><span className="block truncate text-xs text-muted-foreground">{row.founder.name}</span></span></span>
                  <span className="flex flex-wrap items-center gap-1.5"><StatusPill status={row.status} /><span className="text-xs text-muted-foreground">{row.founder.interviews.length} interviews</span></span>
                  {reasonsOf(row.founder)[0] ? <span className="text-xs text-[var(--ca-risk)]">{reasonsOf(row.founder)[0].label}</span> : null}
                </button>
              ))}
            </section>
          ))}
        </div>
      ) : view === 'milestones' ? (
        <div className="ca-card ca-table-wrap">
          <table className="ca-table ca-table--matrix">
            <thead>
              <tr><th scope="col">Founder</th>{cohort.milestones.map((milestone) => <th key={milestone.key} scope="col" title={milestone.label}>{milestone.label.replace('customer ', '')}<span className="block font-normal normal-case tracking-normal">week {milestone.dueWeek}</span></th>)}</tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.founder.id} onClick={() => open(row.founder)}>
                  <td><span className="font-semibold">{row.founder.startup}</span><span className="block text-xs text-muted-foreground">{row.founder.name}</span></td>
                  {cohort.milestones.map((milestone) => {
                    const progress = milestoneProgress(row.founder, milestone, cohort);
                    const tone = progress.state === 'met' ? 'text-[var(--ca-on-track)]' : progress.state === 'met_late' ? 'text-[var(--ca-customer)]' : progress.state === 'overdue' ? 'text-[var(--ca-risk)]' : 'text-muted-foreground';
                    const label = { met: 'On time', met_late: 'Late', overdue: 'Overdue', due: 'Due now', upcoming: 'Upcoming' }[progress.state];
                    return (
                      <td key={milestone.key} className={`ca-num ${tone}`}>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold" title={milestone.metric === 'interviews' ? `${label}: ${progress.value} of ${milestone.target} interviews` : label}>
                          {progress.state === 'met' || progress.state === 'met_late' ? <Check className="h-3.5 w-3.5" /> : progress.state === 'overdue' ? <X className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                          {label}
                          {milestone.metric === 'interviews' ? <span className="font-normal text-muted-foreground">· {progress.value}/{milestone.target}</span> : null}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ca-card">
          <div className="ca-table-wrap">
            <table className="ca-table" data-tour="founder-table">
              <thead>
                <tr>
                  <SortHead k="name">Founder</SortHead>
                  <SortHead k="stage">Stage</SortHead>
                  <SortHead k="status">Status</SortHead>
                  <SortHead k="icp">ICP</SortHead>
                  <th scope="col">Signups</th>
                  <SortHead k="interviews">Interviews</SortHead>
                  <SortHead k="signals">Evidence</SortHead>
                  <SortHead k="pmf">PMF</SortHead>
                  <SortHead k="activity">Active</SortHead>
                  <th scope="col">Next milestone</th>
                  <th scope="col" className="hidden min-[1600px]:table-cell">Mentor</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.founder.id} onClick={() => open(row.founder)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') open(row.founder); }} data-tour={`row-${row.founder.id}`}>
                    <td>
                      <span className="flex items-center gap-3">
                        <Avatar name={row.founder.name} />
                        <span className="min-w-0"><span className="block font-semibold">{row.founder.startup}</span><span className="block text-xs text-muted-foreground">{row.founder.name}</span></span>
                      </span>
                    </td>
                    <td><span className="ca-tag">{STAGE_LABEL[row.stage]}</span></td>
                    <td><StatusPill status={row.status} /></td>
                    <td><IcpTag score={row.founder.icp.score} compact /></td>
                    <td className="text-xs">{row.founder.demo.published ? <span><span className="ca-num font-semibold">{row.founder.demo.signups}</span> <span className="text-muted-foreground">· {row.founder.demo.verifiedSignups} verified</span></span> : <span className="text-muted-foreground" title="Demo page not published">—</span>}</td>
                    <td className="ca-num">{row.founder.interviews.length}<span className="text-xs text-muted-foreground"> / {cohort.interviewTargetPerFounder}</span></td>
                    <td className="text-xs"><span className="ca-num font-semibold">{row.signals}</span> <span className="text-muted-foreground">· {SIGNAL_GRADE_LABEL[signalGrade(row.signals)].replace(' signals', '')}</span></td>
                    <td>{row.founder.pmf ? <span className="flex items-center gap-1.5"><span className="ca-num text-sm font-semibold">{row.founder.pmf.score}</span>{row.latestDecision ? <DecisionTag decision={row.latestDecision} /> : null}</span> : <span className="text-xs text-muted-foreground" title="PMF Lab not run yet">—</span>}</td>
                    <td className={`text-xs ${row.days !== null && row.days >= 7 && cohort.status === 'active' ? 'font-semibold text-[var(--ca-risk)]' : 'text-muted-foreground'}`}>{lastActivityLabel(row.founder, row.days)}</td>
                    <td className="text-xs">{row.next ? <span className={`block max-w-[125px] truncate ${row.next.state === 'overdue' ? 'font-semibold text-[var(--ca-risk)]' : ''}`} title={row.next.milestone.label}>{row.next.state === 'overdue' ? 'Overdue: ' : `Wk ${row.next.milestone.dueWeek}: `}{row.next.milestone.label.replace('customer ', '')}</span> : <span className="text-muted-foreground">All met</span>}</td>
                    <td className="hidden text-xs min-[1600px]:table-cell">{row.mentor ?? <span className="text-muted-foreground">Unassigned</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
            <span className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })} className="min-h-9 rounded-lg border px-3 font-semibold disabled:opacity-40">Previous</button>
              <button type="button" disabled={page >= pages} onClick={() => set({ page: String(page + 1) })} className="min-h-9 rounded-lg border px-3 font-semibold disabled:opacity-40">Next</button>
            </span>
          </div>
        </div>
      )}
    </>
  );
}
