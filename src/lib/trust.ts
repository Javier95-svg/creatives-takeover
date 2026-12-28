import { supabase } from '@/integrations/supabase/client';

/**
 * Trust and moderation (20261229110000_trust_system.sql). Every rule lives in
 * the database; this file only calls it and words the choices.
 */
const rpc = async <T,>(name: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return data as T;
};

export const APPEAL_EMAIL = 'admin@creatives-takeover.com';

export type ReportedPage = { type: 'profile' | 'profile_post' | 'demo' | 'launch' | 'shared'; id: string };

export const reportPage = (page: ReportedPage, category: string, explanation: string) =>
  rpc<void>('report_content_v1', { p_target_type: page.type, p_target: page.id, p_category: category, p_explanation: explanation.trim() || null });

/** Visitors without an account report by email, with the page already filled in. */
export function reportMailto(url: string) {
  return `mailto:${APPEAL_EMAIL}?subject=${encodeURIComponent('Report a page')}&body=${encodeURIComponent(`Page: ${url}\n\nWhat is wrong with it?\n`)}`;
}

export type TrustLevel = 'new' | 'member' | 'trusted';
export type Restriction = 'limited' | 'suspended' | 'banned' | null;

export interface TrustFlag {
  id: string; source: string; subject_user_id: string | null; target_type: string; target_id: string; target_path: string | null;
  category: string; details: string | null; severity: 1 | 2 | 3; status: 'open' | 'actioned' | 'dismissed';
  snapshot: { title?: string | null; text?: string | null; around?: Array<{ from_reported: boolean; text: string; at: string }> | null };
  created_at: string; resolved_at: string | null; subject_name: string | null; subject_username: string | null;
  subject_restriction: Restriction; reporter_name: string | null; reporter_level: TrustLevel; hidden: boolean; open_reports: number;
}

export interface TrustAccountRow {
  id: string; full_name: string | null; username: string | null; email: string | null; created_at: string; level: TrustLevel; restriction: Restriction;
}

export interface TrustAccount extends TrustAccountRow {
  user_type: string | null; provider: string; email_confirmed: boolean; last_sign_in_at: string | null; came_back: boolean;
  level_source: 'auto' | 'admin'; label: 'internal' | 'abusive' | null; restricted_until: string | null; restriction_reason: string | null; is_admin: boolean;
  activity: Record<string, number>;
  recent_public: Array<{ kind: string; text: string; at: string }>;
  history: Array<{ action: string; reason: string; details: Record<string, unknown>; created_at: string; actor: string | null }>;
}

export type TrustAction = 'note' | 'dismiss' | 'uphold' | 'hide' | 'restore' | 'warn' | 'limit' | 'suspend' | 'ban' | 'lift' | 'set_level' | 'set_label';

export const listTrustFlags = (status: 'open' | 'closed') => rpc<TrustFlag[]>('admin_trust_queue_v1', { p_status: status });
/** An empty search returns the restricted accounts. */
export const findTrustAccounts = (query: string) => rpc<TrustAccountRow[]>('admin_trust_find_v1', { p_query: query });
export const getTrustAccount = (userId: string) => rpc<TrustAccount | null>('admin_trust_account_v1', { p_user_id: userId });
export const actOnTrust = (input: { action: TrustAction; reason: string; userId?: string | null; flagId?: string | null; days?: number | null; value?: string | null }) =>
  rpc<void>('admin_trust_act_v1', {
    p_action: input.action, p_reason: input.reason, p_user_id: input.userId ?? null, p_flag_id: input.flagId ?? null, p_days: input.days ?? null, p_value: input.value ?? null,
  });
