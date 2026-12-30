import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { useBizMapProgress } from '@/hooks/useBizMapProgress';
import { supabase } from '@/integrations/supabase/client';
import { PMF_REQUIRED_SIGNALS } from '@/lib/bizmapStages';

/** The "how would you feel without it" counts for one idea. Only for products that already have users. */
export interface PMFUserSurveyCounts {
  sean_ellis_very_disappointed: number;
  sean_ellis_somewhat_disappointed: number;
  sean_ellis_not_disappointed: number;
}

const TABLE = 'pmf_context_evidence';
const whole = (value: number) => Math.max(0, Math.floor(value || 0));

export function usePmfUserSurvey(validationContextId: string | null, originatingHandoffId?: string | null) {
  const { user } = useAuth();
  const { refreshProgress } = useBizMapProgress();
  const [counts, setCounts] = useState<PMFUserSurveyCounts | null>(null);
  const contextRef = useRef(validationContextId);
  contextRef.current = validationContextId;

  useEffect(() => {
    setCounts(null);
    if (!user || !validationContextId) return;
    void (supabase as any).from(TABLE).select('sean_ellis_very_disappointed, sean_ellis_somewhat_disappointed, sean_ellis_not_disappointed')
      .eq('user_id', user.id).eq('validation_context_id', validationContextId).maybeSingle()
      .then(({ data, error }: { data: PMFUserSurveyCounts | null; error: unknown }) => {
        if (error) console.warn('Failed to load the survey counts:', error);
        else if (data && contextRef.current === validationContextId) setCounts(data);
      });
  }, [user, validationContextId]);

  const saveSeanEllis = useCallback(async (tally: { very: number; somewhat: number; not: number }, options?: { silent?: boolean }) => {
    if (!user || !validationContextId) return false;
    const next: PMFUserSurveyCounts = {
      sean_ellis_very_disappointed: whole(tally.very), sean_ellis_somewhat_disappointed: whole(tally.somewhat), sean_ellis_not_disappointed: whole(tally.not),
    };
    const { error } = await (supabase as any).from(TABLE).upsert({
      ...next, user_id: user.id, validation_context_id: validationContextId, originating_handoff_id: originatingHandoffId ?? null,
      sean_ellis_updated_at: new Date().toISOString(), required_signals: PMF_REQUIRED_SIGNALS,
      survey_results_count: next.sean_ellis_very_disappointed + next.sean_ellis_somewhat_disappointed + next.sean_ellis_not_disappointed,
    }, { onConflict: 'user_id,validation_context_id' });
    if (error) {
      console.error('Could not save the survey counts:', error);
      if (!options?.silent) toast.error('Could not save the answers. Try again.');
      return false;
    }
    if (contextRef.current === validationContextId) setCounts(next);
    if (!options?.silent) toast.success('Survey answers saved.');
    await refreshProgress();
    return true;
  }, [originatingHandoffId, refreshProgress, user, validationContextId]);

  return { counts, saveSeanEllis };
}
