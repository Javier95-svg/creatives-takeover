import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { DashboardDataProvider, useDashboardData } from '@/contexts/DashboardDataContext';
import { useStartupCommandCenter } from '@/hooks/useStartupCommandCenter';
import { useAssignedStage } from '@/hooks/useAssignedStage';
import { useProjects } from '@/hooks/useProjects';
import { useAccountContext } from '@/hooks/useAccountContext';
import { useAccountHomeDigest } from '@/hooks/useAccountHomeDigest';
import { personaChips, personaFocus, personaHome, personaInterestSummary } from '@/lib/personaHome';
import { pulseScope, type PulseScope } from '@/lib/pulseScope';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { defaultChatName, savedChatName } from '@/lib/pulseConversationPreview';
import { homePriorities, validateHomeActions, type PulseHomeConcept, type PulseHomeMessage } from '@/lib/pulseHome';
import { streamPulseHome } from '@/services/pulseHomeStream';
import { getDashboardTool } from '@/config/dashboardToolRegistry';
import { PulseHomeView } from './PulseHomeView';
import { PulseAnswerFeedback } from './PulseAnswerFeedback';
import { PulseCommitmentCheck } from './PulseCommitmentCheck';
import { PulseInsights } from './PulseInsights';
import { BuilderPath } from './BuilderPath';
import { ProjectSetupCard } from './ProjectSetupCard';
import { FounderIdStartCard } from './FounderIdStartCard';
import type { FounderIdCardSlot } from '@/lib/founderIdCompletion';
import { PulseMemoryChips } from './PulseMemoryChips';
import { PulseTaskChips } from './PulseTaskChips';
import { PulseNextActionCard } from './PulseNextActionCard';
import { PulseMemoryPanel } from './PulseMemoryPanel';
import { parseTaskSuggestions } from '@/lib/pulseActions';
import { takePulseComposerSeed } from '@/lib/pulseComposerSeed';
import { readNextAction } from '@/lib/pulseNextAction';
import { PulseConversations, type PulseConversationSummary } from './PulseConversations';
import { parseCommitmentCheck, parseMemorySuggestions } from '@/lib/pulseMemory';
import { enterWorkspaceRoute } from '@/lib/workspaceNavigation';
import { captureEvent, trackPulseInvestorProfileClicked } from '@/lib/analytics';
import { trackInvestorCards } from '@/lib/pulseInvestorTracking';
import { pulseSourceNotice, validatePulseRetrievalSources, validatePulseSources } from '@/lib/pulseSources';
import { trackPulseMentorClicked, trackPulseSourceOpened } from '@/lib/pulseMentorTracking';

// Explicit schema keeps these queries typed against the generated public tables.
const homeDb = supabase.schema('public');

