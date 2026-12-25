import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ImagePlus, Loader2, Mail, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import DemoPlayer from '@/components/demo-studio/player/DemoPlayer';
import SoftGateModal from '@/components/auth/SoftGateModal';
import { rememberIntendedAccountType } from '@/lib/intendedAccountType';
import { rememberToolHandoff, updateToolHandoff } from '@/lib/toolHandoff';
import { useAuth } from '@/contexts/AuthContext';
import {
  createDemo,
  createHotspot,
  createProject,
  createStep,
  deleteProject,
  generateDemoStudioDraftStoryboard,
  publishDemo,
  uploadStepAsset,
} from '@/lib/demoStudio/api';
import { useSubscription } from '@/hooks/useSubscription';
import { normalizePlan } from '@/config/planPermissions';
import { trackDemoEvent } from '@/lib/demoStudio/events';
import {
  clearTryDraft,
  dataUrlToFile,
  fileToDownscaledDataUrl,
  readTryDraft,
  saveTryDraft,
  type TryDraft,
  type TryDraftAssetMode,
  type TryDraftStep,
} from '@/lib/demoStudio/tryDraft';
import {
  DEMO_STUDIO_TRY_HOTSPOT,
  DEMO_STUDIO_TRY_MAX_SCREENSHOTS,
  DEMO_STUDIO_TRY_MIN_SCREENSHOTS,
  buildTryPreviewSteps,
  deriveTryProductName,
  getUsableTryStoryboard,
  normalizeTryStepCount,
  resolveScreenshotOrder,
  type DemoStudioTryStepCount,
} from '@/lib/demoStudio/tryPreview';
import type { DemoStepWithHotspots } from '@/lib/demoStudio/types';
import type { IcpToDemoBriefResult } from '@/lib/icpToDemoBrief';

type IcpDemoBriefPatch = IcpToDemoBriefResult['patch'];
import { resolveIcpSource } from '@/lib/icpHandoffSource';
import { icpArtifactToDemoBrief } from '@/lib/icpToDemoBrief';
import { captureEvent } from '@/lib/analytics';
import {
  markFirstArtifactCreated,
  sendRetentionEmail,
  trackCurrentActivationJourneyEvent,
  trackRetentionEvent,
} from '@/lib/retentionSystem';
import { trackActivationFunnelEvent } from '@/lib/activationEntry';
import { useActivationAbandonment } from '@/hooks/useActivationAbandonment';
import {
  createJourneyEvidenceManifest,
  trackJourneyEvent,
  upsertJourneyOutcome,
} from '@/lib/journeyOutcomes';
import { trackFirstOutputGenerated, trackSignupPromptShown } from '@/lib/heroFunnel';
import { persistOutputSignupContext } from '@/lib/outputSignupContext';
import DemoStudioWallpaper from '@/components/wallpapers/DemoStudioWallpaper';
import {
  claimDemoGuestArtifact,
  createDemoGuestArtifact,
  loadDemoGuestArtifact,
  publishGuestActivationArtifact,
  type DemoGuestArtifactRef,
} from '@/lib/guestActivationArtifacts';

const MAX_SCREENSHOTS = DEMO_STUDIO_TRY_MAX_SCREENSHOTS;
const MIN_SCREENSHOTS = DEMO_STUDIO_TRY_MIN_SCREENSHOTS;
const RETURN_PATH = '/demo-studio/try?hydrate=1';

interface Shot {
  file: File;
  url: string;
}

type TryInputMode = 'screenshots' | 'no_assets';

interface HydrateStep {
  file?: File;
  dataUrl?: string;
  title: string;
  caption: string;
  speaker_notes: string;
  hotspot_label: string;
  hotspot?: TryDraftStep['hotspot'];
}

