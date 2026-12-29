import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import SoftGateModal from '@/components/auth/SoftGateModal';
import Navigation from '@/components/Navigation';
import DemoStudioWallpaper from '@/components/wallpapers/DemoStudioWallpaper';
import EmailDemoLink from '@/components/demo-studio/working/EmailDemoLink';
import ScreenshotCheck, { type OriginalShot } from '@/components/demo-studio/working/ScreenshotCheck';
import WorkingDemoPlayer from '@/components/demo-studio/working/WorkingDemoPlayer';
import WorkingDemoWorkspace from '@/components/demo-studio/working/WorkingDemoWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceFrame } from '@/contexts/WorkspaceFrameContext';
import { useSubscription } from '@/hooks/useSubscription';
import { exampleDemos } from '@/data/exampleDemos';
import { captureEvent } from '@/lib/analytics';
import { openEmailedDemo } from '@/lib/demoStudio/emailDemoLink';
import { fileToDownscaledDataUrl, readTryDraft } from '@/lib/demoStudio/tryDraft';
import { firstWait, nextWait, waitView } from '@/lib/demoStudio/demoWait';
import { generateWorkingDemo, GuestLimitError, type DemoStage } from '@/lib/demoStudio/workingDemo';
import { draftPayload, keepDraft, keptDraft, readDraftPayload, type WorkingDemoDraft } from '@/lib/demoStudio/workingDemoDraft';
import { saveWorkingDemo, WORKING_DEMO_THEME } from '@/lib/demoStudio/workingDemoSave';
import { rememberIntendedAccountType } from '@/lib/intendedAccountType';
import { trackJourneyEvent } from '@/lib/journeyOutcomes';
import { trackCurrentActivationJourneyEvent } from '@/lib/retentionSystem';
import { rememberToolHandoff } from '@/lib/toolHandoff';
import { claimDemoGuestArtifact, createDemoGuestArtifact, loadDemoGuestArtifact, type DemoGuestArtifactRef } from '@/lib/guestActivationArtifacts';
import { resolveIcpSource } from '@/lib/icpHandoffSource';
import { icpArtifactToDemoBrief } from '@/lib/icpToDemoBrief';
import { cn } from '@/lib/utils';

/** The older screenshot page, for links and drafts made with it. */
const OlderTryPage = lazy(() => import('./TryPage'));

const TRY_PATH = '/demo-studio/try';
const MAX_SHOTS = 3;
interface Shot { file: File; url: string }

