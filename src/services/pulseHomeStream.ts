import { withVisitorCountry } from '@/lib/visitorCountry';
import { getSessionSafely } from '@/integrations/supabase/auth';
import { PULSE_CONTEXT_CHANGED as CONTEXT_CHANGED, readPulseHomeEvents, type PulseHomeEventHandlers } from '@/lib/pulseHomeEvents';
import type { PulseToolState } from '@/lib/pulseToolState';

/** The browser's IANA timezone, so "today" on the server matches the Dashboard's. */
function browserTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

// Pulse Home uses the existing Pulse endpoint, with a durable turn identifier
// and explicit errors instead of silently treating partial streams as success.
export async function streamPulseHome(input: PulseHomeEventHandlers & {
  sessionId: string; turnId: string; message: string; projectId: string | null; signal: AbortSignal;
  surface?: 'pulse_home' | 'pulse_widget'; pagePath?: string;
  /** The open tool's state summary (widget only); the server validates it. */
  toolState?: PulseToolState | null;
  /** The key of the Dashboard action on screen (Pulse Home); the server re-reads the action itself. */
  dashboardActionKey?: string | null;
}) {
  const session = await getSessionSafely();
  if (!session) throw new Error('Please sign in again to continue.');
  const response = await fetch(await withVisitorCountry(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chatbot-streaming`), {
    method: 'POST', signal: input.signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, 'Idempotency-Key': input.turnId },
    body: JSON.stringify({ surface: input.surface ?? 'pulse_home', chatMode: 'pulse', sessionId: input.sessionId, turnId: input.turnId, message: input.message, projectId: input.projectId, pagePath: input.pagePath, toolState: input.toolState ?? undefined,
      timezone: browserTimezone(), dashboardActionKey: input.dashboardActionKey ?? undefined }),
  });
  if (!response.ok || !response.body) throw new Error(response.status === 401 ? 'Please sign in again to continue.' : response.status === 409 ? CONTEXT_CHANGED : 'Pulse could not load this conversation and its context. Your message is ready to retry.');
  await readPulseHomeEvents(response.body, input);
}
