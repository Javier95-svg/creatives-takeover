import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Compass, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DemoWatermark from '@/components/demo-studio/player/DemoWatermark';
import { cn } from '@/lib/utils';
import { initialDemoState, inkOn, reduceDemo, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoApp, { type DemoEditing } from './WorkingDemoApp';

interface WorkingDemoPlayerProps {
  demo: WorkingDemoV1;
  showWatermark?: boolean;
  className?: string;
  /** Lead form, call link or reactions, shown on the end screen. */
  endSlot?: ReactNode;
  /** While set, the product is being edited: presses pick text and the tour waits. */
  editing?: DemoEditing;
  onStep?: (index: number) => void;
  onComplete?: () => void;
  /** Where the viewer is now, for a guide shown outside the player. */
  onPlace?: (place: DemoPlace) => void;
}

/** `step` is null once the viewer has left the tour. */
export interface DemoPlace { step: number | null; finished: boolean }

/**
 * The product as large as the page allows, with the story in a card next to the
 * control it talks about. The viewer can leave the tour and use the product.
 */
export default function WorkingDemoPlayer({ demo, showWatermark = true, className, endSlot, editing, onStep, onComplete, onPlace }: WorkingDemoPlayerProps) {
  const [state, send] = useReducer((now: DemoState, event: DemoEvent) => reduceDemo(demo, now, event), demo, initialDemoState);
  // An edit can remove the step the viewer is on.
  const at = state.tour === null ? null : Math.min(state.tour, demo.tour.length - 1);
  const step = at === null || editing ? null : demo.tour[at];
  const phone = demo.layout === 'phone';
  const spotlight = step && step.screen === state.screen ? step.target : null;

  const listeners = useRef({ onStep, onComplete, onPlace });
  listeners.current = { onStep, onComplete, onPlace };
  useEffect(() => { if (state.tour !== null) listeners.current.onStep?.(state.tour); }, [state.tour]);
  useEffect(() => { if (state.finished) listeners.current.onComplete?.(); }, [state.finished]);

  useEffect(() => { listeners.current.onPlace?.({ step: at, finished: state.finished }); }, [at, state.finished]);

  const accent = { '--demo': demo.color, '--demo-ink': inkOn(demo.color) } as CSSProperties;
  const main = 'bg-[var(--demo)] text-[var(--demo-ink)] hover:bg-[var(--demo)] hover:opacity-90';

  const steps = (
    <>
      <Button size="icon" variant="ghost" aria-label="Back" disabled={at === 0} onClick={() => send({ type: 'back' })}><ArrowLeft className="h-4 w-4" /></Button>
      <Button className={main} onClick={() => send({ type: 'next' })}>{at === demo.tour.length - 1 ? 'Finish' : 'Next'}<ArrowRight className="ml-2 h-4 w-4" /></Button>
    </>
  );
  const alone = !editing && !state.finished && (
    <>
      <p className="text-sm text-muted-foreground">You're exploring on your own. Every button works.</p>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" onClick={() => send({ type: 'restart' })}>Take the tour</Button>
        <Button className={main} onClick={() => send({ type: 'finish' })}>Finish</Button>
      </div>
    </>
  );

  const product = (
    <div className={cn('relative overflow-hidden rounded-2xl border border-border shadow-xl', phone ? 'mx-auto h-[680px] max-h-[78vh] w-full max-w-[420px]' : 'h-[720px] max-h-[80vh]')}>
      <WorkingDemoApp demo={demo} state={state} send={send} spotlight={spotlight} editing={editing} />
      {step && !state.finished && (
        <PointerCard target={spotlight} key={at}>
          <p className="text-xs font-medium text-muted-foreground">{(at ?? 0) + 1} of {demo.tour.length}</p>
          <p className="mt-0.5 font-semibold">{step.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => send({ type: 'explore' })}>Skip the tour</button>
            <div className="flex gap-1">{steps}</div>
          </div>
        </PointerCard>
      )}
      {state.finished && !editing && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-slate-950/[.97] p-6 text-center text-white">
          <h3 className="max-w-md text-2xl font-semibold text-white">{demo.end.headline}</h3>
          {endSlot}
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => send({ type: 'explore' })}><Compass className="mr-2 h-4 w-4" />Explore it yourself</Button>
            <Button variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => send({ type: 'restart' })}><RotateCcw className="mr-2 h-4 w-4" />Replay</Button>
          </div>
        </div>
      )}
    </div>
  );

  const footer = (
    <div className={cn('relative mt-3 flex h-7 items-center text-xs text-muted-foreground', phone && 'mx-auto w-full max-w-[420px]')}>
      Sample data, for illustration.
      {showWatermark && <DemoWatermark className="right-0 top-0" />}
    </div>
  );

  return (
    <div className={cn('mx-auto w-full', phone ? 'max-w-xl' : 'max-w-7xl', className)} style={accent}>
      {product}
      {!step && alone && <div className="mt-3 flex flex-wrap items-center justify-between gap-3">{alone}</div>}
      {footer}
    </div>
  );
}

/** Sits next to its target, on whichever side has room, and never leaves the frame. */
function PointerCard({ target, children }: { target: string | null; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ left: 12, bottom: 12, opacity: 0 });

  useLayoutEffect(() => {
    const self = card.current;
    // Read from the page, not from a ref on the frame: React sets a parent's ref after this runs.
    const box = self?.parentElement;
    if (!box || !self) return;
    const settle = () => {
      const area = box.getBoundingClientRect();
      const spot = target ? box.querySelector(`[data-wd="${CSS.escape(target)}"]`)?.getBoundingClientRect() : undefined;
      const gap = 12;
      const width = self.offsetWidth;
      const height = self.offsetHeight;
      const clampX = (x: number) => Math.max(gap, Math.min(x, area.width - width - gap));
      const clampY = (y: number) => Math.max(gap, Math.min(y, area.height - height - gap));
      if (!spot) { setPlace({ left: gap, top: clampY(area.height) }); return; }
      const s = { left: spot.left - area.left, right: spot.right - area.left, top: spot.top - area.top, bottom: spot.bottom - area.top };
      if (s.bottom + gap + height <= area.height - gap) setPlace({ left: clampX(s.left), top: s.bottom + gap });
      else if (s.top - gap - height >= gap) setPlace({ left: clampX(s.left), top: s.top - gap - height });
      else if (s.right + gap + width <= area.width - gap) setPlace({ left: s.right + gap, top: clampY(s.top) });
      else if (s.left - gap - width >= gap) setPlace({ left: s.left - gap - width, top: clampY(s.top) });
      // A target that fills the frame: keep to its lower edge, where the first rows stay readable.
      else setPlace({ left: clampX(area.width), top: clampY(area.height) });
    };
    settle();
    const watch = new ResizeObserver(settle);
    watch.observe(box);
    // A text being written makes its block grow, and the card must not end up over its button.
    const aim = target ? box.querySelector(`[data-wd="${CSS.escape(target)}"]`) : null;
    if (aim) watch.observe(aim);
    const pane = box.querySelector('.wd-main');
    pane?.addEventListener('scroll', settle, { passive: true });
    return () => { watch.disconnect(); pane?.removeEventListener('scroll', settle); };
  }, [target]);

  return <div ref={card} role="group" aria-label="Tour" aria-live="polite" className="absolute z-10 w-[min(320px,calc(100%-24px))] rounded-xl border border-border bg-card p-4 text-card-foreground shadow-2xl" style={place}>{children}</div>;
}
