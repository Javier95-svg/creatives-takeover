import { useId, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { captureEvent } from '@/lib/analytics';
import { likelyScreen } from '@/lib/demoStudio/screenshotMatch';
import { initialDemoState, reduceDemo, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoApp from './WorkingDemoApp';

export interface OriginalShot { url: string; note?: string; number: number }

interface ScreenshotCheckProps {
  demo: WorkingDemoV1;
  originals: OriginalShot[];
  onAsk: (request: string) => Promise<void>;
  asking: boolean;
}

/** Each screenshot beside the screen made from it, so the founder can say whether it is right. */
export default function ScreenshotCheck({ demo, originals, onAsk, asking }: ScreenshotCheckProps) {
  const field = useId();
  const [open, setOpen] = useState(0);
  const [right, setRight] = useState<number[]>([]);
  const [views, setViews] = useState<DemoState[]>(() => originals.map((shot, order) => ({ ...initialDemoState(demo), tour: null, screen: likelyScreen(demo, shot.note, order) })));
  const [fixing, setFixing] = useState(false);
  const [words, setWords] = useState('');
  const shot = originals[open];
  const screen = demo.screens.find((item) => item.id === views[open].screen) ?? demo.screens[0];

  if (right.length === originals.length) {
    return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="h-4 w-4" />You checked this demo against your screenshots.</p>;
  }

  const turnTo = (index: number) => { setOpen(index); setFixing(false); setWords(''); };
  const confirm = () => {
    const done = [...right, open];
    captureEvent('working_demo_screenshot_checked', { result: 'right', screenshots: originals.length });
    setRight(done);
    const next = originals.findIndex((_, index) => !done.includes(index));
    if (next >= 0) turnTo(next);
  };
  const fix = async () => {
    captureEvent('working_demo_screenshot_checked', { result: 'off', screenshots: originals.length });
    // A failed change is reported where changes are made; the words stay in the box.
    await onAsk(`On the "${screen.label}" screen, rebuilt from the founder's screenshot: ${words.trim()}`).then(() => { setFixing(false); setWords(''); }, () => {});
  };

  return (
    <section aria-labelledby={`${field}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${field}-title`} className="text-lg font-semibold">Does it match your {originals.length > 1 ? 'screenshots' : 'screenshot'}?</h2>
        {originals.length > 1 && (
          <div className="flex gap-1">
            {originals.map((item, index) => (
              <Button key={item.url} size="sm" variant={index === open ? 'secondary' : 'ghost'} aria-pressed={index === open} disabled={asking} onClick={() => turnTo(index)}>
                {right.includes(index) && <Check className="mr-1 h-4 w-4" aria-label="Checked" />}Screenshot {item.number}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <figure className="min-w-0">
          <figcaption className="mb-2 text-sm text-muted-foreground">Yours</figcaption>
          <img src={shot.url} alt={`Your screenshot ${shot.number}`} className="max-h-[420px] w-full rounded-xl border border-border bg-muted object-contain lg:h-[420px]" />
        </figure>
        <figure className="min-w-0">
          <figcaption className="mb-2 text-sm text-muted-foreground">In your demo. Use its menu to see another screen.</figcaption>
          <div className="h-[420px] overflow-hidden rounded-xl border border-border">
            {/* Drawn wide and shrunk, so a desktop product keeps its desktop layout next to the original. */}
            <div className={demo.layout === 'phone' ? 'mx-auto h-full max-w-sm' : 'h-full lg:h-[160%] lg:w-[160%] lg:origin-top-left lg:scale-[.625]'}>
              <WorkingDemoApp demo={demo} state={views[open]} spotlight={null} send={(event) => setViews((now) => now.map((view, index) => (index === open ? reduceDemo(demo, view, event) : view)))} />
            </div>
          </div>
        </figure>
      </div>
      {fixing ? (
        <form className="mt-4 max-w-2xl space-y-2" onSubmit={(event) => { event.preventDefault(); if (words.trim() && !asking) void fix(); }}>
          <Label htmlFor={field}>What should change on "{screen.label}"?</Label>
          <Textarea id={field} autoFocus rows={2} maxLength={380} value={words} disabled={asking} onChange={(event) => setWords(event.target.value)} placeholder="The price column is missing" />
          <div className="flex gap-2">
            <Button type="submit" disabled={asking || !words.trim()}>{asking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{asking ? 'Changing your demo' : 'Change it'}</Button>
            <Button type="button" variant="ghost" disabled={asking} onClick={() => setFixing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" disabled={asking} onClick={confirm}><Check className="mr-2 h-4 w-4" />Looks right</Button>
          <Button variant="ghost" disabled={asking} onClick={() => setFixing(true)}>Something is off</Button>
        </div>
      )}
    </section>
  );
}
