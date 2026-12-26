import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useBizMapProgress } from '@/hooks/useBizMapProgress';
import { useActivationJourney } from '@/hooks/useActivationJourney';
import { useCreditActions } from '@/hooks/useCreditActions';
import { useJourneyUpgradePrompt } from '@/hooks/useJourneyUpgradePrompt';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { showDashboardReturnToast } from '@/components/dashboard/dashboardReturnToast';
import { PMF_REQUIRED_SIGNALS } from '@/lib/bizmapStages';
import {
  getPmfResultsTableName,
  handlePmfResultsTableError,
  isPmfResultsTableAvailable,
} from '@/lib/pmfResultsTable';
import { ensureMentorDemandNotification } from '@/lib/mentorDemandNotifications';
import { trackActivity } from '@/lib/activity';
import { loadActiveProjectId } from '@/lib/activeProject';
import { captureEvent, trackToolOutputCreated } from '@/lib/analytics';
import { markDiscoveryLeadsInterviewed } from '@/lib/pmfDiscoveryLeads';
import {
  getPmfConfidence,
  getPmfDecision,
  type PmfDecision,
  type PmfEvidenceGrade,
} from '@/lib/pmfConfidence';
import { fingerprintPmfInterview } from '@/lib/pmfEvidence';
import { getPmfDecisionAction } from '@/lib/pmfDecisionAction';
import { syncPmfDecisionAction } from '@/lib/pmfDecisionActionSync';
import {
  createJourneyEvidenceManifest,
  createJourneyHandoff,
  recordJourneyAssumptionSignal,
  trackJourneyEvent,
  upsertJourneyOutcome,
  trackPrebuildLineageEvent,
  consumeJourneyHandoff,
} from '@/lib/journeyOutcomes';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PMFEvidenceAnswers {
  testTypes: string[];
  peopleReached: number;
  conversationCount: number;
  interviews: PMFInterviewLog[];
  strongInterestCount: number;
  willingnessToPaySignal: 'yes' | 'no' | 'not_tested';
  willingnessToPayDetail?: string;
  mostPainfulQuote: string;
  urgencyProxy: string;
  consistencyNote: string;
  askedAboutPricing: number;
  joinedWaitlist: number;
  sharedWithSomeone: number;
  offeredToPay: number;
  founderUncertainties: string;
  whatWouldChangeMind: string;
  confidenceLevel: number;
}

export interface PMFInterviewLog {
  id: string;
  sourceLeadId?: string;
  intervieweeName: string;
  basicProfile: string;
  segment: string;
  mainFeedback: string;
  objections: string;
  missingFeatures: string;
  interestLevel: number;
  buyingIntent: 'low' | 'medium' | 'high' | 'ready_to_pay';
  assumptionFingerprint?: string;
  assumptionStatement?: string;
  assumptionStatus?: 'confirmed' | 'rejected';
  landingPageShown: boolean;
  solutionPitched: boolean;
  askedAboutPricing: boolean;
  joinedWaitlist: boolean;
  referredSomeone: boolean;
  offeredToPay: boolean;
  /** What they would use if this product did not exist. */
  currentAlternative?: string;
  /** How easy that alternative is for them; "none" means nothing as good exists. */
  alternativeEase?: PMFAlternativeEase;
}

export type PMFAlternativeEase = 'easy' | 'some_effort' | 'hard' | 'none';

export interface PMFEvidenceSource {
  title: string;
  url?: string;
  sourceType?: 'web' | 'knowledge';
  snippet?: string;
  relevance?: number;
  publishedDate?: string;
}

export interface PMFBusinessContext {
  productName?: string;
  targetAudience?: string;
  industry?: string;
}

export interface PMFDimension {
  score: number;
  explanation: string;
}

export interface PMFRecommendation {
  priority: 'critical' | 'important' | 'nice';
  title: string;
  action: string;
  timeframe: string;
}