/** One sentence in, a clickable product out. Guests play all of it; an account is for keeping and sharing it. */
function WorkingDemoTry({ onOlderDraft }: { onOlderDraft: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const framed = useWorkspaceFrame();
  const { subscriptionData } = useSubscription({ fetchTiers: false });
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  /** Sent by Product mode on the homepage: made on arrival, without asking again. */
  const [sent] = useState(() => { const words = (location.state as { describe?: unknown } | null)?.describe; return typeof words === 'string' ? words.trim().slice(0, 5000) : ''; });
  const source = params.get('source') === 'hero-product' ? 'hero-product' : 'demo_try';
  const guest = params.get('guest');
  /** From the "Email me the link" email. */
  const emailed = params.get('resume');
  const returning = params.get('hydrate') === '1';
  const seed = (params.get('seed') ?? '').trim().slice(0, 5000);

  const [description, setDescription] = useState(sent || seed);
  const [audience, setAudience] = useState('');
  const [problem, setProblem] = useState('');
  const [fromIcp, setFromIcp] = useState(false);
  const icp = useRef<{ id: string; audience: string } | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  /** The screenshots this demo was made from, to compare it with. */
  const [originals, setOriginals] = useState<OriginalShot[]>([]);
  const [stage, setStage] = useState<DemoStage | null>(sent ? { stage: 'designing' } : null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<WorkingDemoDraft | null>(() => (guest || emailed || sent || seed ? null : keptDraft()));
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(returning);
  const [opening, setOpening] = useState(Boolean(guest || emailed) && !returning);
  const [stored, setStored] = useState<DemoGuestArtifactRef | null>(null);
  const [gate, setGate] = useState<'save' | 'another' | null>(null);
  /** The demo they had before pressing "New demo"; it is only replaced once the next one is ready. */
  const [previous, setPrevious] = useState<WorkingDemoDraft | null>(() => (sent || seed ? keptDraft() : null));
  const [example, setExample] = useState<number | null>(null);
  const latest = useRef(draft);
  const saved = useRef(false);
  const run = useRef(0);

  const show = useCallback((next: WorkingDemoDraft | null) => {
    latest.current = next;
    setDraft(next);
    setVersion((now) => now + 1);
    keepDraft(next);
  }, []);
  useEffect(() => () => { run.current += 1; }, []);

  // A guest who arrived with an idea is not asked for it again after signing up.
  useEffect(() => {
    if (!seed || authLoading || user || returning) return;
    rememberToolHandoff({ mode: 'product', tool: 'demo_studio', seed });
    rememberIntendedAccountType('founder');
  }, [authLoading, returning, seed, user]);

  // Someone who already described their customer does not do it twice.
  useEffect(() => {
    if (authLoading || draft || guest || emailed || sent) return;
    let active = true;
    void resolveIcpSource({ userId: user?.id ?? null, draftId: params.get('icp') }).then((found) => {
      if (!active || !found) return;
      const brief = icpArtifactToDemoBrief(found.artifact);
      if (found.draftId) icp.current = { id: found.draftId, audience: brief.patch.audience || '' };
      setAudience((now) => now || brief.patch.audience || '');
      setProblem((now) => now || brief.patch.problem || '');
      setDescription((now) => now || brief.tryDescription);
      setFromIcp(true);
    }).catch(() => {});
    return () => { active = false; };
    // Once per visit; the rest are guards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id]);

  const save = useCallback(async (item: WorkingDemoDraft, token?: string) => {
    if (!user || saved.current) return;
    saved.current = true;
    setSaving(true);
    try {
      const result = await saveWorkingDemo({ user, plan: subscriptionData?.subscription_tier, draft: item });
      if (token) await claimDemoGuestArtifact(token, result.demoId).catch(() => {});
      captureEvent('working_demo_saved', { demo_id: result.demoId, published: result.published });
      keepDraft(null);
      navigate(`/demo-studio/projects/${result.projectId}/demos/${result.demoId}/build`, { replace: true });
    } catch (failure) {
      saved.current = false;
      setSaving(false);
      toast.error(failure instanceof Error ? failure.message : 'Could not save your demo. It is still here; please try again.');
    }
  }, [navigate, subscriptionData?.subscription_tier, user]);

  // Back from sign-up, or from the link in an email: open the same demo, and finish the save they asked for.
  useEffect(() => {
    if (authLoading || (!guest && !emailed && !returning)) return;
    let active = true;
    void (async () => {
      try {
        if (emailed && !returning) {
          const found = await openEmailedDemo(emailed);
          if (!active) return;
          if (found.older) { onOlderDraft(); return; }
          if (!found.draft) throw new Error('We could not open this demo. Describe your product again to make a new one.');
          captureEvent('demo_try_resume_opened', { tool: 'demo_studio_try', source: 'resume_email', kind: 'working_demo', is_authenticated: Boolean(user) });
          show(found.draft);
          setOpening(false);
          // Kept in this tab from here on, so a reload shows their changes and not the emailed version.
          navigate(TRY_PATH, { replace: true });
          return;
        }
        const older = guest ? (await loadDemoGuestArtifact(guest)).draft : null;
        const item = guest ? readDraftPayload(older) : keptDraft();
        if (!active) return;
        if (!item && ((older && (older as { kind?: string }).kind !== 'working_demo') || (!guest && readTryDraft()))) { onOlderDraft(); return; }
        if (!item) throw new Error('This demo link has expired. Describe your product again to make a new one.');
        show(item);
        setOpening(false);
        if (returning && user) await save(item, guest ?? undefined);
        else setSaving(false);
      } catch (failure) {
        if (!active) return;
        setSaving(false);
        setOpening(false);
        setError(failure instanceof Error ? failure.message : 'We could not open this demo.');
      }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, guest, emailed, returning]);

  const build = async () => {
    const mine = ++run.current;
    setError('');
    setExample(null);
    setStage({ stage: 'designing' });
    const activation = { tool: 'demo_studio_try', source: 'demo_try', input_mode: 'working_demo', screenshot_count: shots.length, is_authenticated: Boolean(user) };
    const journey = { tool: 'demo_studio' as const, artifact_type: 'interactive_demo_preview', source: 'demo_try' };
    captureEvent('activation_first_input_submitted', activation);
    trackJourneyEvent('journey_aha_started', { ...journey, outcome_status: 'draft' });
    captureEvent('working_demo_started', { source, screenshots: shots.length, has_icp: fromIcp, is_authenticated: Boolean(user) });
    try {
      const screenshots = await Promise.all(shots.map((shot) => fileToDownscaledDataUrl(shot.file, 1024, 0.8)));
      const result = await generateWorkingDemo({ description, audience, problem, screenshots }, (now) => { if (run.current === mine) setStage(now); });
      if (run.current !== mine) return;
      if (user) void trackCurrentActivationJourneyEvent(user.id, 'activation_first_output_generated', activation).then((done) => { if (!done) captureEvent('activation_first_output_generated', activation); });
      else captureEvent('activation_first_output_generated', activation);
      captureEvent('working_demo_generated', { source, duration_ms: result.meta?.ms, repaired: result.meta?.repaired, screenshots: shots.length });
      const unread = result.demo.screenshots?.filter((shot) => !shot.legible) ?? [];
      if (unread.length) toast.info(`We could not read screenshot ${unread.map((shot) => shot.index + 1).join(' and ')}, so it is not in the demo.`);
      setStored(null);
      setPrevious(null);
      setOriginals((result.demo.screenshots ?? []).filter((shot, at, all) => shot.legible && shots[shot.index] && all.findIndex((other) => other.index === shot.index) === at)
        .map((shot) => ({ url: shots[shot.index].url, note: shot.note, number: shot.index + 1 })));
      // Linked to the ICP only while the demo is still for that ICP's customer.
      show({ description, demo: result.demo, icpAnalysisId: icp.current && icp.current.audience === audience ? icp.current.id : null });
    } catch (failure) {
      if (run.current !== mine) return;
      if (failure instanceof GuestLimitError) {
        captureEvent('working_demo_guest_limit', { source });
        setError(failure.message);
        setGate('another');
        return;
      }
      captureEvent('working_demo_failed', { screenshots: shots.length });
      setError(failure instanceof Error ? failure.message : 'Your demo did not finish. Please try again.');
    } finally { if (run.current === mine) setStage(null); }
  };

  const buildRef = useRef(build);
  buildRef.current = build;
  useEffect(() => {
    if (!sent || authLoading) return;
    const start = setTimeout(() => {
      // Cleared first, so a reload shows the finished demo instead of making another.
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
      void buildRef.current();
    });
    return () => clearTimeout(start);
    // Once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, sent]);

  const saveOrJoin = async () => {
    const item = latest.current;
    if (!item) return;
    if (user) { await save(item); return; }
    setSaving(true);
    // Kept on the server too: the confirmation email opens a new tab, which cannot see this one.
    const ref = await createDemoGuestArtifact(draftPayload(item) as never, 'working_demo').catch(() => null);
    setStored(ref);
    setSaving(false);
    setGate('save');
  };

  const addFiles = (files: FileList | null) => {
    const images = [...(files ?? [])].filter((file) => file.type.startsWith('image/'));
    setShots((now) => [...now, ...images.slice(0, MAX_SHOTS - now.length).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };

  const returnPath = stored ? `${TRY_PATH}?hydrate=1&guest=${encodeURIComponent(stored.resumeToken)}` : `${TRY_PATH}?hydrate=1`;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background">
      <DemoStudioWallpaper quiet={Boolean(draft && !stage) || opening || example !== null} />
      <Navigation />
      <main className={cn('relative z-10 mx-auto w-full max-w-7xl px-4 pb-14 sm:px-6', framed ? 'pt-8' : 'pt-28 sm:pt-32')}>
      <SEO title="Demo Studio: turn an idea into a clickable demo" description="Describe your product and get a working demo you can click through and share." url="/demo-studio" />
      {opening ? (
        <p className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" />Opening your demo</p>
      ) : saving && returning ? (
        <p className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" />Saving your demo</p>
      ) : draft && !stage ? (
        <WorkingDemoWorkspace
          key={version} initial={draft.demo} description={draft.description} theme={WORKING_DEMO_THEME}
          onChange={(demo) => { const next = { ...draft, demo }; latest.current = next; keepDraft(next); setStored(null); }}
          onComplete={() => captureEvent('working_demo_completed', { surface: 'try', source, is_authenticated: Boolean(user) })}
          heading={(
            <>
              <h1 className="text-3xl font-semibold tracking-tight">{draft.demo.productName}</h1>
              <button type="button" className="mt-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => { saved.current = false; setPrevious(latest.current); setDraft(null); setDescription(''); setError(''); }}>Make another demo</button>
            </>
          )}
          shareHint={user ? 'Press Save and share to publish it and copy its link.' : 'Press Save and share. A free account gives you a link to send.'}
          actions={() => (
              <Button disabled={saving} onClick={() => void saveOrJoin()}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save and share</Button>
          )}
          below={({ demo, ask, asking }) => (originals.length > 0 || !user) && (
            <div className="mt-10 space-y-10">
              {originals.length > 0 && <ScreenshotCheck demo={demo} originals={originals} onAsk={ask} asking={asking} />}
              {!user && !authLoading && <EmailDemoLink demo={demo} description={draft.description} />}
            </div>
          )}
        />
      ) : (
        <>
          <form className="mx-auto max-w-2xl" onSubmit={(event) => { event.preventDefault(); void build(); }}>
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{stage ? 'Making your demo' : 'Show it before you build it'}</h1>
            <p className="mt-3 text-lg text-muted-foreground">{stage ? 'Stay on this page. It opens here as soon as it is ready.' : 'Describe your product in a sentence. You get a demo people can click through, and a link to send them.'}</p>
            {previous && !stage && <button type="button" className="mt-4 text-sm font-medium text-foreground underline underline-offset-4" onClick={() => { show(previous); setPrevious(null); }}>Back to {previous.demo.productName}</button>}
            {stage ? <Progress stage={stage} shots={shots.length} description={description} /> : (
              <>
                <div className="mt-8 rounded-2xl border border-border bg-card p-3 focus-within:ring-2 focus-within:ring-ring">
                  <Textarea aria-label="Describe your product" rows={3} maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A booking app for hairdressers who rent a chair" className="resize-none border-0 bg-transparent text-base shadow-none focus-visible:ring-0" />
                  {shots.length > 0 && (
                    <ul className="flex gap-2 px-1 pb-2">
                      {shots.map((shot, index) => (
                        <li key={shot.url} className="relative"><img src={shot.url} alt={`Screenshot ${index + 1}`} className="h-16 w-24 rounded-md border border-border object-cover" />
                          <button type="button" aria-label={`Remove screenshot ${index + 1}`} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background !min-h-0 !min-w-0" onClick={() => { URL.revokeObjectURL(shot.url); setShots((now) => now.filter((item) => item !== shot)); }}><X className="h-3 w-3" /></button></li>
                      ))}
                    </ul>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <label className={cn('inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-within:ring-2 focus-within:ring-ring', shots.length >= MAX_SHOTS && 'pointer-events-none opacity-50')}>
                      <ImagePlus className="h-4 w-4 shrink-0" /><span className="whitespace-nowrap">Add screenshots</span><span className="hidden sm:inline">(optional)</span>
                      <input type="file" accept="image/*" multiple className="sr-only" disabled={shots.length >= MAX_SHOTS} onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
                    </label>
                    <Button type="submit" disabled={description.trim().length < 3}>Make my demo<ArrowRight className="ml-2 h-4 w-4" /></Button>
                  </div>
                </div>
                {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
                <details className="mt-4 text-sm" open={fromIcp || undefined}>
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">{fromIcp ? 'Using your ICP. Check it here.' : 'Who is it for? (optional)'}</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Input aria-label="Who it is for" value={audience} maxLength={300} onChange={(event) => setAudience(event.target.value)} placeholder="Hairdressers renting a chair" />
                    <Input aria-label="Their problem" value={problem} maxLength={300} onChange={(event) => setProblem(event.target.value)} placeholder="Bookings spread over three apps" />
                  </div>
                </details>
              </>
            )}
          </form>
          {!stage && (
            <section className="mx-auto mt-14 max-w-2xl lg:max-w-5xl" aria-labelledby="demo-examples">
              <h2 id="demo-examples" className="text-lg font-semibold">Or play an example first</h2>
              <p className="mt-1 text-sm text-muted-foreground">Invented products, each made here from the sentence shown.</p>
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {exampleDemos.map((item, index) => (
                  <button key={item.demo.productName} type="button" aria-expanded={example === index} onClick={() => { setExample(example === index ? null : index); captureEvent('working_demo_example_opened', { example: item.demo.productName }); }}
                    className={cn('flex flex-col rounded-xl border border-border border-t-4 bg-card p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none', example === index && 'ring-2 ring-ring')} style={{ borderTopColor: item.demo.color }}>
                    <span className="font-semibold">{item.demo.productName}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{item.description}</span>
                  </button>
                ))}
              </div>
              {example !== null && <WorkingDemoPlayer key={example} className="mt-6" demo={exampleDemos[example].demo} />}
            </section>
          )}
        </>
      )}
      <SoftGateModal
        open={gate !== null} onOpenChange={(open) => { if (!open) setGate(null); }} trigger={gate === 'another' ? 'working-demo-limit' : 'working-demo-save'}
        title={gate === 'another' ? 'Create a free account to make another' : 'Get your share link'}
        description={gate === 'another' ? 'Your first demo was free to try. Your new idea is kept and will be waiting for you.' : 'Create a free account. Your demo is saved as it is, and its link is on the next page.'}
        returnPathOverride={gate === 'another' ? `${TRY_PATH}?seed=${encodeURIComponent(description.trim().slice(0, 1500))}` : returnPath} signupSource="demo-try" entryId="demo_try" activationTool="demo_studio" journeyTool="demo_studio" artifactType="working_demo"
        onBeforeAuthContinue={() => { if (gate !== 'another') keepDraft(latest.current); }}
      />
      </main>
    </div>
  );
}

export default function WorkingDemoTryPage() {
  // Links and drafts from the older page open there; it reads the same address.
  const [older, setOlder] = useState(false);
  if (older) return <Suspense fallback={null}><OlderTryPage /></Suspense>;
  return <WorkingDemoTry onOlderDraft={() => setOlder(true)} />;
}

/** Only what is really happening: each line is reported by the server as it starts. */
function Progress({ stage, shots, description }: { stage: DemoStage; shots: number; description: string }) {
  const [checked, setChecked] = useState(false);
  const [fixes, setFixes] = useState(0);
  const started = useRef(performance.now());
  const wait = useRef(firstWait(shots));
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => { const timer = setInterval(() => setElapsed((performance.now() - started.current) / 1000), 250); return () => clearInterval(timer); }, []);
  useEffect(() => { wait.current = nextWait(wait.current, stage.stage, (performance.now() - started.current) / 1000, shots); }, [shots, stage.stage]);
  const { share, text } = waitView(wait.current, elapsed);
  useEffect(() => {
    if (stage.stage === 'checking') setChecked(true);
    if (stage.stage === 'fixing') setFixes(stage.count);
  }, [stage]);
  const lines = [
    { text: shots ? 'Reading your screenshots and designing the screens' : 'Designing the screens and the story', done: stage.stage !== 'designing' },
    ...(checked || stage.stage === 'checking' ? [{ text: 'Checking that every button works', done: stage.stage !== 'checking' || false }] : []),
    ...(fixes ? [{ text: fixes === 1 ? 'Fixing one thing we found' : `Fixing ${fixes} things we found`, done: stage.stage === 'checking' }] : []),
  ];
  return (
    <>
    <p className="mt-8 line-clamp-3 font-medium">{description}</p>
    <div className="mt-3 rounded-2xl border border-border bg-card p-6">
    <div className="mb-5">
      <p className="mb-2 font-medium tabular-nums">{text}</p>
      <div role="progressbar" aria-label="Making your demo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={text} className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full origin-left rounded-full bg-primary transition-transform duration-500 ease-linear" style={{ transform: `scaleX(${share})` }} />
      </div>
    </div>
    <ul className="space-y-3" role="status" aria-live="polite">
      {lines.map((line) => (
        <li key={line.text} className={cn('flex items-center gap-3', line.done && 'text-muted-foreground')}>
          {line.done ? <Check className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}{line.text}
        </li>
      ))}
    </ul>
    </div>
    </>
  );
}
