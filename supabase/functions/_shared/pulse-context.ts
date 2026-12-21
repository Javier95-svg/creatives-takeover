import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { hasCategoryAccess, isUserType, type UserType, type ApprovalStatus } from '../../../src/lib/accountTypes.ts';
import { sanitizeRoleProfile } from '../../../src/lib/roleProfileSchema.ts';
import { pulseScope, type PulseScope } from '../../../src/lib/pulseScope.ts';
import { stageEvidence } from './pulse-evidence.ts';
import { researchSummary, type FitTier } from '../../../src/lib/gtmResearch.ts';

const RESEARCH_BASIS = 'Customer research from GTM Strategist (Find customers): companies found by web search and checked against the founder\'s criteria on their own websites. Shortlisted, contacted and replied are the founder\'s own marks, not verified outcomes. Point to /go-to-market?workspace=find-customers for details.';

export class PulseContextError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

type Data = Record<string, unknown>;
export type PulseSource = {
  table: string;
  state: 'available' | 'missing' | 'unavailable';
  id?: string;
  updatedAt?: string | null;
  data?: unknown;
  basis?: string;
};
export interface PulseContext {
  version: 1;
  scope: PulseScope;
  account: { userType: UserType; approvalStatus: ApprovalStatus; hasCategoryAccess: boolean; roleProfile: unknown };
  onboarding: { provenance: string; assignedStage: unknown; reportedStage: unknown; answers: unknown; challenge: unknown; timeline: unknown };
  activeProject: {
    id: string;
    title: string;
    ideaSummary: string | null;
    /** The founder's stated focus for this project, from onboarding or a focus edit. */
    statedFocus: { provenance: string; answers: unknown; stage: unknown } | null;
  } | null;
  outcomes: Record<string, PulseSource>;
  unavailableSources: string[];
  /** Founder-confirmed memory and tool-recorded assumptions (founders/builders only). */
  memory?: PulseMemoryContext | null;
  /** Next actions Pulse suggested that the founder put on their task list, for this project (founders/builders only). */
  pulseActions?: PulseActionHistory | null;
}

export interface PulseActionItem {
  taskId: string;
  action: string;
  /** The success check the founder saved with it. */
  check: string | null;
  status: 'open' | 'done';
  addedOn: string | null;
  completedAt: string | null;
}
export interface PulseActionHistory { basis: string; items: PulseActionItem[] }

const PULSE_ACTIONS_BASIS = 'Next actions Pulse suggested earlier that the founder added to their task list for this project, newest first. done is the task status the founder set: it shows the action happened, not what it proved.';

export interface PulseMemoryItem {
  id: string; kind: string; text: string; scope: 'project' | 'account'; dueOn: string | null; savedOn: string | null;
  /** What it is about (target_customer, positioning, ...), when known. */
  topic?: string | null;
  /** pulse, onboarding, founder, or the tool whose saved result recorded it. */
  source?: string | null;
  /** assumption, founder_reported or verified; null for a plain choice. */
  evidence?: string | null;
}
export interface PulseMemoryContext {
  provenance: string;
  items: PulseMemoryItem[];
  /** A tool result that disagrees with the founder's own call, waiting for them to choose. */
  pendingReview?: PulseMemoryItem[];
  /** Commitments due today or earlier, not yet asked about today, most overdue first. */
  dueCommitments: PulseMemoryItem[];
  assumptions: { provenance: string; items: { statement: string; status: string; sourceTool: string | null; updatedAt: string | null }[] } | null;
}

const MEMORY_PROVENANCE = 'The project\'s decision history: entries the founder saved in Pulse or onboarding, and entries recorded when they saved a result in a CT tool. Each item names its source; evidence says whether it is an untested assumption, reported by the founder, or measured by the platform. Only "verified" is measured evidence.';
const ASSUMPTION_PROVENANCE = 'Assumptions recorded by CT tools for this project (untested or confirmed). Confirmed means founder-logged signals agreed, not proof.';
const ACCOUNT_ASSUMPTION_PROVENANCE = 'Assumptions recorded by CT tools for this account (untested or confirmed), not project-specific proof.';

type MemoryRow = {
  id: string; kind: string; text: string; due_on: string | null; last_asked_on: string | null; created_at: string | null;
  topic?: string | null; source_tool?: string | null; evidence?: string | null;
};
const toItem = (row: MemoryRow, scope: 'project' | 'account'): PulseMemoryItem => ({
  id: row.id, kind: row.kind, text: String(row.text ?? '').slice(0, 280), scope,
  dueOn: row.due_on ?? null, savedOn: typeof row.created_at === 'string' ? row.created_at.slice(0, 10) : null,
  topic: row.topic ?? null, source: row.source_tool ?? 'pulse', evidence: row.evidence ?? null,
});

