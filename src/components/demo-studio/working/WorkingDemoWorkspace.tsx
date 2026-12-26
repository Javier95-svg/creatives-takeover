import { useState, type ReactNode } from 'react';
import { Pencil, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { captureEvent } from '@/lib/analytics';
import { generateWorkingDemo } from '@/lib/demoStudio/workingDemo';
import type { DemoTheme } from '@/lib/demoStudio/types';
import { useWorkingDemoChanges } from '@/hooks/useWorkingDemoChanges';
import { cn } from '@/lib/utils';
import type { WorkingDemoV1 } from '../../../../supabase/functions/_shared/working-demo';
import DemoEndActions from '@/components/demo-studio/player/DemoEndActions';
import WorkingDemoEditor from './WorkingDemoEditor';
import DemoGuide from './DemoGuide';
import WorkingDemoPlayer, { type DemoPlace } from './WorkingDemoPlayer';

interface WorkingDemoWorkspaceProps {
  initial: WorkingDemoV1;
  description: string;
  theme?: DemoTheme;
  showWatermark?: boolean;
  onChange: (demo: WorkingDemoV1) => void;
  onComplete?: () => void;
  heading: ReactNode;
  /** What the last step of the guide says, such as how to get the link. */
  shareHint: string;
  /** Main actions, such as "Save and share". */
  actions: (demo: WorkingDemoV1) => ReactNode;
  /** Shown beside the demo when not editing, such as the share panel. */
  aside?: (demo: WorkingDemoV1) => ReactNode;
  /** Shown under the demo. `ask` changes it in the founder's words, with undo. */
  below?: (tools: { demo: WorkingDemoV1; ask: (request: string) => Promise<void>; asking: boolean }) => ReactNode;
}

/** Play a demo, or change it. Used right after it is made and later on the saved page. */
export default function WorkingDemoWorkspace({ initial, description, theme, showWatermark = true, onChange, onComplete, heading, actions, aside, below, shareHint }: WorkingDemoWorkspaceProps) {
  const changer = useWorkingDemoChanges(initial, onChange);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [place, setPlace] = useState<DemoPlace>({ step: 0, finished: false });
  const { demo } = changer;

  const ask = async (request: string) => {
    setAsking(true);
    try {
      const { demo: next } = await generateWorkingDemo({ description: description.trim() || demo.tagline, change: { demo, request } });
      setSelected(null);
      changer.change(next);
      captureEvent('working_demo_edited', { how: 'asked' });
      toast.success('Done. Undo brings the old version back.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'That change did not finish. Your demo is as it was.');
      throw error;
    } finally { setAsking(false); }
  };

  const beside = editing || Boolean(aside);
  return (
    <section aria-label={`${demo.productName} demo`}>
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">{heading}</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" aria-pressed={editing} onClick={() => { if (!editing) captureEvent('working_demo_edited', { how: 'opened' }); setEditing(!editing); setSelected(null); }}>
            {editing ? <Play className="mr-2 h-4 w-4" /> : <Pencil className="mr-2 h-4 w-4" />}{editing ? 'Play it' : 'Edit'}
          </Button>
          {actions(demo)}
        </div>
      </div>
      <DemoGuide demo={demo} place={place} editing={editing} shareHint={shareHint} />
      <div className={cn('grid gap-8', beside && 'xl:grid-cols-[minmax(0,1fr)_340px]')}>
        <WorkingDemoPlayer
          // A change to the screens starts the product again, so no half-done state survives it.
          key={editing ? 'edit' : 'play'}
          demo={demo} showWatermark={showWatermark} onComplete={onComplete} onPlace={setPlace}
          editing={editing ? { selected, onSelect: setSelected } : undefined}
          endSlot={<DemoEndActions theme={theme} mode="preview" color={demo.color} sendLabel={demo.end.cta} />}
        />
        {editing ? <WorkingDemoEditor {...changer} selected={selected} onSelect={setSelected} onAsk={ask} asking={asking} /> : aside?.(demo)}
      </div>
      {below?.({ demo, ask, asking })}
    </section>
  );
}
