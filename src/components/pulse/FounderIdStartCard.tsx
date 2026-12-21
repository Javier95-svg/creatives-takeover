import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, IdCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { captureEvent } from '@/lib/analytics';
import { updateUserPreferences } from '@/lib/retentionSystem';
import { buildPulseJourney } from '@/lib/pulseJourney';
import { founderIdCardState, GOAL_PHRASE, introUpdateDraft, usableProjectName } from '@/lib/founderIdCompletion';
import { ownProfileComposePath, stageJourneyDraft } from '@/lib/profileUpdateDraft';
import { founderIdPath } from '@/lib/founderId';

type Row = Record<string, unknown>;
const record = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const text = (value: unknown) => (typeof value === 'string' ? value : null);

/**
 * Pulse Home's invitation to start a Founder ID: for Founders and Builders who
 * never posted, once there is something to say (founderIdCardState). "Write my
 * first update" prepares a draft from saved project details in the composer;
 * nothing is published until the founder posts it.
 */
export function FounderIdStartCard({ userType, projectId, navigate }: {
  userType: string | null;
  projectId: string | null;
  navigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const journeyType = userType === 'founder' || userType === 'builder' ? userType : null;
  const queryKey = ['founder-id-start-card', user?.id, projectId];
  const data = useQuery({
    queryKey,
    enabled: Boolean(user?.id && journeyType),
    staleTime: 60_000,
    queryFn: async () => {
      const userId = user!.id;
      const [profile, posts, outcomes, project] = await Promise.all([
        supabase.from('profiles').select('username,created_at,user_preferences,startup_name,startup_tagline,startup_description,startup_links,website_url').eq('id', userId).maybeSingle(),
        supabase.from('profile_posts').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('journey_outcomes' as never).select('tool,artifact_type,quality_checks,status,completed_at,verified_at,reviewed_at,updated_at')
          .eq('user_id' as never, userId as never).in('status' as never, ['ready', 'verified', 'reviewed'] as never).order('updated_at' as never, { ascending: false }).limit(100),
        projectId ? supabase.from('projects').select('title,idea_summary,context').eq('id', projectId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (profile.error || posts.error || outcomes.error || !profile.data) throw new Error('Founder ID status unavailable');
      return { profile: profile.data as unknown as Row, updates: posts.count ?? 0, outcomes: (outcomes.data ?? []) as unknown as Row[], project: (project.data ?? null) as Row | null };
    },
  });

  const view = useMemo(() => {
    if (!data.data || !journeyType) return null;
    const { profile, updates, outcomes, project } = data.data;
    const preferences = record(profile.user_preferences);
    const context = record(project?.context);
    const imported = record(context.import);
    const journey = buildPulseJourney({
      userType: journeyType,
      profile: profile as Parameters<typeof buildPulseJourney>[0]['profile'],
      answers: [], outcomes: outcomes as unknown as Parameters<typeof buildPulseJourney>[0]['outcomes'],
      posts: { count: updates, lastAt: null }, projectImported: project ? Boolean(context.import) : null,
    });
    const state = founderIdCardState({
      userType: journeyType, updates, completedStages: journey.completedStages.length,
      projectImported: Boolean(context.import),
      projectSetupPending: !(preferences.project_import_completed_at || preferences.project_import_dismissed_at),
      createdAt: text(profile.created_at), dismissedAt: text(preferences.founder_id_card_dismissed_at),
    });
    if (!state.show) return null;
    const goal = journeyType === 'founder'
      ? GOAL_PHRASE[String(record(context.answers).primaryGoal ?? '')] ?? null
      : journey.builderPath?.next?.title ?? null;
    return {
      reason: state.reason,
      username: text(profile.username),
      profileIncomplete: journey.founderId.missing.some(item => item !== 'update'),
      draft: introUpdateDraft(journeyType, {
        name: usableProjectName(text(profile.startup_name)) ?? usableProjectName(text(imported.name)) ?? usableProjectName(text(project?.title)),
        pitch: text(profile.startup_tagline) || text(imported.pitch) || text(project?.idea_summary),
        problem: text(imported.problem),
        goal,
      }),
    };
  }, [data.data, journeyType]);

  // Counted once per visit, not on every render.
  const counted = useRef(false);
  useEffect(() => {
    if (!view || counted.current) return;
    counted.current = true;
    captureEvent('founder_id_card_shown', { user_type: journeyType, reason: view.reason });
  }, [view, journeyType]);

  if (!view || !user) return null;
  const link = view.username ? founderIdPath(view.username) : null;

  const writeUpdate = async () => {
    captureEvent('founder_id_card_opened', { user_type: journeyType, reason: view.reason, action: 'write_update' });
    stageJourneyDraft(user.id, view.draft, 'intro');
    navigate(await ownProfileComposePath(user.id, 'intro'));
  };
  const finishProfile = () => {
    captureEvent('founder_id_card_opened', { user_type: journeyType, reason: view.reason, action: 'finish_profile' });
    navigate(view.username ? `/profile/${encodeURIComponent(view.username)}` : '/account');
  };
  const dismiss = () => {
    captureEvent('founder_id_card_dismissed', { user_type: journeyType, reason: view.reason });
    queryClient.setQueryData(queryKey, (current: typeof data.data) => current
      ? { ...current, profile: { ...current.profile, user_preferences: { ...record(current.profile.user_preferences), founder_id_card_dismissed_at: new Date().toISOString() } } }
      : current);
    void updateUserPreferences(user.id, { founder_id_card_dismissed_at: new Date().toISOString() }).catch(() => undefined);
  };

  return (
    <section aria-labelledby="founder-id-card-title" className="mx-auto mb-8 max-w-xl text-left">
      <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
        <p id="founder-id-card-title" className="flex items-center gap-2 text-sm font-semibold">
          <IdCard className="h-4 w-4 text-primary" aria-hidden="true" />
          Start your Founder ID
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {journeyType === 'builder'
            ? <>Your public page{link ? <> at <span className="font-medium text-foreground">{link}</span></> : null} lets people follow your idea from the start. </>
            : <>Your public page{link ? <> at <span className="font-medium text-foreground">{link}</span></> : null} shows people what you are building. </>}
          A short first update is enough: we drafted one from what you saved, for you to edit. Nothing is posted until you choose to.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => { void writeUpdate(); }}>
            Write my first update<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Button>
          {view.profileIncomplete && <Button size="sm" variant="outline" onClick={finishProfile}>Finish my Founder ID</Button>}
          <Button size="sm" variant="ghost" onClick={dismiss}>Not now</Button>
        </div>
      </div>
    </section>
  );
}

export default FounderIdStartCard;