export interface PMFReadinessAnalysis {
  overallScore: number;
  verdict: 'ready' | 'partial' | 'weak';
  verdictLabel: string;
  summaryInsight: string;
  scoreMeaning: string;
  diagnosis: string;
  recommendedAction: 'move_to_building' | 'iterate_before_building';
  recommendedActionTitle: string;
  decision?: PmfDecision;
  evidenceGrade?: PmfEvidenceGrade;
  evidenceSignalCount?: number;
  directEvidenceSignalCount?: number;
  independentInterviewCount?: number;
  duplicateEvidenceCount?: number;
  interviewQualityWeights?: number[];
  decisionChange?: {
    previousDecision: string;
    nextDecision: string;
    previousScore: number;
    nextScore: number;
    scoreDelta: number;
    changedDimensions: Array<{ dimension: string; previousScore: number; nextScore: number; delta: number }>;
    explanation: string;
  };
  decisionProvisional?: boolean;
  /**
   * How many interviewees could not easily get this elsewhere. "Build" needs
   * `required` of them; heldAtNarrow is true when the score said Build but this
   * check did not pass. Absent on analyses from before 2026-11-22.
   */
  scarcityCheck?: {
    recorded: number;
    hardToReplace: number;
    easyToReplace: number;
    easyAlternatives: string[];
    passed: boolean;
    required: number;
    heldAtNarrow: boolean;
    explanation: string;
  };
  evidenceBreakdown?: {
    interviews: { count: number; weight: number };
    hostedSurveyResponses: { count: number; weight: number };
    verifiedDemoBehaviors: { count: number; weight: number };
    corroboratingResearch: { count: number; weight: number };
  };
  dimensions: {
    painClarity: PMFDimension;
    urgency: PMFDimension;
    consistency: PMFDimension;
    demandProof: PMFDimension;
    founderSelfAwareness: PMFDimension;
  };
  contradictions: string[];
  strengths: string[];
  gaps: string[];
  missingFeatures: string[];
  commonObjections: string[];
  buyingSignals: string[];
  improvementsBeforeRetest: string[];
  recommendations: PMFRecommendation[];
  readyToScope: boolean;
  nextExperiment: string;
  evidenceAnswers: PMFEvidenceAnswers;
  generatedAt: string;
  // Evidence-backed scoring (Section A): live external demand evidence
  dataSources?: PMFEvidenceSource[];
  marketEvidenceSummary?: string;
  // Behavioral evidence auto-collected server-side from the founder's Demo Studio demos
  demoEvidence?: {
    projectCount: number;
    views: number;
    uniqueViewers: number;
    completions: number;
    completionRate: number;
    ctaClicks: number;
    signups: number;
    /** People who asked for a call or gave a reason. Missing on scores from before 2026-12-26. */
    answers?: number;
    windowDays: number;
  };
}

export interface PMFValidationEvidence {
  validation_checklist: string[];
  interview_notes_count: number;
  survey_results_count: number;
  required_signals: number;
  sean_ellis_very_disappointed: number;
  sean_ellis_somewhat_disappointed: number;
  sean_ellis_not_disappointed: number;
}

export interface PMFScoreTrendPoint {
  id: string;
  score: number;
  createdAt: string;
}

type Phase = 'intake' | 'analyzing' | 'results';

const PMF_RESULTS_TABLE = getPmfResultsTableName();
const PMF_EVIDENCE_TABLE = 'pmf_context_evidence' as any;

export interface PMFArtifactScope {
  validationContextId: string;
  contextStartedAt?: string | null;
  pathwayEnabled?: boolean;
  originatingHandoffId?: string | null;
  icpAnalysisId?: string | null;
  demoProjectId?: string | null;
  demoId?: string | null;
  surveyId?: string | null;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function usePMFLab(scope?: PMFArtifactScope | null) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { refreshProgress } = useBizMapProgress();
  const { refreshActivation } = useActivationJourney();
  const { ensureCredits, handleCreditError, showCreditReceipt } = useCreditActions();
  const { fireJourneyUpgradePrompt } = useJourneyUpgradePrompt();

  const [phase, setPhase] = useState<Phase>('intake');
  const [analysis, setAnalysis] = useState<PMFReadinessAnalysis | null>(null);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [hasSavedReport, setHasSavedReport] = useState(false);
  const [evidence, setEvidence] = useState<PMFValidationEvidence | null>(null);
  const [trend, setTrend] = useState<PMFScoreTrendPoint[]>([]);
  // Remember the business context of the latest run so re-scores can reuse it
  const lastContextRef = useRef<{ productName?: string; targetAudience?: string; industry?: string } | undefined>(undefined);
  const activeScopeRef = useRef(scope?.validationContextId);
  activeScopeRef.current = scope?.validationContextId;

