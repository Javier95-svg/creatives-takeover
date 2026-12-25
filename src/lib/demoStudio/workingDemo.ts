import { supabase } from '@/integrations/supabase/client';
import { readWorkingDemo, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

export interface WorkingDemoGeneration {
  demo: WorkingDemoV1;
  meta: { repaired: boolean; ms: number; inputTokens: number; outputTokens: number };
}

export async function generateWorkingDemo(input: { description: string; audience?: string; problem?: string; screenshots?: string[] }): Promise<WorkingDemoGeneration> {
  const { data, error } = await supabase.functions.invoke('demo-studio-generator', {
    body: {
      draft: true, mode: 'working_demo', description: input.description.trim(),
      brief: { audience: input.audience, problem: input.problem }, screenshots: input.screenshots,
    },
  });
  if (error) {
    const details = await (error as { context?: Response }).context?.clone().json().catch(() => null);
    throw new Error(details?.error || 'Your demo did not finish. Please try again.');
  }
  // Checked again here: whatever the network returned, only a sound demo is played.
  const { demo } = readWorkingDemo(data?.demo);
  if (!demo) throw new Error('Your demo did not finish. Please try again.');
  return { demo, meta: data.meta };
}
