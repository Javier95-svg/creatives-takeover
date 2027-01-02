import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { reviewed, type EvidenceItem } from './pmf-findings.ts';
import { pmfPages } from './pmf-pages.ts';
import { STRENGTH } from './pmf-verdict.ts';
import type { PulseContext } from './pulse-context.ts';

const claims = ['problem', 'priority', 'gap', 'commitment', 'fit', 'other_problem'] as const;
type Interview = { id: string; participant_key: string | null; source_lead_id: string | null };

// The caller has already resolved project ownership. Neither participant keys
// nor free text may leave this projection, even when a row is malformed.
export function summarizeDiscovery(rows: Interview[], items: EvidenceItem[], setup: Parameters<typeof reviewed>[1]) {
  const ids = new Set(rows.map(row => row.id));
  const people = new Set<string>();
  for (const row of rows) {
    if (row.source_lead_id) people.add('lead:' + row.source_lead_id);
    else if (row.participant_key) people.add('participant:' + row.participant_key);
  }
  const accepted = reviewed(items.filter(item => ids.has(item.interview_id)), setup);
  const signals: Record<string, { supporting: number; contrary: number }> = {};
  let payments = 0;
  const workarounds = new Set<string>();
  const recurringPain = new Set<string>();
  for (const item of accepted) {
    if (!claims.some(key => key === item.claim) || !(STRENGTH[item.strength] > 0)) continue;
    const counts = signals[item.claim] ??= { supporting: 0, contrary: 0 };
    if (item.supports) counts.supporting++;
    else counts.contrary++;
    if (item.observation?.verified && item.supports) {
      const observation = item.observation;
      if (typeof observation.alternative === 'string' && observation.alternative.trim()) workarounds.add(item.interview_id);
      if (item.claim === 'problem' && typeof observation.frequency === 'string' && observation.frequency.trim()) recurringPain.add(item.interview_id);
    }
    if (item.claim === 'commitment' && item.supports && item.observation?.verified && item.observation.event === 'paid') payments++;
  }
  return { state: 'available' as const, interviewsInContext: rows.length, distinctLinkedParticipants: people.size,
    reviewedFindings: accepted.length, interviewsWithAlternativeRecorded: workarounds.size,
    interviewsWithFrequencyRecorded: recurringPain.size, signals, verifiedPaymentObservations: payments,
    scope: 'Interviews cover the active context across revisions. Linked participants exclude unlinked records. Signals count qualifying observations for the current test, not unique customers or a verdict.' };
}

export async function loadDiscovery(db: SupabaseClient, userId: string, ctx: PulseContext) {
  if (!ctx.activeProject || !['founder','builder'].includes(ctx.account.userType)) return null;
  const signal = AbortSignal.timeout(1500);
  const project = ctx.activeProject.id;
  try {
    const contexts = await db.from('prebuild_validation_contexts').select('id,pmf_setup')
      .eq('user_id',userId).eq('project_id',project).eq('status','active').limit(2).abortSignal(signal);
    if (contexts.error || !contexts.data) throw Error();
    if (!contexts.data.length) return { state:'no_active_test' as const };
    if (contexts.data.length > 1) return { state:'multiple_tests' as const };
    const test = contexts.data[0];
    const scoped = (table: string, columns: string) => db.from(table).select(columns)
      .eq('user_id',userId).eq('validation_context_id',test.id).abortSignal(signal);
    const [interviews, evidence] = await Promise.all([
      pmfPages(() => scoped('pmf_interviews','id,participant_key,source_lead_id')),
      pmfPages(() => scoped('pmf_evidence_items','interview_id,claim,supports,strength,origin,status,observation').eq('status','accepted')),
    ]);
    return summarizeDiscovery(interviews.data as Interview[], evidence.data as EvidenceItem[], test.pmf_setup);
  } catch {
    return { state:'unavailable' as const };
  }
}
export type Discovery = Awaited<ReturnType<typeof loadDiscovery>>;