function inferTryProductName(contextUrl: string, description: string, fallbackTitle?: string) {
  const urlDerived = deriveTryProductName(contextUrl);
  if (!/^(your product|key feature)$/i.test(urlDerived)) return urlDerived;

  const namedMatch = description.match(/\b(?:called|named)\s+["']?([a-z0-9][a-z0-9 -]{1,36})/i);
  if (namedMatch?.[1]) return namedMatch[1].trim();

  const productPhrase = description.match(
    /^(?:(?:i(?:'m| am)|we(?:'re| are))\s+building\s+)?(?:an?|the)?\s*([a-z0-9][a-z0-9 -]{1,48}?\b(?:app|platform|tool|service|workspace|software|product))\b/i,
  );
  if (productPhrase?.[1]) return productPhrase[1].trim();

  const conciseSubject = description
    .split(/[.!?]/)[0]
    .replace(/^(?:(?:i(?:'m| am)|we(?:'re| are))\s+building\s+)?(?:an?|the)\s+/i, '')
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(' ');
  if (conciseSubject) return conciseSubject;

  const normalizedFallback = fallbackTitle?.replace(/^(?:start with|welcome to|open)\s+/i, '').trim();
  return normalizedFallback && !/^(your product|key feature)$/i.test(normalizedFallback)
    ? normalizedFallback
    : 'Product concept';
}

export default function TryPage() {
  const { user, loading: authLoading } = useAuth();
  // This public route only needs the signed-in founder's subscription status.
  // Loading the full tier catalog for anonymous visitors adds a needless boot
  // request and makes the free first result more fragile.
  const { subscriptionData } = useSubscription({ fetchTiers: false });
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const entrySource = searchParams.get('source') === 'hero-product' ? 'hero-product' : 'demo_try';
  const heroSeed = (searchParams.get('seed') || '').trim().slice(0, 5000);
  const entryTrackedRef = useRef(false);
  const isReturning = searchParams.get('hydrate') === '1';
  // Resume-email link (?resume=<token>) — hydrate takes precedence if both appear.
  const resumeToken = isReturning ? null : searchParams.get('resume');
  const guestArtifactToken = searchParams.get('guest');
  // ICP handoff (?icp=<draftId>). Signed-in founders resolve the draft from the DB;
  // guests who generated a draft but have not signed up yet still have it in
  // sessionStorage, so the free path prefills too.
  const icpParam = searchParams.get('icp');

  useEffect(() => {
    if (entryTrackedRef.current) return;
    entryTrackedRef.current = true;
    // Fired without waiting on authLoading: while it was gated, only 8 of 34 visits ever
    // reached this event because most visitors leave within ~10s. The fast bounces are
    // exactly the ones the denominator needs, so completeness wins over the auth flag.
    trackActivationFunnelEvent('activation_entry_opened', {
      entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'opened',
      entry_page: '/demo-studio/try', is_authenticated: Boolean(user),
    });
  }, [user]);

  const [shots, setShots] = useState<Shot[]>([]);
  const [contextUrl, setContextUrl] = useState('');
  const [description, setDescription] = useState('');
  // True when the current preview was built from generated placeholder frames
  // (zero-asset mode) rather than the visitor's own screenshots.
  const [usedPlaceholders, setUsedPlaceholders] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<DemoStepWithHotspots[] | null>(null);
  const [showSignupGate, setShowSignupGate] = useState(false);
  useActivationAbandonment({
    entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'before_result',
    is_authenticated: Boolean(user),
  }, Boolean(steps));
  const [saving, setSaving] = useState(false);
  const [hydrateError, setHydrateError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(Boolean(resumeToken));
  // Recovery-loop email capture on the anonymous result view.
  const [resumeEmail, setResumeEmail] = useState('');
  const [resumeEmailState, setResumeEmailState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [guestArtifactRef, setGuestArtifactRef] = useState<DemoGuestArtifactRef | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  const hydratedRef = useRef(false);
  // Guards a single in-flight save so concurrent invocations (StrictMode double
  // effect, double-click, retry overlap) can't create duplicate projects.
  const hydratingRef = useRef(false);
  // Monotonic token for the current generation/persistence run. Bumped on
  // start-over and unmount so late async work from a previous run is ignored.
  const runIdRef = useRef(0);
  // Best-effort eager serialization for anonymous visitors so the draft is in
  // sessionStorage by the time any CTA navigates to signup.
  const persistPromiseRef = useRef<Promise<boolean> | null>(null);
  const serverPersistPromiseRef = useRef<Promise<DemoGuestArtifactRef | null> | null>(null);
  const generationStartedAtRef = useRef<number | null>(null);
  const assetModeRef = useRef<TryDraftAssetMode>('generated_placeholders');
  const inputStartedRef = useRef(false);
  const guestRestoreAttemptedRef = useRef(false);
  const outputArtifactIdRef = useRef<string | null>(null);
  const outputGeneratedAtRef = useRef<number | null>(null);
  const outputLatencyMsRef = useRef<number>(0);
  const signupPromptTrackedRef = useRef<string | null>(null);

  const markInputStarted = () => {
    if (inputStartedRef.current) return;
    inputStartedRef.current = true;
    trackActivationFunnelEvent('activation_step_completed', {
      entry_id: 'demo_try',
      tool: 'demo_studio',
      source: 'demo_try',
      step: 'input_started',
      is_authenticated: Boolean(user),
    });
  };

  // Carry `?seed=` straight into the description. The homepage hero's Product
  // mode sends the founder here with what they already typed; without this they
  // would land on an empty textarea and have to type it a second time, which is
  // the restart-from-scratch pattern this whole change exists to remove.
  useEffect(() => {
    const seed = heroSeed;
    if (!seed || isReturning || resumeToken) return;
    // Functional update, so `description` is a guard rather than a dependency.
    setDescription((prev) => (prev.trim() ? prev : seed.slice(0, 5000)));
  }, [heroSeed, isReturning, resumeToken]);

  // A signed-out visitor described a product: keep it for the onboarding quiz
  // so their brief is pre-filled after signup. Waits for auth so a signed-in
  // founder reopening the tool does not overwrite anything.
  useEffect(() => {
    if (!heroSeed || authLoading || user || isReturning || resumeToken) return;
    rememberToolHandoff({ mode: 'product', tool: 'demo_studio', seed: heroSeed });
    rememberIntendedAccountType('founder');
  }, [authLoading, heroSeed, isReturning, resumeToken, user]);

  // Seed the description from the founder's ICP Draft so the handoff from ICP Builder
  // does not restart from a blank textarea. Never overwrites typed input, and stays out
  // of the way of the hydrate/resume paths, which restore their own state.
  const [icpSeeded, setIcpSeeded] = useState(false);
  /**
   * Who the demo is for, from the ICP draft. Null until one resolves, which is
   * what makes the two inline questions below appear.
   */
  const [icpBrief, setIcpBrief] = useState<IcpDemoBriefPatch | null>(null);
  // Asked inline only when no ICP exists, filling the same two brief slots.
  const [manualAudience, setManualAudience] = useState('');
  const [manualProblem, setManualProblem] = useState('');
  /** True when the model put the screens in a different order than they were uploaded. */
  const [reordered, setReordered] = useState(false);
  /**
   * Positions whose copy is template filler rather than a description of the
   * screen. Tracked here rather than on the built step, which mirrors the DB
   * row shape and should not carry presentation state.
   */
  const [fallbackPositions, setFallbackPositions] = useState<Set<number>>(new Set());
  /** The AI itself did not answer, so the gaps are ours and not the screenshots'. */
  const [writerUnavailable, setWriterUnavailable] = useState(false);
  useEffect(() => {
    if (icpSeeded || isReturning || resumeToken || authLoading) return;
    if (description.trim() || steps) return;
    let active = true;
    void (async () => {
      const icp = await resolveIcpSource({ userId: user?.id ?? null, draftId: icpParam });
      if (!active || !icp) return;
      /*
       * Keep the whole brief, not just the flattened sentence.
       *
       * This only ever took .tryDescription and threw away .patch - the real
       * audience, problem and aha moment the ICP draft had already produced. The
       * generator then received getDefaultBrief() boilerplate ("Early adopters
       * and prospective customers evaluating Your product") and wrote a generic
       * narrative because it was handed a generic one.
       */
      const mapped = icpArtifactToDemoBrief(icp.artifact);
      if (!mapped.tryDescription) return;
      setIcpSeeded(true);
      setIcpBrief(mapped.patch);
      setDescription((prev) => (prev.trim() ? prev : mapped.tryDescription));
    })();
    return () => {
      active = false;
    };
    // Runs once per entry; description/steps are read as guards, not triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icpSeeded, isReturning, resumeToken, authLoading, user?.id, icpParam]);

  // Anonymous flow: screenshots live only as in-memory object URLs. Removed
  // shots are revoked individually in removeShot; revoke whatever remains on
  // unmount so we never leak blobs.
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);
  useEffect(() => {
    return () => {
      // Invalidate any in-flight generation/persistence so late async work is ignored.
      runIdRef.current += 1;
      shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.url));
    };
  }, []);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    markInputStarted();
    const images = Array.from(files).filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) {
      toast.error('Please choose image files (PNG or JPG).');
      return;
    }
    setShots((prev) => {
      const room = MAX_SCREENSHOTS - prev.length;
      if (room <= 0) {
        toast.error(`You can add up to ${MAX_SCREENSHOTS} screenshots.`);
        return prev;
      }
      const added = images.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
      return [...prev, ...added];
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeShot = (url: string) => {
    setShots((prev) => {
      const next = prev.filter((shot) => shot.url !== url);
      URL.revokeObjectURL(url);
      return next;
    });
  };

  // Downscale the screenshots backing `built` into a sessionStorage-safe draft.
  const buildDraftSteps = useCallback(
    async (built: DemoStepWithHotspots[], maxEdge: number, quality: number): Promise<TryDraftStep[]> => {
      const currentShots = shotsRef.current;
      const out: TryDraftStep[] = [];
      for (let i = 0; i < built.length; i += 1) {
        // By image, not by position: the story order can differ from the upload order.
        const file = currentShots.find((shot) => shot.url === built[i].asset_url)?.file;
        if (!file) continue;
        const target = built[i].hotspots[0];
        const dataUrl = await fileToDownscaledDataUrl(file, maxEdge, quality);
        out.push({
          dataUrl,
          title: built[i].title ?? '',
          caption: built[i].caption ?? '',
          speaker_notes: built[i].speaker_notes ?? '',
          hotspot_label: target?.label ?? '',
          ...(target ? { hotspot: { x: target.x, y: target.y, w: target.w, h: target.h } } : {}),
        });
      }
      return out;
    },
    [],
  );

  const persistDraft = useCallback(
    async (built: DemoStepWithHotspots[], runId?: number): Promise<boolean> => {
      // When a runId is supplied (background persist), bail if the run was
      // superseded (start-over/unmount) so we don't re-write a cleared draft.
      const isStale = () => runId !== undefined && runId !== runIdRef.current;
      const productName = inferTryProductName(contextUrl, description, built[0]?.title ?? undefined);
      let draftSteps = await buildDraftSteps(built, 1600, 0.85);
      if (isStale()) return false;
      const draft: TryDraft = {
        v: 2,
        productName,
        contextUrl,
        assetMode: assetModeRef.current,
        steps: draftSteps,
      };
      if (saveTryDraft(draft)) return true;
      // Retry once smaller if the first attempt overflowed the quota.
      draftSteps = await buildDraftSteps(built, 1024, 0.7);
      if (isStale()) return false;
      return saveTryDraft({ ...draft, steps: draftSteps });
    },
    [buildDraftSteps, contextUrl, description],
  );

  const ensureServerGuestArtifact = useCallback(async (built: DemoStepWithHotspots[]) => {
    if (guestArtifactRef) return guestArtifactRef;
    if (serverPersistPromiseRef.current) return serverPersistPromiseRef.current;
    const promise = (async () => {
      const stored = await (persistPromiseRef.current ?? persistDraft(built));
      if (!stored) return null;
      const draft = readTryDraft();
      if (!draft) return null;
      const ref = await createDemoGuestArtifact(draft, entrySource);
      setGuestArtifactRef(ref);
      const resumeUrl = new URL(window.location.href);
      resumeUrl.searchParams.set('guest', ref.resumeToken);
      window.history.replaceState(window.history.state, '', `${resumeUrl.pathname}${resumeUrl.search}${resumeUrl.hash}`);
      return ref;
    })().catch((error) => {
      console.warn('Could not preserve demo draft server-side', error);
      serverPersistPromiseRef.current = null;
      return null;
    });
    serverPersistPromiseRef.current = promise;
    return promise;
  }, [entrySource, guestArtifactRef, persistDraft]);

  /*
   * createPlaceholderShots lived here, generating frames when the visitor
   * uploaded none. Screenshots are required now, so nothing can reach it.
   *
   * Restoring a draft that WAS built that way still works and is untouched:
   * restoreFromDraft rebuilds its shots from the stored data URLs and reads
   * draft.assetMode, never regenerating the frames.
   */

  // Shared tail of a successful generation (AI or client fallback): show the
  // player, emit funnel events, and stash the anonymous draft.
  const finalizeGeneratedSteps = (args: {
    built: DemoStepWithHotspots[];
    runId: number;
    fallback: boolean;
    fallbackReason?: string | null;
    mode: TryInputMode;
  }) => {
    const { built, runId, fallback, mode } = args;
    const fallbackReason = args.fallbackReason ?? (fallback ? 'client_fallback' : null);
    const durationMs = generationStartedAtRef.current
      ? Math.max(0, Date.now() - generationStartedAtRef.current)
      : undefined;
    setSteps(built);
    setError(null);
    setUsedPlaceholders(mode === 'no_assets');
    const outputArtifactId = outputArtifactIdRef.current || `demo_try_${runId}`;
    outputArtifactIdRef.current = outputArtifactId;
    outputGeneratedAtRef.current = Date.now();
    outputLatencyMsRef.current = durationMs ?? 0;
    assetModeRef.current = mode === 'no_assets' ? 'generated_placeholders' : 'uploaded_screenshots';
    trackActivationFunnelEvent('activation_step_completed', {
      entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'preview_generated',
      is_authenticated: Boolean(user), artifact_type: 'demo_studio_draft',
    });
    trackJourneyEvent('journey_aha_output_generated', {
      tool: 'demo_studio',
      artifact_type: 'interactive_demo_preview',
      outcome_status: 'draft',
      source: 'demo_try',
      duration_ms: durationMs,
      step_count: built.length,
      input_mode: mode,
      fallback,
      fallback_reason: fallbackReason,
      success: true,
    });
    const outputProperties = {
      tool: 'demo_studio_try',
      source: 'demo_try',
      step_count: built.length,
      fallback,
      fallback_reason: fallbackReason,
      input_mode: mode,
      is_authenticated: Boolean(user),
    };
    if (user) {
      void trackCurrentActivationJourneyEvent(user.id, 'activation_first_output_generated', outputProperties).then((journey) => {
        if (!journey) captureEvent('activation_first_output_generated', outputProperties);
      });
    } else {
      captureEvent('activation_first_output_generated', outputProperties);
    }
    if (user && !new URLSearchParams(window.location.search).get('journey')) {
      void trackRetentionEvent('activation_first_output_generated', {
        user_id: user.id,
        tool: 'demo_studio_try',
        source: 'demo_try',
        step_count: built.length,
        fallback,
        input_mode: mode,
      });
    }
    void trackDemoEvent('demo_view', { meta: { source: 'demo_try', step_count: built.length, fallback, input_mode: mode } });
    void trackDemoEvent('demo_start', { meta: { source: 'demo_try', step_count: built.length, fallback, input_mode: mode } });
    // Anonymous visitors: stash the draft now so it survives the auth redirect.
    if (!user) {
      persistPromiseRef.current = persistDraft(built, runId).catch(() => false);
      void persistPromiseRef.current
        .then((stored) => stored ? ensureServerGuestArtifact(built) : null)
        .catch(() => null);
    }
  };

  const handleGenerate = async () => {
    /*
     * All three inputs are required now.
     *
     * The description alone was enough to run, but on the anonymous path it is
     * the only real signal the generator gets: it becomes brief.product_promise
     * while audience, problem and aha_moment stay boilerplate from
     * getDefaultBrief(). With no screenshots the run also falls back to
     * generated placeholder frames, so the output was AI captions over invented
     * UI - a concept storyboard being presented as a demo. The URL is what
     * gives the product a real name instead of "Your product".
     */
    const mode: TryInputMode = 'screenshots';
    const trimmedDescription = description.trim();
    const trimmedUrl = contextUrl.trim();
    const failValidation = (reason: string, message: string) => {
      trackActivationFunnelEvent('activation_validation_failed', {
        entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'input',
        is_authenticated: Boolean(user), reason,
      });
      toast.error(message);
    };

    if (!trimmedDescription) {
      failValidation('missing_description', 'Describe your product first.');
      return;
    }
    if (!trimmedUrl) {
      failValidation('missing_url', 'Add your product URL so the demo can name and describe it accurately.');
      return;
    }
    if (shots.length < MIN_SCREENSHOTS) {
      failValidation(
        shots.length === 0 ? 'missing_screenshots' : 'too_few_screenshots',
        `Add at least ${MIN_SCREENSHOTS} screenshots — they become the frames of your demo.`,
      );
      return;
    }
    /*
     * A demo is aimed at somebody. With no ICP to inherit from we ask for the
     * same two things it would have supplied, rather than falling back to
     * "people evaluating this product" and producing an unaimed narrative.
     */
    if (!icpBrief && !manualAudience.trim()) {
      failValidation('missing_audience', 'Say who this demo is for — it decides what the story opens on.');
      return;
    }
    if (!icpBrief && !manualProblem.trim()) {
      failValidation('missing_problem', 'Say what the problem costs them today, so the demo can lead with it.');
      return;
    }
    const runId = ++runIdRef.current;
    outputArtifactIdRef.current = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `demo_try_${Date.now()}_${runId}`;
    generationStartedAtRef.current = Date.now();
    setGenerating(true);
    setError(null);
    captureEvent('activation_first_input_submitted', {
      tool: 'demo_studio_try',
      source: 'demo_try',
      screenshot_count: shots.length,
      input_mode: mode,
      is_authenticated: Boolean(user),
    });
    trackJourneyEvent('journey_aha_started', {
      tool: 'demo_studio',
      artifact_type: 'interactive_demo_preview',
      outcome_status: 'draft',
      source: 'demo_try',
      input_mode: mode,
      screenshot_count: shots.length,
    });
    if (user) {
      void trackRetentionEvent('activation_first_input_submitted', {
        user_id: user.id,
        tool: 'demo_studio_try',
        source: 'demo_try',
        screenshot_count: shots.length,
        input_mode: mode,
      });
    }
    try {
      // Screenshots are required, so the step count always follows the uploads
      // and the frames are always the founder's own. The placeholder branch that
      // used to live here is what produced concept frames dressed as a demo.
      const stepCount: DemoStudioTryStepCount = normalizeTryStepCount(shots.length);
      /*
       * Downscale here, before generating, so the model can actually look at the
       * screens. The same helper already ran after generation to serialize the
       * draft; 1024px is the size at which UI labels stay legible to vision
       * without making the payload unreasonable on a free, unauthenticated path.
       */
      const screenshots = await Promise.all(
        shots.map((shot) => fileToDownscaledDataUrl(shot.file, 1024, 0.7).catch(() => '')),
      );
      if (runId !== runIdRef.current) return;

      const draftResult = await generateDemoStudioDraftStoryboard({
        contextUrl,
        description: trimmedDescription,
        stepCount,
        brief: icpBrief ?? { audience: manualAudience.trim(), problem: manualProblem.trim() },
        screenshots: screenshots.filter(Boolean),
      });
      // Ignore the response if the user started over or left during generation.
      if (runId !== runIdRef.current) return;
      const productName = inferTryProductName(contextUrl, trimmedDescription, draftResult.steps[0]?.title);
      const usableStoryboard = getUsableTryStoryboard(draftResult.steps, { contextUrl, productName, stepCount });
      // Disclosed in the result, never silent: a reorder the founder cannot see
      // is one they cannot correct, and a wrong order looks deliberate.
      const order = resolveScreenshotOrder(usableStoryboard.slice(0, shots.length), shots.length);
      setReordered(Boolean(order && order.some((shotIndex, position) => shotIndex !== position)));
      setWriterUnavailable(Boolean(draftResult.fallbackReason));
      setFallbackPositions(
        new Set(usableStoryboard.map((step, position) => (step.isFallback ? position : -1)).filter((p) => p >= 0)),
      );
      const built = buildTryPreviewSteps({ shots, storyboard: usableStoryboard });
      if (built.length === 0) {
        throw new Error("We couldn't turn those screenshots into a demo. Try again in a moment.");
      }
      finalizeGeneratedSteps({
        built,
        runId,
        fallback: Boolean(draftResult.fallbackReason) || draftResult.steps.length < stepCount,
        fallbackReason: draftResult.fallbackReason,
        mode,
      });
    } catch (e) {
      if (runId !== runIdRef.current) return; // stale failure from a superseded run
      const message = e instanceof Error ? e.message : 'Could not generate your demo preview.';
      if (/free preview limit|rate limit/i.test(message)) {
        trackActivationFunnelEvent('activation_generation_failed', {
          entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'generate',
          is_authenticated: Boolean(user), reason: 'rate_limit', error_code: 'RATE_LIMITED',
        });
        setError(message);
        toast.error(message);
        return;
      }

      try {
        const stepCount: DemoStudioTryStepCount = normalizeTryStepCount(shots.length);
        // Every step comes back marked, so the frames show with empty captions.
        const fallbackStoryboard = getUsableTryStoryboard([], {
          contextUrl,
          productName: inferTryProductName(contextUrl, trimmedDescription),
          stepCount,
        });
        if (runId !== runIdRef.current) return;
        const built = buildTryPreviewSteps({ shots, storyboard: fallbackStoryboard });
        if (built.length >= MIN_SCREENSHOTS) {
          setReordered(false);
          setWriterUnavailable(true);
          setFallbackPositions(new Set(built.map((_, position) => position)));
          finalizeGeneratedSteps({ built, runId, fallback: true, mode });
          return;
        }
      } catch {
        /* placeholder rendering failed; fall through to the error message */
      }

      setError(message);
      trackActivationFunnelEvent('activation_generation_failed', {
        entry_id: 'demo_try', tool: 'demo_studio', source: 'demo_try', step: 'generate',
        is_authenticated: Boolean(user), reason: message,
      });
      toast.error(message);
    } finally {
      if (runId === runIdRef.current) setGenerating(false);
    }
  };

  // The canonical output event belongs to the committed result view, not the
  // fulfilled generation promise. Hydration skips this because it has no run id.
  useEffect(() => {
    const artifactId = outputArtifactIdRef.current;
    if (!steps || !artifactId) return;
    trackFirstOutputGenerated({
      route: 'demo',
      tool: 'demo_studio',
      source: entrySource,
      generation_run_id: String(runIdRef.current),
      anonymous_artifact_id: artifactId,
      latency_ms: outputLatencyMsRef.current,
      is_anonymous: !user,
    });
  }, [entrySource, steps, user]);

  useEffect(() => {
    const artifactId = outputArtifactIdRef.current;
    if (!showSignupGate || !steps || !artifactId || signupPromptTrackedRef.current === artifactId) return;
    signupPromptTrackedRef.current = artifactId;
    trackSignupPromptShown({
      trigger: 'post_output',
      has_output: true,
      route: 'demo',
      source: entrySource,
      anonymous_artifact_id: artifactId,
    });
  }, [entrySource, showSignupGate, steps]);

  const startOver = () => {
    // Supersede any in-flight generation/persistence before clearing the draft.
    runIdRef.current += 1;
    setSteps(null);
    setError(null);
    persistPromiseRef.current = null;
    serverPersistPromiseRef.current = null;
    setGuestArtifactRef(null);
    setResumeEmailState('idle');
    shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.url));
    shotsRef.current = [];
    setShots([]);
    setUsedPlaceholders(false);
    assetModeRef.current = 'generated_placeholders';
    clearTryDraft();
  };

  // Back to the form with the text and screenshots kept, to swap a bad screen.
  const editInputs = () => {
    runIdRef.current += 1;
    setSteps(null);
    setFallbackPositions(new Set());
    persistPromiseRef.current = null;
    serverPersistPromiseRef.current = null;
    setGuestArtifactRef(null);
    clearTryDraft();
  };

  // Rebuild the result view from a TryDraft (resume-email link or sessionStorage).
  const restoreFromDraft = useCallback(async (draft: TryDraft) => {
    const files = await Promise.all(
      draft.steps.map((step, index) => dataUrlToFile(step.dataUrl, `resume-${index + 1}.jpg`)),
    );
    const restoredShots: Shot[] = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.url));
    shotsRef.current = restoredShots;
    setShots(restoredShots);
    setContextUrl(draft.contextUrl ?? '');
    const restoredPlaceholders = draft.assetMode === 'generated_placeholders';
    assetModeRef.current = draft.assetMode;
    setUsedPlaceholders(restoredPlaceholders);
    const storyboard = draft.steps.map((step) => ({
      title: step.title,
      caption: step.caption,
      speaker_notes: step.speaker_notes,
      hotspot_label: step.hotspot_label,
      hotspot: step.hotspot,
      suggested_action: 'next' as const,
    }));
    const built = buildTryPreviewSteps({ shots: restoredShots, storyboard });
    if (built.length === 0) throw new Error('This demo draft could not be restored.');
    setFallbackPositions(new Set(built.flatMap((step, position) => (step.caption?.trim() ? [] : [position]))));
    setSteps(built);
    trackJourneyEvent('journey_artifact_restored', {
      tool: 'demo_studio',
      artifact_type: 'interactive_demo_preview',
      outcome_status: 'draft',
      source: 'demo_try_resume',
      step_count: built.length,
      success: true,
    });
    // The draft is already serialized (sessionStorage), so the signup path is armed.
    persistPromiseRef.current = Promise.resolve(true);
  }, []);

  /*
   * Restore a demo from a ?guest=<token> link.
   *
   * This used to sit inside the hero auto-start effect, so it only ran for
   * visitors who arrived from Product mode with autostart set. Auto-generation
   * is gone - a demo now needs the founder's real screenshots, so there is
   * nothing that can be generated on arrival - but restoring is a separate
   * capability and a ?guest= link has to work however it was opened.
   *
   * ?hydrate=1 has its own restore further down and takes precedence.
   */
  useEffect(() => {
    if (!guestArtifactToken || isReturning || resumeToken || steps || generating || guestRestoreAttemptedRef.current) {
      return;
    }
    guestRestoreAttemptedRef.current = true;

    const restore = async () => {
      try {
        const restored = await loadDemoGuestArtifact(guestArtifactToken);
        saveTryDraft(restored.draft);
        setGuestArtifactRef({
          artifactId: restored.artifactId || 'restored-demo',
          resumeToken: guestArtifactToken,
          expiresAt: restored.expiresAt || new Date(Date.now() + 7 * 86_400_000).toISOString(),
        });
        await restoreFromDraft(restored.draft);
      } catch (restoreError) {
        setError(restoreError instanceof Error ? restoreError.message : 'This demo result could not be restored.');
      }
    };

    void restore();
  }, [generating, guestArtifactToken, isReturning, resumeToken, restoreFromDraft, steps]);

  // Resume-email link: fetch the server-stored draft, re-arm sessionStorage, and
  // show the result view so the visitor lands exactly where they left off.
  const resumeHandledRef = useRef(false);
  useEffect(() => {
    if (!resumeToken || resumeHandledRef.current) return;
    resumeHandledRef.current = true;
    const run = async () => {
      try {
        const { data, error: fnError } = await supabase.functions.invoke('load-demo-try-draft', {
          body: { resumeToken },
        });
        const payload = data as { success?: boolean; artifact?: TryDraft; error?: string } | null;
        if (fnError || !payload?.success || !payload.artifact) {
          throw new Error(payload?.error || 'This demo link is no longer valid.');
        }
        saveTryDraft(payload.artifact);
        const normalizedDraft = readTryDraft();
        if (!normalizedDraft) throw new Error('This demo draft could not be restored.');
        await restoreFromDraft(normalizedDraft);
        captureEvent('demo_try_resume_opened', {
          tool: 'demo_studio_try',
          source: 'resume_email',
          is_authenticated: Boolean(user),
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'This demo link is no longer valid.';
        toast.error(message);
      } finally {
        setResuming(false);
        navigate('/demo-studio/try', { replace: true });
      }
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeToken]);

  // Recovery loop: email the anonymous visitor a cross-device resume link.
  const handleResumeEmailSubmit = async () => {
    const email = resumeEmail.trim();
    if (!email || !email.includes('@')) {
      toast.error('Enter a valid email address.');
      return;
    }
    if (!steps) return;
    setResumeEmailState('sending');
    try {
      // Make sure the draft is serialized, then send the same JSON to the server.
      const stored = await (persistPromiseRef.current ?? persistDraft(steps));
      const draft = stored ? readTryDraft() : null;
      if (!draft) {
        throw new Error('Your screenshots are too large to save. Try the signup flow instead.');
      }
      const { data, error: fnError } = await supabase.functions.invoke('demo-try-resume-email', {
        body: { email, draft },
      });
      const payload = data as { success?: boolean; error?: string } | null;
      if (fnError || !payload?.success) {
        throw new Error(payload?.error || 'Could not send the link. Try again in a moment.');
      }
      setResumeEmailState('sent');
      captureEvent('demo_try_resume_email_requested', {
        tool: 'demo_studio_try',
        source: 'demo_try',
        step_count: steps.length,
      });
    } catch (e) {
      setResumeEmailState('idle');
      toast.error(e instanceof Error ? e.message : 'Could not send the link. Try again in a moment.');
    }
  };

  // Shared hydration: in-memory draft -> real project + demo + steps, then route
  // into the builder. Throws on failure so callers can surface a retry.
  const hydrate = useCallback(
    async (productName: string, hydrateSteps: HydrateStep[]) => {
      if (!user) throw new Error('You need to be signed in to save this demo.');
      // Re-entrancy guard: a concurrent save (StrictMode double-effect, double
      // click, retry overlapping an in-flight attempt) must not create a 2nd project.
      if (hydratingRef.current) return;
      hydratingRef.current = true;
      const name = productName || 'My product';
      const assetMode = assetModeRef.current;
      const project = await createProject(user.id, { name, acquisitionSource: 'demo-try' });
      // The demo's product name becomes the suggested project name in onboarding,
      // unless it is one of the generic fallbacks.
      if (productName && !/^(my product|product concept)$/i.test(productName.trim())) {
        updateToolHandoff({ projectName: productName });
      }
      try {
        const demo = await createDemo(project.id, user.id, `${name} demo`, { assetMode });
        let position = 0;
        for (const step of hydrateSteps) {
          const file =
            step.file ??
            (step.dataUrl ? await dataUrlToFile(step.dataUrl, `screenshot-${position + 1}.jpg`) : null);
          if (!file) continue;
          const asset = await uploadStepAsset(user.id, file);
          const created = await createStep(demo.id, position, {
            url: asset.url,
            width: asset.width,
            height: asset.height,
            title: step.title || `Step ${position + 1}`,
            caption: step.caption || null,
            speaker_notes: step.speaker_notes || null,
          });
          if (step.hotspot_label) {
            try {
              await createHotspot(created.id, {
                ...(step.hotspot ?? DEMO_STUDIO_TRY_HOTSPOT),
                type: 'tooltip',
                action: 'next',
                label: step.hotspot_label,
              });
            } catch {
              /* hotspot is a nicety; never block the save */
            }
          }
          position += 1;
        }
        void trackDemoEvent('signup', {
          projectId: project.id,
          demoId: demo.id,
          meta: { source: 'demo_try', step_count: position },
        });
        // Publish immediately so the reward for converting is a shareable link,
        // not another form. Best-effort: the free-tier publish cap or any error
        // falls back to the original brief-page handoff.
        let published = false;
        let publishedSlug: string | null = null;
        if (position > 0) {
          try {
            const publishedDemo = await publishDemo(demo.id, {
              ownerId: user.id,
              ownerPlan: normalizePlan(subscriptionData?.subscription_tier),
            });
            published = Boolean(publishedDemo.public_id);
            publishedSlug = publishedDemo.public_id || null;
          } catch {
            published = false;
          }
        }
        await markFirstArtifactCreated({
          userId: user.id,
          artifactType: 'demo_studio_draft',
          artifactId: demo.id,
          label: `${name} demo`,
          resumeUrl: published
            ? `/demo-studio/projects/${project.id}`
            : `/demo-studio/projects/${project.id}/brief`,
          source: 'demo_try',
        });
        const claimToken = guestArtifactRef?.resumeToken || guestArtifactToken;
        if (claimToken) {
          let claimed = false;
          await claimDemoGuestArtifact(claimToken, demo.id).then(() => {
            claimed = true;
          }).catch((claimError) => {
            captureEvent('artifact_claim_failed', {
              tool: 'demo_studio',
              source: entrySource,
              failure_stage: 'claim',
              error_code: 'API_ERROR',
            });
            console.warn('Demo guest artifact claim failed', claimError);
          });
          if (claimed && publishedSlug) {
            void publishGuestActivationArtifact(claimToken, demo.id, publishedSlug).catch(() => {});
          }
        }
        if (user.email) {
          void sendRetentionEmail({
            userId: user.id,
            email: user.email,
            fullName: user.user_metadata?.full_name ?? null,
            sequence: 'activation_day0',
            ctaUrl: `/demo-studio/projects/${project.id}?source=demo-try&assetMode=${assetMode}`,
            ctaLabel: 'Open my published demo',
            contextHeadline: `${name} is live.`,
            contextBody: assetMode === 'generated_placeholders'
              ? 'Copy the share link for your concept demo, then replace the generated frames with real product screenshots.'
              : 'Return to the exact published project, copy its share link, and refine the screenshot hotspots.',
          });
        }
        void upsertJourneyOutcome({
          userId: user.id,
          tool: 'demo_studio',
          artifactType: 'interactive_proof_page',
          artifactId: demo.id,
          status: 'draft',
          completionScore: published ? 45 : 30,
          qualityChecks: {
            interactive_steps: position >= 2,
            working_hotspots: position >= 2,
            captions_complete: hydrateSteps.slice(0, position).every((step) => Boolean(step.caption.trim())),
            single_cta: false,
            lead_capture: false,
            analytics: published,
            mobile_ready: false,
            published,
            no_unresolved_placeholders: assetMode === 'uploaded_screenshots',
            no_broken_interactions: position >= 2,
            external_activity: false,
          },
          evidenceManifest: createJourneyEvidenceManifest([
            {
              sourceId: `demo_try:${demo.id}`,
              sourceType: assetMode === 'generated_placeholders' ? 'founder_description' : 'founder_screenshots',
              version: '1',
              capturedAt: new Date().toISOString(),
              confidence: null,
              provenance: 'demo_studio_try',
              label: assetMode === 'generated_placeholders' ? 'Visitor product description' : `${position} visitor screenshots`,
            },
          ]),
        }).catch((outcomeError) => console.error('Could not update journey outcome', outcomeError));
        trackJourneyEvent('journey_artifact_restored', {
          tool: 'demo_studio',
          artifact_type: 'interactive_proof_page',
          artifact_id: demo.id,
          outcome_status: 'draft',
          source: isReturning ? 'signup_return' : 'authenticated_save',
          step_count: position,
          published,
          success: true,
        });
        trackActivationFunnelEvent('activation_step_completed', {
          entry_id: 'demo_try',
          tool: 'demo_studio',
          source: 'demo_try',
          step: 'artifact_saved',
          is_authenticated: true,
          artifact_type: 'interactive_proof_page',
          artifact_id: demo.id,
          published,
          asset_mode: assetMode,
        });
        clearTryDraft();
        if (published) {
          toast.success('Your demo is live — grab your share link below.');
          navigate(`/demo-studio/projects/${project.id}?source=demo-try&assetMode=${assetMode}`, { replace: true });
        } else {
          // A screen without a caption is what stopped it: open the editor, where it can be written.
          const missingCaption = hydrateSteps.some((step) => !step.caption.trim());
          if (missingCaption) toast.info('Saved. Write the missing caption to publish your demo.');
          navigate(missingCaption
            ? `/demo-studio/projects/${project.id}/demos/${demo.id}/edit`
            : `/demo-studio/projects/${project.id}/brief`, { replace: true });
        }
      } catch (err) {
        // Roll back the partial project so a failed save never leaves an orphaned
        // (or, on retry, duplicated) project. FK cascade removes demo/steps/hotspots.
        await deleteProject(project.id).catch(() => {});
        throw err;
      } finally {
        hydratingRef.current = false;
      }
    },
    [entrySource, guestArtifactRef?.resumeToken, guestArtifactToken, isReturning, navigate, subscriptionData?.subscription_tier, user],
  );

  // Primary CTA on the result view.
  const handleSave = async () => {
    if (!steps) return;
    void trackDemoEvent('cta_click', { meta: { source: 'demo_try', placement: 'try_save' } });
    if (user) {
      setSaving(true);
      try {
        const productName = inferTryProductName(contextUrl, description, steps[0]?.title ?? undefined);
        const hydrateSteps: HydrateStep[] = steps.map((step, i) => ({
          file: shots.find((shot) => shot.url === step.asset_url)?.file ?? shots[i]?.file,
          title: step.title ?? '',
          caption: step.caption ?? '',
          speaker_notes: step.speaker_notes ?? '',
          hotspot_label: step.hotspots[0]?.label ?? '',
          hotspot: step.hotspots[0]
            ? { x: step.hotspots[0].x, y: step.hotspots[0].y, w: step.hotspots[0].w, h: step.hotspots[0].h }
            : undefined,
        }));
        await hydrate(productName, hydrateSteps);
      } catch (e) {
        setSaving(false);
        toast.error(e instanceof Error ? e.message : 'Could not save your demo. Try again.');
      }
      return;
    }
    // Anonymous: preserve the artifact, then keep signup in context so the
    // preview remains visible behind the two-field gate.
    setSaving(true);
    const anonymousArtifactId = outputArtifactIdRef.current || `demo_try_${runIdRef.current}`;
    persistOutputSignupContext({
      source: entrySource,
      outputRoute: 'demo',
      anonymousArtifactId,
      outputGeneratedAt: outputGeneratedAtRef.current ?? Date.now(),
    });
    void trackDemoEvent('signup_attempt', { meta: { source: 'demo_try' } });
    const stored = await (persistPromiseRef.current ?? persistDraft(steps));
    if (!stored) {
      toast.error('Your screenshots are large. You may need to re-upload after signing up.');
    }
    const serverRef = stored ? await ensureServerGuestArtifact(steps) : null;
    if (!serverRef) {
      toast.warning('This preview is safe for this signup, but the seven-day cross-device link could not be created.');
    }
    setSaving(false);
    setShowSignupGate(true);
  };

  const handleLogin = async () => {
    if (saving) return;
    setSaving(true);
    captureEvent('free_tool_login_clicked', {
      tool: 'demo_studio',
      source: 'demo_try',
      has_result: Boolean(steps),
    });
    let stored = false;
    if (steps) {
      stored = await (persistPromiseRef.current ?? persistDraft(steps)).catch(() => false);
      if (!stored) {
        toast.warning('We could not preserve this preview. You can still log in and regenerate it.');
      }
    }
    const returnPath = steps && stored ? RETURN_PATH : '/demo-studio/try';
    navigate(`/login?source=demo-try&return=${encodeURIComponent(returnPath)}`);
    setSaving(false);
  };

  // Hydrate-on-return: the user came back from signup with ?hydrate=1.
  const runReturnHydration = useCallback(async () => {
    let draft = readTryDraft();
    if (!draft && guestArtifactToken) {
      const restored = await loadDemoGuestArtifact(guestArtifactToken);
      saveTryDraft(restored.draft);
      draft = readTryDraft();
    }
    if (!user || !draft) {
      navigate('/demo-studio/try', { replace: true });
      return;
    }
    hydratedRef.current = true;
    setSaving(true);
    setHydrateError(null);
    try {
      await hydrate(
        draft.productName,
        draft.steps.map((s) => ({
          dataUrl: s.dataUrl,
          title: s.title,
          caption: s.caption,
          speaker_notes: s.speaker_notes,
          hotspot_label: s.hotspot_label,
          hotspot: s.hotspot,
        })),
      );
    } catch (e) {
      hydratedRef.current = false;
      setSaving(false);
      const message = e instanceof Error ? e.message : 'Could not save your demo. Try again.';
      setHydrateError(message);
      toast.error(message);
    }
  }, [guestArtifactToken, hydrate, navigate, user]);

  useEffect(() => {
    if (!isReturning || authLoading || hydratedRef.current || hydrateError) return;
    void runReturnHydration();
  }, [isReturning, authLoading, hydrateError, runReturnHydration]);

  const showSaving = saving || (isReturning && !hydrateError && !steps);
  const resultProductName = steps
    ? inferTryProductName(contextUrl, description, steps[0]?.title ?? undefined)
    : '';

  if (resuming) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-white">
        <SEO title="Restoring your demo - Demo Studio" description="Restoring your demo." noindex />
        <Loader2 className="h-7 w-7 animate-spin text-white/70" />
        <p className="text-sm text-white/70">Restoring your demo...</p>
      </div>
    );
  }

  if (showSaving) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-white">
        <SEO title="Saving your demo - Demo Studio" description="Saving your demo." noindex />
        <Loader2 className="h-7 w-7 animate-spin text-white/70" />
        <p className="text-sm text-white/70">Saving your demo...</p>
      </div>
    );
  }

  if (isReturning && hydrateError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white">
        <SEO title="Couldn't save your demo - Demo Studio" description="We couldn't save your demo." noindex />
        <AlertTriangle className="h-7 w-7 text-amber-400" />
        <div>
          <h1 className="text-xl font-semibold">We couldn't save your demo</h1>
          <p className="mt-1 max-w-sm text-sm text-white/60">{hydrateError}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button onClick={() => void runReturnHydration()}>Try again</Button>
          <Button
            variant="outline"
            onClick={() => navigate('/demo-studio/projects')}
            className="bg-white/10 text-white hover:bg-white/20"
          >
            Go to Demo Studio
          </Button>
        </div>
      </div>
    );
  }

  return (
    /*
     * `dark` is scoped here on purpose. Every surface on this page is written
     * white-on-dark, but DemoStudioWallpaper paints from theme tokens, so a
     * light-mode visitor would get a pale wallpaper under white text. Scoping
     * the class pins the tokens dark for this page only, the way .mvp-surface
     * does for the builder.
     */
    <div className="dark relative min-h-screen bg-gradient-to-b from-slate-950 to-slate-900 py-10 text-white">
      <SEO
        title="Try Demo Studio - turn your screenshots into an interactive demo"
        description="Add your product URL and a few screenshots, and turn them into an interactive click-through prototype with AI-written captions. Finish and publish it in Demo Studio."
        url="/demo-studio"
        type="product"
      />
      <DemoStudioWallpaper animated />
      <main className="relative z-10 mx-auto w-full max-w-3xl px-4">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white shadow-sm backdrop-blur transition hover:border-white/35 hover:bg-white/20"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to platform
        </Link>
        <div className="mb-8 text-center">
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-caption font-medium text-white/80">
            <Sparkles className="h-3.5 w-3.5" /> Demo Studio
          </p>
          <h1 className="text-3xl font-semibold sm:text-4xl [text-shadow:0_0_18px_rgba(99,102,241,0.55)]">
            Create an interactive product demo
          </h1>
        </div>

        {steps ? (
          <div className="space-y-5">
            <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950 p-5 shadow-2xl shadow-black/50" aria-labelledby="demo-ready-heading">
              {/*
                * "Your demo is ready" claimed a finished thing. What this is
                * is a working prototype of one: the frames and captions are
                * real, but the flow is unedited and unpublished. Demo Studio is
                * where it gets finished, which is the whole point of the page.
                */}
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
                {usedPlaceholders ? 'Concept storyboard' : 'Interactive prototype'}
              </p>
              <h2 id="demo-ready-heading" className="mt-2 text-2xl font-semibold">
                Your {steps.length === 3 ? 'three-step' : `${steps.length}-step`} prototype is ready
              </h2>
              <p className="mt-1 text-base font-medium text-white/90">{resultProductName}</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {steps.slice(0, 3).map((step, index) => (
                  <figure key={step.id} className="overflow-hidden rounded-lg border border-white/10 bg-black/20">
                    <img src={step.asset_url ?? ''} alt="" className="aspect-video w-full object-cover" />
                    <figcaption className="line-clamp-2 px-2 py-2 text-xs text-white/70">
                      {index + 1}. {step.title}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {reordered && (
                <p className="mt-3 text-xs text-emerald-200/80">
                  We arranged your screens into a story order, which is not the order you uploaded them in.
                  Reorder them however you like in Demo Studio.
                </p>
              )}
              {fallbackPositions.size > 0 && (
                <div role="status" className="mt-4 flex flex-col gap-3 rounded-lg border border-amber-300/30 bg-amber-950/60 p-3 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    {writerUnavailable
                      ? 'Your screens are safe, but we could not write the captions this time.'
                      : `We could not read ${fallbackPositions.size === 1 ? 'screen' : 'screens'} ${new Intl.ListFormat('en').format([...fallbackPositions].map((position) => String(position + 1)))} clearly, so we left the caption empty instead of guessing. A sharper, uncropped screenshot usually fixes it.`}
                  </p>
                  <Button variant="outline" size="sm" onClick={editInputs} disabled={saving} className="shrink-0 border-amber-200/40 bg-transparent text-amber-50 hover:bg-amber-200/10 hover:text-amber-50">
                    {writerUnavailable ? 'Try again' : 'Replace screenshots'}
                  </Button>
                </div>
              )}
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                {[
                  { label: 'Customer problem', position: 0 },
                  { label: 'Product journey', position: Math.min(1, steps.length - 1) },
                  { label: 'Outcome', position: steps.length - 1 },
                ].map(({ label, position }) => (
                  <div key={label}>
                    <dt className="font-semibold text-white">{label}</dt>
                    {/*
                      * A step we could not write real copy for says so. The
                      * filler text is written TO a demo author ("This screen
                      * makes the result clear...") and rendering it plainly made
                      * it indistinguishable from a description of the founder's
                      * own product.
                      */}
                    <dd className={`mt-1 ${fallbackPositions.has(position) ? 'italic text-white/40' : 'text-white/65'}`}>
                      {fallbackPositions.has(position)
                        ? writerUnavailable
                          ? "Our writer didn't answer, so this step has no caption yet. Try again, or write it yourself in Demo Studio."
                          : "We couldn't read this screen well enough to describe it. Add a clearer screenshot, or write this step yourself in Demo Studio."
                        : steps[position]?.caption}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <DemoPlayer
              steps={steps}
              mode="preview"
              showWatermark
              productName={resultProductName}
              ctaLabel={user ? 'Publish free and get my share link' : 'Finish this in Demo Studio'}
              onCtaClick={() => void handleSave()}
              onComplete={() =>
                void trackDemoEvent('demo_complete', {
                  meta: { source: 'demo_try' },
                  dedupeKey: 'demo_complete_try',
                })
              }
            />
            <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-slate-950 p-5 text-center shadow-2xl shadow-black/50">
              {usedPlaceholders && (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200">
                  <ImagePlus className="h-3.5 w-3.5" />
                  Generated frames are a concept storyboard, not captured product UI. Publish now, then replace them with real screenshots.
                </p>
              )}
              <p className="text-sm text-white/80">
                {user
                  ? 'Publish this demo free to get its share link. No credit card required.'
                  : 'Open it in Demo Studio free to edit the flow, add hotspots, and publish a share link. No credit card required.'}
              </p>
              <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                <Button onClick={() => void handleSave()} disabled={saving} className="w-full gap-2 sm:w-auto">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {user ? 'Publish free and get my share link' : 'Finish this in Demo Studio'}
                </Button>
                <Button
                  variant="outline"
                  onClick={startOver}
                  disabled={saving}
                  className="w-full bg-white/10 text-white hover:bg-white/20 sm:w-auto"
                >
                  {usedPlaceholders ? 'Start over' : 'Try different screenshots'}
                </Button>
              </div>

              {!user && (
                <div className="mt-2 w-full border-t border-white/10 pt-4">
                  {resumeEmailState === 'sent' ? (
                    <p className="text-sm text-emerald-300">
                      Link sent — check your inbox. It restores this exact demo on any device.
                    </p>
                  ) : (
                    <>
                      <p className="mb-2 text-xs text-white/60">
                        Not ready to sign up? Email yourself a link to finish this demo later.
                      </p>
                      <div className="mx-auto flex w-full max-w-md flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                          <Input
                            type="email"
                            inputMode="email"
                            placeholder="you@company.com"
                            value={resumeEmail}
                            onChange={(e) => setResumeEmail(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key !== 'Enter') return;
                              e.preventDefault();
                              void handleResumeEmailSubmit();
                            }}
                            className="border-white/15 bg-slate-900 pl-9 text-white placeholder:text-white/40"
                          />
                        </div>
                        <Button
                          variant="outline"
                          onClick={() => void handleResumeEmailSubmit()}
                          disabled={resumeEmailState === 'sending'}
                          className="gap-2 bg-white/10 text-white hover:bg-white/20"
                        >
                          {resumeEmailState === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          Email me the link
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Opaque, not translucent. The wallpaper behind this card has frames,
             grid lines and colour bars in it, and at bg-white/5 all of that read
             straight through the fields - including through the text someone was
             typing. A backdrop is only decoration if it stays behind the
             content. */
          <div className="space-y-6 rounded-xl border border-white/10 bg-slate-950 p-6 shadow-2xl shadow-black/50">
            <div>
              <Label htmlFor="product-description" className="text-sm font-medium text-white">
                Describe your product <span className="text-red-300">*</span>
              </Label>
              <p className="mt-1 text-xs text-white/60">
                Tell us who it helps, what they do, and the outcome. This drives the story even when you add screenshots.
              </p>
              <Textarea
                id="product-description"
                data-ph-no-capture
                rows={3}
                maxLength={300}
                required
                placeholder="e.g. An app that turns founder interviews into shareable customer-insight reports."
                value={description}
                onChange={(e) => {
                  markInputStarted();
                  setDescription(e.target.value);
                }}
                className="mt-2 border-white/15 bg-slate-900 text-white placeholder:text-white/40"
              />
            </div>

            {/*
              * Only when no ICP draft supplied them. A demo is aimed at
              * somebody; without these two the generator falls back to
              * "prospective customers evaluating your product", which is what
              * produced captions that could have described any SaaS at all.
              */}
            {icpBrief ? null : (
              <>
                <div>
                  <Label htmlFor="demo-audience" className="text-sm font-medium text-white">
                    Who is this demo for? <span className="text-red-300">*</span>
                  </Label>
                  <p className="mt-1 text-xs text-white/60">
                    The more specific the buyer, the sharper the story. "Practice managers at two-doctor clinics" beats "businesses".
                  </p>
                  <Input
                    id="demo-audience"
                    required
                    maxLength={180}
                    placeholder="e.g. Practice managers at small dental clinics"
                    value={manualAudience}
                    onChange={(e) => {
                      markInputStarted();
                      setManualAudience(e.target.value);
                    }}
                    className="mt-2 border-white/15 bg-slate-900 text-white placeholder:text-white/40"
                  />
                </div>

                <div>
                  <Label htmlFor="demo-problem" className="text-sm font-medium text-white">
                    What does the problem cost them today? <span className="text-red-300">*</span>
                  </Label>
                  <p className="mt-1 text-xs text-white/60">
                    Time, money or customers lost. This is what the demo opens on.
                  </p>
                  <Input
                    id="demo-problem"
                    required
                    maxLength={240}
                    placeholder="e.g. Around 15% of appointments are no-shows and nobody chases them"
                    value={manualProblem}
                    onChange={(e) => {
                      markInputStarted();
                      setManualProblem(e.target.value);
                    }}
                    className="mt-2 border-white/15 bg-slate-900 text-white placeholder:text-white/40"
                  />
                </div>
              </>
            )}

            <div>
              <Label htmlFor="context-url" className="text-sm font-medium text-white">
                Product URL <span className="text-red-300">*</span>
              </Label>
              <p className="mt-1 text-xs text-white/60">
                This is where your product gets its name in the demo. We don't capture the page; your screenshots are the visuals.
              </p>
              <Input
                id="context-url"
                type="url"
                inputMode="url"
                required
                placeholder="https://yourproduct.com"
                value={contextUrl}
                onChange={(e) => {
                  markInputStarted();
                  setContextUrl(e.target.value);
                }}
                className="mt-2 border-white/15 bg-slate-900 text-white placeholder:text-white/40"
              />
            </div>

            <div>
              <Label className="text-sm font-medium text-white">
                Product screenshots <span className="text-red-300">*</span>
              </Label>
              <p className="mt-1 text-xs text-white/60">
                Add {MIN_SCREENSHOTS}–{MAX_SCREENSHOTS} PNG or JPG images. These become the actual frames of your demo, so real screens are what make it a demo rather than a concept.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-3">
                {shots.map((shot) => (
                  <div key={shot.url} className="group relative overflow-hidden rounded-lg border border-white/10">
                    <img src={shot.url} alt="Screenshot preview" className="aspect-video w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeShot(shot.url)}
                      className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1.5 text-white/80 transition hover:text-white touch:p-2.5"
                      aria-label="Remove screenshot"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {shots.length < MAX_SCREENSHOTS && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/25 text-white/60 transition hover:border-white/50 hover:text-white"
                  >
                    <ImagePlus className="h-5 w-5" />
                    <span className="text-xs">Add screenshot</span>
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              {shots.length > 0 && shots.length < MIN_SCREENSHOTS ? (
                <p className="mt-2 text-xs text-amber-300">Add {MIN_SCREENSHOTS - shots.length} more screenshot to use uploaded product UI.</p>
              ) : null}
            </div>

            {error && <p className="text-sm text-red-300">{error}</p>}

            <Button
              onClick={handleGenerate}
              disabled={
                generating ||
                !description.trim() ||
                (shots.length > 0 && shots.length < MIN_SCREENSHOTS)
              }
              className="w-full gap-2"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Building your demo...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Build my interactive preview
                </>
              )}
            </Button>
          </div>
        )}

        {!user && (
          <p className="mt-6 text-center text-xs text-white/50">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => void handleLogin()}
              disabled={saving}
              className="font-medium text-white/80 underline underline-offset-2 hover:text-white"
            >
              {saving ? 'Preparing your login…' : 'Log in'}
            </button>
          </p>
        )}
      </main>
      <SoftGateModal
        open={showSignupGate}
        onOpenChange={setShowSignupGate}
        seed=""
        trigger="demo-try-publish"
        title="Publish free and get your share link"
        description="Create your account with Google or email. We’ll publish this exact demo and return you to its share panel."
        returnPathOverride={guestArtifactRef
          ? `${RETURN_PATH}&guest=${encodeURIComponent(guestArtifactRef.resumeToken)}`
          : RETURN_PATH}
        signupSource={entrySource}
        entryId="demo_try"
        activationTool="demo_studio"
        journeyTool="demo_studio"
        artifactType="interactive_demo_preview"
        onBeforeAuthContinue={() => {
          if (steps) void persistDraft(steps);
        }}
      />
    </div>
  );
}
