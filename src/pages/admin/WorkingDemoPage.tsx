import { useSearchParams } from 'react-router-dom';
import type { DemoView } from '@/components/demo-studio/working/WorkingDemoPlayer';
import { cn } from '@/lib/utils';
import WorkingDemoTryPage from '@/pages/demo-studio/WorkingDemoTryPage';

const VIEWS: Array<{ id: DemoView; name: string }> = [{ id: 'stage', name: 'A. Stage' }, { id: 'script', name: 'B. Script' }, { id: 'pointer', name: 'C. Pointer' }];

/** Admin only: the new try page, with the three ways of telling the story to choose from. */
export default function WorkingDemoPage() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((item) => item.id === params.get('view'))?.id ?? 'stage';
  return (
    <>
      <nav className="flex justify-center gap-1 border-b border-border p-2" aria-label="Look">
        {VIEWS.map((item) => <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setParams((now) => { now.set('view', item.id); return now; }, { replace: true })} className={cn('rounded-md px-3 py-1.5 text-sm', view === item.id ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>{item.name}</button>)}
      </nav>
      <WorkingDemoTryPage path="/admin/working-demo" view={view} />
    </>
  );
}
