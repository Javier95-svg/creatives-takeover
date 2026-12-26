/** Which design a new demo gets: one at random from those that suit the product, never the one this browser got last. */
import type { Design, IconName, WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

type Kind = 'work' | 'money' | 'shop' | 'care' | 'consumer';

const SUITS: Record<Kind, readonly Design[]> = {
  work: ['classic', 'console', 'notebook'],
  money: ['classic', 'console', 'studio'],
  shop: ['studio', 'pop', 'notebook'],
  care: ['notebook', 'pop', 'classic'],
  consumer: ['pop', 'studio', 'notebook'],
};
const CARE: readonly IconName[] = ['book', 'graduation', 'heart', 'activity', 'dumbbell', 'leaf'];
const MONEY: readonly IconName[] = ['wallet', 'card', 'chart'];
const SHOP: readonly IconName[] = ['cart', 'bag', 'tag', 'utensils', 'camera', 'music'];

/** Read from what the AI already chose for the product: its icon first, then its layout. */
export function productKind({ icon, layout }: Pick<WorkingDemoV1, 'icon' | 'layout'>): Kind {
  if (CARE.includes(icon)) return 'care';
  if (MONEY.includes(icon)) return 'money';
  if (SHOP.includes(icon) || layout === 'topbar') return 'shop';
  return layout === 'phone' ? 'consumer' : 'work';
}

export function pickDesign(demo: Pick<WorkingDemoV1, 'icon' | 'layout'>, last: string | null, random: () => number = Math.random): Design {
  const choices = SUITS[productKind(demo)].filter((design) => design !== last);
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
}

const KEY = 'ct_demo_last_design';

/** Gives a new demo its design. The choice is saved in the demo, so a shared link always looks the same. */
export function withDesign(demo: WorkingDemoV1): WorkingDemoV1 {
  // Rebuilt from screenshots: it has to resemble the real product.
  if (demo.design || demo.screenshots?.length) return demo;
  let last: string | null = null;
  try { last = window.localStorage.getItem(KEY); } catch { /* Private browsing: still random. */ }
  const design = pickDesign(demo, last);
  try { window.localStorage.setItem(KEY, design); } catch { /* As above. */ }
  return { ...demo, design };
}
