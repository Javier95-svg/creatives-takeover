import { supabase } from '@/integrations/supabase/client';
import { loadActiveProjectId } from '@/lib/activeProject';
import { captureEvent } from '@/lib/analytics';

export interface PrebuildValidationContext {
  id: string;
  user_id: string;
  project_id?: string | null;
  icp_analysis_id: string | null;
  label: string | null;
  is_explicitly_unscoped: boolean;
  status: 'active' | 'archived';
  created_at: string;
}

const CONTEXT_TABLE = 'prebuild_validation_contexts' as any;

export async function ensurePrebuildContext(input: {
  userId: string;
  icpAnalysisId?: string | null;
  label?: string | null;
  explicitlyUnscoped?: boolean;
  sourceTool?: 'icp_builder' | 'demo_studio' | 'pmf_lab';
  /** For a case without an ICP; defaults to the project the founder has open. */
  projectId?: string | null;
}): Promise<PrebuildValidationContext> {
  const icpAnalysisId = input.explicitlyUnscoped ? null : input.icpAnalysisId ?? null;

  if (icpAnalysisId) {
    const { data: existing, error: lookupError } = await supabase
      .from(CONTEXT_TABLE)
      .select('*')
      .eq('user_id', input.userId)
      .eq('icp_analysis_id', icpAnalysisId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return existing as unknown as PrebuildValidationContext;
  }

  // A case built on an ICP takes the ICP's project in the database; one
  // without an ICP is filed under the project the founder has open.
  const projectId = icpAnalysisId ? null : input.projectId ?? await loadActiveProjectId(input.userId);
  const { data, error } = await supabase
    .from(CONTEXT_TABLE)
    .insert({
      user_id: input.userId,
      ...(projectId ? { project_id: projectId } : {}),
      icp_analysis_id: icpAnalysisId,
      // Unnamed cases are shown by their start date (see evidenceCaseLabels).
      label: input.label?.trim() || null,
      is_explicitly_unscoped: Boolean(input.explicitlyUnscoped),
    } as any)
    .select('*')
    .single();
  if (error) {
    // Concurrent opens of the same ICP can race the unique constraint.
    if (icpAnalysisId) {
      const { data: raced, error: racedError } = await supabase
        .from(CONTEXT_TABLE)
        .select('*')
        .eq('user_id', input.userId)
        .eq('icp_analysis_id', icpAnalysisId)
        .single();
      if (!racedError && raced) return raced as unknown as PrebuildValidationContext;
    }
    throw error;
  }
  captureEvent('prebuild_context_started', {
    validation_context_id: (data as any).id,
    source_tool: input.sourceTool ?? 'direct',
    is_unscoped: Boolean(input.explicitlyUnscoped),
  });
  return data as unknown as PrebuildValidationContext;
}

/** The evidence cases of one startup (all of them for an account without projects). */
export async function listPrebuildContexts(userId: string, projectId?: string | null): Promise<PrebuildValidationContext[]> {
  let query = supabase
    .from(CONTEXT_TABLE)
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active');
  if (projectId) query = query.eq('project_id', projectId);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as PrebuildValidationContext[];
}

export async function getPrebuildContext(userId: string, contextId: string) {
  const { data, error } = await supabase
    .from(CONTEXT_TABLE)
    .select('*')
    .eq('id', contextId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as PrebuildValidationContext | null;
}

/** An open case without an ICP that already carries this name. */
export async function findCaseByLabel(userId: string, label: string): Promise<string | null> {
  const { data, error } = await (supabase.from(CONTEXT_TABLE) as any).select('id')
    .eq('user_id', userId).eq('label', label.trim()).eq('status', 'active').is('icp_analysis_id', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return (data as { id: string } | null)?.id ?? null;
}
