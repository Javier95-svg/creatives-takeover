import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getInboundHandoff, readHandoffPrefill } from '@/lib/journeyHandoffInbox';
import { useAuth } from '@/contexts/AuthContext';
import { useBizMapProgress } from '@/hooks/useBizMapProgress';
import { useCreditActions } from '@/hooks/useCreditActions';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { showDashboardReturnToast } from '@/components/dashboard/dashboardReturnToast';
import { ensureMentorDemandNotification } from '@/lib/mentorDemandNotifications';
import { trackActivity } from '@/lib/activity';
import { markFirstArtifactCreated, trackCurrentActivationJourneyEvent } from '@/lib/retentionSystem';
import { loadActiveProjectId, scopeToCurrentProjectRow } from '@/lib/activeProject';
import {
  trackGTMIntakeCompleted,
  trackGTMPlanGenerated,
  trackGTMPlanSaved,
  trackToolOutputCreated,
  captureEvent,
} from '@/lib/analytics';
import { createIdempotencyKey } from '@/lib/idempotency';
import {
  isGTMPlanV2,
  type GTMIntakeV2,
  type GTMPlanV2,
  type GTMPlay,
  type GTMReviewProposal,
  type GTMWeeklyReview,
  type GTMWeeklyReviewInput,
} from '@/lib/gtmV2';
import { evaluateGTMOutcome } from '@/lib/gtmOutcome';
import {
  buildGTMActionPacket,
} from '@/lib/marketExperiment';
import {
  findLatestPublishedDemo,
  preregisterGTMMarketExperiment,
} from '@/lib/marketExperimentClient';
import {
  createJourneyEvidenceManifest,
  createJourneyHandoff,
  findJourneyHandoff,
  trackJourneyEvent,
  upsertJourneyOutcome,
} from '@/lib/journeyOutcomes';

export interface GTMIntakeAnswers {
  businessType: string;
  targetAudience: string;
  audienceOnlineHabits: string[];
  problemAndSolution: string;
  currentTraction: string;
  weeklyTimeForMarketing: string;
  budget?: string;
  founderStrengths?: string[];
}

export interface GTMTactic {
  title: string;
  description: string;
  frequency: string;
  timeEstimate: string;
}

export interface GTMChannelRecommendation {
  channel: string;
  fitScore: number;
  fitReason: string;
  isStretch: boolean;
  tactics: GTMTactic[];
  weekOneActions: string[];
  doNotDo: string[];
}

export interface GTMAnalysis {
  planTitle: string;
  summaryInsight: string;
  channels: GTMChannelRecommendation[];
  positioning: {
    positioningStatement: string;
    uniqueValueProposition: string;
    keyDifferentiators: string[];
  };
  messaging: {
    headline: string;
    hookLine: string;
    proofPoint: string;
    ctaCopy: string;
    toneOfVoice: string[];
  };
  actionPlan: {
    week1: string[];
    week2: string[];
    weeks3to4: string[];
  };
  launchChecklist: {
    prelaunch: Array<{ item: string; priority: 'must' | 'should' | 'nice' }>;
    launchDay: Array<{ item: string; priority: 'must' | 'should' | 'nice' }>;
    postlaunch: Array<{ item: string; priority: 'must' | 'should' | 'nice' }>;
  };
  metrics: {
    primary: Array<{ name: string; target: string; why: string; howToMeasure: string }>;
    laggingIndicators: string[];
  };
  intakeAnswers: GTMIntakeAnswers;
  generatedAt: string;
}

type Phase = 'intake' | 'analyzing' | 'results';

export interface GTMMVPProjectOption {
  id: string;
  title: string;
  deploymentUrl: string | null;
  deploymentStatus: string;
  updatedAt: string;
  prefill: Partial<GTMIntakeV2>;
}

const GTM_TABLE = 'gtm_plans' as any;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

const textValue = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

const createMvpProjectPrefill = (row: Record<string, unknown>): Partial<GTMIntakeV2> => {
  const metadata = asRecord(row.metadata);
  const setupInput = asRecord(metadata.setupInput);
  const deploymentUrl = textValue(row.deployment_url);
  return {
    productName: textValue(row.title) || textValue(setupInput.productName),
    productUrl: deploymentUrl,
    lifecycle: deploymentUrl || row.deployment_status === 'deployed' ? 'live' : 'launch_ready',
    targetSegment: textValue(setupInput.validatedTargetSegment),
    problem: textValue(setupInput.validatedProblemStatement) || textValue(setupInput.keyPainLanguage),
    solution: textValue(setupInput.oneLineDescription),
  };
};

