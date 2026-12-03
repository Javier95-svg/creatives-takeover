import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useDemo } from '../state/DemoStore';
import { OBJECTION_LABELS, PAIN_LABELS } from '../demo/fixtures';
import {
  benchmarkAt, cohortAtDay, currentWeek, dateOfDay, decisionMix, DECISION_LABEL, founderAtDay, founderStage, milestoneProgress, patterns,
  pmfDecision, signalGrade, SIGNAL_GRADE_LABEL, SIGNAL_THRESHOLDS, signalsFor, STAGE_LABEL, verifiedEvidence,
} from '../model/kpis';
import { founderReasons, founderStatus, STATUS_LABEL } from '../model/status';
import type { Cohort, Founder, FounderStatus } from '../model/types';
import { Card } from '../ui/primitives';

type ReportType = 'weekly' | 'founder' | 'validation' | 'at_risk' | 'impact' | 'comparison';

const TYPES: { key: ReportType; label: string; audience: string }[] = [
  { key: 'weekly', label: 'Weekly cohort report', audience: 'Program team and leadership' },
  { key: 'founder', label: 'Founder progress report', audience: 'Mentor or founder review' },
  { key: 'validation', label: 'Market validation report', audience: 'Program team, investors' },
  { key: 'at_risk', label: 'At-risk founders', audience: 'Program team' },
  { key: 'impact', label: 'End-of-program impact report', audience: 'Funders and sponsors' },
  { key: 'comparison', label: 'Cohort comparison', audience: 'Leadership, funders' },
];

type SectionKey = 'summary' | 'status' | 'milestones' | 'validation' | 'risk' | 'appendix';
const SECTION_LABEL: Record<SectionKey, string> = {
  summary: 'Summary draft', status: 'Status breakdown', milestones: 'Milestones', validation: 'Validation highlights', risk: 'Founders needing support', appendix: 'Founder table (appendix)',
};

interface ReportBlock { heading: string; paragraphs?: string[]; table?: { head: string[]; rows: string[][] } }
interface ReportModel { title: string; subtitle: string; summary: string | null; blocks: ReportBlock[]; csv: { head: string[]; rows: string[][] } }

const pct = (value: number, total: number) => (total ? `${Math.round((value / total) * 100)}%` : '—');
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

function founderRows(founders: Founder[], cohort: Cohort, statusFor: (f: Founder) => FounderStatus) {
  return founders.map((founder) => [
    founder.startup, founder.name, STAGE_LABEL[founderStage(founder, cohort)], STATUS_LABEL[statusFor(founder)],
    String(founder.interviews.length), `${signalsFor(founder)} (${SIGNAL_GRADE_LABEL[signalGrade(signalsFor(founder))]})`,
    founder.icp.score === null ? '—' : String(founder.icp.score), founder.pmf ? String(founder.pmf.score) : '—',
  ]);
}
const FOUNDER_HEAD = ['Startup', 'Founder', 'Stage', 'Status', 'Interviews', 'Signals', 'ICP', 'PMF'];

