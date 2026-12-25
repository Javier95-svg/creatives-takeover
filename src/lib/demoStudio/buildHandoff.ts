/** "Build the real thing": carries a demo's idea into MVP Builder as a starting prompt. */
import type { WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

const KEY = 'ct_mvp_build_prompt';

export function buildPromptFromDemo(demo: WorkingDemoV1): string {
  return [
    `Build ${demo.productName}: ${demo.tagline}`,
    '',
    'Screens:',
    ...demo.screens.map((screen) => `- ${screen.title || screen.label}: ${screen.blocks.map((block) => ('title' in block && block.title) || block.type).join(', ')}`),
    '',
    'The main path, step by step:',
    ...demo.tour.map((step, index) => `${index + 1}. ${step.title}. ${step.body}`),
    '',
    `Brand colour: ${demo.color}`,
  ].join('\n');
}

export function rememberBuildPrompt(demo: WorkingDemoV1): void {
  try { window.sessionStorage.setItem(KEY, buildPromptFromDemo(demo)); } catch { /* The builder opens empty instead. */ }
}

/** Read once: a later visit to MVP Builder must not bring an old demo back. */
export function takeBuildPrompt(): string | null {
  try {
    const prompt = window.sessionStorage.getItem(KEY);
    if (prompt) window.sessionStorage.removeItem(KEY);
    return prompt;
  } catch { return null; }
}
