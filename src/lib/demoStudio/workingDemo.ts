import { supabase } from '@/integrations/supabase/client';
import { readWorkingDemo, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';
import { withDesign } from './demoDesign.ts';
import type { DemoStage } from '../../../supabase/functions/_shared/working-demo-generation.ts';

export type { DemoStage };

export interface WorkingDemoGeneration {
  demo: WorkingDemoV1;
  meta: { repaired: boolean; ms: number; inputTokens: number; outputTokens: number };
}

export interface WorkingDemoRequest {
  description: string;
  audience?: string;
  problem?: string;
  screenshots?: string[];
  /** Change this demo in the founder's words, instead of designing a new one. */
  change?: { demo: WorkingDemoV1; request: string };
}

/** A guest has used the free demo, or the free changes to it. */
export class GuestLimitError extends Error {}

const RETRY = 'Your demo did not finish. Your description is still here; please try again.';

/** Reads "data: {...}" lines as they arrive. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, any>> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? '' : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) if (line.startsWith('data: ')) yield JSON.parse(line.slice(6));
    if (done) return;
  }
}

/** The designs that fail our checks differ from run to run, so a second try usually succeeds. */
export async function generateWorkingDemo(input: WorkingDemoRequest, onStage: (stage: DemoStage) => void = () => {}): Promise<WorkingDemoGeneration> {
  return await runOnce(input, onStage) ?? await runOnce(input, onStage) ?? Promise.reject(new Error(RETRY));
}

/** Null when the design did not pass our checks; throws when trying again would not help. */
async function runOnce(input: WorkingDemoRequest, onStage: (stage: DemoStage) => void): Promise<WorkingDemoGeneration | null> {
  const { data, error } = await supabase.functions.invoke('demo-studio-generator', {
    body: {
      draft: true, mode: 'working_demo', stream: true, deep: true, description: input.description.trim(),
      brief: { audience: input.audience, problem: input.problem }, screenshots: input.screenshots,
      ...(input.change ? { demo: input.change.demo, change: input.change.request } : {}),
    },
  });
  if (error) {
    const details = await (error as { context?: Response }).context?.clone().json().catch(() => null);
    if (details?.errorCode === 'SIGNUP_REQUIRED') throw new GuestLimitError(details.error);
    throw new Error(details?.error || RETRY);
  }
  let answer: Record<string, any> | null = data instanceof Response ? null : data;
  if (data instanceof Response && data.body) {
    for await (const event of events(data.body)) {
      if (event.stage) onStage(event as DemoStage);
      else answer = event;
    }
  }
  if (answer?.errorCode === 'GENERATION_FAILED') return null;
  if (answer?.success === false) throw new Error(answer.error || RETRY);
  // Checked again here: whatever the network returned, only a sound demo is played.
  const { demo } = readWorkingDemo(answer?.demo, { wording: 'founder' });
  if (!demo) return null;
  // Asking for a change never changes the design the founder has.
  return { demo: input.change ? { ...demo, design: input.change.demo.design } : withDesign(demo), meta: answer?.meta };
}
