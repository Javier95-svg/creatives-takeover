import { getSessionSafely } from '@/integrations/supabase/auth';
import { validateHomeActions, type PulseHomeAction } from '@/lib/pulseHome';
import { validatePulseRetrievalSources, validatePulseSources, type PulseRetrievalReference, type PulseSourceReference } from '@/lib/pulseSources';
import { parseCommitmentCheck, parseMemorySuggestions, type CommitmentCheck, type MemorySuggestion } from '@/lib/pulseMemory';
import { parseTaskSuggestions, type TaskSuggestion } from '@/lib/pulseActions';
import { readNextAction, type PulseNextAction } from '@/lib/pulseNextAction';
import type { PulseToolState } from '@/lib/pulseToolState';

const CONTEXT_CHANGED = 'Your Pulse context changed. Refresh the page to continue in the correct conversation.';

/** The browser's IANA timezone, so "today" on the server matches the Dashboard's. */
function browserTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

// Pulse Home uses the existing Pulse endpoint, with a durable turn identifier
// and explicit errors instead of silently treating partial streams as success.
export async function streamPulseHome(input: {
  sessionId: string; turnId: string; message: string; projectId: string | null;
  signal: AbortSignal; onText: (text: string) => void; onActions: (actions: PulseHomeAction[]) => void;
  onContext?: (unavailableSources: string[]) => void;
  onSources?: (sources: PulseSourceReference[]) => void;
  onRetrievedSources?: (sources: PulseRetrievalReference[]) => void;
  onMemorySuggestions?: (suggestions: MemorySuggestion[]) => void;
  onCommitmentCheck?: (commitment: CommitmentCheck) => void;
  onTaskSuggestions?: (tasks: TaskSuggestion[]) => void;
  onNextAction?: (nextAction: PulseNextAction) => void;
  surface?: 'pulse_home' | 'pulse_widget'; pagePath?: string;
  /** The open tool's state summary (widget only); the server validates it. */
  toolState?: PulseToolState | null;
  /** The key of the Dashboard action on screen (Pulse Home); the server re-reads the action itself. */
  dashboardActionKey?: string | null;
  /** What Pulse is doing before its first words ("Reading your project…", "Thinking…"). */
  onStatus?: (text: string) => void;
}) {
  const session = await getSessionSafely();
  if (!session) throw new Error('Please sign in again to continue.');
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chatbot-streaming`, {
    method: 'POST', signal: input.signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, 'Idempotency-Key': input.turnId },
    body: JSON.stringify({ surface: input.surface ?? 'pulse_home', chatMode: 'pulse', sessionId: input.sessionId, turnId: input.turnId, message: input.message, projectId: input.projectId, pagePath: input.pagePath, toolState: input.toolState ?? undefined,
      timezone: browserTimezone(), dashboardActionKey: input.dashboardActionKey ?? undefined }),
  });
  if (!response.ok || !response.body) throw new Error(response.status === 401 ? 'Please sign in again to continue.' : response.status === 409 ? CONTEXT_CHANGED : 'Pulse could not load this conversation and its context. Your message is ready to retry.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let complete = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') continue;
        const event = JSON.parse(raw);
        // Failures after the stream opened carry the HTTP status they used to have.
        if (event.type === 'error') throw new Error(event.status === 409 ? CONTEXT_CHANGED : event.status === 401 ? 'Please sign in again to continue.' : event.error || 'Pulse was interrupted. Please retry.');
        if (event.type === 'status' && typeof event.text === 'string') input.onStatus?.(event.text.slice(0, 80));
        if (event.type === 'delta' && typeof event.content === 'string') input.onText(event.content);
        if (event.type === 'recommendations') input.onActions(validateHomeActions(event.actions));
        if (event.type === 'sources') input.onSources?.(validatePulseSources(event.sources));
        if (event.type === 'retrieved_sources') input.onRetrievedSources?.(validatePulseRetrievalSources(event.sources));
        if (event.type === 'context' && Array.isArray(event.unavailableSources)) input.onContext?.(event.unavailableSources.filter((value: unknown): value is string => typeof value === 'string'));
        if (event.type === 'memory_suggestions') { const suggestions = parseMemorySuggestions(event.suggestions); if (suggestions.length) input.onMemorySuggestions?.(suggestions); }
        if (event.type === 'commitment_check') { const commitment = parseCommitmentCheck(event.commitment); if (commitment) input.onCommitmentCheck?.(commitment); }
        if (event.type === 'task_suggestions') { const tasks = parseTaskSuggestions(event.tasks); if (tasks.length) input.onTaskSuggestions?.(tasks); }
        if (event.type === 'next_action') { const nextAction = readNextAction(event.nextAction); if (nextAction) input.onNextAction?.(nextAction); }
        if (event.type === 'complete') complete = true;
      }
      if (done) break;
    }
    if (!complete) throw new Error('The response was interrupted. Retry to finish this message.');
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
