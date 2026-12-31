import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useJourneyUpgradePrompt } from '@/hooks/useJourneyUpgradePrompt';
import { captureEvent, trackToolOutputCreated } from '@/lib/analytics';
import { createJourneyEvidenceManifest, createJourneyHandoff, trackJourneyEvent, trackPrebuildLineageEvent, upsertJourneyOutcome } from '@/lib/journeyOutcomes';
import { ensureMentorDemandNotification } from '@/lib/mentorDemandNotifications';
import { syncPmfDecisionAction } from '@/lib/pmfDecisionActionSync';
import * as api from '@/lib/pmfLab';
import type { Claim, PmfSetup } from '../../supabase/functions/_shared/pmf-claims';
import { verdictSignature, reviewed, compareGroups, contradictions, conversationEffects, repeatedPains, toVerdictInput, type ConversationRow, type EvidenceItem } from '../../supabase/functions/_shared/pmf-findings';
import { decideVerdict, whatWouldChange } from '../../supabase/functions/_shared/pmf-verdict';

export interface PmfDecisionScope {
  validationContextId: string;
  contextStartedAt?: string | null;
  originatingHandoffId?: string | null;
  icpAnalysisId?: string | null;
  demoProjectId?: string | null;
  demoId?: string | null;
  surveyId?: string | null;
}

const upsert = <T extends { id: string }>(rows: T[], changed: T[]): T[] => {
  const next = new Map(rows.map((row) => [row.id, row]));
  changed.forEach((row) => next.set(row.id, row));
  return [...next.values()];
};

