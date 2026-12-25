import { useCallback, useRef, useState } from 'react';
import { createEditHistory, type EditSnapshot } from '@/lib/demoStudio/editHistory';
import type { DemoChanger } from '@/components/demo-studio/working/WorkingDemoEditor';
import type { WorkingDemoV1 } from '../../supabase/functions/_shared/working-demo';

const snap = (demo: WorkingDemoV1): EditSnapshot<WorkingDemoV1> => ({ title: demo.productName, theme: {}, steps: [demo] });

/** A working demo with undo and redo. `onChange` hears every version, including undone ones. */
export function useWorkingDemoChanges(initial: WorkingDemoV1, onChange: (demo: WorkingDemoV1) => void): DemoChanger {
  const [demo, setDemo] = useState(initial);
  const history = useRef(createEditHistory<WorkingDemoV1>());
  const group = useRef<string | undefined>(undefined);
  const heard = useRef(onChange);
  heard.current = onChange;

  const show = useCallback((next: WorkingDemoV1) => { setDemo(next); heard.current(next); }, []);
  const change = useCallback((next: WorkingDemoV1, name?: string) => {
    if (!name || name !== group.current) history.current.record(snap(demo));
    group.current = name;
    show(next);
  }, [demo, show]);
  const step = (way: 'undo' | 'redo') => {
    const back = history.current[way](snap(demo));
    group.current = undefined;
    if (back) show(back.steps[0]);
  };

  return { demo, change, undo: () => step('undo'), redo: () => step('redo'), canUndo: history.current.canUndo(), canRedo: history.current.canRedo() };
}
