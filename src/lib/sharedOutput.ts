import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export interface SharedOutput {
  id: string;
  source_type: 'icp' | 'icp_score' | 'pmf' | 'gtm';
  slug: string;
  title: string;
  summary: string;
  snapshot: unknown;
  visibility: 'unlisted' | 'public';
  published_at: string;
}

/**
 * One shared result, by its link. Visitors read through this function, never the
 * table, so nobody can list results they were not given a link to.
 */
export async function getSharedOutput(slug: string): Promise<SharedOutput | null> {
  // Newer than the generated types.
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc('get_shared_output_v1', { p_slug: slug });
  if (error) throw error;
  return (data ?? null) as SharedOutput | null;
}
