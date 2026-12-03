import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3, BellRing, FileText, FlaskConical, LayoutDashboard, Menu, Moon, PlayCircle, RotateCcw, Search, Settings, Sun, Users, X,
} from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDemo, type ModuleKey } from '../state/DemoStore';
import { currentWeek, dateOfDay } from '../model/kpis';
import { Avatar } from './primitives';

const NAV: { key: ModuleKey; label: string; icon: typeof Users }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'founders', label: 'Founders', icon: Users },
  { key: 'validation', label: 'Validation Intelligence', icon: FlaskConical },
  { key: 'alerts', label: 'Alerts & Interventions', icon: BellRing },
  { key: 'reports', label: 'Reports', icon: FileText },
  { key: 'benchmarking', label: 'Benchmarking', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
];

function useTheme() {
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try { window.localStorage.setItem('theme-preference', next ? 'dark' : 'light'); } catch { /* optional */ }
    setDark(next);
  };
  return { dark, toggle };
}

function CohortLabel({ id }: { id: string }) {
  const { data } = useDemo();
  const cohort = data.cohorts.find((item) => item.id === id)!;
  const status = cohort.status === 'active' ? 'Active' : cohort.status === 'completed' ? 'Completed' : 'Starting soon';
  return <span>{cohort.name} <span className="text-muted-foreground">· {status}</span></span>;
}

function FounderSearch() {
  const { allFounders, navigate, cohortOf } = useDemo();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allFounders.filter((founder) => `${founder.name} ${founder.startup} ${founder.industry}`.toLowerCase().includes(q)).slice(0, 6);
  }, [query, allFounders]);

  useEffect(() => {
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div ref={ref} className="relative w-full max-w-xs flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        id="ca-search"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Search founders or startups"
        aria-label="Search founders or startups"
        className="h-10 w-full rounded-xl border bg-card pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-[var(--ca-accent)]"
      />
      {open && results.length > 0 && (
        <div className="absolute left-0 right-0 top-12 z-30 overflow-hidden rounded-xl border bg-card shadow-xl">
          {results.map((founder) => (
            <button
              key={founder.id}
              type="button"
              onClick={() => { navigate('founders', { founderId: founder.id, params: { c: founder.cohortId } }); setQuery(''); setOpen(false); }}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted"
            >
              <Avatar name={founder.name} size={28} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{founder.startup}</span>
                <span className="block truncate text-xs text-muted-foreground">{founder.name} · {cohortOf(founder).name}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Shell({ children, homeHref, onTour }: { children: ReactNode; homeHref: string; onTour: () => void }) {
  const { data, route, navigate, cohort, setCohort, founders, reasonsOf, resetDemo } = useDemo();
  const { dark, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const alerts = founders.filter((founder) => reasonsOf(founder).length > 0).length;
  const week = currentWeek(cohort);
  const weekLabel = cohort.status === 'active'
    ? `Week ${week} of ${cohort.weeks}`
    : cohort.status === 'completed'
      ? `Completed · ${cohort.weeks} weeks`
      : `Starts ${dateOfDay(cohort, 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;

  const go = (key: ModuleKey) => { navigate(key); setMenuOpen(false); };
  // Any navigation (tour, links, back button) closes the mobile drawer so it never covers the page.
  useEffect(() => { setMenuOpen(false); }, [route]);

  return (
    <div className="ca">
      <div className="ca-shell">
        <aside className="ca-sidebar" data-open={menuOpen} aria-label="Cohort Analytica navigation">
          <div className="ca-org">
            <span className="ca-org__mark" aria-hidden="true">{data.organization.short}</span>
            <span className="min-w-0">
              <span className="ca-org__name block">{data.organization.name}</span>
              <span className="ca-org__product block">Cohort Analytica</span>
            </span>
            <button type="button" className="ca-mobile-only ml-auto rounded-lg p-1.5" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
          </div>
          <nav className="ca-nav">
            {NAV.map((item) => (
              <button key={item.key} type="button" onClick={() => go(item.key)} aria-current={route.module === item.key ? 'page' : undefined} data-tour={`nav-${item.key}`}>
                <item.icon aria-hidden="true" />
                {item.label}
                {item.key === 'alerts' && alerts > 0 ? <span className="ca-nav__count">{alerts}</span> : null}
              </button>
            ))}
          </nav>
          <div className="ca-sidebar__foot">
            <span className="ca-demo-badge">Demo · synthetic data</span>
            <p className="text-muted-foreground">Fictional organization and founders. What you add stays in this browser.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { resetDemo(); setMenuOpen(false); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 font-semibold hover:bg-muted"><RotateCcw className="h-3.5 w-3.5" />Reset demo</button>
              <button type="button" onClick={toggle} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 font-semibold hover:bg-muted" aria-label="Toggle dark mode">{dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}{dark ? 'Light' : 'Dark'}</button>
            </div>
            <a href={homeHref} className="text-muted-foreground underline-offset-4 hover:underline">← Creatives Takeover</a>
          </div>
        </aside>

        <div className="ca-main">
          <header className="ca-topbar">
            <button type="button" className="ca-mobile-only rounded-lg border p-2" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <div data-tour="cohort-switcher" className="min-w-[220px]">
              <Select value={cohort.id} onValueChange={setCohort}>
                <SelectTrigger className="h-10 rounded-xl" aria-label="Cohort"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {data.cohorts.map((item) => <SelectItem key={item.id} value={item.id}><CohortLabel id={item.id} /></SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <span className="rounded-full bg-[var(--ca-accent-soft)] px-3 py-1.5 text-xs font-bold text-[var(--ca-accent-ink)]">{weekLabel}</span>
            <FounderSearch />
            <button type="button" onClick={onTour} className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--ca-accent)] px-4 text-sm font-semibold text-[var(--ca-on-accent)] shadow-sm hover:opacity-90" data-tour="tour-button">
              <PlayCircle className="h-4 w-4" />Guided tour
            </button>
          </header>
          <main className="ca-content">{children}</main>
        </div>
      </div>
    </div>
  );
}
