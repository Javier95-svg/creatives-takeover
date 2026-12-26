/** "Build the real thing": carries a demo's idea into MVP Builder as a starting prompt. */
import type { Design, ListBlock, WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

const KEY = 'ct_mvp_build_prompt';

const LOOKS: Record<Design, string> = {
  classic: 'a side menu and white cards',
  console: 'a slim icon menu and dense tables',
  studio: 'a menu on top, very large headlines and picture tiles',
  notebook: 'warm paper tones, serif titles, folder tabs and ruled lines',
  pop: 'a header in the brand colour, round cards and a floating menu',
};

/** The data behind the screens, so the real product starts from the same records. */
function dataLines(demo: WorkingDemoV1): string[] {
  const lists = demo.screens.flatMap((screen) => screen.blocks).filter((block): block is ListBlock => block.type === 'list' && !block.of);
  return lists.flatMap((list) => {
    const fields = [...new Set(list.items.flatMap((row) => (row.details ?? []).map((detail) => detail.label)))];
    const example = list.items[0];
    return [
      `- ${list.title || list.id}: each has a name${list.items.some((row) => row.value) ? ', a value' : ''}${fields.length ? `, ${fields.join(', ')}` : ''}.${list.statuses?.length ? ` Status moves through: ${list.statuses.map((status) => status.label).join(', ')}.` : ''}`,
      ...(example ? [`  Example: ${[example.title, example.value, ...(example.details ?? []).map((detail) => `${detail.label}: ${detail.value}`)].filter(Boolean).join('; ')}`] : []),
    ];
  });
}

export function buildPromptFromDemo(demo: WorkingDemoV1): string {
  const data = dataLines(demo);
  const helpers = demo.screens.flatMap((screen) => screen.blocks).flatMap((block) => (block.type === 'assist' ? [`- "${block.button}": writes something like "${block.text}"`] : []));
  return [
    `Build ${demo.productName}: ${demo.tagline}`,
    '',
    ...(demo.sides ? [`Two kinds of user share the same data: ${demo.sides.join(' and ')}. Each has their own screens.`, ''] : []),
    'Screens:',
    ...demo.screens.map((screen) => `- ${screen.side ? `[${screen.side}] ` : ''}${screen.title || screen.label}: ${screen.blocks.map((block) => ('title' in block && block.title) || block.type).join(', ')}`),
    ...(data.length ? ['', 'Data:', ...data] : []),
    ...(helpers.length ? ['', 'AI features:', ...helpers] : []),
    '',
    'The main path, step by step:',
    ...demo.tour.map((step, index) => `${index + 1}. ${step.title}. ${step.body}`),
    '',
    `Brand colour: ${demo.color}`,
    ...(demo.design ? [`Look: ${LOOKS[demo.design]}`] : []),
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