const syncGTMJourneyOutcome = async (
  userId: string,
  artifactId: string,
  plan: GTMPlanV2,
  lineage?: { validationContextId?: string | null; handoffId?: string | null },
) => {
  try {
    const outcome = evaluateGTMOutcome(plan);
    const evidenceManifest = createJourneyEvidenceManifest([
      ...plan.researchSources.map((source, index) => ({
        sourceId: source.id || source.url || `gtm-research-${index + 1}`,
        sourceType: 'market_research',
        version: '1',
        capturedAt: source.verifiedAt || source.publishedDate || plan.generatedAt,
        confidence: plan.researchStatus === 'complete' ? 0.85 : plan.researchStatus === 'limited' ? 0.6 : 0.3,
        provenance: source.url ? 'external_cited_source' : 'research_summary',
        label: source.title,
        url: source.url || null,
      })),
      ...(plan.evidenceItems ?? []).map((source) => ({
        sourceId: source.id,
        sourceType: source.kind,
        version: '1',
        capturedAt: source.createdAt || source.sourceDate || plan.generatedAt,
        confidence: source.verified ? 0.9 : 0.5,
        provenance: source.verified ? 'founder_verified_evidence' : 'founder_supplied_evidence',
        label: source.title,
        url: source.url || null,
      })),
    ], plan.generatedAt);

    const saved = await upsertJourneyOutcome({
      userId,
      tool: 'gtm_strategist',
      artifactType: 'gtm_acquisition_play',
      artifactId,
      status: outcome.status,
      qualityChecks: {
        primary_channel: outcome.checks.primaryChannel,
        one_offer: outcome.checks.oneOffer,
        one_message: outcome.checks.oneMessage,
        ten_prospect_sample: outcome.checks.tenProspectSample,
        acquisition_cycle_ready: outcome.checks.acquisitionCycleReady,
        fallback_channel: outcome.checks.fallbackChannel,
        claim_level_evidence: outcome.checks.evidenceBackedMessaging,
        usable_campaign_assets: outcome.checks.usableCampaignAssets,
        six_week_targets: outcome.checks.sixWeekTargets,
        budget_and_time_constraints: outcome.checks.budgetAndTimeConstraints,
        structured_kill_rule: outcome.checks.structuredKillRule,
        traction_sprint_created: outcome.checks.tractionSprintCreated,
        buyer_signal_recorded: false,
      },
      evidenceManifest,
      completionScore: outcome.completionScore,
      // This is artifact readiness only. CT verification is evaluated later
      // against metric-level external evidence in verification_claims.
      verificationMode: 'unverified',
      validationContextId: lineage?.validationContextId ?? null,
      handoffId: lineage?.handoffId ?? null,
      artifactVersion: plan.generatedAt,
    });
    return { ...outcome, outcomeId: (saved.outcome as { id?: string } | null)?.id ?? null };
  } catch (error) {
    console.warn('Could not synchronize the GTM journey outcome:', error);
    return null;
  }
};

function mapWeeklyReviewRow(row: any, reviewInput: GTMWeeklyReviewInput): GTMWeeklyReview {
  return {
    id: row.id ?? undefined,
    planId: row.plan_id,
    weekStart: row.week_start,
    decision: row.decision,
    nextBestAction: row.next_best_action,
    evidenceSummary: row.evidence_summary,
    activePlayId: row.play_id ?? undefined,
    tractionExperimentId: row.traction_experiment_id ?? undefined,
    adaptation: row.adaptation ? {
      week: Number(row.adaptation.week),
      previousObjective: row.adaptation.previousObjective ?? undefined,
      nextObjective: row.adaptation.nextObjective,
      nextActions: row.adaptation.nextActions ?? [],
      changedVariables: row.adaptation.changedVariables ?? [],
      rationale: row.adaptation.rationale ?? undefined,
    } : undefined,
    reviewInput: row.review_input ?? reviewInput,
    signals: row.signals ?? [],
    changeLog: row.change_log ?? [],
    healthSnapshot: row.health_snapshot ?? undefined,
    createdAt: row.created_at,
  };
}

// supabase.functions.invoke wraps non-2xx replies; the JSON body is on error.context.
async function readFunctionErrorBody(error: unknown): Promise<{ code?: string; error?: string } | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!(context instanceof Response)) return null;
  try {
    return await context.clone().json();
  } catch {
    return null;
  }
}

/**
 * @param projectId The active workspace project. When set, the saved plan shown
 * is that project's current one, and switching project reloads it.
 */
