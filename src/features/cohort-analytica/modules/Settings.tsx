import { useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import { useDemo } from '../state/DemoStore';
import { STAGE_LABEL } from '../model/kpis';
import { Card } from '../ui/primitives';

const ROLE_LABEL = { org_admin: 'Organization admin', program_manager: 'Program manager', mentor: 'Mentor', stakeholder: 'Stakeholder' } as const;
const ROLE_SCOPE = {
  org_admin: 'Everything in the workspace, plus members and settings',
  program_manager: 'Cohorts, founders, notes, actions and reports',
  mentor: 'Only the founders assigned to them; no exports',
  stakeholder: 'Shared reports and cohort totals; no individual founder detail',
} as const;

const SWATCHES = ['#0f9d8a', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#0f172a'];

const SHARING: { label: string; on: boolean | 'locked'; note: string }[] = [
  { label: 'Stage, milestones and task progress', on: true, note: 'Shared by default when a founder joins' },
  { label: 'Scores (ICP viability, PMF Lab)', on: true, note: 'Shared by default' },
  { label: 'Interview summaries and patterns', on: true, note: 'Pains, objections, intent: never names' },
  { label: 'Full interview notes and interviewee names', on: false, note: 'Only if the founder opts in' },
  { label: 'Weekly check-ins', on: true, note: 'Written for the program' },
  { label: 'Files, private ideas, messages, other projects', on: 'locked', note: 'Never shared with a program' },
];

export function Settings() {
  const { data, cohort } = useDemo();
  const [accent, setAccent] = useState(data.organization.accent);
  const applyAccent = (color: string) => {
    setAccent(color);
    const root = document.querySelector<HTMLElement>('.ca');
    root?.style.setProperty('--ca-accent', color);
    // Ink is mixed with the theme's text colour so it stays readable in light and dark.
    root?.style.setProperty('--ca-accent-ink', `color-mix(in srgb, ${color} 72%, var(--ca-ink))`);
    root?.style.setProperty('--ca-on-accent', '#ffffff');
    root?.style.setProperty('--ca-accent-soft', `${color}1f`);
  };
  return (
    <>
      <header className="mb-5">
        <h1 className="ca-page-title">Settings</h1>
        <p className="ca-page-sub">How a program configures its workspace. Read-only in the demo, except the brand colour preview.</p>
      </header>
      <div className="grid gap-3 xl:grid-cols-2">
        <Card title="Organization">
          <div className="flex items-center gap-4">
            <span className="ca-org__mark" style={{ width: 52, height: 52, fontSize: 18 }} aria-hidden="true">{data.organization.short}</span>
            <div><p className="font-semibold">{data.organization.name}</p><p className="text-sm text-muted-foreground">Workspace address: <span className="font-mono text-xs">/cohort-analytica/lumen-bay</span></p><p className="text-xs text-muted-foreground">Fictional organization for this demo.</p></div>
          </div>
          <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Brand colour</p>
          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((color) => (
              <button key={color} type="button" onClick={() => applyAccent(color)} aria-label={`Use ${color}`} aria-pressed={accent === color} className="grid h-10 w-10 place-items-center rounded-xl border-2" style={{ background: color, borderColor: accent === color ? 'hsl(var(--foreground))' : 'transparent' }}>
                {accent === color ? <Check className="h-4 w-4 text-white" /> : null}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Try a colour: the whole workspace takes the program’s brand. Resets when you reload.</p>
        </Card>
        <Card title={`Program milestones · ${cohort.name}`}>
          <div className="ca-table-wrap">
            <table className="ca-table">
              <thead><tr><th>Milestone</th><th>Stage</th><th>Due</th><th>Target</th></tr></thead>
              <tbody>
                {cohort.milestones.map((milestone) => (
                  <tr key={milestone.key} className="cursor-default"><td className="font-semibold">{milestone.label}</td><td>{STAGE_LABEL[milestone.stage]}</td><td className="ca-num">Week {milestone.dueWeek}</td><td className="ca-num">{milestone.target}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Each program sets its own milestones and targets. An I-Corps-style program, for example, might set 100 interviews over 7 weeks.</p>
        </Card>
        <Card title="Members and roles">
          <ul className="grid gap-2">
            {data.organization.staff.map((member) => (
              <li key={member.email} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                <span><span className="font-semibold">{member.name}</span><span className="block text-xs text-muted-foreground">{member.email}</span></span>
                <span className="text-right"><span className="ca-tag">{ROLE_LABEL[member.role]}</span><span className="mt-1 block max-w-[260px] text-xs text-muted-foreground">{ROLE_SCOPE[member.role]}</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="What founders share with the program">
          <ul className="grid gap-2">
            {SHARING.map((item) => (
              <li key={item.label} className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${item.on === true ? 'bg-[color-mix(in_srgb,var(--ca-on-track)_15%,transparent)] text-[var(--ca-on-track)]' : 'bg-muted text-muted-foreground'}`}>
                  {item.on === 'locked' ? <Lock className="h-3.5 w-3.5" /> : item.on ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                </span>
                <span><span className="font-semibold">{item.label}</span><span className="block text-xs text-muted-foreground">{item.note}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Founders agree when they join, can see exactly what the program sees, and can stop sharing at any time.</p>
        </Card>
      </div>
    </>
  );
}