function buildReport(type: ReportType, args: { cohort: Cohort; founders: Founder[]; week: number; founderId: string; compare: Cohort | null; compareFounders: Founder[]; org: string; sections: Set<SectionKey>; includeSummary: boolean }): ReportModel {
  const { week, org, sections } = args;
  const day = week * 7;
  const cohort = cohortAtDay(args.cohort, day);
  const founders = args.founders.map((founder) => founderAtDay(founder, cohort.todayDay));
  const statusFor = (founder: Founder) => founderStatus(founder, cohort);
  const counts = (['on_track', 'needs_attention', 'at_risk', 'inactive'] as FounderStatus[]).map((status) => ({ status, n: founders.filter((founder) => statusFor(founder) === status).length }));
  const interviewsTotal = founders.reduce((sum, founder) => sum + founder.interviews.length, 0);
  const interviewsWeek = founders.reduce((sum, founder) => sum + founder.interviews.filter((interview) => interview.day > day - 7 && interview.day <= day).length, 0);
  const decisionGrade = founders.filter((founder) => signalsFor(founder) >= SIGNAL_THRESHOLDS.decisionGrade);
  const flagged = founders.map((founder) => ({ founder, reasons: founderReasons(founder, cohort) })).filter((item) => item.reasons.length);
  const objections = patterns(founders, 'objectionTag');
  const pains = patterns(founders, 'painTag');
  const evidence = founders.reduce((acc, founder) => { const e = verifiedEvidence(founder); return { v: acc.v + e.verified, t: acc.t + e.total }; }, { v: 0, t: 0 });
  const range = `${dateOfDay(cohort, Math.max(1, day - 6)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} – ${dateOfDay(cohort, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
  const blocks: ReportBlock[] = [];
  const csv = { head: FOUNDER_HEAD, rows: founderRows(founders, cohort, statusFor) };

  const statusBlock: ReportBlock = { heading: 'Status breakdown', table: { head: ['Status', 'Founders', 'Share'], rows: counts.map(({ status, n }) => [STATUS_LABEL[status], String(n), pct(n, founders.length)]) }, paragraphs: ['Status comes from the program’s alert rules: 1 rule = needs attention, 2+ = at risk, 14+ quiet days = inactive.'] };
  const milestoneBlock: ReportBlock = {
    heading: 'Milestones',
    table: { head: ['Milestone', 'Due', 'Met', 'Overdue'], rows: cohort.milestones.filter((m) => m.dueWeek <= Math.max(week, 1) + 1).map((milestone) => {
      const progress = founders.map((founder) => milestoneProgress(founder, milestone, cohort));
      return [milestone.label, `Week ${milestone.dueWeek}`, `${progress.filter((p) => p.state === 'met' || p.state === 'met_late').length}/${founders.length}`, String(progress.filter((p) => p.state === 'overdue').length)];
    }) },
  };
  const validationBlock: ReportBlock = {
    heading: 'Validation highlights',
    paragraphs: [
      `${decisionGrade.length} of ${founders.length} founders have decision-grade evidence (25+ weighted signals, the PMF Lab rule)${decisionGrade.length ? `: ${list(decisionGrade.map((f) => f.startup))}` : ''}.`,
      `${pct(evidence.v, evidence.t)} of the cohort’s evidence is platform-verified or customer-provided (${evidence.v} of ${evidence.t} items).`,
      pains[0] ? `Most common customer pain: “${PAIN_LABELS[pains[0].tag]}” (${pains[0].founders} founders, ${pains[0].interviews} interviews).` : '',
      objections[0] ? `Most common objection: “${OBJECTION_LABELS[objections[0].tag]}” (${objections[0].founders} founders).` : '',
    ].filter(Boolean),
  };
  const riskBlock: ReportBlock = flagged.length
    ? { heading: 'Founders needing support', table: { head: ['Startup', 'Status', 'Why', 'Suggested intervention'], rows: flagged.map(({ founder, reasons }) => [founder.startup, STATUS_LABEL[statusFor(founder)], reasons.map((r) => `${r.label} (${r.data})`).join('; '), reasons[0].suggestion]) } }
    : { heading: 'Founders needing support', paragraphs: ['No founder triggered an alert rule in this period.'] };
  const appendix: ReportBlock = { heading: 'Founder table', table: { head: FOUNDER_HEAD, rows: csv.rows } };

  let title = '';
  let summary: string | null = null;
  const top = [...founders].sort((a, b) => signalsFor(b) - signalsFor(a))[0];
  const worst = flagged.sort((a, b) => b.reasons.length - a.reasons.length)[0];

  switch (type) {
    case 'weekly':
      title = `Weekly cohort report · ${cohort.name} · week ${week}`;
      summary = `In week ${week}, ${founders.length} founders logged ${interviewsWeek} customer interviews (${interviewsTotal} in total). ${counts.map(({ status, n }) => `${n} ${STATUS_LABEL[status].toLowerCase()}`).join(', ')}. ${top ? `${top.startup} leads on evidence with ${signalsFor(top)} weighted signals.` : ''} ${worst ? `${worst.founder.startup} needs support: ${worst.reasons.map((r) => r.label.toLowerCase()).join(', ')}.` : 'No founder needs urgent support.'} ${objections[0] ? `The most common objection across the cohort is “${OBJECTION_LABELS[objections[0].tag]}”.` : ''}`;
      if (sections.has('status')) blocks.push(statusBlock);
      if (sections.has('milestones')) blocks.push(milestoneBlock);
      if (sections.has('validation')) blocks.push(validationBlock);
      if (sections.has('risk')) blocks.push(riskBlock);
      if (sections.has('appendix')) blocks.push(appendix);
      break;
    case 'at_risk':
      title = `Founders needing support · ${cohort.name} · week ${week}`;
      summary = flagged.length ? `${flagged.length} of ${founders.length} founders triggered at least one alert rule by week ${week}. Each line below shows the rule, the data behind it and a suggested intervention.` : `No founder triggered an alert rule by week ${week}.`;
      blocks.push(riskBlock);
      break;
    case 'validation':
      title = `Market validation report · ${cohort.name} · week ${week}`;
      summary = `${decisionGrade.length} founders have decision-grade evidence and ${founders.filter((f) => f.pmf).length} have run the PMF Lab analysis. ${pct(evidence.v, evidence.t)} of all evidence is verified.`;
      blocks.push(validationBlock);
      blocks.push({ heading: 'Evidence by founder', table: { head: ['Startup', 'Interviews', 'Verified', 'Signals', 'PMF', 'Decision'], rows: founders.map((f) => [f.startup, String(f.interviews.length), pct(verifiedEvidence(f).verified, verifiedEvidence(f).total), String(signalsFor(f)), f.pmf ? String(f.pmf.score) : '—', f.pmf ? DECISION_LABEL[pmfDecision(f.pmf.score)] : '—']) } });
      blocks.push({ heading: 'Recurring pains and objections', table: { head: ['Pattern', 'Type', 'Founders', 'Interviews'], rows: [...pains.slice(0, 4).map((p) => [PAIN_LABELS[p.tag], 'Pain', String(p.founders), String(p.interviews)]), ...objections.slice(0, 4).map((o) => [OBJECTION_LABELS[o.tag], 'Objection', String(o.founders), String(o.interviews)])] } });
      break;
    case 'founder': {
      const founder = founders.find((f) => f.id === args.founderId) ?? founders[0];
      const reasons = founderReasons(founder, cohort);
      title = `Founder progress report · ${founder.startup} · week ${week}`;
      summary = `${founder.name} (${founder.startup}) is in the ${STAGE_LABEL[founderStage(founder, cohort)]} stage and ${STATUS_LABEL[statusFor(founder)].toLowerCase()}. ${founder.interviews.length} interviews logged, ${pct(verifiedEvidence(founder).verified, verifiedEvidence(founder).total)} of evidence verified, ${signalsFor(founder)} weighted signals (${SIGNAL_GRADE_LABEL[signalGrade(signalsFor(founder))].toLowerCase()}).`;
      blocks.push({ heading: 'Progress by stage', table: { head: ['Stage', 'Result'], rows: [
        ['Identity', founder.icp.score === null ? 'No ICP draft' : `ICP viability ${founder.icp.score}/100 · ${founder.icp.segment}`],
        ['Prototype', founder.demo.published ? `Demo live: ${founder.demo.visitors} visitors, ${founder.demo.signups} signups (${founder.demo.verifiedSignups} verified)` : 'No demo published'],
        ['Validation', `${founder.interviews.length} interviews · ${founder.pmf ? `PMF ${founder.pmf.score} (${DECISION_LABEL[pmfDecision(founder.pmf.score)]})` : 'PMF not analysed'}`],
      ] } });
      blocks.push({ heading: 'Decisions', paragraphs: founder.decisions.length ? founder.decisions.map((d) => `${DECISION_LABEL[d.decision]}: ${d.rationale} (${d.experiment}; ${d.result}).`) : ['No decision recorded yet.'] });
      blocks.push({ heading: 'Alerts and next steps', paragraphs: reasons.length ? reasons.map((r) => `${r.label}: ${r.data}. Suggested: ${r.suggestion}`) : ['No alert rule triggered.'] });
      csv.rows = csv.rows.filter((row) => row[0] === founder.startup);
      break;
    }
    case 'impact': {
      const mix = decisionMix(founders);
      const commitments = founders.reduce((sum, f) => sum + f.commitments.length, 0);
      const finished = cohort.status === 'completed';
      title = `${finished ? 'End-of-program impact report' : 'Impact to date'} · ${cohort.name}`;
      summary = `${founders.length} founders ${finished ? 'completed' : 'are in'} ${cohort.name}. They ran ${interviewsTotal} customer interviews (${(interviewsTotal / Math.max(1, founders.length)).toFixed(1)} per founder), ${pct(evidence.v, evidence.t)} of evidence verified, and ${commitments} verified customer commitment${commitments === 1 ? '' : 's'}. Decisions: ${mix.build} build, ${mix.narrow} narrow, ${mix.pivot} pivot, ${mix.stop} stop. Every decision is recorded with its evidence.`;
      blocks.push({ heading: 'Outcomes', table: { head: ['Measure', 'Result'], rows: [
        ['Founders', String(founders.length)], ['Customer interviews', String(interviewsTotal)], ['Verified evidence', pct(evidence.v, evidence.t)],
        ['Decision-grade evidence', `${decisionGrade.length} of ${founders.length}`], ['Verified commitments (LOIs, pilots, payments)', String(commitments)],
        ['Decisions: build / narrow / pivot / stop', `${mix.build} / ${mix.narrow} / ${mix.pivot} / ${mix.stop}`],
      ] } });
      blocks.push({ heading: 'Founder outcomes', table: { head: ['Startup', 'Final decision', 'Rationale'], rows: founders.map((f) => { const d = [...f.decisions].reverse().find((x) => x.decision !== 'continue'); return [f.startup, d ? DECISION_LABEL[d.decision] : 'No decision yet', d?.rationale ?? '—']; }) } });
      blocks.push({ heading: 'How to read this', paragraphs: ['A stop or pivot backed by evidence is a good program outcome: it saves founders months. Figures count only activity inside the program window.'] });
      break;
    }
    case 'comparison': {
      const other = args.compare;
      title = `Cohort comparison · ${cohort.name} vs ${other?.name ?? '—'} · week ${week}`;
      if (other) {
        const a = benchmarkAt(cohort, founders, week);
        const b = benchmarkAt(other, args.compareFounders, week);
        summary = `At week ${week}, ${cohort.name} founders averaged ${a.interviewsPerFounder.toFixed(1)} interviews each, against ${b.interviewsPerFounder.toFixed(1)} in ${other.name}. ${a.icpReadyPct.toFixed(0)}% had an ICP draft ready (${b.icpReadyPct.toFixed(0)}% in ${other.name}).`;
        blocks.push({ heading: `Week ${week}, per founder`, table: { head: ['Measure', cohort.name, other.name], rows: [
          ['Interviews per founder', a.interviewsPerFounder.toFixed(1), b.interviewsPerFounder.toFixed(1)],
          ['ICP draft ready', `${a.icpReadyPct.toFixed(0)}%`, `${b.icpReadyPct.toFixed(0)}%`],
          ['Average days to ICP ready', a.avgDaysToIcp?.toFixed(1) ?? '—', b.avgDaysToIcp?.toFixed(1) ?? '—'],
          ['Demo published', `${a.demoPublishedPct.toFixed(0)}%`, `${b.demoPublishedPct.toFixed(0)}%`],
          ['Directional evidence or better', `${a.directionalPct.toFixed(0)}%`, `${b.directionalPct.toFixed(0)}%`],
        ] } });
        blocks.push({ heading: 'Caveat', paragraphs: [`Small cohorts (${a.founders} vs ${b.founders} founders): read differences as direction, not proof.`] });
      }
      break;
    }
  }
  return {
    title,
    subtitle: `${org} · ${type === 'impact' || type === 'comparison' ? cohort.name : range} · generated with Cohort Analytica`,
    summary: args.includeSummary ? summary?.replace(/\s+/g, ' ').trim() ?? null : null,
    blocks,
    csv,
  };
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportPdf(report: ReportModel) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 48;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  let y = margin;
  const ensure = (height: number) => { if (y + height > doc.internal.pageSize.getHeight() - margin) { doc.addPage(); y = margin; } };
  const text = (value: string, size: number, style: 'normal' | 'bold' = 'normal', color = 20) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(color);
    const lines = doc.splitTextToSize(value, width) as string[];
    ensure(lines.length * size * 1.35);
    doc.text(lines, margin, y + size); y += lines.length * size * 1.35 + 4;
  };
  text(report.title, 17, 'bold');
  text(report.subtitle, 9.5, 'normal', 100);
  text('Demo report: fictional organization and synthetic data.', 8.5, 'normal', 140);
  y += 6;
  if (report.summary) { text('Summary draft (written from the figures in this report)', 10.5, 'bold'); text(report.summary, 10); }
  report.blocks.forEach((block) => {
    y += 8; text(block.heading, 12, 'bold');
    block.paragraphs?.forEach((paragraph) => text(paragraph, 9.5));
    if (block.table) {
      const cols = block.table.head.length;
      const colWidth = width / cols;
      const row = (cells: string[], bold: boolean) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(8.5); doc.setTextColor(bold ? 70 : 20);
        const wrapped = cells.map((cell) => doc.splitTextToSize(cell, colWidth - 6) as string[]);
        const height = Math.max(...wrapped.map((lines) => lines.length)) * 11 + 6;
        ensure(height);
        wrapped.forEach((lines, index) => doc.text(lines, margin + index * colWidth, y + 10));
        y += height; doc.setDrawColor(226); doc.line(margin, y - 2, margin + width, y - 2);
      };
      row(block.table.head, true);
      block.table.rows.forEach((cells) => row(cells, false));
    }
  });
  const blob = doc.output('blob');
  download(`${report.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`, blob);
}

function exportCsv(report: ReportModel) {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const body = [report.csv.head, ...report.csv.rows].map((row) => row.map(escape).join(',')).join('\n');
  download(`${report.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`, new Blob([body], { type: 'text/csv;charset=utf-8' }));
}

export function Reports() {
  const { cohort, data, allFounders } = useDemo();
  const started = data.cohorts.filter((item) => item.status !== 'upcoming');
  const reportCohort = cohort.status === 'upcoming' ? started[0] : cohort;
  const reportFounders = allFounders.filter((founder) => founder.cohortId === reportCohort.id);
  const maxWeek = Math.max(1, currentWeek(reportCohort));
  const [type, setType] = useState<ReportType>('weekly');
  const [week, setWeek] = useState(maxWeek);
  const [founderId, setFounderId] = useState(reportFounders.find((f) => f.id === 'f04')?.id ?? reportFounders[0]?.id ?? '');
  const [compareId, setCompareId] = useState(started.find((item) => item.id !== reportCohort.id)?.id ?? '');
  const [sections, setSections] = useState<Set<SectionKey>>(new Set(['status', 'milestones', 'validation', 'risk', 'appendix']));
  const [includeSummary, setIncludeSummary] = useState(true);
  const [exported, setExported] = useState<string | null>(null);
  const compare = data.cohorts.find((item) => item.id === compareId) ?? null;
  const safeWeek = Math.min(week, maxWeek);

  const report = useMemo(() => buildReport(type, {
    cohort: reportCohort, founders: reportFounders, week: safeWeek, founderId, compare,
    compareFounders: allFounders.filter((f) => f.cohortId === compare?.id), org: data.organization.name, sections, includeSummary,
  }), [type, reportCohort, reportFounders, safeWeek, founderId, compare, allFounders, data.organization.name, sections, includeSummary]);

  const toggle = (key: SectionKey) => setSections((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const run = async (kind: 'pdf' | 'csv') => {
    try { if (kind === 'pdf') await exportPdf(report); else exportCsv(report); setExported(kind); } catch { setExported('blocked'); }
  };

  return (
    <>
      <header className="mb-5">
        <h1 className="ca-page-title">Reports</h1>
        <p className="ca-page-sub">{reportCohort.name}{cohort.status === 'upcoming' ? ' (Winter 2027 has not started; showing the latest cohort)' : ''} · every figure comes from the same records as the dashboard.</p>
      </header>
      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
        <Card title="Build a report" className="h-fit" tour="report-builder">
          <div className="grid gap-4 text-sm">
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Report</legend>
              {TYPES.map((item) => (
                <label key={item.key} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${type === item.key ? 'border-[var(--ca-accent)] bg-[var(--ca-accent-soft)]' : ''}`}>
                  <input type="radio" name="report-type" className="mt-1 accent-[var(--ca-accent)]" checked={type === item.key} onChange={() => setType(item.key)} />
                  <span><span className="block font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{item.audience}</span></span>
                </label>
              ))}
            </fieldset>
            {type !== 'impact' ? (
              <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Reporting period
                <Select value={String(safeWeek)} onValueChange={(value) => setWeek(Number(value))}>
                  <SelectTrigger className="h-10 rounded-xl" data-tour="report-period"><SelectValue /></SelectTrigger>
                  <SelectContent>{Array.from({ length: maxWeek }, (_, index) => index + 1).map((value) => <SelectItem key={value} value={String(value)}>Week {value}{value === maxWeek && reportCohort.status === 'active' ? ' (current)' : ''}</SelectItem>)}</SelectContent>
                </Select>
              </label>
            ) : null}
            {type === 'founder' ? (
              <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Founder
                <Select value={founderId} onValueChange={setFounderId}><SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger><SelectContent>{reportFounders.map((f) => <SelectItem key={f.id} value={f.id}>{f.startup} · {f.name}</SelectItem>)}</SelectContent></Select>
              </label>
            ) : null}
            {type === 'comparison' ? (
              <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Compare with
                <Select value={compareId} onValueChange={setCompareId}><SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger><SelectContent>{started.filter((item) => item.id !== reportCohort.id).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
              </label>
            ) : null}
            {type === 'weekly' ? (
              <fieldset className="grid gap-1.5">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sections</legend>
                {(['status', 'milestones', 'validation', 'risk', 'appendix'] as SectionKey[]).map((key) => (
                  <label key={key} className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--ca-accent)]" checked={sections.has(key)} onChange={() => toggle(key)} />{SECTION_LABEL[key]}</label>
                ))}
              </fieldset>
            ) : null}
            <label className="flex items-center justify-between gap-3 rounded-xl border p-2.5"><span><span className="block font-semibold">Summary draft</span><span className="block text-xs text-muted-foreground">Written from the report’s own figures</span></span><Switch checked={includeSummary} onCheckedChange={setIncludeSummary} aria-label="Include summary draft" /></label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => run('pdf')} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--ca-accent)] font-semibold text-[var(--ca-on-accent)]" data-tour="report-pdf"><Download className="h-4 w-4" />PDF</button>
              <button type="button" onClick={() => run('csv')} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border font-semibold"><FileSpreadsheet className="h-4 w-4" />CSV</button>
            </div>
            <p className="flex gap-2 text-xs text-muted-foreground"><Info className="h-4 w-4 shrink-0" />{exported === 'blocked' ? 'This preview blocks downloads. In the product the file downloads straight away.' : exported ? `${exported.toUpperCase()} created. If nothing downloaded, this preview blocks downloads; the product does not.` : 'Exports use exactly what the preview shows.'}</p>
          </div>
        </Card>

        <article className="ca-report" aria-label="Report preview" data-tour="report-preview">
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#0f9d8a]"><FileText className="h-4 w-4" />Preview</div>
          <h2>{report.title}</h2>
          <p className="ca-report__muted mt-1">{report.subtitle}</p>
          <p className="ca-report__muted mt-1 text-xs">Demo report: fictional organization and synthetic data.</p>
          {report.summary ? (
            <section className="mt-4 rounded-lg border border-[#c4b5fd] bg-[#f5f3ff] p-3">
              <p className="text-xs font-semibold text-[#6d28d9]">Summary draft · written from the figures below. In customer workspaces this can be drafted by AI from the same figures; it never adds facts.</p>
              <p className="mt-1.5">{report.summary}</p>
            </section>
          ) : null}
          {report.blocks.map((block) => (
            <section key={block.heading}>
              <h3>{block.heading}</h3>
              {block.paragraphs?.map((paragraph) => <p key={paragraph} className="mb-1.5">{paragraph}</p>)}
              {block.table ? (
                <div className="overflow-x-auto">
                  <table>
                    <thead><tr>{block.table.head.map((head) => <th key={head}>{head}</th>)}</tr></thead>
                    <tbody>{block.table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ))}
        </article>
      </div>
    </>
  );
}
