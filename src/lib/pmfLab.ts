import { pmfPages } from '../../supabase/functions/_shared/pmf-pages.ts';
import { supabase } from '@/integrations/supabase/client';
import type { Claim, PmfSetup } from '../../supabase/functions/_shared/pmf-claims';
import type { ConversationRow, EvidenceItem } from '../../supabase/functions/_shared/pmf-findings';
import type { ClaimKey, VerdictResult } from '../../supabase/functions/_shared/pmf-verdict';

const db = supabase as any;

export interface VerdictEntry {
  id: string;
  created_at: string;
  verdict: VerdictResult['verdict'];
  confidence_level: 'low' | 'medium' | 'high' | null;
  is_firm: boolean | null;
  cause_interview_id: string | null;
  analysis_data: Record<string, any>;
}

export interface ConversationPerson {
  leadId?: string | null;
  name: string;
  role: string;
  group: string;
  target: 'yes' | 'unsure' | 'no';
  relationship: 'stranger' | 'introduced' | 'friend_family';
  foundThrough: string;
  paid: boolean;
  pitchedFirst: boolean;
  talkedOn: string;
}

export interface ReadResult { interview: ConversationRow; items: EvidenceItem[]; readParts: number; totalParts: number }
export interface DecideResult { result: VerdictResult; saved: boolean; analysisId: string | null; entry?: VerdictEntry; previousVerdict?: string | null }

/** Calls the pmf-lab function and turns its answer or error into plain words. */
async function call<T>(contextId: string, action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('pmf-lab', { body: { contextId, action, ...body } });
  if (error) {
    const answer = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(answer?.error || 'We could not reach PMF Lab. Check your connection and try again.');
  }
  if (!data?.success) throw new Error(data?.error || 'Something went wrong. Try again.');
  return data as T;
}

export const suggestSetup = (contextId: string) => call<{ setup: PmfSetup | null; from: string[]; claims: Claim[] }>(contextId, 'suggest_setup');
export const saveSetup = (contextId: string, setup: PmfSetup, claims: Claim[], sameTest = false) =>
  call<{ setup: PmfSetup; claims: Claim[]; firstTime: boolean }>(contextId, 'save_setup', { setup, claims, sameTest });
export const restoreTest = (contextId: string, revision: number, expected: number) =>
  call<{ setup: PmfSetup; claims: Claim[] }>(contextId, 'restore_test', { revision, expected });
export const shareNote = (contextId: string, analysisId: string, note: string) =>
  call<{ entry: VerdictEntry }>(contextId, 'share_note', { analysisId, note });
export const addConversation = (contextId: string, input: { interviewId: string; person: ConversationPerson; kind: 'transcript' | 'notes'; text: string }) =>
  call<ReadResult>(contextId, 'add_conversation', input);
export const readAgain = (contextId: string, interviewId: string, fromPart = 0) => call<ReadResult>(contextId, 'read_again', { interviewId, fromPart });
export const updatePerson = (contextId: string, interviewId: string, person: ConversationPerson) =>
  call<{ interview: ConversationRow }>(contextId, 'update_person', { interviewId, person });
export const decide = (contextId: string, causeInterviewId: string | null, scope: Record<string, string | null | undefined>) =>
  call<DecideResult>(contextId, 'decide', { causeInterviewId, scope });

const must = <T,>({ data, error }: { data: T; error: unknown }): T => { if (error) throw error; return data; };

export async function loadPmfLab(userId: string, contextId: string) {
  const scoped = (table: string, columns: string) => db.from(table).select(columns).eq('user_id', userId).eq('validation_context_id', contextId);
  const [context, claims, conversations, items, history, sources] = await Promise.all([
    db.from('prebuild_validation_contexts').select('pmf_setup').eq('user_id', userId).eq('id', contextId).maybeSingle(),
    scoped('journey_assumptions', 'claim_key,statement,disproof').not('claim_key', 'is', null),
    pmfPages(() => scoped('pmf_interviews', '*').order('created_at', { ascending: true })),
    pmfPages(() => scoped('pmf_evidence_items', '*').order('created_at', { ascending: true })),
    scoped('pmf_analysis_results', 'id,created_at,verdict,confidence_level,is_firm,cause_interview_id,analysis_data').order('created_at', { ascending: false }).limit(50),
    pmfPages(() => scoped('pmf_interview_sources', 'interview_id,kind')),
  ]);
  const setup = (must<any>(context)?.pmf_setup ?? null) as PmfSetup | null;
  const hypotheses = (must<any[]>(claims) ?? []).map((row): Claim => ({ key: row.claim_key as ClaimKey, statement: row.statement, disproof: row.disproof ?? '' }));
  return {
    setup: setup && { ...setup, hypotheses: setup.hypotheses ?? hypotheses },
    claims: hypotheses,
    conversations: (must<any[]>(conversations) ?? []) as ConversationRow[],
    items: (must<any[]>(items) ?? []) as EvidenceItem[],
    history: (must<any[]>(history) ?? []) as VerdictEntry[],
    readable: new Set<string>((must<any[]>(sources) ?? []).map((row) => row.interview_id)),
  };
}

export interface EarlierTest { revision: number; setup: PmfSetup; replaced_at: string }
export async function loadEarlierTests(userId: string, contextId: string): Promise<EarlierTest[]> {
  return must<EarlierTest[]>(await db.from('pmf_test_history').select('revision,setup,replaced_at').eq('owner_id', userId).eq('context_id', contextId)
    .order('revision', { ascending: false }).limit(20)) ?? [];
}

export type ItemEdit = Pick<EvidenceItem, 'id'> & Partial<Pick<EvidenceItem, 'claim' | 'supports' | 'strength' | 'status' | 'theme' | 'observation'>>;

export async function updateItems(userId: string, edits: ItemEdit[]): Promise<EvidenceItem[]> {
  if (!edits.length) return [];
  return must<EvidenceItem[]>(await db.rpc('pmf_review_findings', { edits, owner_id: userId }));
}

export async function addItem(userId: string, contextId: string, interviewId: string, item: Pick<EvidenceItem, 'claim' | 'supports' | 'strength' | 'statement'>): Promise<EvidenceItem> {
  return must(await db.from('pmf_evidence_items').insert({
    ...item, theme: item.claim === 'other_problem' ? item.statement.toLowerCase().slice(0, 60) : null,
    user_id: userId, validation_context_id: contextId, interview_id: interviewId, status: 'suggested',
  }).select('*').single());
}

export async function deleteConversation(userId: string, interviewId: string) {
  must(await db.from('pmf_interviews').delete().eq('id', interviewId).eq('user_id', userId));
}
export async function deleteTranscript(userId: string, interviewId: string) {
  must(await db.from('pmf_interview_sources').delete().eq('interview_id', interviewId).eq('user_id', userId));
}
export async function loadTranscript(userId: string, interviewId: string): Promise<string | null> {
  return must<any>(await db.from('pmf_interview_sources').select('body').eq('interview_id', interviewId).eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle())?.body ?? null;
}
/** Narrowing: everyone outside the chosen group stops counting, and stays in the history. */
export async function keepOnlyGroup(userId: string, conversations: ConversationRow[], group: string) {
  const outside = conversations.filter((row) => row.segment.trim().toLowerCase() !== group.trim().toLowerCase() && row.target_match !== 'no').map((row) => row.id);
  if (outside.length) must(await db.from('pmf_interviews').update({ target_match: 'no', target_customer: false }).in('id', outside).eq('user_id', userId));
}
