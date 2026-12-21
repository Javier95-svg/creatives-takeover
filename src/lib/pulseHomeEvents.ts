import { validateHomeActions, type PulseHomeAction } from './pulseHome.ts';
import { validatePulseRetrievalSources, validatePulseSources, type PulseRetrievalReference, type PulseSourceReference } from './pulseSources.ts';
import { parseCommitmentCheck, parseMemorySuggestions, type CommitmentCheck, type MemorySuggestion } from './pulseMemory.ts';
import { parseTaskSuggestions, type TaskSuggestion } from './pulseActions.ts';
import { readNextAction, type PulseNextAction } from './pulseNextAction.ts';
import { readPulseProgress, type PulseProgress } from './pulseProgress.ts';

export const PULSE_CONTEXT_CHANGED = 'Your Pulse context changed. Refresh the page to continue in the correct conversation.';

export interface PulseHomeEventHandlers {
  onText: (text: string) => void; onActions: (actions: PulseHomeAction[]) => void;
  onContext?: (unavailableSources: string[]) => void;
  onSources?: (sources: PulseSourceReference[]) => void;
  onRetrievedSources?: (sources: PulseRetrievalReference[]) => void;
  onMemorySuggestions?: (suggestions: MemorySuggestion[]) => void;
  onCommitmentCheck?: (commitment: CommitmentCheck) => void;
  onTaskSuggestions?: (tasks: TaskSuggestion[]) => void;
  onNextAction?: (nextAction: PulseNextAction) => void;
  /** The answer is saved: the composer can be used again while memory and task chips are still on their way. */
  onComplete?: () => void;
  /** What Pulse is doing before its first words ("Reading your project…"), with its phase when the server sends one. */
  onStatus?: (text: string, progress?: PulseProgress) => void;
}

/**
 * Reads a Pulse turn's server-sent events. A stream that ends before "complete"
 * is an error, never a silent success. After "complete" the answer is saved and
 * only optional chips (memories, tasks) can follow, so a later error or a
 * dropped connection costs those chips, not the answer.
 */
export async function readPulseHomeEvents(body: ReadableStream<Uint8Array>, input: PulseHomeEventHandlers): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let complete = false;
  try {
    while (true) {
      let read: ReadableStreamReadResult<Uint8Array>;
      try { read = await reader.read(); } catch (error) { if (complete) break; throw error; }
      const { value, done } = read;
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') continue;
        const event = JSON.parse(raw);
        if (event.type === 'error' && complete) continue;
        // Failures after the stream opened carry the HTTP status they used to have.
        if (event.type === 'error') throw new Error(event.status === 409 ? PULSE_CONTEXT_CHANGED : event.status === 401 ? 'Please sign in again to continue.' : event.error || 'Pulse was interrupted. Please retry.');
        if (event.type === 'status' && typeof event.text === 'string') input.onStatus?.(event.text.slice(0, 80), readPulseProgress(event) ?? undefined);
        if (event.type === 'delta' && typeof event.content === 'string') input.onText(event.content);
        if (event.type === 'recommendations') input.onActions(validateHomeActions(event.actions));
        if (event.type === 'sources') input.onSources?.(validatePulseSources(event.sources));
        if (event.type === 'retrieved_sources') input.onRetrievedSources?.(validatePulseRetrievalSources(event.sources));
        if (event.type === 'context' && Array.isArray(event.unavailableSources)) input.onContext?.(event.unavailableSources.filter((value: unknown): value is string => typeof value === 'string'));
        if (event.type === 'memory_suggestions') { const suggestions = parseMemorySuggestions(event.suggestions); if (suggestions.length) input.onMemorySuggestions?.(suggestions); }
        if (event.type === 'commitment_check') { const commitment = parseCommitmentCheck(event.commitment); if (commitment) input.onCommitmentCheck?.(commitment); }
        if (event.type === 'task_suggestions') { const tasks = parseTaskSuggestions(event.tasks); if (tasks.length) input.onTaskSuggestions?.(tasks); }
        if (event.type === 'next_action') { const nextAction = readNextAction(event.nextAction); if (nextAction) input.onNextAction?.(nextAction); }
        if (event.type === 'complete' && !complete) { complete = true; input.onComplete?.(); }
      }
      if (done) break;
    }
    if (!complete) throw new Error('The response was interrupted. Retry to finish this message.');
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
