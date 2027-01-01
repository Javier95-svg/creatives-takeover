import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Pencil, Plus } from 'lucide-react';

import SEO, { createBreadcrumbSchema } from '@/components/SEO';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import { PreviewModeWrapper } from '@/components/ui/PreviewModeWrapper';
import { BlurredToolPreview } from '@/components/ui/BlurredToolPreview';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DashboardDisclosure } from '@/components/dashboard/DashboardDisclosure';
import { ToolPageShell } from '@/components/tool-shell/ToolPageShell';
import { ToolProjectContext } from '@/components/tool-shell/ToolProjectContext';
import { useActiveProjectContext } from '@/hooks/useActiveProjectContext';
import PMFLabWallpaper, { PMFLabChart } from '@/components/wallpapers/PMFLabWallpaper';
import { PMFSurveyStep } from '@/components/pmf/PMFSurveyStep';
import PMFDiscoveryPipeline from '@/components/pmf/PMFDiscoveryPipeline';
import PMFOutcomeCapture from '@/components/pmf/PMFOutcomeCapture';
import { AddPeople } from '@/components/pmf/lab/AddPeople';
import { BookingTimes } from '@/components/pmf/lab/BookingTimes';
import { FindingsReview } from '@/components/pmf/lab/FindingsReview';
import { Learned, Patterns, VerdictHistory } from '@/components/pmf/lab/Learned';
import { NextConversation } from '@/components/pmf/lab/NextConversation';
import { PlaceAsks } from '@/components/pmf/lab/PlaceAsks';
import { PmfSetupForm } from '@/components/pmf/lab/PmfSetupForm';
import { Standing } from '@/components/pmf/lab/Standing';
import { FindPeople, placesFor, type FindWay } from '@/components/pmf/lab/FindPeople';
import { ToolStepper } from '@/components/tool-shell/ToolStepper';
import { FIRST_READ_INTERVIEWS } from '@/lib/pmfConversations';
import { useCustomerDiscovery } from '@/hooks/useCustomerDiscovery';
import { useLeanStartupStore } from '@/store/leanStartupStore';
import { followUpState } from '@/lib/pmfConversations';
import { usePmfBooking } from '@/hooks/usePmfBooking';
import { usePmfDecision } from '@/hooks/usePmfDecision';
import { usePmfUserSurvey } from '@/hooks/usePmfUserSurvey';
import { usePMFSurvey } from '@/hooks/usePMFSurvey';
import { useDiscoveryLeads } from '@/hooks/useDiscoveryLeads';
import { useMessaging } from '@/hooks/useMessaging';
import { useAuth } from '@/contexts/AuthContext';
import { usePlanAccess } from '@/hooks/usePlanAccess';
import { normalizeStoredArtifact } from '@/lib/icpDraftArtifacts';
import { getPublicTabConfig } from '@/config/publicTabVisibility';
import { captureEvent, trackToolOpened } from '@/lib/analytics';
import { supabase } from '@/integrations/supabase/client';
import { ensurePrebuildContext, getPrebuildContext, listPrebuildContexts, type PrebuildValidationContext } from '@/lib/prebuildContext';
import { evidenceCaseLabels } from '@/lib/evidenceCaseLabels';
import { consumeJourneyHandoff, findJourneyHandoff, trackPrebuildLineageEvent } from '@/lib/journeyOutcomes';
import { leadDisplayHandle, markDiscoveryLeadsInterviewed, type PMFDiscoveryLead } from '@/lib/pmfDiscoveryLeads';
import { publishPulseToolState } from '@/lib/pulseToolState';
import { pmfLabPulseState } from '@/lib/pulseToolStates';
import { CLAIM_TITLE, problemClaimsOpen } from '../../supabase/functions/_shared/pmf-claims';
import { inTest, verdictWord } from '../../supabase/functions/_shared/pmf-findings';
import { CLAIMS } from '../../supabase/functions/_shared/pmf-verdict';
import { STATE_LABEL } from '@/components/pmf/lab/shared';

const structuredData = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'PMF Lab',
    description: 'Find people to interview, keep what they told you, and see whether the evidence says build, narrow, pivot or stop.',
    url: 'https://creatives-takeover.com/pmf-lab',
  },
];