  const loadExistingAnalysis = useCallback(async () => {
    if (!user || !scope?.validationContextId) return;
    if (!isPmfResultsTableAvailable()) return;
    try {
      const { data, error } = await supabase
        .from(PMF_RESULTS_TABLE)
        .select('id, analysis_data, saved_at')
        .eq('user_id', user.id)
        .eq('validation_context_id', scope.validationContextId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        if (handlePmfResultsTableError(error)) return;
        throw error;
      }

      if (!data || activeScopeRef.current !== scope.validationContextId) return;

      const content = (data as any).analysis_data;
      // Only restore if it's the new evidence-based format
      if (content && content.dimensions && content.verdict) {
        setAnalysis(content as PMFReadinessAnalysis);
        setAnalysisId((data as any).id);
        setHasSavedReport(Boolean((data as any).saved_at));
        setPhase('results');
      }
    } catch (err) {
      if (handlePmfResultsTableError(err)) return;
      console.warn('Failed to load existing PMF analysis:', err);
    }
  }, [scope?.validationContextId, user]);

  const loadEvidence = useCallback(async () => {
    if (!user || !scope?.validationContextId) return;
    try {
      const { data, error } = await supabase
        .from(PMF_EVIDENCE_TABLE)
        .select('validation_checklist, survey_results_count, required_signals, sean_ellis_very_disappointed, sean_ellis_somewhat_disappointed, sean_ellis_not_disappointed')
        .eq('user_id', user.id)
        .eq('validation_context_id', scope.validationContextId)
        .maybeSingle();
      if (error) {
        console.warn('Failed to load PMF validation evidence:', error);
        return;
      }
      const { count } = await supabase.from('pmf_interviews' as any).select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).eq('validation_context_id', scope.validationContextId);
      if (data && activeScopeRef.current === scope.validationContextId) setEvidence({ ...(data as any), interview_notes_count: count ?? 0 } as PMFValidationEvidence);
    } catch (err) {
      console.warn('Failed to load PMF validation evidence:', err);
    }
  }, [scope?.validationContextId, user]);

  const loadTrend = useCallback(async () => {
    if (!user || !scope?.validationContextId) return;
    if (!isPmfResultsTableAvailable()) return;
    try {
      const { data, error } = await supabase
        .from(PMF_RESULTS_TABLE)
        .select('id, pmf_score, created_at')
        .eq('user_id', user.id)
        .eq('validation_context_id', scope.validationContextId)
        .not('pmf_score', 'is', null)
        .order('created_at', { ascending: true })
        .limit(50);
      if (error) {
        if (handlePmfResultsTableError(error)) return;
        throw error;
      }
      if (activeScopeRef.current !== scope.validationContextId) return;
      setTrend(
        (data ?? []).map((row: any) => ({
          id: row.id,
          score: Number(row.pmf_score),
          createdAt: row.created_at,
        })),
      );
    } catch (err) {
      if (handlePmfResultsTableError(err)) return;
      console.warn('Failed to load PMF score trend:', err);
    }
  }, [scope?.validationContextId, user]);

  const persistInterviewEvidenceCount = useCallback(async (conversationCount: number) => {
    if (!user || !scope?.validationContextId) return;
    try {
      setEvidence((prev) => prev
        ? { ...prev, interview_notes_count: conversationCount, required_signals: PMF_REQUIRED_SIGNALS }
        : {
            validation_checklist: [],
            interview_notes_count: conversationCount,
            survey_results_count: 0,
            required_signals: PMF_REQUIRED_SIGNALS,
            sean_ellis_very_disappointed: 0,
            sean_ellis_somewhat_disappointed: 0,
            sean_ellis_not_disappointed: 0,
          });
    } catch (err) {
      console.warn('Failed to persist PMF interview evidence count:', err);
    }
  }, [scope?.validationContextId, user]);

  // On mount: restore existing analysis, validation evidence, and score trend
  useEffect(() => {
    if (!user) return;
    void loadExistingAnalysis();
    void loadEvidence();
    void loadTrend();
  }, [loadExistingAnalysis, loadEvidence, loadTrend, user]);

  const runAnalysis = useCallback(async (
    answers: PMFEvidenceAnswers,
    options?: {
      businessContext?: PMFBusinessContext;
      previousAnalysisId?: string;
    },
  ) => {
    if (!user) {
      toast.error('Sign in to analyze your PMF evidence.');
      return;
    }

    lastContextRef.current = options?.businessContext ?? lastContextRef.current;

    // Re-scores are free (Section C) — only the initial analysis charges credits.
    // The first-ever score is also free (server-side feature_gifts claim), so
    // skip the client credit gate until the gift has been used.
    const isReScore = Boolean(options?.previousAnalysisId);
    let credits: number | null = 0;
    if (!isReScore) {
      const { data: gift } = await supabase
        .from('feature_gifts' as never)
        .select('claimed_at')
        .eq('user_id', user.id)
        .eq('feature', 'PMF_SCORING')
        .maybeSingle();
      const firstScoreFree = !gift;
      if (!firstScoreFree) {
        credits = ensureCredits('PMF_SCORING');
        if (credits === null) return;
      }
    }

    captureEvent('pmf_analysis_started', {
      is_rescore: isReScore,
      interview_count: answers.interviews?.length ?? answers.conversationCount ?? 0,
      survey_id_present: Boolean(scope?.surveyId),
    });
    setPhase('analyzing');

    try {
      const { data, error } = await supabase.functions.invoke('pmf-evidence-scorer', {
        body: {
          ...answers,
          businessContext: options?.businessContext,
          previousAnalysisId: options?.previousAnalysisId,
          validationContextId: scope?.validationContextId,
          originatingHandoffId: scope?.originatingHandoffId,
          icpAnalysisId: scope?.icpAnalysisId,
          demoProjectId: scope?.demoProjectId,
          demoId: scope?.demoId,
          surveyId: scope?.surveyId,
        },
      });

      if (error || !data?.success) {
        const wasCreditError = handleCreditError(error, data, 'PMF_SCORING');
        if (!wasCreditError) {
          toast.error('PMF analysis failed. Please try again.');
        }
        setPhase(analysis ? 'results' : 'intake');
        return;
      }

      const nextAnalysis = data.analysis as PMFReadinessAnalysis;
      setAnalysis(nextAnalysis);
      setAnalysisId(data.analysisId ?? null);
      setHasSavedReport(false);
      setPhase('results');
      const conversationCount = nextAnalysis.evidenceAnswers?.interviews?.length
        ?? answers.interviews?.length
        ?? answers.conversationCount
        ?? 0;
      void persistInterviewEvidenceCount(conversationCount);
      const sourceLeadIds = (answers.interviews || []).map((interview) => interview.sourceLeadId).filter((id): id is string => Boolean(id));
      if (sourceLeadIds.length > 0) {
        void markDiscoveryLeadsInterviewed(user.id, sourceLeadIds).catch((error) => {
          console.warn('Failed to mark discovery leads interviewed:', error);
        });
      }
      void loadTrend();
      captureEvent('pmf_analysis_completed', {
        is_rescore: isReScore,
        score: nextAnalysis.overallScore,
        verdict: nextAnalysis.verdict,
        analysis_id_present: Boolean(data.analysisId),
        external_sources: nextAnalysis.dataSources?.length ?? 0,
      });
      if (scope?.originatingHandoffId && data.analysisId) {
        void consumeJourneyHandoff(scope.originatingHandoffId, data.analysisId).then(() => {
          trackPrebuildLineageEvent('prebuild_handoff_consumed', {
            validationContextId: scope.validationContextId,
            handoffId: scope.originatingHandoffId,
            sourceTool: 'demo_studio', destinationTool: 'pmf_lab', artifactId: data.analysisId,
          });
        }).catch(() => undefined);
      }
      if (data.analysisId) {
        const signalCount = nextAnalysis.evidenceSignalCount ?? conversationCount;
        const directSignalCount = nextAnalysis.directEvidenceSignalCount ?? signalCount;
        const documentedObjection = (nextAnalysis.evidenceAnswers?.interviews ?? answers.interviews ?? [])
          .some((interview) => Boolean(interview.objections?.trim() || interview.missingFeatures?.trim()));
        const outcomeReady = Boolean(nextAnalysis.decision) && signalCount >= 3 && directSignalCount >= 3 && documentedObjection;
        const outcomeStatus = outcomeReady ? 'ready' : 'draft';
        if (scope?.validationContextId) trackPrebuildLineageEvent('prebuild_decision_reached', {
          validationContextId: scope.validationContextId,
          handoffId: scope.originatingHandoffId,
          destinationTool: 'pmf_lab',
          artifactId: data.analysisId,
          decision: nextAnalysis.decision ?? getPmfDecision(nextAnalysis.overallScore),
          outcomeStatus,
          weightedSignalCount: signalCount,
          elapsedMs: scope.contextStartedAt
            ? Math.max(0, Date.now() - new Date(scope.contextStartedAt).getTime())
            : undefined,
        });
        const evidenceSources = [
          ...(nextAnalysis.evidenceAnswers?.interviews ?? []).map((interview, index) => ({
            sourceId: interview.sourceLeadId || `pmf:${data.analysisId}:interview:${interview.id || index + 1}`,
            sourceType: 'customer_interview',
            version: '1',
            capturedAt: nextAnalysis.generatedAt,
            confidence: 0.9,
            provenance: 'pmf_interview_log',
            label: `${interview.intervieweeName}: ${interview.segment}`,
            independenceFingerprint: fingerprintPmfInterview(interview),
            verificationMode: 'founder_reported' as const,
          })),
          ...(scope?.surveyId
            ? [{
                sourceId: scope.surveyId,
                sourceType: 'hosted_survey',
                version: '1',
                capturedAt: nextAnalysis.generatedAt,
                confidence: 0.75,
                provenance: 'pmf_hosted_survey',
                label: 'Server-verified hosted survey responses',
              }]
            : []),
          ...(nextAnalysis.demoEvidence
            ? [{
                sourceId: `pmf:${data.analysisId}:demo_behavior`,
                sourceType: 'verified_demo_behavior',
                version: '1',
                capturedAt: nextAnalysis.generatedAt,
                confidence: 0.8,
                provenance: 'demo_studio_events',
                label: `${nextAnalysis.demoEvidence.answers ?? 0} demo answers and ${nextAnalysis.demoEvidence.signups} emails`,
              }]
            : []),
          ...(nextAnalysis.dataSources ?? []).map((source, index) => ({
            sourceId: source.url || `pmf:${data.analysisId}:research:${index + 1}`,
            sourceType: 'corroborating_research',
            version: source.publishedDate || '1',
            capturedAt: nextAnalysis.generatedAt,
            confidence: typeof source.relevance === 'number' ? source.relevance : 0.5,
            provenance: 'pmf_web_research',
            label: source.title,
            url: source.url,
          })),
        ];
        const mappedInterviewSignals = (answers.interviews ?? []).filter((interview) => (
          Boolean(interview.assumptionFingerprint && interview.assumptionStatus)
        ));
        if (mappedInterviewSignals.length > 0) {
          // Each startup tests its own copy of an assumption.
          void loadActiveProjectId(user.id).then((projectId) => Promise.all(mappedInterviewSignals.map((interview) => recordJourneyAssumptionSignal({
            assumptionFingerprint: interview.assumptionFingerprint!,
            sourceTool: 'pmf_lab',
            sourceArtifactId: data.analysisId,
            participantFingerprint: fingerprintPmfInterview(interview),
            status: interview.assumptionStatus!,
            rationale: interview.mainFeedback,
            verificationMode: 'founder_reported',
            projectId,
          })))).catch((assumptionError) => console.warn('Could not update ICP assumption evidence:', assumptionError));
        }
        void upsertJourneyOutcome({
          userId: user.id,
          tool: 'pmf_lab',
          artifactType: 'pmf_decision_report',
          artifactId: data.analysisId,
          status: outcomeStatus,
          completionScore: Math.min(100, 55 + Math.round((Math.min(signalCount, PMF_REQUIRED_SIGNALS) / PMF_REQUIRED_SIGNALS) * 45)),
          validationContextId: scope?.validationContextId ?? null,
          handoffId: scope?.originatingHandoffId ?? null,
          artifactVersion: nextAnalysis.generatedAt,
          qualityChecks: {
            report_generated: true,
            decision_present: Boolean(nextAnalysis.decision),
            decision: nextAnalysis.decision ?? null,
            weighted_sources_present: evidenceSources.length > 0,
            three_independent_signals: signalCount >= 3 && directSignalCount >= 3,
            documented_objection: documentedObjection,
            directional_signals: signalCount >= 5,
            emerging_patterns: signalCount >= 10,
            decision_grade: nextAnalysis.evidenceGrade === 'decision_grade',
            reviewed_buyer_signal: false,
            duplicates_removed: true,
          },
          evidenceManifest: createJourneyEvidenceManifest(evidenceSources, nextAnalysis.generatedAt),
        }).then(async (saved) => {
          if (
            !['ready', 'verified'].includes(saved.evaluation.status) ||
            nextAnalysis.decision !== 'build'
          ) return;
          const outcomeId = (saved.outcome as { id?: string } | null)?.id;
          if (!outcomeId) return;
          await createJourneyHandoff({
            sourceOutcomeId: outcomeId,
            destinationTool: 'mvp_builder',
            payload: {
              validationContextId: scope?.validationContextId ?? null,
              icpAnalysisId: scope?.icpAnalysisId ?? null,
              demoProjectId: scope?.demoProjectId ?? null,
              demoId: scope?.demoId ?? null,
              surveyId: scope?.surveyId ?? null,
              sourceArtifactId: data.analysisId,
              sourceArtifactVersion: nextAnalysis.generatedAt,
              decision: nextAnalysis.decision,
              evidenceGrade: nextAnalysis.evidenceGrade,
              destinationRoute: `/mvp-builder?pmf=${encodeURIComponent(data.analysisId)}${scope?.validationContextId ? `&context=${encodeURIComponent(scope.validationContextId)}` : ''}`,
            },
            idempotencyKey: `pmf:${data.analysisId}:mvp`,
          });
        }).catch((outcomeError) => console.error('Could not update journey outcome', outcomeError));
        trackJourneyEvent('journey_stage_outcome_completed', {
          tool: 'pmf_lab',
          artifact_type: 'pmf_decision_report',
          artifact_id: data.analysisId,
          outcome_status: outcomeStatus,
          source: isReScore ? 'pmf_rescore' : 'pmf_score',
          signal_count: signalCount,
          evidence_grade: nextAnalysis.evidenceGrade,
          decision: nextAnalysis.decision,
          score: nextAnalysis.overallScore,
        });
        /** Feeds `core_tool_value`, which recorded no PMF Lab outputs before. */
        trackToolOutputCreated('pmf_lab', 'pmf_decision_report', {
          artifact_id: data.analysisId,
          outcome_status: outcomeStatus,
          decision: nextAnalysis.decision,
          evidence_grade: nextAnalysis.evidenceGrade,
          signal_count: signalCount,
          is_rescore: isReScore,
        });
      }
      if (isReScore) {
        toast.success('Re-scored with your latest evidence — no credits used.');
      } else {
        showCreditReceipt(
          'PMF_SCORING',
          typeof data?.creditsUsed === 'number' ? data.creditsUsed : (credits ?? 0),
          typeof data?.newBalance === 'number' ? data.newBalance : undefined,
          { featureName: 'PMF Evidence Score' }
        );
        fireJourneyUpgradePrompt('starter_pmf_complete');
      }
    } catch (err) {
      console.error('PMF analysis error:', err);
      toast.error('Something went wrong. Please try again.');
      setPhase(analysis ? 'results' : 'intake');
    }
  }, [
    user, analysis, ensureCredits, handleCreditError, showCreditReceipt, fireJourneyUpgradePrompt,
    loadTrend, persistInterviewEvidenceCount, scope?.validationContextId, scope?.contextStartedAt,
    scope?.originatingHandoffId, scope?.icpAnalysisId, scope?.demoProjectId, scope?.demoId, scope?.surveyId,
  ]);

  const reScore = useCallback(async () => {
    if (!analysis || !analysisId) return;
    captureEvent('pmf_rescore_clicked', {
      score: analysis.overallScore,
      verdict: analysis.verdict,
      analysis_id_present: Boolean(analysisId),
    });
    await runAnalysis(analysis.evidenceAnswers, {
      businessContext: lastContextRef.current,
      previousAnalysisId: analysisId,
    });
  }, [analysis, analysisId, runAnalysis]);

  const saveSeanEllis = useCallback(async (
    tally: { very: number; somewhat: number; not: number },
    options?: { silent?: boolean },
  ) => {
    if (!user || !scope?.validationContextId) {
      if (!options?.silent) toast.error('Sign in to save survey results.');
      return false;
    }
    const very = Math.max(0, Math.floor(tally.very || 0));
    const somewhat = Math.max(0, Math.floor(tally.somewhat || 0));
    const notDisappointed = Math.max(0, Math.floor(tally.not || 0));
    const total = very + somewhat + notDisappointed;
    try {
      const { error } = await supabase
        .from(PMF_EVIDENCE_TABLE)
        .upsert({
          user_id: user.id,
          validation_context_id: scope.validationContextId,
          originating_handoff_id: scope.originatingHandoffId ?? null,
          sean_ellis_very_disappointed: very,
          sean_ellis_somewhat_disappointed: somewhat,
          sean_ellis_not_disappointed: notDisappointed,
          sean_ellis_updated_at: new Date().toISOString(),
          survey_results_count: total,
          required_signals: PMF_REQUIRED_SIGNALS,
        }, { onConflict: 'user_id,validation_context_id' });
      if (error) throw error;
      setEvidence((prev) => ({
        validation_checklist: prev?.validation_checklist ?? [],
        interview_notes_count: prev?.interview_notes_count ?? 0,
        required_signals: PMF_REQUIRED_SIGNALS,
        survey_results_count: total,
        sean_ellis_very_disappointed: very,
        sean_ellis_somewhat_disappointed: somewhat,
        sean_ellis_not_disappointed: notDisappointed,
      }));
      if (!options?.silent) toast.success('Survey results saved.');
      await refreshProgress();
      return true;
    } catch (err) {
      console.error('Save Sean Ellis error:', err);
      if (!options?.silent) toast.error('Unable to save survey results.');
      return false;
    }
  }, [scope?.originatingHandoffId, scope?.validationContextId, user, refreshProgress]);

  const saveChecklist = useCallback(async (items: string[]) => {
    if (!user || !scope?.validationContextId) {
      toast.error('Sign in to save your checklist.');
      return false;
    }
    try {
      const { error } = await supabase
        .from(PMF_EVIDENCE_TABLE)
        .upsert({
          user_id: user.id,
          validation_context_id: scope.validationContextId,
          originating_handoff_id: scope.originatingHandoffId ?? null,
          validation_checklist: items,
          checklist_saved_at: new Date().toISOString(),
          required_signals: PMF_REQUIRED_SIGNALS,
        }, { onConflict: 'user_id,validation_context_id' });
      if (error) throw error;
      setEvidence((prev) => ({
        interview_notes_count: prev?.interview_notes_count ?? 0,
        survey_results_count: prev?.survey_results_count ?? 0,
        required_signals: PMF_REQUIRED_SIGNALS,
        sean_ellis_very_disappointed: prev?.sean_ellis_very_disappointed ?? 0,
        sean_ellis_somewhat_disappointed: prev?.sean_ellis_somewhat_disappointed ?? 0,
        sean_ellis_not_disappointed: prev?.sean_ellis_not_disappointed ?? 0,
        validation_checklist: items,
      }));
      captureEvent('pmf_checklist_saved', {
        checklist_count: items.length,
      });
      return true;
    } catch (err) {
      console.error('Save checklist error:', err);
      toast.error('Unable to save your checklist.');
      return false;
    }
  }, [scope?.originatingHandoffId, scope?.validationContextId, user]);

  const saveReport = useCallback(async () => {
    if (!user) {
      toast.error('Sign in to save your PMF report.');
      return;
    }
    if (!analysis) return;

    setIsSaving(true);
    try {
      // Update pmf_analysis_results with saved status
      if (analysisId && isPmfResultsTableAvailable()) {
        const { error: reportError } = await supabase
          .from(PMF_RESULTS_TABLE)
          .update({ saved_at: new Date().toISOString() })
          .eq('id', analysisId);

        if (reportError && !handlePmfResultsTableError(reportError)) {
          throw reportError;
        }
      }

      // The interview total is derived from durable rows returned by the scoped scorer.
      // Only touch interview_notes_count here — the interactive checklist and the
      // Sean Ellis survey tally are owned by saveChecklist / saveSeanEllis and must
      // not be clobbered on save.
      const conversationCount = analysis.evidenceAnswers?.interviews?.length
        ?? analysis.evidenceAnswers?.conversationCount
        ?? 0;
      await persistInterviewEvidenceCount(conversationCount);

      if (analysisId) {
        const decision = analysis.decision ?? getPmfDecision(analysis.overallScore);
        const evidenceGrade = analysis.evidenceGrade
          ?? getPmfConfidence(analysis.evidenceSignalCount ?? conversationCount).grade;
        const decisionAction = getPmfDecisionAction({
          analysisId,
          decision,
          evidenceGrade,
          nextExperiment: analysis.nextExperiment,
          validationContextId: scope?.validationContextId ?? null,
          icpAnalysisId: scope?.icpAnalysisId ?? null,
          pathwayEnabled: scope?.pathwayEnabled,
        });

        try {
          const taskId = await syncPmfDecisionAction({
            analysisId,
            decision,
            evidenceGrade,
            nextExperiment: analysis.nextExperiment,
            validationContextId: scope?.validationContextId ?? null,
            icpAnalysisId: scope?.icpAnalysisId ?? null,
            pathwayEnabled: scope?.pathwayEnabled,
          });
          captureEvent('pmf_decision_action_created', {
            decision,
            evidence_grade: evidenceGrade,
            destination: decisionAction.destination,
            task_created: Boolean(taskId),
          });
        } catch (taskError) {
          console.warn('Could not add the PMF decision action to the dashboard:', taskError);
        }
      }

      showDashboardReturnToast({
        message:
          conversationCount >= PMF_REQUIRED_SIGNALS
            ? 'PMF report saved. Your verified next action is on the dashboard.'
            : `PMF report saved. Your next evidence action is on the dashboard; ${PMF_REQUIRED_SIGNALS - conversationCount} more conversations remain for decision grade.`,
        tool: 'pmf-lab',
        navigate,
      });

      await ensureMentorDemandNotification(user.id, 'validation', {
        pmfScore: analysis.overallScore,
        summaryInsight: analysis.summaryInsight,
      });
      await trackActivity(
        'mentor_liquidity_triggered',
        {
          track: 'validation',
          source: 'pmf-save',
          pmfScore: analysis.overallScore,
          verdict: analysis.verdict,
        },
        user.id,
      );

      await refreshProgress();
      await refreshActivation();
      setHasSavedReport(true);
      captureEvent('pmf_report_saved', {
        score: analysis.overallScore,
        verdict: analysis.verdict,
        interview_count: conversationCount,
        analysis_id_present: Boolean(analysisId),
      });
    } catch (err) {
      console.error('Save error:', err);
      toast.error('Unable to save PMF report right now.');
    } finally {
      setIsSaving(false);
    }
  }, [user, analysis, analysisId, refreshActivation, refreshProgress, persistInterviewEvidenceCount, navigate, scope?.validationContextId, scope?.icpAnalysisId, scope?.pathwayEnabled]);

  const exportReport = useCallback(async () => {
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

      addLine(`PMF Readiness Report`, 18, true);
      addLine(`Score: ${analysis.overallScore}/100 — ${analysis.verdictLabel}`, 12, true,
        analysis.verdict === 'ready' ? '#16a34a' : analysis.verdict === 'partial' ? '#d97706' : '#dc2626');
      addLine('Creatives Takeover — PMF Lab', 10, false, '#6b7280');
      y += 4;
      addLine(analysis.summaryInsight, 10);

      addSection('SCORE BREAKDOWN');
      const dims = [
        ['Pain Clarity', analysis.dimensions.painClarity],
        ['Urgency', analysis.dimensions.urgency],
        ['Consistency', analysis.dimensions.consistency],
        ['Demand Proof', analysis.dimensions.demandProof],
        ['Self-Awareness', analysis.dimensions.founderSelfAwareness],
      ] as const;
      dims.forEach(([name, dim]) => {
        addLine(`${name}: ${dim.score}/20`, 10, true);
        addLine(`  ${dim.explanation}`, 9, false, '#374151');
      });

      if (analysis.strengths?.length) {
        addSection('STRENGTHS');
        analysis.strengths.forEach(s => addLine(`  • ${s}`, 9));
      }

      if (analysis.gaps?.length) {
        addSection('GAPS TO ADDRESS');
        analysis.gaps.forEach(g => addLine(`  • ${g}`, 9, false, '#b91c1c'));
      }

      addSection('RECOMMENDATIONS');
      analysis.recommendations.forEach((rec, i) => {
        addLine(`${i + 1}. [${rec.priority.toUpperCase()}] ${rec.title}`, 10, true);
        addLine(`  ${rec.action}`, 9);
        addLine(`  Timeframe: ${rec.timeframe}`, 9, false, '#6b7280');
        y += 1;
      });

      if (analysis.nextExperiment) {
        addSection('NEXT EXPERIMENT');
        addLine(analysis.nextExperiment, 10);
      }

      if (analysis.marketEvidenceSummary || (analysis.dataSources?.length ?? 0) > 0) {
        addSection('EXTERNAL DEMAND EVIDENCE');
        if (analysis.marketEvidenceSummary) addLine(analysis.marketEvidenceSummary, 9);
        (analysis.dataSources ?? []).forEach((s, i) => {
          addLine(`[${i + 1}] ${s.title}`, 9, true);
          if (s.url) addLine(`  ${s.url}`, 8, false, '#2563eb');
        });
      }

      doc.save(`pmf-readiness-report-${analysis.overallScore}.pdf`);
      toast.success('PDF exported.');
      await saveReport();
    } catch (err) {
      console.error('Export error:', err);
      toast.error('PDF export failed. Your report has been saved instead.');
      await saveReport();
    } finally {
      setIsExporting(false);
    }
  }, [analysis, saveReport]);

  const resetToIntake = useCallback(() => {
    setAnalysis(null);
    setAnalysisId(null);
    setPhase('intake');
  }, []);

  return {
    phase,
    analysis,
    analysisId,
    hasSavedReport,
    isSaving,
    isExporting,
    evidence,
    trend,
    runAnalysis,
    reScore,
    saveReport,
    saveSeanEllis,
    saveChecklist,
    exportReport,
    resetToIntake,
  };
}
