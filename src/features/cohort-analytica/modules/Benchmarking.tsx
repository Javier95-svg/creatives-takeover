import { useState } from 'react';
import { CartesianGrid, Legend as ChartLegend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useDemo } from '../state/DemoStore';
import { benchmarkAt, currentWeek, decisionMix, DECISION_LABEL, interviewsUpTo } from '../model/kpis';
import type { PmfDecision } from '../model/types';
import { Card, DecisionTag } from '../ui/primitives';

type Row = { label: string; key: keyof ReturnType<typeof benchmarkAt>; unit: string; better: 'higher' | 'lower'; digits: number };
const ROWS: Row[] = [
  { label: 'Interviews per founder', key: 'interviewsPerFounder', unit: '', better: 'higher', digits: 1 },
  { label: 'ICP draft ready', key: 'icpReadyPct', unit: '%', better: 'higher', digits: 0 },
  { label: 'Average days to ICP ready', key: 'avgDaysToIcp', unit: ' days', better: 'lower', digits: 1 },
  { label: 'Demo page published', key: 'demoPublishedPct', unit: '%', better: 'higher', digits: 0 },
  { label: 'Directional evidence or better', key: 'directionalPct', unit: '%', better: 'higher', digits: 0 },
  { label: 'Interviews verified (avg)', key: 'verifiedSharePct', unit: '%', better: 'higher', digits: 0 },
  { label: 'Founders with a recorded decision', key: 'decisionsMade', unit: '', better: 'higher', digits: 0 },
];

export function Benchmarking() {
  const { data, cohort: selected } = useDemo();
  const started = data.cohorts.filter((item) => item.status !== 'upcoming');
  const [aId, setAId] = useState(selected.status === 'upcoming' ? started[0].id : selected.id);
  const [bId, setBId] = useState(started.find((item) => item.id !== aId)?.id ?? started[0].id);
  const a = data.cohorts.find((item) => item.id === aId)!;
  const b = data.cohorts.find((item) => item.id === bId)!;
  const maxWeek = Math.max(1, Math.min(currentWeek(a), currentWeek(b)));
  const [week, setWeek] = useState(maxWeek);
  const atWeek = Math.min(week, maxWeek);
  const foundersA = data.founders.filter((founder) => founder.cohortId === a.id);
  const foundersB = data.founders.filter((founder) => founder.cohortId === b.id);
  const left = benchmarkAt(a, foundersA, atWeek);
  const right = benchmarkAt(b, foundersB, atWeek);
  const chartWeeks = Math.max(currentWeek(a), currentWeek(b));
  const series = Array.from({ length: chartWeeks }, (_, index) => {
    const day = (index + 1) * 7;
    const per = (founders: typeof foundersA, cohortWeek: number) => (index + 1 <= cohortWeek ? Number((founders.reduce((sum, founder) => sum + interviewsUpTo(founder, day).length, 0) / Math.max(1, founders.length)).toFixed(1)) : null);
    return { week: `W${index + 1}`, [a.name]: per(foundersA, currentWeek(a)), [b.name]: per(foundersB, currentWeek(b)) };
  });
  const completed = started.filter((item) => item.status === 'completed');

  const format = (value: number | null, row: Row) => (value === null ? '—' : `${value.toFixed(row.digits)}${row.unit}`);

  return (
    <>
      <header className="mb-5">
        <h1 className="ca-page-title">Benchmarking</h1>
        <p className="ca-page-sub">Compare cohorts at the same point in the program, per founder, with the same rules.</p>
      </header>

      <Card className="mb-3">
        <div className="flex flex-wrap items-end gap-4" data-tour="benchmark-controls">
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Cohort A
            <Select value={aId} onValueChange={setAId}><SelectTrigger className="h-10 w-48 rounded-xl"><SelectValue /></SelectTrigger><SelectContent>{started.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">Compared with
            <Select value={bId} onValueChange={setBId}><SelectTrigger className="h-10 w-48 rounded-xl"><SelectValue /></SelectTrigger><SelectContent>{started.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
          </label>
          <div className="grid min-w-[220px] flex-1 gap-2 text-xs font-semibold text-muted-foreground">
            <span>At program week {atWeek}</span>
            <Slider min={1} max={maxWeek} step={1} value={[atWeek]} onValueChange={([value]) => setWeek(value)} aria-label="Program week" />
          </div>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card title={`Week ${atWeek}: ${a.name} vs ${b.name}`} tour="benchmark-table">
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>Metric</th><th className="text-right">{a.name}</th><th className="text-right">{b.name}</th><th className="text-right">Difference</th></tr></thead>
              <tbody>
                {ROWS.map((row) => {
                  const l = left[row.key] as number | null;
                  const r = right[row.key] as number | null;
                  const diff = l !== null && r !== null ? l - r : null;
                  const good = diff === null || diff === 0 ? null : row.better === 'higher' ? diff > 0 : diff < 0;
                  return (
                    <tr key={row.key} className="cursor-default">
                      <td className="font-semibold">{row.label}</td>
                      <td className="ca-num text-right">{format(l, row)}</td>
                      <td className="ca-num text-right">{format(r, row)}</td>
                      <td className={`ca-num text-right text-xs font-semibold ${good === null ? 'text-muted-foreground' : good ? 'text-[var(--ca-on-track)]' : 'text-[var(--ca-risk)]'}`}>
                        {diff === null || diff === 0 ? '—' : <span className="inline-flex items-center gap-1">{good ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{diff > 0 ? '+' : ''}{diff.toFixed(row.digits)}{row.unit}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground"><Info className="h-4 w-4 shrink-0" />Small cohorts ({left.founders} vs {right.founders} founders): one founder moves a percentage by 8–10 points. Read differences as direction, not proof.</p>
        </Card>
        <Card title="Interviews per founder, week by week">
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                <ChartLegend wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey={a.name} stroke="var(--ca-accent)" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
                <Line dataKey={b.name} stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {completed.length ? (
        <Card title="Program outcomes by edition" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            {completed.map((item) => {
              const mix = decisionMix(data.founders.filter((founder) => founder.cohortId === item.id));
              return (
                <div key={item.id} className="rounded-xl border p-3">
                  <p className="font-semibold">{item.name}</p>
                  <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(mix) as PmfDecision[]).map((decision) => <span key={decision} className="flex items-center gap-1.5"><DecisionTag decision={decision} /><span className="ca-num text-sm font-semibold">{mix[decision]}</span></span>)}</div>
                  <p className="mt-2 text-xs text-muted-foreground">Final decisions, each recorded with its evidence. A {DECISION_LABEL.stop.toLowerCase()} decision taken early is a good outcome too.</p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </>
  );
}