function LiveConversation({ concept, scope }: { concept: PulseHomeConcept; scope: PulseScope }) {
  const { user } = useAuth();
  const userId = user!.id;
  // A question another page handed over (e.g. the saved ICP draft): read once.
  const [composerSeed, setComposerSeed] = useState<string | null>(null);
  useEffect(() => {
    const seed = takePulseComposerSeed(userId);
    if (seed) setComposerSeed(seed);
  }, [userId]);
  const dashboard = useDashboardData();
  const startup = useStartupCommandCenter();
  const projects = useProjects();
  // The stage the onboarding quiz placed them in, which is what the badge names.
  const assignedStage = useAssignedStage();
  const founderPriorities = useMemo(() => homePriorities(dashboard.snapshot, dashboard.primaryAction, key => getDashboardTool(key)?.route), [dashboard.snapshot, dashboard.primaryAction]);
  // A mentor, marketplace member or investor gets their own home. Founders and
  // builders resolve to null here, which is the signal to change nothing.
  const { userType, awaitingReview, roleProfile } = useAccountContext();
  const persona = personaHome(userType);
  const personaInterest = personaInterestSummary(userType, roleProfile);
  const { digest } = useAccountHomeDigest();
  const chips = useMemo(() => (persona ? personaChips(persona, digest) : []), [persona, digest]);
  const priorities = useMemo(
    () => (persona ? personaFocus(persona, digest, awaitingReview) : founderPriorities),
    [persona, digest, awaitingReview, founderPriorities],
  );
  const [messages, setMessages] = useState<PulseHomeMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  // "Save this chat": kept at the top of Conversations (business_context.savedAt).
  const [saved, setSaved] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const saving = useRef(false);
  const [loading, setLoading] = useState(true);
  const [historyReady, setHistoryReady] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [contextNotice, setContextNotice] = useState('');
  // Bumped when a turn finishes, so the Conversations count follows along.
  const [historyVersion, setHistoryVersion] = useState(0);
  // One card per visit: once the Founder ID card shows, Project Setup's card waits until the next visit.
  const [founderIdCard, setFounderIdCard] = useState<FounderIdCardSlot>('loading');
  const holdFounderIdSlot = useCallback((slot: 'shown' | 'hidden') => setFounderIdCard(current => (current === 'shown' ? current : slot)), []);
  const pending = useRef<{ text: string; turnId: string } | null>(null);
  const retryAction = useRef<'restore' | 'send' | 'new'>('restore');
  const controller = useRef<AbortController | null>(null);
  const storageRequests = useRef(new AbortController());
  const alive = useRef(true);
  const busy = useRef(false);
  // The turn that owns the composer; an earlier turn may still be receiving chips.
  const activeTurn = useRef<string | null>(null);
  const refreshContext = useRef(() => {});
  refreshContext.current = () => { void startup.refresh(); void dashboard.refresh(); };

  useEffect(() => {
    alive.current = true;
    storageRequests.current = new AbortController();
    // Returning to the tab fires both focus and visibilitychange; refresh at most
    // once a minute, quietly in the background, so the page does not keep reloading.
    let lastRefresh = Date.now();
    const refresh = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 60_000) return;
      lastRefresh = Date.now();
      refreshContext.current();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { alive.current = false; controller.current?.abort(); storageRequests.current.abort(); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  const createConversation = async () => {
    const nextSession = crypto.randomUUID();
    const { error } = await homeDb.from('chatbot_conversations').insert({ user_id: user!.id, session_id: nextSession, chat_mode: 'freeform', purpose: 'pulse_home', business_context: { pulseScope: { ...scope } } }).abortSignal(storageRequests.current.signal);
    if (error) throw new Error('Conversation storage is unavailable. Apply the Pulse Home migration and try again.');
    return nextSession;
  };

  // Shows one saved conversation with its full history, and flags a turn that
  // never got its answer so the founder can retry it.
  const loadHistory = useCallback(async (conversation: { id: string; session_id: string; saved?: boolean; savedName?: string | null }) => {
    const { data, error: messageError } = await homeDb.from('chatbot_messages').select('id, role, content, metadata').eq('conversation_id', conversation.id).order('created_at', { ascending: false }).limit(100).abortSignal(storageRequests.current.signal);
    if (messageError) throw messageError;
    if (!alive.current) return;
    setSessionId(conversation.session_id);
    setSaved(Boolean(conversation.saved));
    setSavedName(conversation.saved ? conversation.savedName ?? null : null);
    setHistoryReady(true);
    const history = [...(data ?? [])].reverse().filter(row => row.role === 'user' || row.role === 'assistant').map(row => {
      const metadata = row.metadata as Record<string, unknown> | null;
      return { id: metadata?.homeTurnId ? `${metadata.homeTurnId}:${row.role}` : row.id, role: row.role as 'user' | 'assistant', content: row.content, actions: validateHomeActions(metadata?.homeActions), sources: validatePulseSources(metadata?.contextSources), retrievedSources: validatePulseRetrievalSources(metadata?.retrievalSources),
        memorySuggestions: parseMemorySuggestions(metadata?.memorySuggestions), commitmentCheck: parseCommitmentCheck(metadata?.commitmentCheck),
        taskSuggestions: parseTaskSuggestions(metadata?.taskSuggestions), nextAction: readNextAction(metadata?.nextAction) };
    });
    setMessages(history);
    const last = data?.[0];
    if (last?.role === 'user') {
      const turnId = (last.metadata as Record<string, unknown> | null)?.homeTurnId;
      if (typeof turnId === 'string') { pending.current = { text: last.content, turnId }; retryAction.current = 'send'; setError('Your last response did not finish. Retry to continue.'); }
    }
  }, []);

  const restore = useCallback(async () => {
    const started = performance.now();
    let outcome = 'success';
    retryAction.current = 'restore';
    setLoading(true); setError(''); setHistoryReady(false); pending.current = null;
    try {
      // The most recently active conversation, so one reopened from the history stays open.
      const { data: conversation, error } = await homeDb.from('chatbot_conversations').select('id, session_id, business_context').eq('user_id', userId).eq('purpose', 'pulse_home').contains('business_context', { pulseScope: { ...scope } }).or('business_context->pulseScope->>channel.is.null,business_context->pulseScope->>channel.eq.home').order('updated_at', { ascending: false }).limit(1).abortSignal(storageRequests.current.signal).maybeSingle();
      if (error) throw error;
      if (!conversation) { if (alive.current) { setSessionId(null); setMessages([]); setHistoryReady(true); } return; }
      await loadHistory({ id: conversation.id, session_id: conversation.session_id, saved: typeof (conversation.business_context as { savedAt?: unknown } | null)?.savedAt === 'string', savedName: savedChatName(conversation.business_context) });
    } catch {
      outcome = 'failure';
      if (alive.current) setError('Could not restore your conversation. Check the connection and Pulse Home migration, then retry.');
    } finally { if (alive.current) { setLoading(false); captureEvent('pulse_home_operation', { operation: 'restore', outcome, duration_ms: Math.round(performance.now() - started), workspace_version: 'founder-guide-v1' }); } }
  }, [userId, scope, loadHistory]);
  useEffect(() => { void restore(); }, [restore]); // Account/project changes remount and abort the previous scope.

  const send = async (text: string, retry = false) => {
    if (busy.current || loading || !historyReady) return;
    const started = performance.now();
    let outcome = 'success';
    busy.current = true; setStreaming(true); setError('');
    retryAction.current = 'send';
    const turn = retry && pending.current ? pending.current : { text, turnId: crypto.randomUUID() };
    pending.current = turn;
    const assistantId = `${turn.turnId}:assistant`;
    activeTurn.current = turn.turnId;
    // The composer is freed once the answer is saved ("complete"), not when the
    // stream closes: the memory and task read after it took 7-10 s (2026-12-21).
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (activeTurn.current !== turn.turnId) return;
      busy.current = false;
      if (alive.current) setStreaming(false);
    };
    try {
      const id = sessionId ?? await createConversation();
      if (!alive.current) return;
      setSessionId(id);
      setMessages(previous => [...previous.filter(message => message.id !== assistantId), ...(!previous.some(message => message.id === `${turn.turnId}:user`) ? [{ id: `${turn.turnId}:user`, role: 'user' as const, content: turn.text }] : []), { id: assistantId, role: 'assistant', content: '' }]);
      controller.current = new AbortController();
      await streamPulseHome({ sessionId: id, turnId: turn.turnId, message: turn.text, signal: controller.current.signal, projectId: scope.projectId,
        dashboardActionKey: dashboard.primaryAction?.key ?? null,
        onStatus: (status, progress) => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, status, progress } : message)); },
        onContext: unavailable => { if (alive.current) setContextNotice(unavailable.length ? 'Some saved context is unavailable. Pulse will identify gaps rather than guess.' : ''); },
        onSources: sources => { if (alive.current) { setContextNotice(pulseSourceNotice(sources)); setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, sources } : message)); } },
        onRetrievedSources: retrievedSources => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, retrievedSources } : message)); },
        onText: chunk => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, content: message.content + chunk } : message)); },
        onActions: actions => {
          if (!alive.current) return;
          setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, actions } : message));
          trackInvestorCards(actions, 'home');
        },
        onMemorySuggestions: memorySuggestions => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, memorySuggestions } : message)); },
        onTaskSuggestions: taskSuggestions => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, taskSuggestions } : message)); },
        onNextAction: nextAction => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, nextAction } : message)); },
        onCommitmentCheck: commitmentCheck => { if (alive.current) setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, commitmentCheck } : message)); },
        onComplete: () => { if (pending.current === turn) pending.current = null; release(); },
      });
      if (pending.current === turn) pending.current = null;
    } catch (error) {
      outcome = 'failure';
      if (alive.current) setError(error instanceof Error ? error.message : 'Pulse was interrupted. Please retry.');
    } finally { release(); if (alive.current) { setHistoryVersion(version => version + 1); captureEvent('pulse_home_operation', { operation: 'stream', outcome, retry, duration_ms: Math.round(performance.now() - started), workspace_version: 'founder-guide-v1' }); } }
  };

  const newConversation = async () => {
    if (busy.current) return;
    busy.current = true; setLoading(true); setError('');
    retryAction.current = 'new';
    try { const id = await createConversation(); if (alive.current) { setSessionId(id); setSaved(false); setSavedName(null); setMessages([]); setHistoryReady(true); pending.current = null; } }
    catch (error) { if (alive.current) setError(error instanceof Error ? error.message : 'Could not start a conversation.'); }
    finally { busy.current = false; if (alive.current) setLoading(false); }
  };
  // Reopens a saved conversation from the history, in place of the current one.
  const openConversation = async (conversation: PulseConversationSummary) => {
    if (busy.current) return false;
    busy.current = true; setLoading(true); setError(''); pending.current = null;
    try { await loadHistory({ id: conversation.id, session_id: conversation.sessionId, saved: conversation.saved, savedName: conversation.savedName }); return true; }
    catch { return false; }
    finally { busy.current = false; if (alive.current) setLoading(false); }
  };
  // Deleting the open conversation returns to the home; the next message starts a new one.
  const conversationDeleted = (conversation: PulseConversationSummary) => {
    if (conversation.sessionId !== sessionId) return;
    setSessionId(null); setSaved(false); setSavedName(null); setMessages([]); setError(''); pending.current = null;
  };
  // Every conversation is stored already; saving pins it to the top of
  // Conversations under a name the founder chooses, so it is easy to find.
  const writeSaved = async (name: string | null) => {
    if (!sessionId || saving.current) return false;
    saving.current = true;
    try {
      const owned = { session_id: sessionId, user_id: userId, purpose: 'pulse_home' };
      const { data: row, error: readError } = await homeDb.from('chatbot_conversations').select('business_context').match(owned).maybeSingle();
      if (readError || !row) throw new Error('unavailable');
      // pulseScope is kept as it is: the database refuses any change to it.
      const context = { ...((row.business_context as Record<string, unknown> | null) ?? {}) };
      if (name) { context.savedAt = typeof context.savedAt === 'string' ? context.savedAt : new Date().toISOString(); context.savedTitle = name; }
      else { delete context.savedAt; delete context.savedTitle; }
      const { data, error: saveError } = await homeDb.from('chatbot_conversations').update({ business_context: context as Json }).match(owned).select('id');
      if (saveError || !data?.length) throw new Error('refused');
      if (alive.current) { setSaved(Boolean(name)); setSavedName(name); setHistoryVersion(version => version + 1); }
      toast.success(name ? (saved ? 'Chat renamed.' : 'Chat saved. Find it at the top of Conversations.') : 'Removed from saved chats.');
      captureEvent('pulse_conversation_saved', { surface: 'home', saved: Boolean(name), renamed: Boolean(name) && saved });
      return true;
    } catch {
      toast.error(name ? 'This chat could not be saved. Please retry.' : 'This chat could not be unsaved. Please retry.');
      return false;
    } finally { saving.current = false; }
  };
  const firstQuestion = messages.find(message => message.role === 'user')?.content ?? '';

  // Memory, follow-ups and "Pulse noticed" are for founders and builders.
  const founderHome = !persona;
  const displayName = dashboard.snapshot?.profile?.fullName || user?.user_metadata?.full_name || '';
  return <PulseHomeView concept={concept} name={String(displayName).trim().split(/\s+/)[0] || undefined} stage={persona ? undefined : dashboard.snapshot?.journey.currentStage}
    persona={persona} personaChips={chips} personaInterest={personaInterest}
    projectName={persona ? null : projects.activeProject?.title} assignedStage={persona ? null : assignedStage} priorities={priorities} messages={messages}
    accountType={userType === 'founder' || userType === 'builder' ? userType : null}
    loading={loading || dashboard.isLoading || startup.loading} streaming={streaming} error={error}
    unavailable={!loading && !historyReady ? 'Conversation history is unavailable. Retry before continuing.' : undefined}
    contextNotice={contextNotice || (startup.error || dashboard.error ? 'Some saved context is unavailable. Pulse will ask rather than guess.' : undefined)}
    renderNextAction={(message, turnId) => founderHome && message.nextAction
      ? <PulseNextActionCard nextAction={message.nextAction} turnId={turnId} projectId={scope.projectId} surface="home" onOpenTool={enterWorkspaceRoute} /> : null}
    renderAnswerFooter={(message, turnId) => <>
      {message.commitmentCheck && founderHome && <PulseCommitmentCheck commitment={message.commitmentCheck} surface="home" />}
      {message.memorySuggestions?.length && founderHome ? <PulseMemoryChips suggestions={message.memorySuggestions} projectId={scope.projectId} turnId={turnId} surface="home" /> : null}
      {message.taskSuggestions?.length && founderHome ? <PulseTaskChips suggestions={message.taskSuggestions} turnId={turnId} surface="home" /> : null}
      {sessionId && <PulseAnswerFeedback sessionId={sessionId} turnId={turnId} surface="home" />}
    </>}
    composerSeed={composerSeed}
    composerExtras={<>
      <PulseConversations userId={userId} scope={scope} currentSessionId={sessionId} refreshKey={historyVersion} disabled={streaming}
        onOpen={openConversation} onDeleted={conversationDeleted} />
      {founderHome && <PulseMemoryPanel projectId={scope.projectId} />}
    </>}
    homeExtras={founderHome && historyReady ? <>
      {/* Builders see which three tools matter first, and the next one. */}
      {userType === 'builder' && <BuilderPath navigate={enterWorkspaceRoute} />}
      {/* Founders bring their existing project in once: their first week, then visits the Founder ID card leaves free. */}
      {userType === 'founder' && <ProjectSetupCard navigate={enterWorkspaceRoute} founderIdCard={founderIdCard} />}
      {/* Both, once there is something to say: the first Founder ID update. */}
      <FounderIdStartCard userType={userType} projectId={scope.projectId} navigate={enterWorkspaceRoute} onSlot={holdFounderIdSlot} />
      <PulseInsights projectId={scope.projectId} onAsk={text => { void send(text); }} navigate={enterWorkspaceRoute} />
    </> : undefined}
    onInvestorClick={(action, rank) => trackPulseInvestorProfileClicked({ surface: 'home', investor_id: action.id, rank, is_pro: !action.locked })}
    onMentorClick={(action, rank, turnId) => trackPulseMentorClicked(action.id, turnId, 'home', rank)}
    onSourceClick={action => trackPulseSourceOpened(action.kind, action.id, 'home')}
    onSend={text => { void send(text); }} onNew={() => { void newConversation(); }} saved={saved} saveName={savedName ?? defaultChatName(firstQuestion)}
    onSave={sessionId ? name => writeSaved(name) : undefined} onUnsave={() => writeSaved(null)} onRetry={() => {
      if (retryAction.current === 'new') void newConversation();
      else if (retryAction.current === 'send' && pending.current) void send(pending.current.text, true);
      else void restore();
    }} />;
}

function ScopedConversation({ concept }: { concept: PulseHomeConcept }) {
  const { user } = useAuth();
  const account = useAccountContext();
  const projects = useProjects();
  const projectRequired = account.userType === 'founder' || account.userType === 'builder';
  const scope = useMemo(() => pulseScope(account.userType, projects.activeProjectId), [account.userType, projects.activeProjectId]);
  if (account.isLoading || (projectRequired && projects.isLoading)) return <PulseHomeView concept={concept} loading />;
  if (account.isError || (projectRequired && projects.error)) return <PulseHomeView concept={concept} unavailable="Your account or project could not be loaded. Refresh the page to retry." />;
  return <LiveConversation key={`${user!.id}:${scope.userType}:${scope.projectId ?? 'account'}`} concept={concept} scope={scope} />;
}

export default function PulseHomeLive({ concept }: { concept: PulseHomeConcept }) {
  const { user, loading } = useAuth();
  if (loading) return <PulseHomeView concept={concept} loading />;
  if (!user) return <PulseHomeView concept={concept} unavailable="Sign in to talk to Pulse and load your saved priorities." />;
  return <DashboardDataProvider key={user.id}><ScopedConversation concept={concept} /></DashboardDataProvider>;
}
