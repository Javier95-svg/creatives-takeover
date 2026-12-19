import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import type { PulseContext } from './pulse-context.ts';
import { homePriorities } from '../../../src/lib/pulseHome.ts';
import { isDashboardSnapshot, type DashboardSnapshot } from '../../../src/types/dashboardSnapshot.ts';

/**
 * What the Dashboard says to do next, and which evidence the project is missing.
 *
 * Pulse used to answer "what should I do next?" from its own reading of the
 * context while the Dashboard, a click away, recommended something else. Both
 * now start from the same snapshot (get_dashboard_snapshot_v4, the RPC the
 * Dashboard calls, through the caller's own client so its auth.uid() checks
 * apply). The gaps list names the one tool that produces each missing outcome,
 * so an empty project gets a specific first step instead of a generic playbook.
 */

export interface PulseNextStep {
  state: 'available' | 'unavailable';
  basis: string;
  primaryAction?: { title: string; why: string | null; tool: string | null; route: string } | null;
  priorities?: { title: string; route: string }[];
  overdueTasks?: number;
}

const TIMEZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/;
/** The browser's IANA timezone, or UTC when it is missing or malformed. */
export const pulseTimezone = (value: unknown) => typeof value === 'string' && value.length <= 64 && TIMEZONE.test(value) ? value : 'UTC';

const BASIS = 'The Dashboard\'s own recommendation for today (same ranking the founder sees there). It is a planning signal from saved activity, not proof of progress.';

const ACTION_KEY = /^[A-Za-z0-9:_.-]{1,160}$/;

/**
 * The Dashboard re-ranks the snapshot's candidates in the browser, so Pulse
 * Home sends the key of the action the founder actually sees. The key only
 * selects among candidates this server read itself: a key it does not find
 * falls back to the snapshot's own primary action, and no client text is used.
 */
export async function loadPulseNextStep(callerDb: SupabaseClient | undefined, timezone: string, shownKey?: unknown): Promise<PulseNextStep> {
  if (!callerDb) return { state: 'unavailable', basis: BASIS };
  try {
    const { data, error } = await callerDb.rpc('get_dashboard_snapshot_v4', { p_timezone: timezone });
    if (error || !isDashboardSnapshot(data)) return { state: 'unavailable', basis: BASIS };
    const snapshot = data as DashboardSnapshot;
    const candidates = [snapshot.focus.primaryAction, ...snapshot.focus.secondaryActions, ...(snapshot.people?.followUps ?? [])];
    const shown = typeof shownKey === 'string' && ACTION_KEY.test(shownKey) ? candidates.find(action => action?.key === shownKey) : null;
    const primary = shown ?? snapshot.focus.primaryAction;
    const priorities = homePriorities(snapshot, primary);
    return {
      state: 'available', basis: BASIS,
      primaryAction: primary ? { title: primary.title.slice(0, 200), why: primary.description?.slice(0, 300) ?? null, tool: primary.toolKey || null, route: priorities[0]?.route ?? '/dashboard' } : null,
      priorities: priorities.map(item => ({ title: item.title.slice(0, 200), route: item.route })),
      overdueTasks: Number(snapshot.focus.overdueCount) || 0,
    };
  } catch {
    return { state: 'unavailable', basis: BASIS };
  }
}

// The journey order of the project outcomes, and the tool that produces each.
const EVIDENCE_ORDER = [
  { stage: 'icp', tool: 'ICP Builder', produces: 'who the first customer is and their pain' },
  { stage: 'pmf', tool: 'PMF Lab', produces: 'real conversations or survey answers and a verdict' },
  { stage: 'demo', tool: 'Demo Studio', produces: 'a shareable demo to test interest' },
  { stage: 'mvp', tool: 'MVP Builder', produces: 'a first working version' },
  { stage: 'gtm', tool: 'GTM Strategist', produces: 'a channel plan and the first plays' },
  { stage: 'traction', tool: 'Traction Engine', produces: 'weekly measured results' },
] as const;

export interface PulseEvidenceGaps {
  basis: string;
  /** The earliest missing outcome: the one to point a founder to first. */
  first: { stage: string; tool: string; produces: string } | null;
  missing: string[];
  unavailable: string[];
}

/** Founders and builders with a selected project only; null otherwise. */
export function pulseEvidenceGaps(context: PulseContext): PulseEvidenceGaps | null {
  const founder = context.account.userType === 'founder' || context.account.userType === 'builder';
  if (!founder || !context.activeProject) return null;
  const missing = EVIDENCE_ORDER.filter(item => context.outcomes[item.stage]?.state === 'missing');
  return {
    basis: 'Which project outcomes have no current saved result (missing) or could not be loaded (unavailable). Unavailable is a lookup failure, not a gap.',
    first: missing[0] ? { stage: missing[0].stage, tool: missing[0].tool, produces: missing[0].produces } : null,
    missing: missing.map(item => item.stage),
    unavailable: EVIDENCE_ORDER.filter(item => context.outcomes[item.stage]?.state === 'unavailable').map(item => item.stage),
  };
}
