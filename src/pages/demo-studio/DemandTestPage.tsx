import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import Navigation from '@/components/Navigation';
import SEO from '@/components/SEO';
import BetPeople from '@/components/demo-studio/test/BetPeople';
import BetResult from '@/components/demo-studio/test/BetResult';
import { BetForm, BetTerms } from '@/components/demo-studio/test/BetSentence';
import '@/components/demo-studio/test/bet.css';
import { useAuth } from '@/contexts/AuthContext';
import { captureEvent } from '@/lib/analytics';
import { getDemo, getProject } from '@/lib/demoStudio/api';
import { rememberBuildPrompt } from '@/lib/demoStudio/buildHandoff';
import { decideTest, resultAsText, type DemoTest, type TestInvite } from '@/lib/demoStudio/demandTest';
import { addInvites, closeDemoTest, createDemoTest, forgetInvite, loadDemoTest, updateDemoTest, type TestTerms } from '@/lib/demoStudio/demandTestApi';
import type { DemoStudioDemo, DemoStudioProject } from '@/lib/demoStudio/types';
import { loadIcpArtifactById } from '@/lib/icpHandoffSource';
import { readWorkingDemo, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo';

/** "The bet": should this be built? Twenty people, one price, one answer. */
export default function DemandTestPage() {
  const { projectId = '', demoId = '' } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [demo, setDemo] = useState<(DemoStudioDemo & { prototype: WorkingDemoV1 }) | null>(null);
  const [project, setProject] = useState<DemoStudioProject | null>(null);
  const [test, setTest] = useState<DemoTest | null>(null);
  const [invites, setInvites] = useState<TestInvite[]>([]);
  const [audience, setAudience] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (authLoading) return;
    if (!userId) { navigate(`/login?return=${encodeURIComponent(window.location.pathname)}`, { replace: true }); return; }
    let active = true;
    void (async () => {
      try {
        const [row, owner, saved] = await Promise.all([getDemo(demoId), getProject(projectId), loadDemoTest(demoId)]);
        if (!active) return;
        const prototype = row && readWorkingDemo(row.prototype, { wording: 'founder' }).demo;
        if (!row || row.owner_id !== userId || !prototype) { toast.error('That demo is not here.'); navigate('/demo-studio/projects', { replace: true }); return; }
        const icp = !saved && owner?.source_icp_analysis_id ? await loadIcpArtifactById(userId, owner.source_icp_analysis_id) : null;
        if (!active) return;
        const role = icp?.artifact.draftDocument.customer.roleLine?.trim() ?? '';
        setAudience(role.length <= 60 ? role : '');
        setDemo({ ...row, prototype });
        setProject(owner);
        setTest(saved?.test ?? null);
        setInvites(saved?.invites ?? []);
        setState('ready');
      } catch { if (active) setState('failed'); }
    })();
    return () => { active = false; };
  }, [authLoading, demoId, navigate, projectId, userId]);

  // People answer while the founder is away from this tab.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible' || !userId) return;
      void loadDemoTest(demoId).then((saved) => { if (saved) { setTest(saved.test); setInvites(saved.invites); } }).catch(() => {});
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [demoId, userId]);

  const result = useMemo(() => (test ? decideTest(test, invites) : null), [test, invites]);
  const verdict = result?.verdict ?? null;
  useEffect(() => { if (verdict && test) captureEvent('demand_test_result', { test_id: test.id, verdict }); }, [test?.id, verdict]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); return true; } catch (error) { toast.error(error instanceof Error ? error.message : 'That did not work. Please try again.'); return false; } finally { setBusy(false); }
  };

  if (state === 'failed') return <div className="grid min-h-screen place-items-center p-6 text-center"><p role="alert">We could not open this test. <button type="button" className="underline underline-offset-4" onClick={() => window.location.reload()}>Try again</button></p></div>;
  if (state === 'loading' || !demo) return <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Opening your test"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const product = demo.prototype.productName;
  const back = `/demo-studio/projects/${projectId}/demos/${demoId}/build`;
  const live = demo.status === 'published' && Boolean(demo.public_id);
  const start = (terms: TestTerms) => act(async () => {
    setTest(await createDemoTest(demoId, terms));
    setInvites([]);
    captureEvent('demand_test_started', { demo_id: demoId, people: terms.people, target: terms.target });
  });
  const again = () => act(async () => {
    if (test && !test.closed_at) await closeDemoTest(test.id);
    setAudience(test?.audience ?? '');
    setTest(null);
    setInvites([]);
  });
  const pmf = `/pmf-lab?${new URLSearchParams({ ...(project?.validation_context_id ? { context: project.validation_context_id } : {}), project: projectId, demo: demoId, step: 'interviews' })}`;
  const copyResult = async () => {
    if (!test || !result) return;
    try { await navigator.clipboard.writeText(resultAsText(product, test, result)); toast.success('Copied, without anyone’s name.'); } catch { toast.error('Could not copy. Your browser blocked it.'); }
  };

  return (
    <div className="min-h-screen bg-[#2446b8]">
      <SEO title={`Should you build ${product}? | Demo Studio`} description="Test demand before you build." noindex url="/demo-studio/projects" />
      <Navigation />
      <main className="bet-page">
        <div className="mx-auto w-full max-w-6xl space-y-8 px-4 pb-16 pt-8 sm:px-6">
          <header>
            <Link to={back} className="inline-flex items-center gap-1 text-sm text-white/85 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />{product} demo</Link>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Should you build {product}?</h1>
            <p className="mt-2 max-w-3xl text-white/90">Show the demo to people it is for, with a real price, and let their answers decide.</p>
          </header>

          {!live ? (
            <section className="bet-slip"><p className="text-lg font-semibold">Publish the demo first, so people can open it.</p><Link className="bet-btn go mt-4" to={back}>Go to the demo</Link></section>
          ) : !test || !result ? (
            <section className="bet-slip" aria-label="Your bet"><BetForm product={product} audience={audience} busy={busy} submit="Place the bet" onSubmit={(terms) => void start(terms)} /></section>
          ) : (
            <>
              {result.verdict ? (
                <BetResult
                  test={test} result={result} terms={<BetTerms product={product} test={test} />}
                  actions={(
                    <>
                      {verdict === 'build' && <button type="button" className="bet-btn go" onClick={() => { rememberBuildPrompt(demo.prototype); captureEvent('working_demo_build_clicked', { surface: 'test_result' }); navigate('/mvp-builder?source=demo'); }}>Start the MVP</button>}
                      {verdict === 'change' && <Link className="bet-btn go" to={back}>Change the demo</Link>}
                      {verdict === 'stop' && <Link className="bet-btn go" to="/demo-studio/try">Try a new idea</Link>}
                      {result.yes.length > 0 && <Link className="bet-btn" to={pmf}>Log your calls in PMF Lab</Link>}
                      {(result.ended || verdict === 'build') && <button type="button" className={verdict === 'too_few' ? 'bet-btn go' : 'bet-btn'} disabled={busy} onClick={() => void again()}>Place a new bet</button>}
                      <button type="button" className="bet-btn" onClick={() => void copyResult()}>Copy the result</button>
                    </>
                  )}
                />
              ) : (
                <section className="bet-slip" aria-label="Your bet">
                  {editing && !test.locked_at ? (
                    <BetForm product={product} test={test} busy={busy} submit="Save" onCancel={() => setEditing(false)} onSubmit={(terms) => void act(async () => { setTest(await updateDemoTest(test.id, terms)); setEditing(false); })} />
                  ) : (
                    <>
                      <p className="bet-say"><BetTerms product={product} test={test} /></p>
                      <p className="mt-4 text-lg"><b>{result.counted.length} of {test.people}</b> opened it. <b>{result.yes.length}</b> said yes, <b>{result.no.length}</b> said no.</p>
                      <p className="bet-muted mt-1">{result.counted.length >= test.people ? 'Enough people have opened it. Wait for the last answers, or settle the bet now.' : test.locked_at ? 'The bet is fixed now that someone has opened it.' : 'You can still change it. It is fixed when the first person opens their link.'}</p>
                      <div className="mt-4 flex flex-wrap gap-3">
                        {!test.locked_at && <button type="button" className="bet-btn" onClick={() => setEditing(true)}>Change the bet</button>}
                        {result.counted.length >= test.people && <button type="button" className="bet-btn go" disabled={busy} onClick={() => void act(async () => setTest(await closeDemoTest(test.id)))}>Settle it now</button>}
                      </div>
                    </>
                  )}
                </section>
              )}
              <section className="bet-slip" aria-label="People">
                <BetPeople
                  product={product} publicId={demo.public_id!} invites={invites} ended={result.ended} busy={busy}
                  onAdd={(names) => act(async () => { const added = await addInvites(test.id, names); setInvites((now) => [...now, ...added]); captureEvent('demand_test_people_added', { count: added.length }); })}
                  onForget={(invite) => void act(async () => { const left = await forgetInvite(invite); setInvites((now) => now.flatMap((item) => (item.id !== invite.id ? [item] : left ? [left] : []))); })}
                />
              </section>
            </>
          )}
          <p className="max-w-3xl text-sm text-white/85">4 of 20 to build and 0 to stop are starting rules, not proven thresholds. Reserving is free for the person, so treat a yes as a reason to talk, not as a sale.</p>
        </div>
      </main>
    </div>
  );
}