type Stage = 'find' | 'talk' | 'verdict';
const STEP = 'space-y-6 [&_[id^=pmf-]]:scroll-mt-48';
/** Which step holds a section, so a link or button opens the right one first. */
const stageOf = (id: string): Stage => (['pmf-people', 'pmf-add-people', 'pmf-place-asks', 'pmf-list'].includes(id) ? 'find'
  : ['pmf-standing', 'pmf-learned', 'pmf-outcome'].includes(id) ? 'verdict' : 'talk');
const PURPOSE = 'Talk to the right people, keep what they said, and see whether to build, narrow, pivot or stop.';

export default function PMFLabPage() {
  const { user } = useAuth();
  const publicTab = getPublicTabConfig('/pmf-lab');
  const { hasAccess, upgradeTarget } = usePlanAccess('pmf_lab');
  const markToolUsed = useLeanStartupStore(s => s.markToolUsed);
  const [icpPersonaName, setIcpPersonaName] = useState<string | null>(null);
  const [icpDraftId, setIcpDraftId] = useState<string | null>(null);
  const [waitlistProductName, setWaitlistProductName] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const outcomeAnalysisId = searchParams.get('outcome');
  const icpParam = searchParams.get('icp');
  const [validationContextId, setValidationContextId] = useState<string | null>(searchParams.get('context'));
  const [originatingHandoffId, setOriginatingHandoffId] = useState<string | null>(searchParams.get('handoff'));
  const [demoProjectId, setDemoProjectId] = useState<string | null>(searchParams.get('project'));
  const [demoId, setDemoId] = useState<string | null>(searchParams.get('demo'));
  const [contexts, setContexts] = useState<PrebuildValidationContext[] | null>(null);
  const [contextStartedAt, setContextStartedAt] = useState<string | null>(null);
  // Opening the idea's evidence case failed; without this the page spun forever.
  const [contextOpenFailed, setContextOpenFailed] = useState(false);
  const [contextOpenAttempt, setContextOpenAttempt] = useState(0);
  const navigate = useNavigate();
  const { startConversation } = useMessaging({ autoLoad: false });
  const [chosenLeadId, setChosenLeadId] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<{ id: string; left: { from: number; total: number } | null } | null>(null);
  const [editingSetup, setEditingSetup] = useState(false);
  const [demoUrl, setDemoUrl] = useState<string | null>(null);
  // Which workspace project the evidence case was last chosen for.
  const autoContextForRef = useRef<string | null>(null);
  const projectContext = useActiveProjectContext();
  const projectIcpId = projectContext.outcomes?.icpDraftId ?? null;
  const hubViewedRef = useRef(false);
  const linkedRef = useRef<string | null>(null);

  const loadedProject = useRef<string | null>(null);
  const selectContext = (context: PrebuildValidationContext) => {
    setValidationContextId(context.id);
    setContextStartedAt(context.created_at);
    const next = new URLSearchParams(searchParams);
    if (validationContextId && validationContextId !== context.id) {
      setDemoProjectId(null); setDemoUrl(null); setDemoId(null); setOriginatingHandoffId(null);
      for (const key of ['project','demo','handoff','lead','survey','analysis']) next.delete(key);
    }
    next.set('context', context.id);
    if (context.icp_analysis_id) next.set('icp', context.icp_analysis_id);
    else next.delete('icp');
    setSearchParams(next, { replace: true });
  };

  // A new case is only ever made once at a time: opening the page and a
  // re-render, or a double click, must not leave empty duplicates behind.
  const creatingCaseRef = useRef(false);
  const startNewCase = (label?: string | null) => {
    if (!user || creatingCaseRef.current) return;
    creatingCaseRef.current = true;
    void ensurePrebuildContext({ userId: user.id, explicitlyUnscoped: true, label: label ?? null, sourceTool: 'pmf_lab', projectId: projectContext.projectId })
      .then((context) => {
        setContexts((items) => [context, ...(items ?? [])]);
        selectContext(context);
      })
      .finally(() => { creatingCaseRef.current = false; });
  };
  // Starting another idea separates its evidence from the current one, so it
  // is a deliberate, named step rather than a dropdown option that acts at once.
  const [newIdeaOpen, setNewIdeaOpen] = useState(false);
  const [newIdeaName, setNewIdeaName] = useState('');

  // Only this startup's evidence cases (project_id since 20261123180000). The
  // list is cleared first on a switch so the previous startup's first case is
  // never picked automatically.
  useEffect(() => {
    if (!user || projectContext.isLoading) return;
    let active = true;
    loadedProject.current = null;
    setContexts(null);
    void listPrebuildContexts(user.id, projectContext.projectId)
      .then((items) => { if (active) { loadedProject.current = projectContext.projectId ?? 'none'; setContexts(items); } })
      .catch(() => { if (active) setContextOpenFailed(true); });
    return () => { active = false; };
  }, [user, projectContext.projectId, projectContext.isLoading]);

  useEffect(() => {
    if (!user || validationContextId || !icpParam) return;
    setContextOpenFailed(false);
    void ensurePrebuildContext({ userId: user.id, icpAnalysisId: icpParam, sourceTool: 'pmf_lab' })
      .then((context) => selectContext(context))
      .catch(() => setContextOpenFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icpParam, user, validationContextId, contextOpenAttempt]);

  // Evidence never mixes across ideas: every interview, survey and verdict belongs to
  // one case. Open the case for the workspace project's customer profile
  // (creating it if needed), and follow the project when the founder switches.
  // An explicit ?context= link is kept on first open.
  useEffect(() => {
    if (!user || !hasAccess || contexts === null || projectContext.isLoading) return;
    const key = projectContext.projectId ?? 'none';
    if (loadedProject.current !== key || autoContextForRef.current === key) return;
    const firstOpen = autoContextForRef.current === null;
    autoContextForRef.current = key;
    if (firstOpen && (icpParam || validationContextId)) return;
    if (projectIcpId) {
      void ensurePrebuildContext({
        userId: user.id,
        icpAnalysisId: projectIcpId,
        label: projectContext.project?.title ?? null,
        sourceTool: 'pmf_lab',
      }).then((context) => {
        setContexts((items) => (items?.some((item) => item.id === context.id) ? items : [context, ...(items ?? [])]));
        selectContext(context);
      }).catch(() => setContextOpenFailed(true));
      return;
    }
    if (contexts.length > 0) selectContext(contexts[0]);
    else startNewCase(projectContext.project?.title ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contexts, hasAccess, icpParam, user, validationContextId, projectContext.projectId, projectContext.isLoading, projectIcpId]);

  useEffect(() => {
    if (!user || !demoProjectId || demoId) return;
    void (supabase as any).from('demo_studio_demos').select('id')
      .eq('owner_id', user.id).eq('project_id', demoProjectId).eq('status', 'published')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }: { data: { id: string } | null }) => setDemoId(data?.id ?? null));
  }, [demoId, demoProjectId, user]);

  useEffect(() => {
    const sourceId = searchParams.get('concept') || demoId;
    if (!validationContextId || !sourceId || originatingHandoffId) return;
    void findJourneyHandoff('pmf_lab', sourceId).then((handoff) => {
      if (!handoff) return;
      setOriginatingHandoffId(handoff.id);
      trackPrebuildLineageEvent('prebuild_handoff_opened', {
        validationContextId, handoffId: handoff.id, sourceTool: 'demo_studio', destinationTool: 'pmf_lab', artifactId: sourceId,
      });
    }).catch(() => undefined);
  }, [demoId, originatingHandoffId, validationContextId, searchParams]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const loadContext = async () => {
      if (!validationContextId) return;
      const context = await getPrebuildContext(user.id, validationContextId);
      if (!active) return;
      if (!context) {
        setValidationContextId(null);
        return;
      }
      setContextStartedAt(context.created_at);
      const scopedIcpId = context.icp_analysis_id;
      const icpBase = supabase
        .from('icp_analysis_results')
        .select('id, target_audience, industry, business_description, analysis_data')
        .eq('user_id', user.id);
      const icpQuery = scopedIcpId
        ? icpBase.eq('id', scopedIcpId).maybeSingle()
        : Promise.resolve({ data: null, error: null });

      let demoQuery = (supabase as any)
        .from('demo_studio_projects')
        .select('id, name, updated_at, slug, launch_published')
        .eq('owner_id', user.id)
        .eq('validation_context_id', validationContextId);
      if (demoProjectId) demoQuery = demoQuery.eq('id', demoProjectId);
      const [icpRes, demoRes] = await Promise.all([
        icpQuery,
        demoQuery.order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!active) return;

      const icpRow = icpRes.data as {
        id: string;
        target_audience: string | null;
        industry: string | null;
        business_description: string | null;
        analysis_data: unknown;
      } | null;

      setIcpDraftId(icpRow?.id ?? null);
      // The stored artifact names the persona properly; target_audience is the fallback.
      const artifact = icpRow ? normalizeStoredArtifact(icpRow as never).artifact : null;
      setIcpPersonaName(artifact?.draftDocument.customer.personaName?.trim() || icpRow?.target_audience || null);
      const demoRow = demoRes.data as { id: string; name: string | null; slug: string | null; launch_published: boolean | null } | null;
      setDemoProjectId(demoRow?.id ?? demoProjectId);
      setDemoUrl(demoRow?.launch_published && demoRow.slug ? `${window.location.origin}/p/${encodeURIComponent(demoRow.slug)}` : null);
      setWaitlistProductName(demoRow?.name ?? context.label ?? null);
    };
    void loadContext();
    return () => { active = false; };
  }, [user, icpParam, validationContextId, demoProjectId]);

  useEffect(() => {
    markToolUsed('pmf-lab');
    captureEvent('pmf_lab_viewed', { is_authenticated: Boolean(user) });
    trackToolOpened('pmf_lab');
  }, [markToolUsed, user]);

  const {
    survey,
    aggregate: surveyAggregate,
    shareUrl: surveyShareUrl,
    isCreating: isCreatingSurvey,
    createAndPublishSurvey,
  } = usePMFSurvey(validationContextId, originatingHandoffId);

  const scope = validationContextId ? {
    validationContextId,
    contextStartedAt: contextStartedAt
      ?? contexts?.find((context) => context.id === validationContextId)?.created_at
      ?? null,
    originatingHandoffId,
    icpAnalysisId: icpDraftId,
    demoProjectId,
    demoId,
    surveyId: survey?.id ?? null,
  } : null;

  const lab = usePmfDecision(user && hasAccess ? scope : null);
  const booking = usePmfBooking(user && hasAccess ? validationContextId : null);
  const { counts: surveyCounts, saveSeanEllis } = usePmfUserSurvey(validationContextId, originatingHandoffId);
  const leadsApi = useDiscoveryLeads(Boolean(user && hasAccess && validationContextId), validationContextId);
  const search = useCustomerDiscovery(user && hasAccess ? validationContextId : null, originatingHandoffId);
  const [stage, setStage] = useState<Stage | null>(null);
  const [way, setWay] = useState<FindWay>('know');
  const [asking, setAsking] = useState(false);
  const [introducedBy, setIntroducedBy] = useState<{ name: string; at: number } | null>(null);
  const { setup, conversations, view } = lab;
  const tested = Boolean(setup) && !problemClaimsOpen(Object.fromEntries(CLAIMS.map((key) => [key, view.result.claims[key].state])));
  // Findings nobody has checked yet come first: they are not counted until then.
  const waiting = conversations.find((row) => lab.items.some((item) => item.interview_id === row.id && (item.status === 'suggested' || (item.status === 'accepted' && !inTest(item, setup)))));
  const booked = leadsApi.leads.find(l => l.status === 'interview_scheduled');
  const due = leadsApi.leads.find(l => ['today','overdue'].includes(followUpState(l) ?? ''));
  const nextLead = booked ?? due;
  const reviewId = reviewing?.id ?? null;
  const reviewed = conversations.find((row) => row.id === reviewId) ?? null;

  // Three steps, one on screen at a time. It opens on the step the evidence is at, then stays where the founder puts it.
  const active = leadsApi.leads.filter((lead) => ['new', 'saved', 'contacted', 'replied', 'interview_scheduled'].includes(lead.status));
  const counted = view.result.targetPeople;
  const reached: Stage = waiting || reviewed ? 'talk' : view.result.verdict !== 'none' ? 'verdict' : active.length ? 'talk' : 'find';
  const shown = stage ?? reached;
  const scrollTo = (id: string) => { setStage(stageOf(id)); if (id === 'pmf-add-people') setWay('know'); return window.setTimeout(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, 80); };

  const openStep = (next: Stage) => {
    setStage(next);
    // Deep in one step, the next one opens at its start.
    const bar = document.getElementById('pmf-steps');
    if (bar && bar.getBoundingClientRect().top < 64) window.setTimeout(() => bar.scrollIntoView({ block: 'start' }), 0);
  };

  // Another idea has its own people and conversations.
  useEffect(() => { setChosenLeadId(null); setReviewing(null); setEditingSetup(false); setAsking(false); setIntroducedBy(null); setStage(null); setWay('know'); }, [validationContextId]);

  // Links from other tools: a person (?lead=), the people list (?mode=discover)
  // or the place to add a conversation (?step=interviews).
  const leadParam = searchParams.get('lead');
  useEffect(() => {
    if (lab.status !== 'ready' || !setup || !leadsApi.loaded || linkedRef.current === validationContextId) return;
    linkedRef.current = validationContextId;
    setStage(reached);
    if (leadParam && leadsApi.leads.some((lead) => lead.id === leadParam)) { setChosenLeadId(leadParam); setStage('talk'); }
    else if (searchParams.get('mode') === 'discover') { setWay('search'); setStage('find'); }
    else if (searchParams.get('step') === 'interviews') scrollTo('pmf-add-conversation');
  }, [lab.status, leadParam, leadsApi.leads, leadsApi.loaded, searchParams, setup, validationContextId, reached]);

  useEffect(() => {
    if (lab.status !== 'ready' || hubViewedRef.current) return;
    hubViewedRef.current = true;
    captureEvent('pmf_evidence_hub_viewed', { saved_interviews: conversations.length, confirmed: Boolean(setup), verdict: view.result.verdict, survey_responses: surveyAggregate.total });
  }, [conversations.length, lab.status, setup, surveyAggregate.total, view.result.verdict]);

  // What Pulse may know about this screen: states and counts, never names or quotes.
  useEffect(() => {
    if (lab.status !== 'ready') return;
    publishPulseToolState(pmfLabPulseState({
      confirmed: Boolean(setup), customer: null, conversations: conversations.length,
      toCheck: lab.items.filter((item) => item.status === 'suggested').length, peopleToContact: leadsApi.leads.filter((lead) => lead.status === 'new' || lead.status === 'saved').length,
      verdict: verdictWord(view.result.verdict), firm: view.result.firm, confidence: view.result.confidence, missing: view.result.missing[0] ?? null,
      claims: CLAIMS.map((key) => `${CLAIM_TITLE[key]}: ${STATE_LABEL[view.result.claims[key].state].toLowerCase()}`),
    }));
  }, [conversations.length, lab.items, lab.status, leadsApi.leads, setup, view.result]);
  useEffect(() => () => publishPulseToolState(null), []);

  // Keep the saved survey counts in step with real answers.
  useEffect(() => {
    if (surveyAggregate.total > 0) void saveSeanEllis({ very: surveyAggregate.very, somewhat: surveyAggregate.somewhat, not: surveyAggregate.not }, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surveyAggregate.total, surveyAggregate.very, surveyAggregate.somewhat, surveyAggregate.not]);

  const openReview = (id: string, left: { from: number; total: number } | null = null) => {
    setReviewing({ id, left });
    scrollTo('pmf-review');
  };
  const onRead = (interviewId: string, left: { from: number; total: number } | null, leadId: string | null) => {
    openReview(interviewId, left);
    setChosenLeadId(null);
    if (leadId && user) void markDiscoveryLeadsInterviewed(user.id, [leadId]).then(() => leadsApi.reload()).catch((error) => console.warn('The person was not moved to Interviewed:', error));
    if (validationContextId && originatingHandoffId && conversations.length === 0) {
      void consumeJourneyHandoff(originatingHandoffId, interviewId).then(() => trackPrebuildLineageEvent('prebuild_handoff_consumed', {
        validationContextId, handoffId: originatingHandoffId, sourceTool: 'demo_studio', destinationTool: 'pmf_lab', artifactId: interviewId,
      })).catch(() => undefined);
    }
  };
  const readRest = async () => {
    if (!reviewing?.left) return;
    const read = await lab.readAgain(reviewing.id, reviewing.left.from);
    setReviewing({ id: reviewing.id, left: read.readParts < read.totalParts ? { from: read.readParts, total: read.totalParts } : null });
  };
  const openChat = async (lead: PMFDiscoveryLead) => {
    const conversationId = lead.platform_user_id ? await startConversation(lead.platform_user_id) : null;
    if (conversationId) navigate(`/messages?conversationId=${conversationId}`);
  };
  const recordOutcome = (analysisId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('outcome', analysisId);
    setSearchParams(next, { replace: true });
    scrollTo('pmf-outcome');
  };

  const pageStructuredData = [
    ...structuredData,
    createBreadcrumbSchema([
      { name: 'Home', url: '/' },
      { name: 'BizMap AI', url: '/bizmap-ai' },
      { name: 'PMF Lab', url: '/pmf-lab' },
    ]),
  ];

  const contextLine = (
    <span>
      {waitlistProductName ? <>Product: <span className="text-foreground">{waitlistProductName}</span>. </> : null}
      {icpPersonaName ? (
        <>Customer: <Link to={icpDraftId ? `/icp/draft/${icpDraftId}` : '/icp-builder'} className="text-foreground underline-offset-4 hover:underline">{icpPersonaName}</Link></>
      ) : (
        <>No customer profile linked. <Link to="/icp-builder" className="text-primary underline-offset-4 hover:underline">Define your customer first</Link></>
      )}
    </span>
  );

  const caseLabels = contexts ? evidenceCaseLabels(contexts) : new Map<string, string>();
  const openNewIdea = () => { setNewIdeaName(''); setNewIdeaOpen(true); };
  // One idea needs no picker: just the way to start another. The picker
  // appears once there is a second idea to switch to.
  const caseSelector = user && hasAccess && contexts && contexts.length > 0 ? (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      {contexts.length > 1 && <label className="flex items-center gap-2">
        Idea
        <select
          value={validationContextId ?? ''}
          onChange={(event) => {
            if (event.target.value === '__new') {
              openNewIdea();
              return;
            }
            const context = contexts.find((item) => item.id === event.target.value);
            if (context) selectContext(context);
          }}
          className="h-9 max-w-56 rounded-md border border-input bg-background px-2 text-sm text-foreground"
        >
          {contexts.map((context) => (
            <option key={context.id} value={context.id}>{caseLabels.get(context.id)}</option>
          ))}
          <option value="__new">Start a new idea…</option>
        </select>
      </label>}
      {contexts.length === 1 && <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={openNewIdea}>
        <Plus className="h-4 w-4" aria-hidden="true" />Start a new idea
      </Button>}
    </div>
  ) : null;

  const currentCaseName = validationContextId ? caseLabels.get(validationContextId) : null;
  const newIdeaDialog = (
    <Dialog open={newIdeaOpen} onOpenChange={setNewIdeaOpen}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!newIdeaName.trim()) return;
          startNewCase(newIdeaName.trim());
          setNewIdeaOpen(false);
        }}>
          <DialogHeader>
            <DialogTitle>Start a new idea</DialogTitle>
            <DialogDescription>
              Only for testing a different idea. Each idea keeps its own people, conversations and verdict,
              {currentCaseName ? <> so everything you logged stays with <span className="font-medium text-foreground">{currentCaseName}</span>.</> : ' so nothing you logged is moved.'}
              {' '}To add a conversation to the current idea, close this and paste it on the page.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-2">
            <Label htmlFor="pmf-new-idea-name">Name of the new idea</Label>
            <Input id="pmf-new-idea-name" autoFocus maxLength={80} value={newIdeaName}
              onChange={(event) => setNewIdeaName(event.target.value)} placeholder="e.g. Guides for hotel concierges" />
          </div>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => setNewIdeaOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!newIdeaName.trim()}>Start this idea</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  const renderSignedIn = () => {
    if (!validationContextId && contextOpenFailed) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          We could not open this idea.
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setContextOpenFailed(false);
              // Re-runs the ?icp= open; the project case re-opens on the next project change or reload.
              if (icpParam) setContextOpenAttempt((attempt) => attempt + 1);
              else window.location.reload();
            }}
          >
            Try again
          </Button>
        </div>
      );
    }

    if (!validationContextId) {
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Opening your idea…
        </div>
      );
    }

    if (lab.status === 'failed') {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-muted-foreground">
          We could not load your conversations.
          <Button type="button" size="sm" variant="outline" onClick={() => void lab.reload()}>Try again</Button>
        </div>
      );
    }
    if (lab.status === 'loading' || !leadsApi.loaded) {
      return <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Opening your conversations…</div>;
    }

    const outcome = outcomeAnalysisId && (
      <section id="pmf-outcome" className="scroll-mt-28 space-y-3">
        <h2 className="font-space-grotesk text-xl font-semibold text-foreground">Tell us what happened with your idea</h2>
        <PMFOutcomeCapture analysisId={outcomeAnalysisId} />
      </section>
    );
    if (!setup || editingSetup) {
      return <>{outcome}<PmfSetupForm key={validationContextId} lab={lab} contextId={validationContextId!} onDone={() => setEditingSetup(false)} onCancel={setup ? () => setEditingSetup(false) : undefined} /></>;
    }

    const lastPerson = conversations.length ? conversations[conversations.length - 1].interviewee_name : null;
    return (
      <>
        {outcome}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-foreground">Test {setup.revision ?? 1} · Testing <strong className="font-semibold">{setup.topic}</strong> with <strong className="font-semibold">{setup.customer}</strong></p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditingSetup(true)}><Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />Change what you are testing</Button>
        </div>

        {lab.syncFailed && <p role="alert">Changes saved. Workspace refresh failed. <Button variant="outline" onClick={() => void lab.recordVerdict()}>Retry refresh</Button></p>}
        <div id="pmf-steps" className="!mt-0" aria-hidden="true" />
        <ToolStepper<Stage> activeId={shown} onSelect={openStep} className="sticky top-0 z-20 -mx-2 rounded-xl bg-background p-2" steps={[
          { id: 'find', label: 'Find people', status: active.length || counted >= FIRST_READ_INTERVIEWS ? 'done' : 'current', detail: active.length ? `${active.length} on your list` : 'Start here' },
          { id: 'talk', label: 'Talk', status: counted >= FIRST_READ_INTERVIEWS && !waiting ? 'done' : reached === 'talk' ? 'current' : 'upcoming',
            detail: waiting ? 'Answers to check' : counted < FIRST_READ_INTERVIEWS ? `${counted} of ${FIRST_READ_INTERVIEWS} conversations` : `${counted} conversations` },
          { id: 'verdict', label: 'Verdict', status: reached === 'verdict' ? 'current' : 'upcoming',
            detail: view.result.verdict === 'none' ? 'No verdict yet' : `${verdictWord(view.result.verdict)}, ${view.result.firm ? 'firm' : 'provisional'}` },
        ]} />

        {/* Hidden, not removed: a half-written transcript survives a look at another step. */}
        <div hidden={shown !== 'find'} className={STEP}>
          <FindPeople key={`find-${validationContextId}`} setup={setup} leads={leadsApi.leads} interviews={counted} search={search} onPeopleFound={leadsApi.reload} way={way} onWay={setWay}
            onTalk={(leadId) => { setChosenLeadId(leadId); scrollTo('pmf-next'); }} onAskPlaces={() => { setAsking(true); scrollTo('pmf-place-asks'); }}
            asking={asking && <PlaceAsks contextId={validationContextId} setup={setup} places={placesFor(setup, search.discovery?.engine === 2 ? search.discovery.communities : undefined)}
              onIntroduced={(name) => { setIntroducedBy({ name, at: Date.now() }); scrollTo('pmf-add-people'); }} onLeadAdded={() => void leadsApi.reload()} />}
            known={<AddPeople key={`add-${validationContextId}`} contextId={validationContextId} setup={setup} leads={leadsApi.leads} demoProjectId={demoProjectId} lastPerson={lastPerson} onAdded={leadsApi.reload} introducedBy={introducedBy} />}
            list={(leadsApi.leads.length > 0 || leadsApi.error) && <div id="pmf-list">
              <PMFDiscoveryPipeline key={validationContextId} api={leadsApi} focusLeadId={leadParam} groups={setup.groups}
                latestDiscoveryId={search.discovery?.id ?? null} showToContactSignal={search.discovery?.suggestedCount ?? 0}
                invitation={{ topic: setup.topic, customer: setup.customer, bookingUrl: booking.openLink ?? setup.bookingUrl, demoUrl, problemTested: tested }}
                onOpenEvidence={() => scrollTo('pmf-learned')} onLogInterview={(seed) => { setChosenLeadId(seed.sourceLeadId); scrollTo('pmf-add-conversation'); }} />
            </div>} />
        </div>

        <div hidden={shown !== 'talk'} className={STEP}>
          {!waiting && !reviewed && nextLead && nextLead.id !== chosenLeadId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/50 bg-card p-4">
              <p>{booked ? `You agreed to talk with ${leadDisplayHandle(nextLead)}.` : `${leadDisplayHandle(nextLead)} is due a follow-up.`}</p>
              <Button type="button" variant="outline" onClick={() => { setChosenLeadId(nextLead.id); scrollTo('pmf-next'); }}>{booked ? 'Get ready' : 'Follow up'}</Button>
            </div>
          )}
          {waiting && !reviewed && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/50 bg-card p-4">
              <p>What {waiting.interviewee_name} told you is not counted yet.</p>
              <Button type="button" onClick={() => openReview(waiting.id)}>Check it now</Button>
            </div>
          )}
          {reviewed && <FindingsReview key={reviewed.id} lab={lab} conversation={reviewed} left={reviewing?.left ?? null} onReadRest={readRest} onClose={() => { setReviewing(null); scrollTo('pmf-standing'); }} />}
          {/* One job at a time: the next person waits until these answers are checked. */}
          <div hidden={Boolean(reviewed)} className={STEP}>
            <NextConversation key={validationContextId} nextTask={conversations.length ? (setup.payment && !view.result.claims.commitment.findingIds.length && tested ? `Test an actual offer at ${setup.payment.currency} ${setup.payment.amount}. Record a payment or refusal and who decided.` : view.result.missing[0] ?? (view.result.verdict === 'build' ? 'Test the smallest paid pilot with a target buyer.' : 'Check your decision against a new customer group.')) : null} lab={lab} setup={setup} leadsApi={leadsApi} chosenId={chosenLeadId} onChoose={setChosenLeadId}
              onFindPeople={() => scrollTo('pmf-people')} onRead={onRead} demoUrl={demoUrl} onOpenChat={(lead) => void openChat(lead)} booking={booking} />
            <BookingTimes key={`times-${validationContextId}`} booking={booking} />
          </div>
        </div>

        <div hidden={shown !== 'verdict'} className={STEP}>
          <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <Standing lab={lab} setup={setup} contextId={validationContextId} icpAnalysisId={icpDraftId} onRecordOutcome={recordOutcome}
              next={{ label: waiting ? 'Check the answers waiting' : active.length ? 'Go to your next conversation' : 'Find people to talk to', go: () => openStep(waiting || active.length ? 'talk' : 'find') }} />
          </div>
          <Learned lab={lab} setup={setup} onReview={openReview} />
          <Patterns lab={lab} />
          <VerdictHistory lab={lab} />

        <DashboardDisclosure title="I already have users" summary="Ask them one question: how would they feel if they could no longer use it?">
          <PMFSurveyStep survey={survey} aggregate={surveyAggregate} shareUrl={surveyShareUrl} evidence={surveyCounts} onSaveManualCounts={saveSeanEllis}
            isCreating={isCreatingSurvey} onCreate={() => void createAndPublishSurvey({ productName: waitlistProductName ?? undefined, audience: setup.customer })} />
        </DashboardDisclosure>
        </div>
      </>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="PMF Lab | Creatives Takeover"
        description="Find people to interview, keep what they told you, and see whether the evidence says build, narrow, pivot or stop."
        keywords="product market fit, customer discovery, customer interviews, startup validation, customer evidence, lean startup"
        url="/pmf-lab"
        structuredData={pageStructuredData}
      />
      <Navigation />

      <main>
        <ToolPageShell
          title="PMF Lab"
          purpose={PURPOSE}
          theme="pmf"
          wide
          outcomeTool="pmf"
          wallpaper={<PMFLabWallpaper />}
          headerArt={<PMFLabChart />}
          context={user && hasAccess ? (projectContext.project ? <ToolProjectContext context={projectContext} /> : validationContextId ? contextLine : undefined) : undefined}
          actions={caseSelector ? <>{caseSelector}{newIdeaDialog}</> : null}
        >
          {!user ? (
            publicTab && (
              <PreviewModeWrapper
                featureName={publicTab.featureName}
                description={publicTab.description || ''}
                showPricingCta={publicTab.showPricingCta}
              >
                <div className="rounded-xl border border-border/60 bg-card p-6">
                  <h2 className="text-xl font-semibold text-foreground">Three steps to a decision</h2>
                  <ol className="mt-4 grid gap-3 sm:grid-cols-3">
                    {[
                      ['Find people', 'Start with who you know, then search for people who describe the problem.'],
                      ['Talk to them', 'Get five questions to ask, then paste the transcript or your notes.'],
                      ['See where you stand', 'Build, narrow, pivot or stop, with the evidence for and against.'],
                    ].map(([title, body], index) => (
                      <li key={title} className="rounded-lg border border-border/60 p-4">
                        <p className="text-sm font-medium text-foreground">{index + 1}. {title}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </PreviewModeWrapper>
            )
          ) : hasAccess ? (
            renderSignedIn()
          ) : (
            // Defensive only: pmf_lab is `state: 'full'` on every plan, so this branch is
            // currently unreachable. The unlock copy is derived from the plan config.
            <BlurredToolPreview
              featureName="PMF Lab"
              unlockCondition="PMF Lab is available on every plan. Refresh the page or contact support if this message persists."
              requiredPlan={upgradeTarget}
              locked
            >
              <div />
            </BlurredToolPreview>
          )}
        </ToolPageShell>
      </main>

      <Footer />
    </div>
  );
}