export function useGTMStrategist(projectId: string | null = null) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { refreshProgress } = useBizMapProgress();
  const { ensureCredits, handleCreditError, showCreditReceipt } = useCreditActions();

  const [phase, setPhase] = useState<Phase>('intake');
  const [analysis, setAnalysis] = useState<GTMAnalysis | GTMPlanV2 | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [prefillV2, setPrefillV2] = useState<Partial<GTMIntakeV2>>({});
  const [selectedMvpProjectId, setSelectedMvpProjectId] = useState<string | null>(null);
  const [mvpProjects, setMvpProjects] = useState<GTMMVPProjectOption[]>([]);
  const [isLoadingMvpProjects, setIsLoadingMvpProjects] = useState(true);
  const [weeklyReview, setWeeklyReview] = useState<GTMWeeklyReview | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewProposal, setReviewProposal] = useState<GTMReviewProposal | null>(null);
  const [isRestoringPlan, setIsRestoringPlan] = useState(true);
  const mvpParam = new URLSearchParams(window.location.search).get('mvp');
  const [inboundMvpProjectId, setInboundMvpProjectId] = useState<string | null>(null);
  /**
   * MVP Builder's publish never navigates to the destinationRoute its handoff
   * computes, so `?mvp=` only ever arrives if someone hand-crafts the URL. Read
   * the pending handoff instead, and the MVP -> GTM prefill becomes reachable
   * through the front door.
   */
  useEffect(() => {
    if (mvpParam || !user) return;
    let cancelled = false;
    void getInboundHandoff('gtm_strategist').then((row) => {
      if (cancelled) return;
      setInboundMvpProjectId(readHandoffPrefill(row)?.sourceMvpProjectId ?? null);
    });
    return () => { cancelled = true; };
  }, [mvpParam, user]);
  const requestedMvpProjectId = mvpParam ?? inboundMvpProjectId;
  const validationContextId = new URLSearchParams(window.location.search).get('context');
  const [originatingHandoffId, setOriginatingHandoffId] = useState<string | null>(null);
  const planLoadSeq = useRef(0);

  // On mount: restore explicitly saved GTM work and load available MVP import sources.
  useEffect(() => {
    if (!user) return;
    // Switching project starts clean, then restores that project's plan.
    setAnalysis(null);
    setPlanId(null);
    setWeeklyReview(null);
    setReviewProposal(null);
    setPrefillV2({});
    setPhase('intake');
    setIsRestoringPlan(true);
    void loadExistingPlan();
    void loadMvpProjects();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reviewed: dependency omission is intentional (preserves current behaviour); revisit if a stale-state bug surfaces
  }, [requestedMvpProjectId, user, projectId]);

  const loadExistingPlan = useCallback(async () => {
    if (!user) return;
    // Only the latest load may restore a plan: a slower load for the previous
    // project must not land after a switch (its id would receive later edits).
    const load = ++planLoadSeq.current;
    try {
      const inbound = requestedMvpProjectId ? await findJourneyHandoff('gtm_strategist', requestedMvpProjectId) : null;
      if (requestedMvpProjectId && !inbound?.consumed_artifact_id) return;
      // Never "the newest plan of any project": that restored (and then edited)
      // plans of archived projects. Without a project from the page yet, use the
      // same stored choice every tool uses; with none at all, only unfiled plans.
      const scopeProjectId = projectId ?? await loadActiveProjectId(user.id);
      if (load !== planLoadSeq.current) return;
      let savedQuery = supabase
        .from(GTM_TABLE)
        .select('id, plan_title, plan_content, status, schema_version')
        .eq('user_id', user.id)
        // Drafts included: a new plan is saved as a draft and supersedes the
        // previous one, so restoring only saved plans showed an empty intake
        // after a reload until the founder clicked Save.
        .in('status', ['draft', 'saved', 'exported'])
        .eq('schema_version', 2);
      if (inbound?.consumed_artifact_id) {
        savedQuery = savedQuery.eq('id', inbound.consumed_artifact_id);
        if (scopeProjectId) savedQuery = savedQuery.eq('project_id', scopeProjectId);
      } else if (scopeProjectId) savedQuery = savedQuery.eq('project_id', scopeProjectId).is('superseded_at', null);
      else savedQuery = savedQuery.is('project_id', null).is('superseded_at', null);
      const { data } = await savedQuery
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!data || load !== planLoadSeq.current) return;

      const content = (data as any).plan_content;
      if (isGTMPlanV2(content)) {
        setAnalysis(content as GTMAnalysis | GTMPlanV2);
        setPlanId((data as any).id);
        setPrefillV2(content.intake);
        setPhase('results');
        const { data: reviewData } = await supabase
          .from('gtm_weekly_reviews')
          .select('*')
          .eq('plan_id', (data as any).id)
          .eq('user_id', user.id)
          .order('week_start', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (reviewData) {
          const latestReview = reviewData as any;
          setWeeklyReview({
            id: reviewData.id,
            planId: reviewData.plan_id,
            weekStart: reviewData.week_start,
            decision: reviewData.decision as GTMWeeklyReview['decision'],
            nextBestAction: reviewData.next_best_action,
            evidenceSummary: reviewData.evidence_summary,
            activePlayId: reviewData.play_id ?? undefined,
            tractionExperimentId: reviewData.traction_experiment_id ?? undefined,
            adaptation: latestReview.adaptation ? {
              week: Number(latestReview.adaptation.week),
              previousObjective: latestReview.adaptation.previousObjective ?? undefined,
              nextObjective: latestReview.adaptation.nextObjective,
              nextActions: latestReview.adaptation.nextActions ?? [],
              changedVariables: latestReview.adaptation.changedVariables ?? [],
              rationale: latestReview.adaptation.rationale ?? undefined,
            } : undefined,
            reviewInput: latestReview.review_input ?? undefined,
            signals: latestReview.signals ?? [],
            changeLog: latestReview.change_log ?? [],
            healthSnapshot: latestReview.health_snapshot ?? undefined,
            createdAt: reviewData.created_at,
          });
        }
      }
    } catch (err) {
      console.warn('Failed to load existing GTM plan:', err);
    } finally {
      if (load === planLoadSeq.current) setIsRestoringPlan(false);
    }
  }, [projectId, requestedMvpProjectId, user]);

  const loadMvpProjects = useCallback(async () => {
    if (!user) {
      setMvpProjects([]);
      setIsLoadingMvpProjects(false);
      return;
    }
    setIsLoadingMvpProjects(true);
    try {
      const { data, error } = await supabase
        .from('mvp_projects' as any)
        .select('id,title,deployment_url,deployment_status,metadata,updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      setMvpProjects((data ?? []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        title: textValue(row.title) || 'Untitled MVP',
        deploymentUrl: textValue(row.deployment_url) || null,
        deploymentStatus: textValue(row.deployment_status) || 'not_deployed',
        updatedAt: textValue(row.updated_at),
        prefill: createMvpProjectPrefill(row),
      })));
    } catch (error) {
      console.warn('Failed to load MVP Builder projects for GTM import:', error);
      setMvpProjects([]);
    } finally {
      setIsLoadingMvpProjects(false);
    }
  }, [user]);

  const importMvpProject = useCallback((projectId: string) => {
    const project = mvpProjects.find((item) => item.id === projectId);
    if (!project) {
      toast.error('Select an MVP Builder project to continue.');
      return;
    }
    setSelectedMvpProjectId(project.id);
    setPrefillV2(project.prefill);
  }, [mvpProjects]);

  useEffect(() => {
    if (!requestedMvpProjectId || mvpProjects.length === 0 || isRestoringPlan || planId) return;
    const exactProject = mvpProjects.find((project) => project.id === requestedMvpProjectId);
    if (!exactProject) return;
    setSelectedMvpProjectId(exactProject.id);
    setPrefillV2(exactProject.prefill);
    void findJourneyHandoff('gtm_strategist', exactProject.id)
      .then((handoff) => setOriginatingHandoffId(handoff?.id ?? null))
      .catch(() => setOriginatingHandoffId(null));
  }, [mvpProjects, requestedMvpProjectId, isRestoringPlan, planId]);

  const runAnalysis = useCallback(async (answers: GTMIntakeAnswers) => {
    if (!user) {
      toast.error('Sign in to run GTM analysis.');
      return;
    }

    const credits = ensureCredits('GTM_ANALYSIS');
    if (credits === null) return;

    setPhase('analyzing');
    trackGTMIntakeCompleted();

    try {
      // Fetch ICP context for enrichment
      let icpPositioningStatement: string | undefined;
      let icpNicheProfile: string | undefined;
      try {
        // The active project's current ICP, not the account's latest draft.
        const { query } = await scopeToCurrentProjectRow(
          supabase.from('icp_analysis_results' as any).select('analysis_data').eq('user_id', user.id),
          user.id,
        );
        const { data: icpData } = await query
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (icpData) {
          const d = (icpData as any).analysis_data;
          // Older drafts carry positioning and niche blocks; current drafts
          // describe the customer in draftDocument instead.
          const doc = d?.draftDocument;
          icpPositioningStatement = d?.positioningStrategy?.positioningStatement;
          icpNicheProfile = d?.nicheProfile?.nicheDescription
            || doc?.decisionBrief?.primarySegment
            || doc?.customer?.roleLine
            || undefined;
        }
      } catch {
        // Non-critical — continue without ICP enrichment
      }

      const { data, error } = await supabase.functions.invoke('gtm-analyzer', {
        body: {
          ...answers,
          icpPositioningStatement,
          icpNicheProfile,
        },
      });

      if (error || !data?.success) {
        const wasCreditError = handleCreditError(error, data, 'GTM_ANALYSIS');
        if (!wasCreditError) {
          toast.error('GTM analysis failed. Please try again.');
        }
        setPhase('intake');
        return;
      }

      setAnalysis(data.analysis as GTMAnalysis);
      setPlanId(data.planId ?? null);
      setPhase('results');
      trackGTMPlanGenerated({ channel_count: (data.analysis as GTMAnalysis)?.channels?.length ?? 0 });
      trackToolOutputCreated('gtm_strategist', 'gtm_plan');
      void trackCurrentActivationJourneyEvent(user.id, 'activation_first_output_generated', { intent: 'plan_gtm', tool: 'gtm_strategist' });
      showCreditReceipt(
        'GTM_ANALYSIS',
        typeof data?.creditsUsed === 'number' ? data.creditsUsed : credits,
        typeof data?.newBalance === 'number' ? data.newBalance : undefined,
        { featureName: 'GTM Strategist' }
      );
    } catch (err) {
      console.error('GTM analysis error:', err);
      toast.error('Something went wrong. Please try again.');
      setPhase('intake');
    }
  }, [user, ensureCredits, handleCreditError, showCreditReceipt]);

  const runV2Analysis = useCallback(async (intake: GTMIntakeV2, regenerate = false) => {
    if (!user) {
      toast.error('Sign in to build your GTM system.');
      return;
    }
    const credits = ensureCredits('GTM_ANALYSIS');
    if (credits === null) return;
    setPhase('analyzing');
    trackGTMIntakeCompleted({ schema_version: 2, business_model: intake.businessModel });
    try {
      // One key per click. The server charges only after the plan is saved, so
      // a key derived from the intake would replay a past charge and make every
      // later rebuild with the same answers free. The button is disabled while
      // a build runs, which is what prevents double submits.
      const idempotencyKey = createIdempotencyKey('gtm-v2', crypto.randomUUID());
      const { data, error } = await supabase.functions.invoke('gtm-analyzer', {
        headers: { 'Idempotency-Key': idempotencyKey },
        body: { schemaVersion: 2, planId: regenerate ? planId : undefined, intake },
      });
      if (error || !data?.success || !isGTMPlanV2(data.analysis)) {
        const wasCreditError = handleCreditError(error, data, 'GTM_ANALYSIS');
        if (!wasCreditError) toast.error(data?.error || 'GTM system generation failed. Please try again.');
        setPhase(regenerate && analysis ? 'results' : 'intake');
        return;
      }
      setAnalysis(data.analysis);
      setPrefillV2(data.analysis.intake);
      setPlanId(data.planId ?? data.analysis.planId ?? null);
      setWeeklyReview(null);
      setPhase('results');
      trackGTMPlanGenerated({ channel_count: data.analysis.channels.length, schema_version: 2, research_status: data.analysis.researchStatus });
      captureEvent('gtm_research_completed', { status: data.analysis.researchStatus, source_count: data.analysis.researchSources.length });
      trackToolOutputCreated('gtm_strategist', 'gtm_plan', { schema_version: 2 });
      if (data.planId ?? data.analysis.planId) {
        void syncGTMJourneyOutcome(user.id, data.planId ?? data.analysis.planId, data.analysis, { validationContextId, handoffId: originatingHandoffId });
      }
      void trackCurrentActivationJourneyEvent(user.id, 'activation_first_output_generated', { intent: 'plan_gtm', tool: 'gtm_strategist' });
      showCreditReceipt('GTM_ANALYSIS', typeof data.creditsUsed === 'number' ? data.creditsUsed : credits, typeof data.newBalance === 'number' ? data.newBalance : undefined, { featureName: 'GTM Strategist' });
    } catch (error) {
      console.error('GTM V2 generation error:', error);
      toast.error('Something went wrong while building your GTM system.');
      setPhase(regenerate && analysis ? 'results' : 'intake');
    }
  }, [analysis, ensureCredits, handleCreditError, originatingHandoffId, planId, showCreditReceipt, user, validationContextId]);

  const updatePlay = useCallback(async (nextPlay: GTMPlay) => {
    if (!user || !planId || !analysis || !isGTMPlanV2(analysis)) return;
    const nextAnalysis: GTMPlanV2 = { ...analysis, plays: analysis.plays.map((play) => play.id === nextPlay.id ? nextPlay : play) };
    setAnalysis(nextAnalysis);
    const directoryRows = Object.entries(nextPlay.directoryProgress ?? {}).map(([directoryId, status]) => ({
      user_id: user.id, plan_id: planId, play_id: nextPlay.id, directory_id: directoryId, status,
      updated_at: new Date().toISOString(),
    }));
    const [{ error: playError }, { error: planError }, directoryResult] = await Promise.all([
      supabase.from('gtm_plays').update({ status: nextPlay.status, play_content: nextPlay as any }).eq('id', nextPlay.id).eq('user_id', user.id),
      supabase.from('gtm_plans').update({ plan_content: nextAnalysis as any }).eq('id', planId).eq('user_id', user.id),
      directoryRows.length > 0
        ? (supabase as any).from('gtm_directory_actions').upsert(directoryRows, { onConflict: 'play_id,directory_id' })
        : Promise.resolve({ error: null }),
    ]);
    if (playError || planError || directoryResult.error) {
      setAnalysis(analysis);
      toast.error('Could not save this play.');
      return;
    }
    captureEvent('gtm_play_updated', { plan_id: planId, play_id: nextPlay.id, channel_id: nextPlay.channelId, status: nextPlay.status });
    toast.success('Play updated.');
  }, [analysis, planId, user]);

  const startPlaySprint = useCallback(async (play: GTMPlay) => {
    if (!user || !planId || !analysis || !isGTMPlanV2(analysis)) return;
    const preActivation = await syncGTMJourneyOutcome(user.id, planId, analysis, { validationContextId, handoffId: originatingHandoffId });
    if (!preActivation || preActivation.status === 'draft') {
      toast.error('Complete the GTM outcome contract before activating this play.');
      return;
    }
    const { data: killedRows } = await (supabase as any)
      .from('traction_engine_experiments')
      .select('created_at')
      .eq('user_id', user.id)
      .ilike('channel', play.channelName)
      .eq('decision', 'kill')
      .order('created_at', { ascending: false })
      .limit(1);
    const latestKillAt = killedRows?.[0]?.created_at ? new Date(killedRows[0].created_at).getTime() : 0;
    const hasNewEvidence = (analysis.evidenceItems ?? []).some((item) => (
      item.verified
      && Boolean(item.createdAt)
      && new Date(item.createdAt!).getTime() > latestKillAt
    ));
    if (latestKillAt > 0 && !hasNewEvidence) {
      toast.error('This channel was previously killed by measured evidence.', {
        description: 'Add newer verified evidence or choose the fallback play before reactivating it.',
      });
      return;
    }
    const publishedDemo = await findLatestPublishedDemo(user.id);
    const fallback = analysis.channels.find((channel) => channel.role === 'secondary');
    const attributedUrls: Array<{ label: string; url: string }> = [];
    if (analysis.intake.productUrl) {
      try {
        const attributed = new URL(analysis.intake.productUrl);
        attributed.searchParams.set('utm_source', play.channelName.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
        attributed.searchParams.set('utm_medium', 'gtm_play');
        attributed.searchParams.set('utm_campaign', `${planId}_${play.id}`);
        attributedUrls.push({ label: `${play.channelName} primary play`, url: attributed.toString() });
      } catch {
        // The readiness contract will keep an invalid destination visible for correction.
      }
    }
    const actionPacket = buildGTMActionPacket(analysis, play, publishedDemo);
    const activationPayload = {
      metric: play.metric,
      target: play.target,
      hypothesis: play.hypothesis,
      killRule: play.structuredKillRule,
      fallbackChannel: fallback?.name ?? null,
      assetIds: (analysis.assets ?? []).filter((asset) => asset.playId === play.id).map((asset) => asset.id),
      taskIds: (analysis.tasks ?? []).filter((task) => task.playId === play.id).map((task) => task.id),
      attributedUrls,
      actionPacket,
      sourceDemoId: publishedDemo?.id ?? null,
      reviewDueAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    };
    const activationKey = `gtm:${planId}:${play.id}`;
    const { data, error } = await (supabase as any).rpc('activate_gtm_play_v2', {
      p_plan_id: planId,
      p_play_id: play.id,
      p_channel: play.channelName,
      p_activation_payload: activationPayload,
      p_idempotency_key: activationKey,
    });
    const sprintId = Array.isArray(data) ? data[0]?.sprint_id : data?.sprint_id;
    if (error || !sprintId) {
      toast.error(error?.message || 'Could not activate this GTM play.');
      return;
    }
    const activatedPlay: GTMPlay = { ...play, status: 'active', tractionSprintId: sprintId, activatedAt: play.activatedAt ?? new Date().toISOString() };
    const activatedPlan = { ...analysis, plays: analysis.plays.map((item) => item.id === play.id ? activatedPlay : item) };
    setAnalysis(activatedPlan);
    // The activation RPC records the sprint but not the start date, and week 1
    // of the plan counts from that date (see getGTMPlanWeek).
    const [{ error: activatedPlayError }, { error: activatedPlanError }] = await Promise.all([
      supabase.from('gtm_plays').update({ play_content: activatedPlay as any }).eq('id', play.id).eq('user_id', user.id),
      supabase.from('gtm_plans').update({ plan_content: activatedPlan as any }).eq('id', planId).eq('user_id', user.id),
    ]);
    if (activatedPlayError || activatedPlanError) console.warn('Could not save the play start date:', activatedPlayError ?? activatedPlanError);
    captureEvent('gtm_traction_sprint_started', { plan_id: planId, play_id: play.id, channel_id: play.channelId, sprint_id: sprintId });
    let marketExperimentId: string | null = null;
    try {
      const registered = await preregisterGTMMarketExperiment({
        userId: user.id,
        planId,
        play,
        plan: analysis,
        tractionSprintId: sprintId,
        demo: publishedDemo,
        sourceOutcomeVersions: {
          gtm: analysis.generatedAt,
          ...(validationContextId ? { validationContext: validationContextId } : {}),
        },
      });
      marketExperimentId = registered.id;
      await (supabase as any)
        .from('traction_engine_sprints')
        .update({ activation_payload: { ...activationPayload, marketExperimentId } })
        .eq('id', sprintId)
        .eq('user_id', user.id);
      captureEvent('gtm_market_experiment_preregistered', {
        plan_id: planId,
        play_id: play.id,
        experiment_id: marketExperimentId,
        target_metric: registered.actionPacket.targetMetric,
        minimum_sample_size: registered.actionPacket.minimumSampleSize,
      });
    } catch (experimentError) {
      console.warn('The Traction sprint started, but CT experiment registration will need a retry:', experimentError);
      toast.warning('Sprint started, but the CT evidence contract could not be registered yet.');
    }
    {
      const outcome = await syncGTMJourneyOutcome(user.id, planId, activatedPlan, { validationContextId, handoffId: originatingHandoffId });
      if (outcome?.outcomeId) {
        await createJourneyHandoff({
          sourceOutcomeId: outcome.outcomeId,
          destinationTool: 'traction_engine',
          payload: {
            validationContextId,
            sourceMvpProjectId: requestedMvpProjectId,
            planId,
            playId: play.id,
            sprintId,
            marketExperimentId,
            successEvent: analysis.metrics.primaryOutcome,
            destinationRoute: `/traction-engine?sprint=${encodeURIComponent(sprintId)}&planId=${encodeURIComponent(planId)}&playId=${encodeURIComponent(play.id)}${validationContextId ? `&context=${encodeURIComponent(validationContextId)}` : ''}`,
            ...activationPayload,
          },
          idempotencyKey: activationKey,
        });
      }
      trackJourneyEvent('journey_next_stage_started', {
        tool: 'traction_engine',
        source: 'gtm_strategist',
        artifact_type: 'traction_sprint',
        artifact_id: sprintId,
        gtm_plan_id: planId,
        gtm_play_id: play.id,
      });
    }
    toast.success(`${play.channelName} experiment is pre-registered and active.`, {
      description: 'The plan is ready; CT Verified is earned only from the observed result.',
    });
  }, [analysis, originatingHandoffId, planId, requestedMvpProjectId, user, validationContextId]);

  const updateV2Plan = useCallback(async (nextPlan: GTMPlanV2) => {
    if (!user || !planId || !analysis || !isGTMPlanV2(analysis)) return;
    const previousPlan = analysis;
    setAnalysis(nextPlan);
    const writes: Array<PromiseLike<unknown>> = [];
    if (nextPlan.tasks?.length) writes.push((supabase as any).from('gtm_tasks').upsert(nextPlan.tasks.map((task) => ({
      id: task.id, user_id: user.id, plan_id: planId, play_id: task.playId || null, week_number: task.week,
      title: task.title, detail: task.detail, owner_label: task.owner, time_estimate_minutes: task.timeEstimateMinutes,
      expected_output: task.output, metric: task.metric, status: task.status, completed_at: task.completedAt ?? null,
    }))));
    if (nextPlan.assets?.length) writes.push((supabase as any).from('gtm_play_assets').upsert(nextPlan.assets.map((asset) => ({
      id: asset.id, user_id: user.id, plan_id: planId, play_id: asset.playId, asset_type: asset.type,
      title: asset.title, content: asset.content, status: asset.status,
    }))));
    if (nextPlan.competitorBriefs?.length) writes.push((supabase as any).from('gtm_competitor_briefs').upsert(nextPlan.competitorBriefs.map((competitor) => ({
      id: competitor.id, user_id: user.id, plan_id: planId, brief: competitor,
    }))));
    if (nextPlan.evidenceItems?.length) writes.push((supabase as any).from('gtm_evidence_items').upsert(nextPlan.evidenceItems.map((item) => ({
      id: item.id, user_id: user.id, plan_id: planId, evidence_kind: item.kind, title: item.title,
      content: item.content, source_url: item.url ?? null, source_date: item.sourceDate ?? null,
      verified: item.verified, channel_ids: item.channelIds ?? [], created_at: item.createdAt ?? new Date().toISOString(),
    })), { onConflict: 'plan_id,id' }));
    if (nextPlan.claimAttributions?.length) writes.push((supabase as any).from('gtm_claim_attributions').upsert(nextPlan.claimAttributions.map((claim) => ({
      id: claim.id, user_id: user.id, plan_id: planId, claim: claim.claim, area: claim.area,
      source_ids: claim.sourceIds, confidence: claim.confidence, assumption: claim.assumption,
    })), { onConflict: 'plan_id,id' }));
    if (nextPlan.pipeline?.length) writes.push((supabase as any).from('gtm_pipeline_entries').upsert(nextPlan.pipeline.map((entry) => ({
      id: entry.id, user_id: user.id, plan_id: planId, play_id: entry.playId, name: entry.name,
      stage: entry.stage, value: entry.value, source_channel_id: entry.sourceChannelId,
      momentum: entry.momentum, occurred_at: entry.occurredAt, notes: entry.notes ?? null,
    }))));
    const removedEvidenceIds = (previousPlan.evidenceItems ?? []).filter((item) => !(nextPlan.evidenceItems ?? []).some((next) => next.id === item.id)).map((item) => item.id);
    if (removedEvidenceIds.length) writes.push((supabase as any).from('gtm_evidence_items').delete().eq('plan_id', planId).eq('user_id', user.id).in('id', removedEvidenceIds));
    const removedPipelineIds = (previousPlan.pipeline ?? []).filter((entry) => !(nextPlan.pipeline ?? []).some((next) => next.id === entry.id)).map((entry) => entry.id);
    if (removedPipelineIds.length) writes.push((supabase as any).from('gtm_pipeline_entries').delete().eq('plan_id', planId).eq('user_id', user.id).in('id', removedPipelineIds));
    const writeResults = await Promise.allSettled(writes);
    const normalizedWriteFailed = writeResults.some((result) =>
      result.status === 'rejected' || Boolean((result.value as { error?: unknown } | undefined)?.error));
    if (normalizedWriteFailed) {
      setAnalysis(previousPlan);
      toast.error('Could not save every GTM workspace record. No snapshot change was committed.');
      return;
    }
    const { error } = await supabase
      .from('gtm_plans')
      .update({ plan_content: nextPlan as any })
      .eq('id', planId)
      .eq('user_id', user.id);
    if (error) {
      setAnalysis(previousPlan);
      toast.error('Could not save this GTM workspace change.');
    }
  }, [analysis, planId, user]);

  // The weekly review is two steps. Preview asks the server for next week's
  // changes without saving them; the founder compares current and proposed,
  // then applies or dismisses. Apply re-checks the Traction decision on the
  // server, so a stale preview cannot overwrite newer results.
  const previewWeeklyReview = useCallback(async (reviewInput: GTMWeeklyReviewInput) => {
    if (!planId || !user) return;
    setIsReviewing(true);
    try {
      const { data, error } = await supabase.functions.invoke('gtm-plan-review', { body: { planId, reviewInput, mode: 'preview' } });
      if (error || !data?.success || !data.review || !data.proposal) throw error || new Error(data?.error || 'Review failed');
      if (!isGTMPlanV2(data.analysis)) throw new Error('The proposed plan could not be read.');
      setReviewProposal({
        review: mapWeeklyReviewRow(data.review, reviewInput),
        proposal: data.proposal,
        proposedPlan: data.analysis,
        reviewInput,
      });
      captureEvent('gtm_weekly_review_previewed', { plan_id: planId, decision: data.proposal.decision });
    } catch (error) {
      console.error('Weekly GTM review preview failed:', error);
      toast.error('Could not prepare the weekly review.');
    } finally {
      setIsReviewing(false);
    }
  }, [planId, user]);

  const applyWeeklyReview = useCallback(async () => {
    if (!planId || !user || !reviewProposal) return;
    setIsReviewing(true);
    try {
      const { data, error } = await supabase.functions.invoke('gtm-plan-review', {
        body: { planId, reviewInput: reviewProposal.reviewInput, mode: 'apply', proposal: reviewProposal.proposal },
      });
      if (error) {
        const body = await readFunctionErrorBody(error);
        if (body?.code === 'stale_proposal') {
          setReviewProposal(null);
          toast.error('Your Traction results changed since this preview.', { description: 'Review the week again to see the new proposal.' });
          return;
        }
        throw error;
      }
      if (!data?.success || !data.review) throw new Error(data?.error || 'Review failed');
      const review = mapWeeklyReviewRow(data.review, reviewProposal.reviewInput);
      setWeeklyReview(review);
      if (isGTMPlanV2(data.analysis)) setAnalysis(data.analysis);
      setReviewProposal(null);
      captureEvent('gtm_weekly_review_completed', { plan_id: planId, decision: review.decision });
      toast.success(review.adaptation ? `Week ${review.adaptation.week} updated.` : 'Weekly review saved.');
    } catch (error) {
      console.error('Weekly GTM review failed:', error);
      toast.error('Could not apply the weekly review.');
    } finally {
      setIsReviewing(false);
    }
  }, [planId, reviewProposal, user]);

  const dismissWeeklyReview = useCallback(() => {
    if (reviewProposal) captureEvent('gtm_weekly_review_dismissed', { plan_id: planId, decision: reviewProposal.proposal.decision });
    setReviewProposal(null);
  }, [planId, reviewProposal]);

  const savePlan = useCallback(async (status: 'draft' | 'saved' | 'exported') => {
    if (!user) {
      toast.error('Sign in to save your GTM plan.');
      return;
    }
    if (!analysis) return;

    setIsSaving(true);
    try {
      const payload = {
        user_id: user.id,
        plan_title: analysis.planTitle,
        plan_content: analysis,
        status,
        saved_at: status === 'saved' || status === 'exported' ? new Date().toISOString() : null,
        exported_at: status === 'exported' ? new Date().toISOString() : null,
      };

      const query = planId
        ? supabase.from(GTM_TABLE).update(payload).eq('id', planId).select('id').single()
        : supabase.from(GTM_TABLE).insert(payload).select('id').single();

      const { data, error } = await query;

      if (error) {
        console.error('Failed to save GTM plan:', error);
        toast.error('Unable to save GTM plan right now.');
        return;
      }

      if (!planId) {
        setPlanId((data as any)?.id ?? null);
      }

      trackGTMPlanSaved({ status });

      if (isGTMPlanV2(analysis)) {
        await syncGTMJourneyOutcome(user.id, (data as { id?: string })?.id ?? planId ?? analysis.planId ?? 'gtm-plan', analysis, { validationContextId, handoffId: originatingHandoffId });
      }

      if (status === 'draft') {
        toast.success('GTM draft saved.');
      } else if (status === 'saved') {
        await markFirstArtifactCreated({
          userId: user.id,
          artifactType: 'gtm_plan',
          artifactId: (data as { id?: string })?.id ?? planId,
          resumeUrl: '/go-to-market',
          label: analysis.planTitle,
          source: 'gtm_strategist',
        });
        showDashboardReturnToast({
          message: 'GTM plan saved. Stage V marked complete.',
          tool: 'gtm-strategist',
          navigate,
        });
        await ensureMentorDemandNotification(user.id, 'gtm', {
          summaryInsight: analysis.summaryInsight,
        });
        await trackActivity(
          'mentor_liquidity_triggered',
          {
            track: 'gtm',
            source: 'gtm-save',
            status,
          },
          user.id,
        );
        await refreshProgress();
      } else {
        showDashboardReturnToast({
          message: 'GTM plan exported. Stage V marked complete.',
          tool: 'gtm-strategist',
          navigate,
        });
        await ensureMentorDemandNotification(user.id, 'gtm', {
          summaryInsight: analysis.summaryInsight,
        });
        await trackActivity(
          'mentor_liquidity_triggered',
          {
            track: 'gtm',
            source: 'gtm-save',
            status,
          },
          user.id,
        );
        await refreshProgress();
      }
    } catch (err) {
      console.error('Save error:', err);
      toast.error('Unable to save GTM plan right now.');
    } finally {
      setIsSaving(false);
    }
  }, [user, analysis, planId, refreshProgress, navigate, validationContextId, originatingHandoffId]);

  const exportPlan = useCallback(async () => {
    if (!analysis) return;
    setIsExporting(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const margin = 20;
      const pageWidth = 210;
      const lineWidth = pageWidth - margin * 2;
      let y = margin;

      const addLine = (text: string, size = 10, bold = false, color = '#000000') => {
        doc.setFontSize(size);
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setTextColor(color);
        const lines = doc.splitTextToSize(text, lineWidth);
        lines.forEach((line: string) => {
          if (y > 270) { doc.addPage(); y = margin; }
          doc.text(line, margin, y);
          y += size * 0.45;
        });
        y += 2;
      };

      const addSection = (title: string) => {
        y += 4;
        addLine(title, 13, true, '#2563eb');
        y += 1;
      };

      addLine(analysis.planTitle, 18, true);
      addLine('GTM Strategy Brief — Creatives Takeover', 10, false, '#6b7280');
      y += 4;
      addLine(analysis.summaryInsight, 10);

      if (isGTMPlanV2(analysis)) {
        addSection('GTM THESIS');
        addLine(`Motion: ${analysis.thesis.motion.replaceAll('_', ' ')}`, 10, true);
        addLine(`Target: ${analysis.thesis.target}`, 10);
        addLine(`Buying trigger: ${analysis.thesis.buyingTrigger}`, 10);
        addLine(`Competitive alternative: ${analysis.thesis.competitiveAlternative}`, 10);
        addLine(analysis.thesis.rationale, 10);

        addSection('CHANNEL BETS');
        analysis.channels.forEach((channel, index) => {
          addLine(`${index + 1}. ${channel.name} — ${channel.score}/100 (${channel.role})`, 11, true);
          addLine(channel.rationale, 9);
          addLine(`Confidence: ${channel.confidence} · prerequisites: ${channel.prerequisites.join(' | ')}`, 9, false, '#374151');
        });

        addSection('POSITIONING & MESSAGE');
        addLine(analysis.positioning.positioningStatement, 10);
        addLine(`Headline: ${analysis.messaging.headline}`, 11, true);
        addLine(`Hook: ${analysis.messaging.hookLine}`, 10);
        addLine(`CTA: ${analysis.messaging.ctaCopy}`, 10);

        addSection('SIX-WEEK EXECUTION');
        analysis.sixWeekPlan.forEach((week) => {
          addLine(`Week ${week.week}: ${week.objective}`, 10, true);
          week.actions.forEach((action) => addLine(`  • ${action}`, 9));
        });

        addSection('MEASUREMENT');
        addLine(`Primary outcome: ${analysis.metrics.primaryOutcome}`, 10, true);
        analysis.metrics.leading.forEach((metric) => addLine(`${metric.name}: ${metric.target} — ${metric.howToMeasure}`, 9));

        addSection('RESEARCH SOURCES');
        addLine(`Research status: ${analysis.researchStatus}`, 10, true);
        analysis.researchSources.forEach((source, index) => addLine(`${index + 1}. ${source.title} — ${source.url}`, 8));

        doc.save(`${analysis.planTitle.replace(/\s+/g, '-').toLowerCase()}-gtm-system.pdf`);
        toast.success('PDF exported.');
        await savePlan('exported');
        return;
      }

      addSection('RECOMMENDED CHANNELS');
      analysis.channels.forEach((ch, i) => {
        addLine(`${i + 1}. ${ch.channel} — ${ch.fitScore}/10 fit${ch.isStretch ? ' (Stretch)' : ''}`, 11, true);
        addLine(ch.fitReason, 9, false, '#374151');
        ch.tactics.forEach(t => addLine(`  • ${t.title}: ${t.description} (${t.frequency}, ${t.timeEstimate})`, 9));
        addLine('  This week: ' + ch.weekOneActions.join(' | '), 9, false, '#374151');
        addLine('  Avoid: ' + ch.doNotDo.join(' | '), 9, false, '#ef4444');
        y += 2;
      });

      addSection('POSITIONING STATEMENT');
      addLine(analysis.positioning.positioningStatement, 10);
      addLine('UVP: ' + analysis.positioning.uniqueValueProposition, 10);
      analysis.positioning.keyDifferentiators.forEach(d => addLine(`  • ${d}`, 9));

      addSection('MESSAGING HIERARCHY');
      addLine('Headline: ' + analysis.messaging.headline, 11, true);
      addLine('Hook: ' + analysis.messaging.hookLine, 10);
      addLine('Proof: ' + analysis.messaging.proofPoint, 10);
      addLine('CTA: ' + analysis.messaging.ctaCopy, 10);

      addSection('30-DAY ACTION PLAN');
      addLine('Week 1', 10, true);
      analysis.actionPlan.week1.forEach(t => addLine(`  • ${t}`, 9));
      addLine('Week 2', 10, true);
      analysis.actionPlan.week2.forEach(t => addLine(`  • ${t}`, 9));
      addLine('Weeks 3–4', 10, true);
      analysis.actionPlan.weeks3to4.forEach(t => addLine(`  • ${t}`, 9));

      addSection('KEY METRICS');
      analysis.metrics.primary.forEach(m => {
        addLine(`${m.name}: ${m.target}`, 10, true);
        addLine(`  Why: ${m.why}`, 9);
        addLine(`  How to measure: ${m.howToMeasure}`, 9);
      });

      doc.save(`${analysis.planTitle.replace(/\s+/g, '-').toLowerCase()}-gtm-brief.pdf`);
      toast.success('PDF exported.');
      await savePlan('exported');
    } catch (err) {
      console.error('Export error:', err);
      toast.error('PDF export failed. Your plan has been saved instead.');
      await savePlan('saved');
    } finally {
      setIsExporting(false);
    }
  }, [analysis, savePlan]);

  const resetToIntake = useCallback(() => {
    setAnalysis(null);
    setPlanId(null);
    setPhase('intake');
  }, []);

  const openDiagnose = useCallback(() => {
    setPhase('intake');
  }, []);

  const resumeWorkspace = useCallback(() => {
    if (analysis && isGTMPlanV2(analysis) && planId) setPhase('results');
  }, [analysis, planId]);

  return {
    phase,
    analysis,
    planId,
    isSaving,
    isExporting,
    isReviewing,
    isRestoringPlan,
    prefillV2,
    selectedMvpProjectId,
    mvpProjects,
    isLoadingMvpProjects,
    weeklyReview,
    runAnalysis,
    runV2Analysis,
    updatePlay,
    startPlaySprint,
    updateV2Plan,
    reviewProposal,
    previewWeeklyReview,
    applyWeeklyReview,
    dismissWeeklyReview,
    savePlan,
    exportPlan,
    importMvpProject,
    openDiagnose,
    resumeWorkspace,
    resetToIntake,
  };
}
