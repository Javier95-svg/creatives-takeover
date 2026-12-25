import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DemoWatermark from '@/components/demo-studio/player/DemoWatermark';
import { cn } from '@/lib/utils';
import { initialDemoState, inkOn, reduceDemo, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoApp, { type DemoEditing } from './WorkingDemoApp';

/**
 * How the story is told next to the product:
 * - stage: the product on a stage in its own colour, the story set large beneath it;
 * - script: the whole story as a list beside it, like a running order;
 * - pointer: the product as large as the page allows, the story in a card next to the control it talks about.
 */
export type DemoView = 'stage' | 'script' | 'pointer';

interface WorkingDemoPlayerProps {
  demo: WorkingDemoV1;
  view?: DemoView;
  showWatermark?: boolean;
  className?: string;
  /** Lead form, call link or reactions, shown on the end screen. */
  endSlot?: ReactNode;
  /** While set, the product is being edited: presses pick text and the tour waits. */
  editing?: DemoEditing;
  onStep?: (index: number) => void;
  onComplete?: () => void;
}

export default function WorkingDemoPlayer({ demo, view = 'stage', showWatermark = true, className, endSlot, editing, onStep, onComplete }: WorkingDemoPlayerProps) {
  const [state, send] = useReducer((now: DemoState, event: DemoEvent) => reduceDemo(demo, now, event), demo, initialDemoState);
  // An edit can remove the step the viewer is on.
  const at = state.tour === null ? null : Math.min(state.tour, demo.tour.length - 1);
  const step = at === null || editing ? null : demo.tour[at];
  const phone = demo.layout === 'phone';
  const frame = useRef<HTMLDivElement>(null);
  const spotlight = step && step.screen === state.screen ? step.target : null;

  const listeners = useRef({ onStep, onComplete });
  listeners.current = { onStep, onComplete };
  useEffect(() => { if (state.tour !== null) listeners.current.onStep?.(state.tour); }, [state.tour]);
  useEffect(() => { if (state.finished) listeners.current.onComplete?.(); }, [state.finished]);

  const accent = { '--demo': demo.color, '--demo-ink': inkOn(demo.color) } as CSSProperties;
  const main = 'bg-[var(--demo)] text-[var(--demo-ink)] hover:bg-[var(--demo)] hover:opacity-90';

  const steps = (
    <>
      <Button size="icon" variant="ghost" aria-label="Back" disabled={at === 0} onClick={() => send({ type: 'back' })}><ArrowLeft className="h-4 w-4" /></Button>
      <Button className={main} onClick={() => send({ type: 'next' })}>{at === demo.tour.length - 1 ? 'Finish' : 'Next'}<ArrowRight className="ml-2 h-4 w-4" /></Button>
    </>
  );
  const alone = !editing && (
    <>
      <p className="text-sm text-muted-foreground">You're exploring on your own. Every button works.</p>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" onClick={() => send({ type: 'restart' })}>Take the tour</Button>
        {!state.finished && <Button className={main} onClick={() => send({ type: 'finish' })}>Finish</Button>}
      </div>
    </>
  );

  const product = (
    <div ref={frame} className={cn('relative overflow-hidden rounded-2xl border border-border shadow-xl', phone ? 'mx-auto h-[680px] max-h-[78vh] w-full max-w-[420px]' : view === 'pointer' ? 'h-[720px] max-h-[80vh]' : 'h-[560px] max-h-[68vh]', view === 'stage' && 'border-0 shadow-2xl')}>
      <WorkingDemoApp demo={demo} state={state} send={send} spotlight={spotlight} editing={editing} />
      {view === 'pointer' && step && !state.finished && (
        <PointerCard frame={frame} target={spotlight} key={at}>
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
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-slate-950/90 p-6 text-center text-white">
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
    <div className={cn('relative mt-3 flex h-7 items-center text-xs text-muted-foreground', phone && view === 'pointer' && 'mx-auto w-full max-w-[420px]')}>
      Sample data, for illustration.
      {showWatermark && <DemoWatermark className="right-0 top-0" />}
    </div>
  );

  if (view === 'script') {
    return (
      <div className={cn('mx-auto grid w-full gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-6', phone ? 'max-w-4xl' : 'max-w-6xl', className)} style={accent}>
        <ol className="flex flex-col self-start lg:order-none" aria-label="The story">
          {demo.tour.map((item, index) => {
            const current = index === at && !editing;
            const done = state.finished || (at !== null && index < at);
            return (
              <li key={index} className={cn('relative border-l-2 pb-4 pl-5 last:pb-0', done || current ? 'border-[var(--demo)]' : 'border-border', !current && 'hidden lg:block')}>
                <span className={cn('absolute -left-[11px] top-0 grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold', done || current ? 'bg-[var(--demo)] text-[var(--demo-ink)]' : 'bg-muted text-muted-foreground')} aria-hidden>{done ? <Check className="h-3 w-3" /> : index + 1}</span>
                <button type="button" className={cn('text-left font-medium', current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')} aria-current={current ? 'step' : undefined} onClick={() => send({ type: 'jump', step: index })}>{item.title}</button>
                {current && (
                  <div aria-live="polite">
                    <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
                    <div className="mt-3 flex items-center gap-1">{steps}<span className="ml-2 text-xs text-muted-foreground lg:hidden">{index + 1} of {demo.tour.length}</span></div>
                  </div>
                )}
              </li>
            );
          })}
          {at === null && !editing && <li className="mt-4 space-y-3">{alone}</li>}
        </ol>
        <div className="min-w-0">{product}{footer}</div>
      </div>
    );
  }

  if (view === 'stage') {
    const onStage = 'bg-[var(--demo-ink)] text-[var(--demo)] hover:bg-[var(--demo-ink)] hover:opacity-90';
    const quiet = 'text-[var(--demo-ink)] hover:bg-[var(--demo-ink)]/10 hover:text-[var(--demo-ink)]';
    return (
      <div className={cn('mx-auto w-full max-w-6xl', className)} style={accent}>
        <div className="rounded-3xl bg-[var(--demo)] p-3 text-[var(--demo-ink)] sm:p-8">
          <div className={cn(!phone && 'mx-auto max-w-5xl')}>{product}</div>
          {!editing && (
            <div className="mx-auto flex min-h-[176px] max-w-2xl flex-col items-center justify-center gap-4 px-2 pt-6 text-center" aria-live="polite">
              {step ? (
                <>
                  <div>
                    <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{step.title}</p>
                    <p className="mt-2 text-base opacity-90">{step.body}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button size="icon" variant="ghost" className={quiet} aria-label="Back" disabled={at === 0} onClick={() => send({ type: 'back' })}><ArrowLeft className="h-4 w-4" /></Button>
                    <span className="flex gap-1.5" role="img" aria-label={`Step ${(at ?? 0) + 1} of ${demo.tour.length}`}>{demo.tour.map((_, index) => <i key={index} className={cn('h-1.5 rounded-full bg-[var(--demo-ink)] transition-all', index === at ? 'w-6' : 'w-1.5 opacity-40')} />)}</span>
                    <Button className={onStage} onClick={() => send({ type: 'next' })}>{at === demo.tour.length - 1 ? 'Finish' : 'Next'}<ArrowRight className="ml-2 h-4 w-4" /></Button>
                  </div>
                </>
              ) : (
                <>
                  <p>You're exploring on your own. Every button works.</p>
                  <div className="flex gap-2">
                    <Button variant="ghost" className={quiet} onClick={() => send({ type: 'restart' })}>Take the tour</Button>
                    {!state.finished && <Button className={onStage} onClick={() => send({ type: 'finish' })}>Finish</Button>}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {footer}
      </div>
    );
  }

  return (
    <div className={cn('mx-auto w-full', phone ? 'max-w-xl' : 'max-w-7xl', className)} style={accent}>
      {product}
      {view === 'pointer' && !step && !editing && <div className="mt-3 flex flex-wrap items-center justify-between gap-3">{alone}</div>}
      {footer}
    </div>
  );
}

/** Sits next to its target, on whichever side has room, and never leaves the frame. */
function PointerCard({ frame, target, children }: { frame: { readonly current: HTMLDivElement | null }; target: string | null; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ left: 12, bottom: 12, opacity: 0 });

  useLayoutEffect(() => {
    const box = frame.current;
    const self = card.current;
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
    const pane = box.querySelector('.wd-main');
    pane?.addEventListener('scroll', settle, { passive: true });
    return () => { watch.disconnect(); pane?.removeEventListener('scroll', settle); };
  }, [frame, target]);

  return <div ref={card} role="group" aria-label="Tour" aria-live="polite" className="absolute z-10 w-[min(320px,calc(100%-24px))] rounded-xl border border-border bg-card p-4 text-card-foreground shadow-2xl" style={place}>{children}</div>;
}
