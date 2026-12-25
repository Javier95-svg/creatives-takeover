import type { WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** The rebuilt screen that best fits what we read in a screenshot. Only a first guess: the founder can pick another. */
export function likelyScreen(demo: WorkingDemoV1, note: string | undefined, order: number): string {
  const seen = words(note ?? '');
  const scored = demo.screens.map((screen, index) => {
    const names = words(`${screen.label} ${screen.title} ${screen.subtitle ?? ''}`);
    const all = words(JSON.stringify(screen.blocks));
    let score = index === order ? 0.5 : 0;
    for (const word of seen) score += names.has(word) ? 3 : all.has(word) ? 1 : 0;
    return { id: screen.id, score };
  });
  return scored.reduce((best, item) => (item.score > best.score ? item : best)).id;
}
