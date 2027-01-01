import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCreditActions } from '@/hooks/useCreditActions';
import { trackActivity } from '@/lib/activity';
import type { CustomerKind, FinderKey, PlaceType } from '../../supabase/functions/_shared/discovery/kinds';
import { ENOUGH_TO_CHARGE } from '../../supabase/functions/_shared/discovery/score';

export type PMFDiscoveryLeadStatus = 'new' | 'saved' | 'contacted' | 'replied' | 'interview_scheduled' | 'interviewed' | 'dismissed';
export type PMFValidationStage = 'problem_discovery' | 'solution_validation' | 'pricing';

/** A group, association, event or search where customers meet. */
export interface PMFCommunity { name: string; url?: string; type?: PlaceType; whyRelevant?: string; howToEngage?: string }
export interface PMFPerson { username: string; permalink: string; painQuote: string; source?: string; leadId?: string; subreddit?: string }

/** One search for people. Rows from before 31 December 2026 (engine 1) have no plan. */
export interface PMFDiscovery {
  id: string;
  createdAt: string;
  engine: number;
  status: 'running' | 'completed' | 'failed';
  productName: string;
  communities: PMFCommunity[];
  people: PMFPerson[];
  dmTemplate: string;
  customerKind: CustomerKind | null;
  plan: { countries?: string[]; group?: string | null; sources?: Array<{ key: FinderKey; why: string }>; sensitive?: boolean; namesAllowed?: boolean; limited?: boolean; missed?: FinderKey[]; brief?: { targets?: string[] }; progress?: { checked: number; towns: string[] } };
  suggestedCount: number;
  creditsCharged: number;
}
export interface PeopleSearch { group?: string | null; countries: string[]; finders?: FinderKey[] | null }

const COLUMNS = 'id, created_at, engine, status, product_name, communities, people, search_meta, customer_kind, plan, suggested_count, credits_charged';
const POLL_MS = 3_000;
const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const table = () => (supabase as any).from('pmf_customer_discovery');

const mapRow = (row: Record<string, any>): PMFDiscovery => ({
  id: row.id, createdAt: row.created_at, engine: row.engine ?? 1, status: row.status ?? 'completed', productName: row.product_name ?? '',
  communities: asArray<PMFCommunity>(row.communities), people: asArray<PMFPerson>(row.people), dmTemplate: row.search_meta?.dmTemplate ?? '',
  customerKind: row.customer_kind ?? null, plan: row.plan ?? {}, suggestedCount: row.suggested_count ?? 0, creditsCharged: row.credits_charged ?? 0,
});

const readRefusal = async (error: unknown, data: unknown): Promise<Record<string, unknown>> => {
  if (data && typeof data === 'object') return data as Record<string, unknown>;
  const response = (error as { context?: Response } | null)?.context;
  return typeof response?.clone === 'function' ? await response.clone().json().catch(() => ({})) : {};
};

/** The latest search for people for one idea. It runs on the server; this follows it. */
export function useCustomerDiscovery(validationContextId?: string | null, originatingHandoffId?: string | null) {
  const { user } = useAuth();
  const { handleCreditError, showCreditReceipt } = useCreditActions();
  const [discovery, setDiscovery] = useState<PMFDiscovery | null>(null);
  const [nextIsFree, setNextIsFree] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const contextRef = useRef(validationContextId);
  contextRef.current = validationContextId;
  /** Searches started here, so only they announce their result. */
  const startedRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!user || !validationContextId) return;
    const [latest, delivered] = await Promise.all([
      table().select(COLUMNS).eq('user_id', user.id).eq('validation_context_id', validationContextId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      table().select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('validation_context_id', validationContextId).eq('engine', 2).eq('status', 'completed').gte('suggested_count', ENOUGH_TO_CHARGE),
    ]);
    if (contextRef.current !== validationContextId) return;
    if (latest.error) { console.warn('Could not load the people search:', latest.error); setLoadFailed(true); return; }
    setLoadFailed(false);
    setDiscovery(latest.data ? mapRow(latest.data) : null);
    if (!delivered.error) setNextIsFree(!delivered.count);
  }, [user, validationContextId]);

  useEffect(() => { setDiscovery(null); setError(null); void load(); }, [load]);

  const running = discovery?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [load, running]);

  useEffect(() => {
    if (!discovery || running || startedRef.current !== discovery.id) return;
    startedRef.current = null;
    if (discovery.status === 'failed') { setError('The search stopped before it finished. Nothing was charged. Try again.'); return; }
    if (discovery.creditsCharged > 0) showCreditReceipt('PMF_DISCOVERY', discovery.creditsCharged, undefined, { featureName: 'PMF Lab people search' });
    void trackActivity('pmf_discovery_generated', { communities: discovery.communities.length, people: discovery.suggestedCount }, user?.id);
  }, [discovery, running, showCreditReceipt, user?.id]);

  const start = useCallback(async (input: PeopleSearch): Promise<boolean> => {
    if (!user || !validationContextId) return false;
    setStarting(true);
    setError(null);
    try {
      const { data, error: failure } = await supabase.functions.invoke('pmf-customer-discovery', { body: { ...input, validationContextId, originatingHandoffId: originatingHandoffId ?? null } });
      if (failure || !data?.success) {
        const refusal = await readRefusal(failure, data);
        if (!handleCreditError(failure, refusal, 'PMF_DISCOVERY')) setError(typeof refusal.error === 'string' ? refusal.error : 'The search could not start. Nothing was charged. Try again.');
        return false;
      }
      startedRef.current = data.id;
      await load();
      return true;
    } catch (failure) {
      console.error('The people search did not start:', failure);
      toast.error('The search could not start. Check your connection and try again.');
      return false;
    } finally { setStarting(false); }
  }, [handleCreditError, load, originatingHandoffId, user, validationContextId]);

  return { discovery, running, starting, error, loadFailed, nextIsFree, start, reload: load };
}