/** Everything PMF Lab knows about one idea, and every change a founder can make to it. */
export function usePmfDecision(scope: PmfDecisionScope | null) {
  const { user } = useAuth();
  const { fireJourneyUpgradePrompt } = useJourneyUpgradePrompt();
  const userId = user?.id;
  const contextId = scope?.validationContextId ?? null;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const [setup, setSetup] = useState<PmfSetup | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [history, setHistory] = useState<api.VerdictEntry[]>([]);
  const [readable, setReadable] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  // The idea the loaded rows belong to, so nothing is shown or saved under another one.
  const [syncFailed, setSyncFailed] = useState(false);
  const failedEntry = useRef<string | null>(null);
  const reconcile = useRef(false);
  const loadedFor = useRef<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId || !contextId) return;
    if (loadedFor.current !== contextId) setStatus('loading');
    try {
      const data = await api.loadPmfLab(userId, contextId);
      if (scopeRef.current?.validationContextId !== contextId) return;
      setSetup(data.setup); setClaims(data.claims); setConversations(data.conversations);
      setItems(data.items); setHistory(data.history); setReadable(data.readable);
      reconcile.current = true;
      setSyncFailed(false);
      loadedFor.current = contextId;
      setStatus('ready');
    } catch (error) {
      console.error('PMF Lab could not load:', error);
      if (scopeRef.current?.validationContextId === contextId && loadedFor.current !== contextId) setStatus('failed');
    }
  }, [contextId, userId]);
  useEffect(() => { void reload(); }, [reload]);

  const group = setup?.groups[0] ?? setup?.customer ?? 'customers';
  const eligible = useMemo(() => reviewed(items, setup), [items, setup]);
  const view = useMemo(() => {
    const items = eligible;
    const { people, findings } = toVerdictInput(conversations, items, group);
    const result = decideVerdict(people, findings);
    const groups = compareGroups(conversations, items, group);
    const named = [...new Set([...(setup?.groups ?? []), ...groups.map((entry) => entry.group)])];
    const counted = (name: string) => groups.find((entry) => entry.group.toLowerCase() === name.toLowerCase())?.people ?? 0;
    // Narrow asks for more of the winning group; otherwise the least heard one.
    const wanted = result.verdict === 'narrow' ? result.focus
      : [...(setup?.groups ?? [])].sort((a, b) => counted(a) - counted(b))[0] ?? null;
    const aimedAt = named.filter((name) => !conversations.some((row) => row.segment.trim().toLowerCase() === name.toLowerCase() && row.target_match === 'no'));
    return {
      result, groups, wanted,
      changes: (aimedAt.length ? aimedAt : [group]).flatMap((name) => whatWouldChange(people, findings, name)),
      effects: conversationEffects(conversations, items, group),
      pains: repeatedPains(conversations, items, group),
      clashes: contradictions(items, conversations),
    };
  }, [conversations, group, eligible, setup]);

  /** What the rest of the journey does with a new verdict: outcome, hand-off to the MVP, and one task. */
  const carryForward = useCallback(async (entry: api.VerdictEntry, people: number, previous: string | null) => {
    const current = scopeRef.current;
    if (!userId || !current) return;
    const record = entry.analysis_data;
    captureEvent('pmf_verdict_changed', { verdict: entry.verdict, previous_verdict: previous, firm: entry.is_firm, confidence: entry.confidence_level, target_people: people });
    if (entry.verdict === 'none') return;
    trackPrebuildLineageEvent('prebuild_decision_reached', {
      validationContextId: current.validationContextId, handoffId: current.originatingHandoffId, destinationTool: 'pmf_lab', artifactId: entry.id,
      decision: entry.verdict, outcomeStatus: 'ready', weightedSignalCount: people,
      elapsedMs: current.contextStartedAt ? Math.max(0, Date.now() - new Date(current.contextStartedAt).getTime()) : undefined,
    });
    trackJourneyEvent('journey_stage_outcome_completed', { tool: 'pmf_lab', artifact_type: 'pmf_decision_report', artifact_id: entry.id, decision: entry.verdict, evidence_grade: record.evidenceGrade, signal_count: people });
    trackToolOutputCreated('pmf_lab', 'pmf_decision_report', { artifact_id: entry.id, decision: entry.verdict, evidence_grade: record.evidenceGrade, signal_count: people });
    const saved = await upsertJourneyOutcome({
      userId, tool: 'pmf_lab', artifactType: 'pmf_decision_report', artifactId: entry.id, status: 'ready',
      completionScore: entry.is_firm ? 100 : 80, validationContextId: current.validationContextId, handoffId: current.originatingHandoffId ?? null,
      artifactVersion: entry.created_at,
      qualityChecks: { report_generated: true, decision_present: true, decision: entry.verdict, decision_grade: entry.is_firm === true },
      evidenceManifest: createJourneyEvidenceManifest([{
        sourceId: `pmf:${entry.id}:conversations`, sourceType: 'customer_interview', version: record.rulesVersion ?? '1', capturedAt: entry.created_at,
        confidence: entry.confidence_level === 'high' ? 0.9 : entry.confidence_level === 'medium' ? 0.7 : 0.5, provenance: 'pmf_evidence_items',
        label: `${people} customer conversations`, verificationMode: 'founder_reported',
      }], entry.created_at),
    });
    const outcomeId = (saved.outcome as { id?: string } | null)?.id;
    if (entry.verdict === 'build' && entry.is_firm) fireJourneyUpgradePrompt('starter_pmf_complete');
    if (entry.verdict === 'build' && entry.is_firm && outcomeId && ['ready', 'verified'].includes(saved.evaluation.status)) {
      await createJourneyHandoff({
        sourceOutcomeId: outcomeId, destinationTool: 'mvp_builder', idempotencyKey: `pmf:${entry.id}:mvp`,
        payload: {
          validationContextId: current.validationContextId, icpAnalysisId: current.icpAnalysisId ?? null, demoProjectId: current.demoProjectId ?? null,
          demoId: current.demoId ?? null, surveyId: current.surveyId ?? null, sourceArtifactId: entry.id, sourceArtifactVersion: entry.created_at,
          decision: entry.verdict, evidenceGrade: record.evidenceGrade,
          destinationRoute: `/mvp-builder?pmf=${encodeURIComponent(entry.id)}&context=${encodeURIComponent(current.validationContextId)}`,
        },
      });
    }
    void ensureMentorDemandNotification(userId, 'validation', { pmfVerdict: entry.verdict, summaryInsight: record.summaryInsight });
    await syncPmfDecisionAction({
      analysisId: entry.id, decision: entry.verdict, firm: entry.is_firm === true, focus: record.focus ?? null,
      nextExperiment: record.nextExperiment, validationContextId: current.validationContextId, icpAnalysisId: current.icpAnalysisId,
    });
  }, [fireJourneyUpgradePrompt, userId]);

  /** Saves a history entry when something changed. The page already shows the same answer. */
  const recordVerdict = useCallback(async (causeInterviewId: string | null = null) => {
    const current = scopeRef.current;
    if (!current) return null;
    const { validationContextId, originatingHandoffId, demoProjectId, demoId, surveyId } = current;
    setSyncFailed(false);
    try {
      const answer = await api.decide(validationContextId, causeInterviewId, { originatingHandoffId, demoProjectId, demoId, surveyId });
      if (answer.entry && scopeRef.current?.validationContextId === validationContextId) {
        const entry = answer.entry;
        setHistory((rows) => [entry, ...rows.filter((row) => row.id !== entry.id)]);
        if (answer.saved || failedEntry.current === entry.id) {
          failedEntry.current = entry.id;
          await carryForward(entry, answer.result.targetPeople, answer.previousVerdict ?? null);
          failedEntry.current = null;
        } else if (entry.verdict !== 'none') await syncPmfDecisionAction({
          analysisId: entry.id, decision: entry.verdict, firm: entry.is_firm === true, focus: entry.analysis_data.focus ?? null,
          nextExperiment: entry.analysis_data.nextExperiment, validationContextId, icpAnalysisId: current.icpAnalysisId,
        });
      }
      return answer;
    } catch (error) {
      if (scopeRef.current?.validationContextId === validationContextId) setSyncFailed(true);
      console.warn('PMF workspace refresh failed', error);
      return null;
    }
  }, [carryForward]);

  useEffect(() => {
    if (!reconcile.current || status !== 'ready' || loadedFor.current !== contextId) return;
    reconcile.current = false;
    const previous = history[0]?.analysis_data;
    if (setup && (previous || view.result.verdict !== 'none') &&
        (previous?.signature !== verdictSignature(view.result) || previous.evidenceSignalCount !== view.result.targetPeople
          || (previous.revision ?? 1) !== (setup.revision ?? 1))) void recordVerdict();
  }, [contextId, history, recordVerdict, setup, status, view]);

  const assertCurrent = (id: string) => {
    if (scopeRef.current?.validationContextId !== id) throw new Error('Idea changed. Reopen it to see your changes.');
  };

  const need = () => { if (!userId || !contextId) throw new Error('Sign in and choose an idea first.'); return { userId, contextId }; };
  const keepRead = (read: api.ReadResult) => {
    if (read.interview) setConversations((rows) => upsert(rows, [read.interview]));
    setItems((rows) => upsert(rows, read.items));
    if (read.interview) setReadable((ids) => new Set(ids).add(read.interview.id));
  };

  return {
    syncFailed, status, setup, claims, conversations, items, eligible, history, readable, view, reload, recordVerdict,
    saveSetup: async (next: PmfSetup, nextClaims: Claim[], sameTest = false) => {
      const ids = need();
      const saved = await api.saveSetup(ids.contextId, next, nextClaims, sameTest);
      assertCurrent(ids.contextId);
      setSetup(saved.setup); setClaims(saved.claims);
      await recordVerdict();
      captureEvent(saved.firstTime ? 'pmf_claims_confirmed' : 'pmf_claims_edited', { groups: saved.setup.groups.length });
    },
    earlierTests: async () => { const ids = need(); return api.loadEarlierTests(ids.userId, ids.contextId); },
    restoreTest: async (revision: number) => {
      const ids = need();
      const saved = await api.restoreTest(ids.contextId, revision, setup?.revision ?? 1);
      assertCurrent(ids.contextId);
      setSetup(saved.setup); setClaims(saved.claims);
      await recordVerdict();
      captureEvent('pmf_test_restored', { revision });
    },
    /** An empty note stops sharing. */
    shareNote: async (analysisId: string, note: string) => {
      const ids = need();
      const { entry } = await api.shareNote(ids.contextId, analysisId, note);
      assertCurrent(ids.contextId);
      setHistory((rows) => [entry, ...rows.filter((row) => row.id !== entry.id)]);
      captureEvent('pmf_note_shared', { shared: Boolean(note.trim()), decision: entry.verdict });
    },
    addConversation: async (input: Parameters<typeof api.addConversation>[1]) => {
      const ids = need();
      const read = await api.addConversation(ids.contextId, input);
      assertCurrent(ids.contextId);
      keepRead(read);
      captureEvent('pmf_conversation_added', { kind: input.kind, found_through: input.person.foundThrough, suggested: read.items.length, quoted: read.items.filter((item) => item.origin === 'they_said').length, conversation_number: conversations.length + 1 });
      trackPrebuildLineageEvent('prebuild_evidence_collected', { validationContextId: ids.contextId, handoffId: scope?.originatingHandoffId, destinationTool: 'pmf_lab', artifactId: read.interview.id, evidenceType: 'founder_reported_interview' });
      return read;
    },
    readAgain: async (interviewId: string, fromPart = 0) => {
      const ids = need();
      const read = await api.readAgain(ids.contextId, interviewId, fromPart);
      if (fromPart === 0 && read.readParts > 0) setItems((rows) => rows.filter((row) => row.interview_id !== interviewId || row.status !== 'suggested'));
      assertCurrent(ids.contextId);
      keepRead(read);
      return read;
    },
    updatePerson: async (interviewId: string, person: api.ConversationPerson) => {
      const ids = need();
      const { interview } = await api.updatePerson(ids.contextId, interviewId, person);
      assertCurrent(ids.contextId);
      setConversations((rows) => upsert(rows, [interview]));
      await recordVerdict(interviewId);
    },
    reviewItems: async (interviewId: string, edits: api.ItemEdit[]) => {
      const ids = need();
      const saved = await api.updateItems(ids.userId, edits);
      assertCurrent(ids.contextId);
      setItems((rows) => upsert(rows, saved));
      captureEvent('pmf_findings_reviewed', { accepted: saved.filter((item) => item.status === 'accepted').length, rejected: saved.filter((item) => item.status === 'rejected').length, quoted: saved.filter((item) => item.status === 'accepted' && item.origin === 'they_said').length });
      return recordVerdict(interviewId);
    },
    addItem: async (interviewId: string, item: Parameters<typeof api.addItem>[3]) => {
      const ids = need();
      // Manual notes also go through review.
      const saved = await api.addItem(ids.userId, ids.contextId, interviewId, item);
      assertCurrent(ids.contextId);
      setItems((rows) => upsert(rows, [saved]));
    },
    deleteConversation: async (interviewId: string) => {
      const ids = need();
      await api.deleteConversation(ids.userId, interviewId);
      assertCurrent(ids.contextId);
      setConversations((rows) => rows.filter((row) => row.id !== interviewId));
      setItems((rows) => rows.filter((row) => row.interview_id !== interviewId));
      await recordVerdict();
    },
    deleteTranscript: async (interviewId: string) => {
      await api.deleteTranscript(need().userId, interviewId);
      setReadable((ids) => { const next = new Set(ids); next.delete(interviewId); return next; });
    },
    loadTranscript: (interviewId: string) => api.loadTranscript(need().userId, interviewId),
    focusOn: async (name: string) => {
      const ids = need();
      await api.keepOnlyGroup(ids.userId, conversations, name);
      if (setup) { const saved = await api.saveSetup(ids.contextId, { ...setup, groups: [name] }, claims); setSetup(saved.setup); setClaims(saved.claims); }
      captureEvent('pmf_group_focused', { groups_before: setup?.groups.length ?? 0 });
      await reload();
    },
  };
}

export type PmfDecision = ReturnType<typeof usePmfDecision>;
