import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, IdCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { captureEvent } from '@/lib/analytics';
import { updateUserPreferences } from '@/lib/retentionSystem';
import { buildPulseJourney } from '@/lib/pulseJourney';
import { founderIdCardState, GOAL_PHRASE, introUpdateDraft, usableProjectName } from '@/lib/founderIdCompletion';
import { ownProfileComposePath, stageJourneyDraft, stageUpdateDraft } from '@/lib/profileUpdateDraft';
import { lastStageSharePrompt, markStageShareHandled, milestoneShareStage, STAGE_OUTPUT, stageLabel, stageShareHandled } from '@/lib/milestoneShare';
import { founderIdPath } from '@/lib/founderId';

type Row = Record<string, unknown>;
const record = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const text = (value: unknown) => (typeof value === 'string' ? value : null);

/**
 * Pulse Home's Founder ID card, one at a time:
 * - before the first update, an invitation to start (founderIdCardState), with
 *   a first update drafted from saved project details;
 * - after it, a stage completed since the last update (milestoneShareStage),
 *   offered once, sharing its key with the Dashboard's prompt.
 * Either way the draft waits in the composer; nothing is published until the
 * founder posts it.
 */
export function FounderIdStartCard({ userType, projectId, navigate, onSlot }: {
  userType: string | null;
  projectId: string | null;
  navigate: (path: string) => void;
  /** Whether this card shows anything this visit, once known: Project Setup's card waits for it. */
  onSlot?: (slot: 'shown' | 'hidden') => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const journeyType = userType === 'founder' || userType === 'builder' ? userType : null;
  const queryKey = ['founder-id-start-card', user?.id, projectId];
  const [handled, setHandled] = useState(false);
  const data = useQuery({
    queryKey,
    enabled: Boolean(user?.id && journeyType),
    staleTime: 60_000,
    queryFn: async () => {
      const userId = user!.id;
      const [profile, posts, outcomes, project] = await Promise.all([
        supabase.from('profiles').select('username,created_at,user_preferences,startup_name,startup_tagline,startup_description,startup_links,website_url').eq('id', userId).maybeSingle(),
        supabase.from('profile_posts').select('created_at', { count: 'exact' }).eq('user_id', userId).order('created_at', { ascending: false }).limit(1),
        supabase.from('journey_outcomes' as never).select('tool,artifact_type,quality_checks,status,completed_at,verified_at,reviewed_at,updated_at')
          .eq('user_id' as never, userId as never).in('status' as never, ['ready', 'verified', 'reviewed'] as never).order('updated_at' as never, { ascending: false }).limit(100),
        projectId ? supabase.from('projects').select('title,idea_summary,context').eq('id', projectId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (profile.error || posts.error || outcomes.error || !profile.data) throw new Error('Founder ID status unavailable');
      const lastPost = ((posts.data ?? []) as Row[])[0];
      return {
        profile: profile.data as unknown as Row, updates: posts.count ?? (lastPost ? 1 : 0), lastPostAt: text(lastPost?.created_at),
        outcomes: (outcomes.data ?? []) as unknown as Row[], project: (project.data ?? null) as Row | null,
      };
    },
  });

  const view = useMemo(() => {
    if (!data.data || !journeyType || !user) return null;
    const { profile, updates, lastPostAt, outcomes, project } = data.data;
    const preferences = record(profile.user_preferences);
    const context = record(project?.context);
    const imported = record(context.import);
    const journey = buildPulseJourney({
      userType: journeyType,
      profile: {
        username: text(profile.username), created_at: text(profile.created_at), user_preferences: preferences,
        startup_name: text(profile.startup_name), startup_tagline: text(profile.startup_tagline),
        startup_description: text(profile.startup_description), website_url: text(profile.website_url),
        startup_links: Object.fromEntries(Object.entries(record(profile.startup_links))
          .filter((pair): pair is [string,string] => typeof pair[1] === 'string')),
      },
      answers: [], outcomes: outcomes as unknown as Parameters<typeof buildPulseJourney>[0]['outcomes'],
      posts: { count: updates, lastAt: lastPostAt }, projectImported: project ? Boolean(context.import) : null,
    });
    const username = text(profile.username);
    const setupPending = !(preferences.project_import_completed_at || preferences.project_import_dismissed_at);
    const start = founderIdCardState({
      userType: journeyType, updates, completedStages: journey.completedStages.length,
      projectImported: Boolean(context.import),
      projectSetupPending: setupPending,
      createdAt: text(profile.created_at), dismissedAt: text(preferences.founder_id_card_dismissed_at),
    });
    if (start.show) {
      const goal = journeyType === 'founder'
        ? GOAL_PHRASE[String(record(context.answers).primaryGoal ?? '')] ?? null
        : journey.builderPath?.next?.title ?? null;
      return {
        kind: 'start' as const, reason: start.reason, username, setupPending: journeyType === 'founder' && setupPending,
        profileIncomplete: journey.founderId.missing.some(item => item !== 'update'),
        draft: introUpdateDraft(journeyType, {
          name: usableProjectName(text(profile.startup_name)) ?? usableProjectName(text(imported.name)) ?? usableProjectName(text(project?.title)),
          pitch: text(profile.startup_tagline) || text(imported.pitch) || text(project?.idea_summary),
          problem: text(imported.problem),
          goal,
        }),
      };
    }
    const stage = milestoneShareStage({
      updates, unshared: journey.founderId.unsharedMilestones, completedStages: journey.completedStages,
      handled: candidate => stageShareHandled(user.id, candidate), lastPromptAt: lastStageSharePrompt(user.id),
    });
    if (!stage) return null;
    const label = stageLabel(stage);
    return { kind: 'milestone' as const, reason: null, username, stage, label, draft: stageUpdateDraft(label, STAGE_OUTPUT[stage]) };
  }, [data.data, journeyType, user]);

  // Pulse Home keeps one card per visit: report whether this one takes the slot.
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (!onSlot || (journeyType && user && data.isPending)) return;
    const slot = view ? 'shown' : 'hidden';
    if (reported.current === slot) return;
    reported.current = slot;
    onSlot(slot);
  }, [onSlot, journeyType, user, data.isPending, view]);

  // Counted once per visit, not on every render.
  const counted = useRef(false);
  useEffect(() => {
    if (!view || counted.current) return;
    counted.current = true;
    if (view.kind === 'start') captureEvent('founder_id_card_shown', { user_type: journeyType, reason: view.reason, project_setup_pending: view.setupPending });
    else captureEvent('milestone_share_prompt_shown', { user_type: journeyType, stage: view.stage, surface: 'pulse_home' });
  }, [view, journeyType]);

  if (!view || !user || handled) return null;
  const link = view.username ? founderIdPath(view.username) : null;

  if (view.kind === 'milestone') {
    const close = () => { markStageShareHandled(user.id, view.stage); setHandled(true); };
    const writeUpdate = async () => {
      captureEvent('profile_update_prompt_opened', { source: 'stage', stage: view.stage, surface: 'pulse_home', user_type: journeyType });
      // Stages are account-wide, so a milestone post names the stage, not a project.
      stageJourneyDraft(user.id, view.draft, 'stage', { milestone: view.stage });
      const path = await ownProfileComposePath(user.id, 'stage');
      close();
      navigate(path);
    };
    return (
      <section aria-labelledby="milestone-share-title" className="mx-auto mb-8 max-w-xl text-left">
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
          <p id="milestone-share-title" className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
            You completed {view.label}. Share it as an update?
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            A short post on your Founder ID{link ? <> (<span className="font-medium text-foreground">{link}</span>)</> : null} shows people how far you have got. We started it for you; nothing is posted until you choose to.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { void writeUpdate(); }}>
              Write the update<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => {
              captureEvent('milestone_share_prompt_dismissed', { user_type: journeyType, stage: view.stage, surface: 'pulse_home' });
              close();
            }}>Not now</Button>
          </div>
        </div>
      </section>
    );
  }

  const writeUpdate = async () => {
    captureEvent('founder_id_card_opened', { user_type: journeyType, reason: view.reason, action: 'write_update' });
    stageJourneyDraft(user.id, view.draft, 'intro', { projectId, milestone: 'intro' });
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