/** Loads memory for founders; failures are reported as unavailable, never as "no memory". */
export async function loadPulseMemory(db: SupabaseClient, userId: string, projectId: string | null, today = new Date().toISOString().slice(0, 10)): Promise<PulseMemoryContext | null> {
  const fields = 'id,kind,text,due_on,last_asked_on,created_at,topic,source_tool,evidence';
  const [projectRows, accountRows, assumptions, pending] = await Promise.all([
    projectId
      ? db.from('pulse_memories').select(fields).eq('user_id', userId).eq('project_id', projectId).eq('status', 'active').order('updated_at', { ascending: false }).limit(25)
      : Promise.resolve({ data: [], error: null }),
    db.from('pulse_memories').select(fields).eq('user_id', userId).is('project_id', null).eq('status', 'active').order('updated_at', { ascending: false }).limit(10),
    // Each startup tests its own assumptions (project_id since 20261123180000).
    (projectId
      ? db.from('journey_assumptions').select('statement,status,latest_source_tool,updated_at').eq('user_id', userId).eq('project_id', projectId)
      : db.from('journey_assumptions').select('statement,status,latest_source_tool,updated_at').eq('user_id', userId))
      .in('status', ['untested', 'confirmed']).order('updated_at', { ascending: false }).limit(8),
    projectId
      ? db.from('pulse_memories').select(fields).eq('user_id', userId).eq('project_id', projectId).eq('status', 'needs_review').order('updated_at', { ascending: false }).limit(5)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (projectRows.error || accountRows.error) throw new Error('Memory unavailable');
  const rows = [
    ...((projectRows.data ?? []) as MemoryRow[]).map(row => ({ row, scope: 'project' as const })),
    ...((accountRows.data ?? []) as MemoryRow[]).map(row => ({ row, scope: 'account' as const })),
  ];
  const dueCommitments = rows
    .filter(({ row }) => row.kind === 'commitment' && row.due_on && row.due_on <= today && (!row.last_asked_on || row.last_asked_on < today))
    .sort((a, b) => String(a.row.due_on).localeCompare(String(b.row.due_on)))
    .map(({ row, scope }) => toItem(row, scope));
  return {
    provenance: MEMORY_PROVENANCE,
    items: rows.map(({ row, scope }) => toItem(row, scope)),
    // Never acted on until the founder chooses; listed so Pulse can ask.
    pendingReview: pending.error ? [] : ((pending.data ?? []) as MemoryRow[]).map(row => toItem(row, 'project')),
    dueCommitments,
    // Assumptions are an enhancement: if that table is unavailable, memory still loads.
    assumptions: assumptions.error ? null : {
      provenance: projectId ? ASSUMPTION_PROVENANCE : ACCOUNT_ASSUMPTION_PROVENANCE,
      items: ((assumptions.data ?? []) as Data[]).map(row => ({ statement: String(row.statement ?? '').slice(0, 240), status: String(row.status),
        sourceTool: typeof row.latest_source_tool === 'string' ? row.latest_source_tool : null, updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null })),
    },
  };
}

// Budget each source independently. Never slice serialized JSON or let a large
// ICP consume the space reserved for PMF/MVP/GTM. Empty/false/zero remain facts.
export function compactPulseData(value: unknown, budget = 2800): unknown {
  let remaining = budget;
  const visit = (item: unknown, depth: number): unknown => {
    if (remaining <= 0 || depth > 8) return undefined;
    if (item === null || typeof item === 'boolean' || typeof item === 'number') { remaining -= 8; return item; }
    if (typeof item === 'string') {
      const length = Math.min(remaining, 650);
      const text = item.slice(0, length);
      remaining -= text.length + 8;
      return text.length < item.length ? `${text}… [excerpt]` : text;
    }
    if (Array.isArray(item)) return item.slice(0, 8).map(part => visit(part, depth + 1)).filter(part => part !== undefined);
    if (item && typeof item === 'object') {
      const result: Data = {};
      for (const [key, part] of Object.entries(item).slice(0, 24)) {
        if (remaining < key.length + 12) break;
        remaining -= key.length + 8;
        const parsed = visit(part, depth + 1);
        if (parsed !== undefined) result[key] = parsed;
      }
      return result;
    }
    return undefined;
  };
  return visit(value, 0) ?? null;
}

const STAGES = [
  { key: 'icp', table: 'icp_analysis_results', owner: 'user_id', fields: 'target_audience,business_description,verdict,industry,analysis_data' },
  { key: 'pmf', table: 'pmf_analysis_results', owner: 'user_id', fields: 'pmf_score,verdict,target_market,industry,analysis_data' },
  { key: 'mvp', table: 'mvp_projects', owner: 'user_id', fields: 'title,project_type,deployment_status,metadata' },
  { key: 'gtm', table: 'gtm_plans', owner: 'user_id', fields: 'plan_title,status,plan_content' },
  { key: 'demo', table: 'demo_studio_projects', owner: 'owner_id', fields: 'name,tagline,category,launch_published' },
  { key: 'traction', table: 'traction_engine_sprints', owner: 'user_id', fields: 'channel,status,summary_recommendation' },
] as const;

export async function resolvePulseContext(db: SupabaseClient, userId: string, projectId: string | null, includeTasks = false): Promise<PulseContext> {
  const { data: profile, error } = await db.from('profiles')
    .select('user_type,approval_status,role_profile,assigned_stage,business_stage,quiz_answers_v2,quiz_biggest_challenge,quiz_launch_timeline')
    .eq('id', userId).maybeSingle();
  if (error || !profile) throw new PulseContextError(503, 'Your account context is unavailable. Please retry.');
  const userType = profile.user_type ?? 'founder';
  const approval = profile.approval_status ?? 'approved';
  if (!isUserType(userType) || !['pending', 'approved', 'rejected'].includes(approval)) {
    throw new PulseContextError(503, 'Your account context could not be verified.');
  }
  const founder = userType === 'founder' || userType === 'builder';
  if (!founder && projectId) throw new PulseContextError(403, 'This account uses an account-level Pulse conversation.');
  const context: PulseContext = {
    version: 1, scope: pulseScope(userType, projectId),
    account: { userType, approvalStatus: approval as ApprovalStatus,
      hasCategoryAccess: hasCategoryAccess(userType, approval as ApprovalStatus),
      roleProfile: compactPulseData(sanitizeRoleProfile(userType, profile.role_profile as Data), 1800) },
    onboarding: {
      provenance: 'Account-level stated preferences and quiz placement, not proof of progress in the selected project.',
      assignedStage: founder ? profile.assigned_stage ?? null : null,
      reportedStage: founder ? profile.business_stage ?? null : null,
      answers: compactPulseData(profile.quiz_answers_v2, 3000),
      challenge: compactPulseData(profile.quiz_biggest_challenge, 300),
      timeline: compactPulseData(profile.quiz_launch_timeline, 200),
    },
    activeProject: null, outcomes: {}, unavailableSources: [],
  };
  // Tasks are account-scoped in CT today. Include them only on task/priority
  // requests and never attribute them to the selected project.
  const loadTasks = async () => {
    if (!includeTasks) return;
    try {
      const batches = await Promise.all([false, true].map(completed => db.from('daily_tasks')
        .select('id,task_text,task_date,priority,is_completed,completed_at,recommendation_status,feedback_status,updated_at')
        .eq('user_id', userId).eq('is_completed', completed).is('dismissed_at', null)
        .order(completed ? 'completed_at' : 'task_date', { ascending: !completed }).limit(10)));
      if (batches.some(batch => batch.error)) throw new Error('Task lookup failed');
      const rows = batches.flatMap(batch => batch.data ?? []).filter(row => row.recommendation_status !== 'dismissed' && !['not_relevant', 'already_done', 'stop_showing'].includes(row.feedback_status));
      context.outcomes.tasks = { table: 'daily_tasks', state: rows.length ? 'available' : 'missing',
        id: rows[0]?.id, updatedAt: rows[0]?.updated_at,
        basis: 'Up to 10 earliest open and 10 recently completed account tasks, not project-linked. Completion is a task status, not proof of business results.',
        data: rows.map(row => ({ id: row.id, title: String(row.task_text ?? '').slice(0, 250), date: row.task_date,
          priority: row.priority, completed: row.is_completed, completedAt: row.completed_at,
          recommendationStatus: row.recommendation_status })) };
    } catch {
      context.outcomes.tasks = { table: 'daily_tasks', state: 'unavailable' };
      context.unavailableSources.push('tasks');
    }
  };
  // Pulse's own earlier next actions the founder kept, tied to this project (or
  // the account) by their task key, so Pulse does not repeat them and can ask
  // what a finished one showed.
  const loadPulseActions = async () => {
    if (!founder) return;
    try {
      const { data, error } = await db.from('daily_tasks')
        .select('id,task_text,task_description,is_completed,completed_at,created_at')
        .eq('user_id', userId).eq('source_tool', 'pulse').like('recommendation_key', `pulse:next:${projectId ?? 'account'}:%`)
        .is('dismissed_at', null).order('created_at', { ascending: false }).limit(5);
      if (error) throw error;
      context.pulseActions = { basis: PULSE_ACTIONS_BASIS, items: ((data ?? []) as Data[]).map(row => ({
        taskId: String(row.id), action: String(row.task_text ?? '').slice(0, 200),
        check: typeof row.task_description === 'string' ? row.task_description.slice(0, 600) : null,
        status: row.is_completed ? 'done' as const : 'open' as const,
        addedOn: typeof row.created_at === 'string' ? row.created_at.slice(0, 10) : null,
        completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
      })) };
    } catch {
      context.pulseActions = null;
      context.unavailableSources.push('pulse_actions');
    }
  };
  const loadMemory = async () => {
    if (!founder) return;
    try { context.memory = await loadPulseMemory(db, userId, projectId); }
    catch { context.memory = null; context.unavailableSources.push('memory'); }
  };
  // The latest customer research for this project (or the account when no
  // project is selected): counts and the next companies, never draft text.
  const loadResearch = async () => {
    if (!founder) return;
    const table = 'gtm_research_runs';
    try {
      // deno-lint-ignore no-explicit-any
      const scoped = (query: any) => (projectId ? query.eq('project_id', projectId) : query.is('project_id', null));
      const { data: run, error: runError } = await scoped(db.from(table).select('id,status,selected_segment,completed_at,updated_at,auto_refresh')
        .eq('user_id', userId).eq('kind', 'initial').not('started_at', 'is', null)).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (runError) throw runError;
      if (!run) { context.outcomes.research = { table, state: 'missing' }; return; }
      const { data: rows, error: rowsError } = await scoped(db.from('gtm_prospect_companies').select('name,domain,fit_tier,status,fit_score,gtm_outreach_drafts(status)')
        .eq('user_id', userId)).order('fit_score', { ascending: false }).limit(80);
      if (rowsError) throw rowsError;
      const prospects = ((rows ?? []) as Data[]).map((row) => {
        const drafts = row.gtm_outreach_drafts as Data[] | Data | null;
        const draft = Array.isArray(drafts) ? drafts[0] : drafts;
        return { name: String(row.name ?? row.domain), domain: String(row.domain), fit_tier: row.fit_tier as FitTier, status: String(row.status), draftStatus: draft ? String(draft.status) : null };
      });
      context.outcomes.research = { table, state: 'available', id: String(run.id), updatedAt: typeof run.updated_at === 'string' ? run.updated_at : null,
        basis: RESEARCH_BASIS, data: researchSummary(run as Parameters<typeof researchSummary>[0], prospects) };
    } catch {
      context.outcomes.research = { table, state: 'unavailable' };
      context.unavailableSources.push('research');
    }
  };
  if (!projectId) { await Promise.all([loadTasks(), loadMemory(), loadResearch(), loadPulseActions()]); return context; }
  const { data: project, error: projectError } = await db.from('projects')
    .select('id,title,idea_summary,context').eq('id', projectId).eq('user_id', userId).is('archived_at', null).maybeSingle();
  if (projectError) throw new PulseContextError(503, 'The selected project could not be loaded.');
  if (!project) throw new PulseContextError(404, 'The selected project is unavailable. Choose an active project.');
  const projectContext = project.context && typeof project.context === 'object' ? project.context as Data : null;
  const derived = projectContext?.context && typeof projectContext.context === 'object' ? projectContext.context as Data : null;
  context.activeProject = {
    id: project.id,
    title: String(project.title ?? '').slice(0, 160),
    ideaSummary: typeof project.idea_summary === 'string' ? project.idea_summary.slice(0, 1000) : null,
    statedFocus: projectContext ? {
      provenance: 'Stated by the founder for this project (onboarding or a focus edit). Planning input, not proof of progress.',
      answers: compactPulseData(projectContext.answers, 1800),
      stage: derived ? compactPulseData({
        assignedStage: derived.assignedStage, assignedStageLabel: derived.assignedStageLabel,
        founderLoop: derived.founderLoop, urgencyBand: derived.urgencyBand, capitalMotion: derived.capitalMotion,
      }, 400) : null,
    } : null,
  };

  // These are the same owner/project/current-outcome predicates used by
  // project_outcomes, but read the actual records instead of only their IDs.
  const results = await Promise.all(STAGES.map(async source => {
    try {
      const { data, error } = await db.from(source.table)
        .select(`id,updated_at,${source.fields}`).eq(source.owner, userId)
        .eq('project_id', projectId).is('superseded_at', null).maybeSingle();
      if (error) return [source.key, { table: source.table, state: 'unavailable' }] as const;
      if (!data) return [source.key, { table: source.table, state: 'missing' }] as const;
      const row = data as unknown as Data;
      const { id, updated_at, ...facts } = row;
      if (source.key === 'mvp') {
        const metadata = facts.metadata as Data | null;
        const setup = metadata?.setupInput as Data | null;
        const keys = ['productName', 'oneLineDescription', 'validatedProblemStatement', 'validatedTargetSegment', 'keyPainLanguage', 'coreCustomer', 'coreJob', 'successEvent', 'essentialFeatures', 'buildEvidenceMode'];
        // The stored names say "validated" but the values are the ICP's hypotheses;
        // the model sees neutral names so it does not present them as proven.
        const neutral: Record<string, string> = { validatedProblemStatement: 'problemStatement', validatedTargetSegment: 'targetSegment' };
        facts.metadata = { framework: metadata?.framework,
          intendedSetup: Object.fromEntries(keys.filter(key => setup?.[key] !== undefined).map(key => [neutral[key] ?? key, setup![key]])) };
      }
      const evidence = stageEvidence(source.key, facts);
      const fields = Object.entries(evidence.fields).filter(([, value]) => value !== undefined);
      const fieldBudget = Math.floor(4000 / Math.max(fields.length, 1));
      return [source.key, { table: source.table, state: 'available', id: String(id), updatedAt: typeof updated_at === 'string' ? updated_at : null,
        basis: evidence.basis, data: Object.fromEntries(fields.map(([key, value]) => [key, compactPulseData(value, ['plays', 'sectionProvenance', 'intendedSetup'].includes(key) ? 1400 : fieldBudget)])) }] as const;
    } catch {
      return [source.key, { table: source.table, state: 'unavailable' }] as const;
    }
  }));
  context.outcomes = Object.fromEntries(results);
  context.unavailableSources = results.filter(([, source]) => source.state === 'unavailable').map(([key]) => key);
  await Promise.all([loadTasks(), loadMemory(), loadResearch(), loadPulseActions(), (async () => {
    const traction = context.outcomes.traction;
    if (traction.state !== 'available' || !traction.id) return;
    try {
      // The verified current sprint is project-owned; account-wide weekly logs
      // are deliberately excluded because they can combine different ventures.
      const { data, error } = await db.from('traction_engine_experiments')
        .select('id,channel,hypothesis,action_taken,target_metric,target_value,result_value,decision,pass,created_at')
        .eq('user_id', userId).eq('sprint_id', traction.id)
        .order('created_at', { ascending: false }).limit(5);
      if (error) throw error;
      traction.data = { ...(traction.data as Data), experiments: compactPulseData(data ?? [], 3000),
        experimentState: data?.length ? 'available' : 'missing' };
      traction.basis = 'Sprint plan/status plus up to five user-recorded experiment outcomes from this project sprint. Targets are intentions; results are reported, not independently verified.';
    } catch {
      traction.data = { ...(traction.data as Data), experimentState: 'unavailable' };
      traction.basis = 'Sprint plan/status only. Experiment results could not be loaded; do not infer performance.';
    }
  })()]);
  return context;
}

const ROLE_GUIDANCE: Record<UserType, string> = {
  founder: 'Help this founder use customer evidence, validate assumptions, execute and grow the selected project.',
  builder: 'Help this builder define and deliver a practical implementation using the selected project, technical constraints and prior evidence. Do not assume fundraising is their goal.',
  mentor: 'Help this mentor with expertise, mentoring work and bookings. Do not treat them as a founder building a startup or claim access to client work or booking details not provided.',
  marketplace: 'Help this service provider with their offering, positioning, capacity and enquiries. Do not treat them as a founder or invent listing/enquiry details.',
  investor: 'Help this investor using their investment focus, geography, stages and activity. Do not treat them as a founder or claim access to private founder records or match details.',
};

export function pulseRoleGuidance(context: PulseContext): string {
  return `${ROLE_GUIDANCE[context.account.userType]} ${context.account.hasCategoryAccess ? '' : 'Category access is awaiting approval or rejected. Do not recommend restricted category actions or imply approval.'}`;
}
