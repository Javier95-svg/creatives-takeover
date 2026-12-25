import { useEffect, useReducer, useRef, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Compass, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import DemoWatermark from '@/components/demo-studio/player/DemoWatermark';
import { cn } from '@/lib/utils';
import { initialDemoState, reduceDemo, type DemoEvent, type DemoState } from '@/lib/demoStudio/workingDemoRuntime';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import WorkingDemoApp from './WorkingDemoApp';

interface WorkingDemoPlayerProps {
  demo: WorkingDemoV1;
  showWatermark?: boolean;
  className?: string;
  /** Lead form, call link or reactions, shown on the end screen. */
  endSlot?: ReactNode;
  onStep?: (index: number) => void;
  onComplete?: () => void;
}

/** The product in its frame, with the guided tour underneath so it never covers what it points at. */
export default function WorkingDemoPlayer({ demo, showWatermark = true, className, endSlot, onStep, onComplete }: WorkingDemoPlayerProps) {
  const [state, send] = useReducer((now: DemoState, event: DemoEvent) => reduceDemo(demo, now, event), demo, initialDemoState);
  const step = state.tour === null ? null : demo.tour[state.tour];
  const phone = demo.layout === 'phone';

  const listeners = useRef({ onStep, onComplete });
  listeners.current = { onStep, onComplete };
  useEffect(() => { if (state.tour !== null) listeners.current.onStep?.(state.tour); }, [state.tour]);
  useEffect(() => { if (state.finished) listeners.current.onComplete?.(); }, [state.finished]);

  return (
    <div className={cn('mx-auto w-full', phone ? 'max-w-[420px]' : 'max-w-5xl', className)}>
      <div className={cn('relative overflow-hidden rounded-2xl border border-border shadow-xl', phone ? 'h-[680px] max-h-[78vh]' : 'h-[600px] max-h-[72vh]')}>
        <WorkingDemoApp demo={demo} state={state} send={send} spotlight={step && step.screen === state.screen ? step.target : null} />
        {state.finished && (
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

      <div className="mt-3 flex min-h-[92px] flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
        {step ? (
          <>
            <div>
              <p className="font-semibold">{step.title}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{step.body}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="mr-1 text-xs text-muted-foreground">{(state.tour ?? 0) + 1} of {demo.tour.length}</span>
              <Button size="icon" variant="ghost" aria-label="Back" disabled={state.tour === 0} onClick={() => send({ type: 'back' })}><ArrowLeft className="h-4 w-4" /></Button>
              <Button onClick={() => send({ type: 'next' })}>{state.tour === demo.tour.length - 1 ? 'Finish' : 'Next'}<ArrowRight className="ml-2 h-4 w-4" /></Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">You're exploring on your own. Every button works.</p>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" onClick={() => send({ type: 'restart' })}>Take the tour</Button>
              {!state.finished && <Button onClick={() => send({ type: 'finish' })}>Finish</Button>}
            </div>
          </>
        )}
      </div>
      <div className="relative mt-3 flex h-7 items-center text-xs text-muted-foreground">
        Sample data, for illustration.
        {showWatermark && <DemoWatermark className="right-0 top-0" />}
      </div>
    </div>
  );
}
