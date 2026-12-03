import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { buildDemoDataset } from '../demo/generator';
import { MENTORS } from '../demo/fixtures';
import { founderReasons, founderStatus, type AlertReason } from '../model/status';
import type { Cohort, DemoDataset, Founder, FounderStatus } from '../model/types';

/**
 * State for the Cohort Analytica demo. The dataset is synthetic and built in
 * memory; what the viewer adds (notes, actions, interventions, mentor changes)
 * stays in this browser's localStorage and "Reset demo" restores the seed.
 * Navigation lives in the URL hash, so the same code runs at
 * /cohort-analytica/demo and in the standalone claude.ai bundle.
 */

const STORAGE_KEY = 'cohort-analytica-demo-v1';

export type ModuleKey = 'overview' | 'founders' | 'validation' | 'alerts' | 'reports' | 'benchmarking' | 'settings';

export interface Note { id: string; founderId: string; text: string; at: string; author: string }
export interface ActionItem { id: string; founderId: string; text: string; due: string; done: boolean; at: string }
export interface Intervention { id: string; founderId: string; type: string; reason: string; note: string; at: string; outcome: 'open' | 'resolved' }

interface LocalState {
  notes: Note[];
  actions: ActionItem[];
  interventions: Intervention[];
  mentors: Record<string, string>;
}

const EMPTY: LocalState = { notes: [], actions: [], interventions: [], mentors: {} };

function readLocal(): LocalState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export interface Route {
  module: ModuleKey;
  founderId: string | null;
  params: URLSearchParams;
}

const MODULES: ModuleKey[] = ['overview', 'founders', 'validation', 'alerts', 'reports', 'benchmarking', 'settings'];

function parseHash(): Route {
  const raw = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [first, second] = path.split('/').filter(Boolean);
  const module = (MODULES as string[]).includes(first) ? (first as ModuleKey) : 'overview';
  return { module, founderId: module === 'founders' && second ? second : null, params: new URLSearchParams(query) };
}

interface DemoContextValue {
  data: DemoDataset;
  route: Route;
  navigate: (module: ModuleKey, options?: { founderId?: string | null; params?: Record<string, string | null | undefined>; keep?: boolean }) => void;
  cohort: Cohort;
  setCohort: (id: string) => void;
  founders: Founder[];
  allFounders: Founder[];
  cohortOf: (founder: Founder) => Cohort;
  statusOf: (founder: Founder) => FounderStatus;
  reasonsOf: (founder: Founder) => AlertReason[];
  mentorOf: (founder: Founder) => string | null;
  local: LocalState;
  addNote: (founderId: string, text: string) => void;
  addAction: (founderId: string, text: string, due: string) => void;
  toggleAction: (id: string) => void;
  logIntervention: (founderId: string, type: string, reason: string, note: string) => void;
  resolveIntervention: (id: string) => void;
  assignMentor: (founderId: string, mentor: string) => void;
  resetDemo: () => void;
  mentors: string[];
}

const DemoContext = createContext<DemoContextValue | null>(null);

const newId = () => Math.random().toString(36).slice(2, 10);

export function DemoProvider({ children }: { children: ReactNode }) {
  const data = useMemo(() => buildDemoDataset(), []);
  const [route, setRoute] = useState<Route>(parseHash);
  const [local, setLocal] = useState<LocalState>(readLocal);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    } catch {
      /* storage can be unavailable (private mode); the demo still works for this visit */
    }
  }, [local]);

  const cohortId = route.params.get('c') ?? 'fall-2026';
  const cohort = data.cohorts.find((item) => item.id === cohortId) ?? data.cohorts[0];

  const navigate = useCallback<DemoContextValue['navigate']>((module, options = {}) => {
    const params = new URLSearchParams(options.keep ? parseHash().params : undefined);
    params.set('c', options.params?.c ?? parseHash().params.get('c') ?? 'fall-2026');
    Object.entries(options.params ?? {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') params.delete(key);
      else params.set(key, value);
    });
    const path = options.founderId ? `${module}/${options.founderId}` : module;
    window.location.hash = `/${path}?${params.toString()}`;
    window.scrollTo({ top: 0 });
  }, []);

  const setCohort = useCallback((id: string) => {
    const current = parseHash();
    navigate(current.founderId ? 'founders' : current.module, { params: { c: id } });
  }, [navigate]);

  const cohortOf = useCallback((founder: Founder) => data.cohorts.find((item) => item.id === founder.cohortId)!, [data]);
  const statusCache = useMemo(() => new Map(data.founders.map((founder) => [founder.id, founderStatus(founder, cohortOf(founder))])), [data, cohortOf]);
  const reasonCache = useMemo(() => new Map(data.founders.map((founder) => [founder.id, founderReasons(founder, cohortOf(founder))])), [data, cohortOf]);

  const statusOf = useCallback((founder: Founder) => statusCache.get(founder.id) ?? 'on_track', [statusCache]);
  const reasonsOf = useCallback((founder: Founder) => reasonCache.get(founder.id) ?? [], [reasonCache]);
  const founders = useMemo(() => data.founders.filter((founder) => founder.cohortId === cohort.id), [data, cohort.id]);

  const value: DemoContextValue = {
    data,
    route,
    navigate,
    cohort,
    setCohort,
    founders,
    allFounders: data.founders,
    cohortOf,
    statusOf,
    reasonsOf,
    mentorOf: (founder) => local.mentors[founder.id] ?? founder.mentor,
    local,
    addNote: (founderId, text) => setLocal((state) => ({ ...state, notes: [{ id: newId(), founderId, text, at: new Date().toISOString(), author: 'Ben Carter' }, ...state.notes] })),
    addAction: (founderId, text, due) => setLocal((state) => ({ ...state, actions: [{ id: newId(), founderId, text, due, done: false, at: new Date().toISOString() }, ...state.actions] })),
    toggleAction: (id) => setLocal((state) => ({ ...state, actions: state.actions.map((action) => (action.id === id ? { ...action, done: !action.done } : action)) })),
    logIntervention: (founderId, type, reason, note) => setLocal((state) => ({ ...state, interventions: [{ id: newId(), founderId, type, reason, note, at: new Date().toISOString(), outcome: 'open' }, ...state.interventions] })),
    resolveIntervention: (id) => setLocal((state) => ({ ...state, interventions: state.interventions.map((item) => (item.id === id ? { ...item, outcome: 'resolved' } : item)) })),
    assignMentor: (founderId, mentor) => setLocal((state) => ({ ...state, mentors: { ...state.mentors, [founderId]: mentor } })),
    resetDemo: () => {
      setLocal(EMPTY);
      try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* nothing to clear */ }
      navigate('overview', { params: { c: 'fall-2026' } });
    },
    mentors: MENTORS,
  };

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error('useDemo must be used inside <DemoProvider>');
  return value;
}
