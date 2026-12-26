import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { demoElements, type WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import type { DemoPlace } from './WorkingDemoPlayer';

/** What to press now, in the demo's own words. */
function pressNow(demo: WorkingDemoV1, step: number): string {
  const { target, look } = demo.tour[step];
  const element = demoElements(demo).get(target);
  const block = element?.block;
  if (look || !element?.interactive || !block) return 'Read the card, then press Next.';
  if (block.type === 'buttons') return `Press "${block.items.find((item) => item.id === target)?.label ?? 'the outlined button'}", or Next.`;
  if (block.type === 'assist') return `Press "${block.button}" and watch it write, or press Next.`;
  if (element.opens) return 'Press the outlined row to open it, or press Next.';
  if (block.type === 'form') return `Fill in the form and press "${block.submit}", or press Next.`;
  if (block.type === 'chat') return 'Send the message that is ready for you, or press Next.';
  if (block.type === 'board') return 'Press the outlined card to move it along, or press Next.';
  if (block.type === 'list' && block.style === 'checklist') return 'Tick something off the outlined list, or press Next.';
  if (block.type === 'list' && block.id === target) return 'Press one of the filters above the outlined list, or press Next.';
  return 'Press the outlined part of the demo, or press Next.';
}

/** The whole job in three steps, with the one to do now spelled out. Follows what the person does in the demo. */
export default function DemoGuide({ demo, place, editing, shareHint }: { demo: WorkingDemoV1; place: DemoPlace; editing: boolean; shareHint: string }) {
  const played = place.finished;
  const now = editing ? 1 : played ? 2 : 0;
  const steps = [
    {
      title: 'Try it',
      text: place.step !== null && !played
        ? pressNow(demo, Math.min(place.step, demo.tour.length - 1))
        : 'It works like the real product: press the menu and any button.',
    },
    { title: 'Change it', text: editing ? 'Click any words in the demo to rewrite them, or ask for a change in the panel.' : 'Press Edit to rewrite words, or ask for a change in a sentence.' },
    { title: 'Share it', text: shareHint },
  ];
  return (
    <ol aria-label="What to do with your demo" className="mb-6 grid overflow-hidden rounded-xl border border-border bg-card md:grid-cols-3">
      {steps.map((step, index) => {
        const done = index === 0 && now > 0 && played;
        return (
          <li key={step.title} aria-current={index === now ? 'step' : undefined} className={cn('flex gap-3 border-border px-4 py-3 transition-colors [&:not(:first-child)]:border-t md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:border-t-0', index === now ? 'bg-primary/10' : 'py-2 md:py-3')}>
            <span className={cn('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold', index === now ? 'bg-primary text-primary-foreground' : 'border border-border text-muted-foreground')}>{done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : index + 1}</span>
            <div className="min-w-0">
              <p className={cn('font-semibold', index !== now && 'text-muted-foreground')}>{step.title}</p>
              {/* On a phone only the current step explains itself, so the demo stays in view. */}
              <p className={cn('text-sm', index === now ? 'text-foreground' : 'hidden text-muted-foreground md:block')} aria-live={index === 0 ? 'polite' : undefined}>{step.text}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
