import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowRight, Check, ListPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { nextActionCheckText, nextActionTaskKey, type PulseNextAction } from '@/lib/pulseNextAction';
import { trackPulseNextAction } from '@/lib/analytics';

type TaskState = { status: 'checking' | 'idle' | 'saving' | 'added' | 'completing' | 'done' | 'error'; taskId: string | null };

// What a grounded next action rests on, in the founder's words.
const BASIS_LABEL: Record<string, string> = {
  icp: 'your ICP', pmf: 'your PMF Lab results', mvp: 'your MVP', gtm: 'your GTM plan', demo: 'your demo', traction: 'your traction data',
  tasks: 'your task list', research: 'your customer research', nextStep: 'your Dashboard\'s next step', evidenceGaps: 'the evidence your project is missing',
  memory: 'your saved decisions', pulseActions: 'your earlier next actions', activeProject: 'your project description',
  import: 'your imported project details', journey: 'where you are in your journey',
};

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Pulse's next action under an answer: the action on one side, the success
 * check (done when, evidence, then decide) on the other. Add to tasks writes the
 * founder's own task row under RLS, keyed to the project and turn so Pulse can
 * see it later; once added it becomes Mark done. Nothing is written for them.
 */
export function PulseNextActionCard({ nextAction, turnId, projectId, surface, onOpenTool, compact = false }: {
  nextAction: PulseNextAction; turnId: string; projectId: string | null; surface: 'home' | 'widget';
  onOpenTool: (route: string) => void; compact?: boolean;
}) {
  const { user } = useAuth();
  const key = nextActionTaskKey(projectId, turnId);
  const [task, setTask] = useState<TaskState>({ status: 'checking', taskId: null });
  const shown = useRef(false);
  const base = { surface, grounded: nextAction.grounded, tool: nextAction.tool?.id ?? null, due_in_days: nextAction.dueInDays };

  useEffect(() => {
    if (!shown.current) { shown.current = true; trackPulseNextAction('shown', base); }
    if (!user) { setTask({ status: 'idle', taskId: null }); return; }
    let alive = true;
    // A reopened answer remembers whether its action is already on the list.
    void Promise.resolve(supabase.from('daily_tasks').select('id,is_completed').eq('user_id', user.id).eq('recommendation_key', key).is('dismissed_at', null).limit(1).maybeSingle())
      .then(({ data }) => { if (alive) setTask(data ? { status: data.is_completed ? 'done' : 'added', taskId: data.id } : { status: 'idle', taskId: null }); },
        () => { if (alive) setTask({ status: 'idle', taskId: null }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, key]);

  const add = async () => {
    if (!user) return;
    setTask({ status: 'saving', taskId: null });
    const due = new Date(); due.setDate(due.getDate() + nextAction.dueInDays);
    const deadline = new Date(due); deadline.setHours(23, 59, 0, 0);
    const { data, error } = await supabase.from('daily_tasks').insert({
      user_id: user.id, task_text: nextAction.action.slice(0, 140), task_description: nextActionCheckText(nextAction),
      // Today, so Today's plan offers it now; the deadline is the due day.
      priority: 'high', task_date: localDate(new Date()), deadline_time: deadline.toISOString(), is_completed: false,
      // task_source only allows manual/platform (CHECK); source_tool marks Pulse's rows.
      source_tool: 'pulse', task_source: 'platform', recommendation_key: key, source_route: nextAction.tool?.route ?? null,
    }).select('id').single();
    if (error || !data) { setTask({ status: 'error', taskId: null }); return; }
    setTask({ status: 'added', taskId: data.id });
    trackPulseNextAction('added', base);
  };

  const complete = async () => {
    if (!user || !task.taskId) return;
    const taskId = task.taskId;
    setTask({ status: 'completing', taskId });
    const { error } = await supabase.from('daily_tasks').update({ is_completed: true, completed_at: new Date().toISOString() })
      .eq('id', taskId).eq('user_id', user.id);
    if (error) { setTask({ status: 'added', taskId }); return; }
    setTask({ status: 'done', taskId });
    trackPulseNextAction('completed', base);
  };

  const openTool = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!nextAction.tool) return;
    trackPulseNextAction('opened_tool', base);
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); onOpenTool(nextAction.tool.route);
  };

  const steps = [
    { label: 'Done when', text: nextAction.done },
    ...(nextAction.evidence ? [{ label: 'Evidence', text: nextAction.evidence }] : []),
    ...(nextAction.decide ? [{ label: 'Then decide', text: nextAction.decide }] : []),
  ];
  const basis = nextAction.grounded && nextAction.basis ? BASIS_LABEL[nextAction.basis] : null;
  const dueLabel = nextAction.dueInDays === 1 ? 'Due tomorrow' : `Due in ${nextAction.dueInDays} days`;

  return (
    <section aria-label="Next action" className={cn('mt-4 overflow-hidden rounded-2xl border border-border bg-card/85 text-left text-foreground', !compact && 'md:grid md:grid-cols-[1.1fr_1fr]')}>
      <div className={compact ? 'p-3' : 'p-5'}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">Next action</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{task.status === 'done' ? 'Done' : dueLabel}</span>
        </div>
        <h3 className={cn('mt-1.5 font-space-grotesk font-semibold leading-snug', compact ? 'text-sm' : 'text-base md:text-[17px]')}>{nextAction.action}</h3>
        {nextAction.why && <p className="mt-2 text-xs leading-5 text-muted-foreground md:text-[13px]">{nextAction.why}</p>}
        {nextAction.output && <p className="mt-2 text-xs leading-5 md:text-[13px]"><span className="text-muted-foreground">You'll have: </span>{nextAction.output}</p>}
        <div className={cn('mt-4 flex flex-wrap items-center', compact ? 'gap-1.5' : 'gap-2')}>
          {nextAction.tool && <a href={nextAction.tool.route} onClick={openTool}
            className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background transition-opacity hover:opacity-90">
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />Open {nextAction.tool.title}</a>}
          {user && (task.status === 'idle' || task.status === 'saving' || task.status === 'error') && <button type="button" disabled={task.status === 'saving'} onClick={() => void add()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-primary/60 disabled:opacity-60">
            <ListPlus aria-hidden="true" className="h-3.5 w-3.5" />{task.status === 'saving' ? 'Adding…' : 'Add to tasks'}</button>}
          {(task.status === 'added' || task.status === 'completing') && <button type="button" disabled={task.status === 'completing'} onClick={() => void complete()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/50 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:opacity-60">
            <Check aria-hidden="true" className="h-3.5 w-3.5" />Mark done</button>}
          {task.status === 'done' && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"><Check aria-hidden="true" className="h-3.5 w-3.5" />Done. Tell Pulse what you found</span>}
        </div>
        {task.status === 'added' && <p className="mt-2 text-xs text-muted-foreground">On your task list, with the success check.</p>}
        {task.status === 'error' && <p role="alert" className="mt-2 text-xs text-destructive">Couldn't add it. Try again.</p>}
        {basis && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
          <Check aria-hidden="true" className="h-3 w-3" />Based on {basis}</p>}
      </div>
      <div className={cn('border-t border-border bg-background/40', compact ? 'p-3' : 'p-5 md:border-l md:border-t-0')}>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Success check</h4>
        <ol className="mt-3 space-y-3">
          {steps.map((step, index) => <li key={step.label} className="grid grid-cols-[22px_1fr] gap-2.5 text-xs leading-5 md:text-[13px]">
            <span aria-hidden="true" className="grid h-[22px] w-[22px] place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">{index + 1}</span>
            <span><span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{step.label}</span>{step.text}</span>
          </li>)}
        </ol>
      </div>
    </section>
  );
}
