import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, Hammer, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import Navigation from '@/components/Navigation';
import SEO from '@/components/SEO';
import DemoDistributionPanel from '@/components/demo-studio/DemoDistributionPanel';
import WorkingDemoShare from '@/components/demo-studio/working/WorkingDemoShare';
import WorkingDemoWorkspace from '@/components/demo-studio/working/WorkingDemoWorkspace';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { captureEvent } from '@/lib/analytics';
import { getDemo, getProject, publishDemo, unpublishDemo, updateDemo } from '@/lib/demoStudio/api';
import { rememberBuildPrompt } from '@/lib/demoStudio/buildHandoff';
import { canRemoveWatermark, shouldShowWatermark } from '@/lib/demoStudio/plan';
import type { DemoStudioDemo, DemoStudioProject, DemoTheme } from '@/lib/demoStudio/types';
import { readWorkingDemo, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo';

const SAVE_AFTER_MS = 700;

/** A saved working demo: play it, change it, send it. */
export default function WorkingDemoEditPage() {
  const { projectId = '', demoId = '' } = useParams();
  const { user, loading: authLoading } = useAuth();
  const { subscriptionData } = useSubscription({ fetchTiers: false });
  const navigate = useNavigate();
  const plan = subscriptionData?.subscription_tier;
  const [row, setRow] = useState<DemoStudioDemo | null>(null);
  const [project, setProject] = useState<DemoStudioProject | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [busy, setBusy] = useState(false);
  const waiting = useRef<{ demo: WorkingDemoV1; timer: ReturnType<typeof setTimeout> } | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (authLoading) return;
    if (!user) { navigate(`/login?return=${encodeURIComponent(window.location.pathname)}`, { replace: true }); return; }
    let active = true;
    void Promise.all([getDemo(demoId), getProject(projectId)]).then(([demo, owner]) => {
      if (!active) return;
      const prototype = demo && readWorkingDemo(demo.prototype, { wording: 'founder' }).demo;
      if (!demo || demo.owner_id !== user.id || !prototype) { toast.error('That demo is not here.'); navigate('/demo-studio/projects', { replace: true }); return; }
      setRow({ ...demo, prototype });
      setProject(owner);
    }).catch((error) => { if (active) toast.error(error instanceof Error ? error.message : 'Could not open this demo.'); });
    return () => { active = false; };
  }, [authLoading, user, demoId, projectId, navigate]);

  /** Saves one after another, so an older version never lands on top of a newer one. */
  const flush = (demo: WorkingDemoV1) => {
    waiting.current = null;
    queue.current = queue.current.then(() => updateDemo(demoId, { prototype: demo, title: demo.productName })).then(() => { if (!waiting.current) setSaveState('saved'); }, () => setSaveState('failed'));
    return queue.current;
  };
  const changed = (demo: WorkingDemoV1) => {
    setSaveState('saving');
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { demo, timer: setTimeout(() => void flush(demo), SAVE_AFTER_MS) };
  };
  // Leaving the page must not lose the last few words.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => { const last = waiting.current; if (last) { clearTimeout(last.timer); void flushRef.current(last.demo); } }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (waiting.current) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  if (!row?.prototype) {
    return <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Opening your demo"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  const live = row.status === 'published' && Boolean(row.public_id);
  const showWatermark = shouldShowWatermark(row.theme?.watermark, plan);
  const setTheme = async (patch: Partial<DemoTheme>) => {
    const before = row.theme;
    const theme = { ...before, ...patch };
    setRow({ ...row, theme });
    try { await updateDemo(row.id, { theme }); } catch { setRow((now) => now && { ...now, theme: before }); toast.error('Could not save that setting. Please try again.'); }
  };
  const publish = async () => {
    setBusy(true);
    try {
      const last = waiting.current;
      if (last) { clearTimeout(last.timer); await flush(last.demo); }
      const next = live ? null : await publishDemo(row.id, { ownerId: row.owner_id, ownerPlan: plan });
      if (live) await unpublishDemo(row.id);
      setRow((now) => now && { ...now, status: live ? 'draft' : 'published', public_id: next?.public_id ?? now.public_id });
      toast.success(live ? 'Your demo is private again. The link no longer works.' : 'Your demo is live.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'That did not work. Please try again.'); } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO title={`${row.title} | Demo Studio`} description="Edit and share your demo." noindex url="/demo-studio/projects" />
      <Navigation />
      <main className="mx-auto w-full max-w-7xl px-4 pb-14 pt-28 sm:px-6">
        <WorkingDemoWorkspace
          initial={row.prototype} description={row.prototype.tagline} theme={row.theme} showWatermark={showWatermark} onChange={changed}
          heading={(
            <>
              <Link to={`/demo-studio/projects/${projectId}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />{project?.name ?? 'Project'}</Link>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight">{live ? 'Your demo is live' : 'Your demo is saved'}</h1>
              <p className="mt-1 text-sm text-muted-foreground" role="status">{saveState === 'saving' ? 'Saving' : saveState === 'failed' ? 'Not saved. Check your connection and make a small change to try again.' : live ? 'All changes are saved and show on the link at once.' : 'All changes are saved.'}</p>
            </>
          )}
          actions={(demo) => (
            <>
              <Button variant="outline" onClick={() => { rememberBuildPrompt(demo); captureEvent('working_demo_build_clicked', { surface: 'saved' }); navigate('/mvp-builder?source=demo'); }}><Hammer className="mr-2 h-4 w-4" />Build the real thing</Button>
              <Button disabled={busy} variant={live ? 'outline' : 'default'} onClick={() => void publish()}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{live ? 'Unpublish' : 'Publish'}</Button>
            </>
          )}
          aside={(demo) => (
            <aside className="space-y-8">
              {live && row.public_id
                ? <WorkingDemoShare demo={demo} publicId={row.public_id} demoId={row.id} showWatermark={showWatermark} />
                : <p className="text-sm text-muted-foreground">Publish it to get a link anyone can open.</p>}
              <div className="space-y-4 border-t border-border pt-6">
                <div className="flex items-start justify-between gap-4"><Label htmlFor="demo-email" className="leading-5">Ask viewers for their email at the end</Label><Switch id="demo-email" checked={row.theme?.collectEmail === true} onCheckedChange={(on) => void setTheme({ collectEmail: on })} /></div>
                <div className="flex items-start justify-between gap-4">
                  <Label htmlFor="demo-mark" className="leading-5">Show the Creatives Takeover mark{!canRemoveWatermark(plan) && <span className="mt-1 block font-normal text-muted-foreground"><Link to="/pricing" className="underline underline-offset-4">Rising and Pro</Link> can remove it.</span>}</Label>
                  <Switch id="demo-mark" checked={showWatermark} disabled={!canRemoveWatermark(plan)} onCheckedChange={(on) => void setTheme({ watermark: on })} />
                </div>
              </div>
              {live && row.public_id && (
                <div className="space-y-4 border-t border-border pt-6">
                  <Button asChild variant="link" className="h-auto p-0"><Link to={`/demo-studio/projects/${projectId}/demos/${row.id}/analytics`}><BarChart3 className="mr-2 h-4 w-4" />See who played it</Link></Button>
                  <DemoDistributionPanel shareUrl={`${window.location.origin}/demo/${row.public_id}`} demoTitle={demo.productName} projectId={projectId} demoId={row.id} validationContextId={project?.validation_context_id} originatingHandoffId={project?.originating_handoff_id} sourceIcpAnalysisId={project?.source_icp_analysis_id} />
                </div>
              )}
            </aside>
          )}
        />
      </main>
    </div>
  );
}
