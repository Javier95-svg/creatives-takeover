/** Email a guest a link to their own demo, and open the demo from such a link. */
import { supabase } from '@/integrations/supabase/client';
import { draftPayload, readDraftPayload, type WorkingDemoDraft } from './workingDemoDraft';

async function call<T>(name: string, body: unknown, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> });
  if (!error && (data as { success?: boolean } | null)?.success) return data as T;
  const answer = await (error as { context?: Response } | null)?.context?.clone().json().catch(() => null);
  throw new Error(typeof answer?.error === 'string' ? answer.error : fallback);
}

export async function emailDemoLink(email: string, draft: WorkingDemoDraft): Promise<void> {
  await call('demo-try-resume-email', { email, draft: draftPayload(draft) }, 'We could not send the email. Please try again in a moment.');
}

/** `older` is true for links to drafts made on the screenshot page. */
export async function openEmailedDemo(resumeToken: string): Promise<{ draft: WorkingDemoDraft | null; older: boolean }> {
  const { artifact } = await call<{ artifact?: { kind?: string } }>('load-demo-try-draft', { resumeToken }, 'We could not open this demo. Please try the link again.');
  return { draft: readDraftPayload(artifact), older: Boolean(artifact) && artifact?.kind !== 'working_demo' };
}
