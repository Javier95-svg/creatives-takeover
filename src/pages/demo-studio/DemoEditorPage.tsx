import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { showDashboardReturnToast } from '@/components/dashboard/dashboardReturnToast';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Camera,
  Check,
  Copy,
  CopyPlus,
  Eye,
  FileCode,
  ImagePlus,
  Loader2,
  Monitor,
  RefreshCw,
  Redo2,
  Undo2,
  MousePointerClick,
  Rocket,
  X,
} from 'lucide-react';
import SEO from '@/components/SEO';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { useSubscription } from '@/hooks/useSubscription';
import { useUpgradePrompt } from '@/contexts/UpgradePromptContext';
import { normalizePlan } from '@/config/planPermissions';
import StepThumbnailList from '@/components/demo-studio/editor/StepThumbnailList';
import StoryboardRail from '@/components/demo-studio/editor/StoryboardRail';
import HotspotCanvas from '@/components/demo-studio/editor/HotspotCanvas';
import HotspotInspector from '@/components/demo-studio/editor/HotspotInspector';
import LiveCaptureDialog from '@/components/demo-studio/editor/LiveCaptureDialog';
import DemoPlayer from '@/components/demo-studio/player/DemoPlayer';
import DemoDistributionPanel from '@/components/demo-studio/DemoDistributionPanel';
import { evaluateDemoArtifact } from '@/lib/demoStudio/outcome';
import { createJourneyEvidenceManifest, createJourneyHandoff, findJourneyHandoff, trackPrebuildLineageEvent, upsertJourneyOutcome } from '@/lib/journeyOutcomes';
import { canRemoveWatermark, shouldShowWatermark } from '@/lib/demoStudio/plan';
import { trackDemoStudioFunnel, trackToolOutputCreated } from '@/lib/analytics';
import { buildEmbedSnippet } from '@/lib/demoStudio/share';
import {
  applyStoryboardToDemo,
  generateDemoStudioDraftStoryboard,
  createHotspot,
  createStep,
  deleteHotspot,
  deleteStep,
  duplicateStep,
  getDemo,
  getBrief,
  getProject,
  listHotspotsForDemo,
  listSteps,
  persistStepOrder,
  publishDemo,
  replaceStepAsset,
  updateDemo,
  updateHotspot,
  updateStep,
  uploadStepAsset,
  uploadStepHtmlSnapshot,
} from '@/lib/demoStudio/api';
import { getDemoReadiness } from '@/lib/demoStudio/readiness';
import { demoStudioPulseState } from '@/lib/demoStudio/pulseState';
import { publishPulseToolState } from '@/lib/pulseToolState';
import { createSaveQueue, type SaveQueue, type SaveQueueState } from '@/lib/demoStudio/saveQueue';
import { createEditHistory, toRestorePayload, type EditSnapshot } from '@/lib/demoStudio/editHistory';
import { fileToDownscaledDataUrl } from '@/lib/demoStudio/tryDraft';
import { captionsFromDraft, screensNeedingCaptions } from '@/lib/demoStudio/captionDraft';
import { supabase } from '@/integrations/supabase/client';
import { DashboardDisclosure } from '@/components/dashboard/DashboardDisclosure';
import {
  captureVideoFrame,
  isScreenCaptureSupported,
  mapFramesToStepInputs,
  type ScreenFrame,
} from '@/lib/demoStudio/screenCapture';
import type {
  DemoStudioBrief,
  DemoStepWithHotspots,
  DemoStudioDemo,
  DemoStudioHotspot,
  DemoStudioProject,
  DemoTheme,
} from '@/lib/demoStudio/types';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface KeptFrame extends ScreenFrame {
  id: string;
  previewUrl: string;
}

const DEFAULT_COLOR = '#6366f1';

function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export default function DemoEditorPage() {
  const { projectId, demoId } = useParams<{ projectId: string; demoId: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { subscriptionData } = useSubscription();
  const planTier = subscriptionData?.subscription_tier;
  const { openUpgradePrompt } = useUpgradePrompt();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLInputElement>(null);
  const captureVideoRef = useRef<HTMLVideoElement>(null);
  const captureStreamRef = useRef<MediaStream | null>(null);
  const keptFramesRef = useRef<KeptFrame[]>([]);
  const captureSupported = useMemo(() => isScreenCaptureSupported(), []);

  const [demo, setDemo] = useState<DemoStudioDemo | null>(null);
  const [brief, setBrief] = useState<DemoStudioBrief | null>(null);
  const [project, setProject] = useState<DemoStudioProject | null>(null);
  const [pmfHandoffId, setPmfHandoffId] = useState<string | null>(null);
  const [steps, setSteps] = useState<DemoStepWithHotspots[]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'link' | 'embed' | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [liveCaptureOpen, setLiveCaptureOpen] = useState(false);
  const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);
  const [keptFrames, setKeptFrames] = useState<KeptFrame[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [saveState, setSaveState] = useState<SaveQueueState>({ status: 'idle', pendingCount: 0, error: null });
  // Every edit goes through one queue so saves land in order, failures are kept
  // for retry, and the header can say whether work is saved.
  const saveQueueRef = useRef<SaveQueue | null>(null);
  if (!saveQueueRef.current) saveQueueRef.current = createSaveQueue(setSaveState);
  const saveQueue = saveQueueRef.current;
  const hasUnsavedChanges = saveState.status === 'saving' || saveState.status === 'error';

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedChanges]);

  // Undo and redo. A snapshot of the demo is recorded before each change and
  // restored atomically through restore_demo_edit.
  const historyRef = useRef(createEditHistory<DemoStepWithHotspots>());
  const [, setHistoryVersion] = useState(0);
  const [restoring, setRestoring] = useState(false);
  // Remounts uncontrolled fields (title, end button) after an undo or redo.
  const [restoreCount, setRestoreCount] = useState(0);
  const latestRef = useRef<EditSnapshot<DemoStepWithHotspots>>({ title: '', theme: {}, steps: [] });
  latestRef.current = { title: demo?.title ?? '', theme: (demo?.theme ?? {}) as Record<string, unknown>, steps };
  const lastRecordAtRef = useRef(0);
  const draggingRef = useRef(false);
  const recordHistory = useCallback(() => {
    historyRef.current.record(latestRef.current);
    lastRecordAtRef.current = Date.now();
    setHistoryVersion((value) => value + 1);
  }, []);
  // Typing in a field records once per pause, not once per key.
  const recordHistoryThrottled = useCallback(() => {
    if (Date.now() - lastRecordAtRef.current > 1500) recordHistory();
    else lastRecordAtRef.current = Date.now();
  }, [recordHistory]);

  // Writes a caption for each screen that has none, from the screenshot itself
  // (the same vision draft the Try page uses: free, a few calls a minute).
  // Captions the founder wrote are never replaced.
  const [draftingCaptions, setDraftingCaptions] = useState(false);
  const [rightTab, setRightTab] = useState<'screen' | 'finish'>('screen');
  useEffect(() => {
    if (selectedHotspotId) setRightTab('screen');
  }, [selectedHotspotId]);
  const draftCaptions = async () => {
    const targets = screensNeedingCaptions(steps);
    if (targets.length === 0 || draftingCaptions) return;
    recordHistory();
    setDraftingCaptions(true);
    let filled = 0;
    try {
      for (let start = 0; start < targets.length; start += 3) {
        const batch = targets.slice(start, start + 3);
        const screenshots = await Promise.all(batch.map(async (step) => {
          const response = await fetch(step.asset_url as string);
          const blob = await response.blob();
          return fileToDownscaledDataUrl(new File([blob], 'screen.jpg', { type: blob.type || 'image/jpeg' }), 1024, 0.8);
        }));
        const result = await generateDemoStudioDraftStoryboard({
          productName: project?.name,
          description: project?.tagline ?? undefined,
          stepCount: batch.length >= 3 ? 3 : 2,
          brief: {
            audience: brief?.audience ?? theme.brief?.audience ?? undefined,
            problem: brief?.problem ?? undefined,
            product_promise: brief?.product_promise ?? theme.brief?.promise ?? undefined,
          },
          screenshots,
        });
        for (const { stepId, caption } of captionsFromDraft(batch, result)) {
          void handleStepFieldCommit(stepId, { caption });
          filled += 1;
        }
      }
      if (filled > 0) toast.success(filled === 1 ? 'Drafted 1 caption. Edit it to sound like you.' : `Drafted ${filled} captions. Edit them to sound like you.`);
      else toast.info('Could not draft captions right now. Write them yourself, or try again in a minute.');
    } catch (draftError) {
      toast.error('Could not draft captions.', { description: draftError instanceof Error ? draftError.message : undefined });
    } finally {
      setDraftingCaptions(false);
    }
  };

  const applyHistory = async (direction: 'undo' | 'redo') => {
    if (!demo || restoring) return;
    const history = historyRef.current;
    const target = direction === 'undo' ? history.undo(latestRef.current) : history.redo(latestRef.current);
    if (!target) return;
    setRestoring(true);
    try {
      if (!(await saveQueue.flush())) throw new Error('Some changes are not saved yet.');
      const { error } = await (supabase as any).rpc('restore_demo_edit', {
        p_demo_id: demo.id,
        p_title: target.title,
        p_theme: target.theme,
        p_steps: toRestorePayload(target.steps as unknown as Array<Record<string, unknown>>),
      });
      if (error) throw error;
      setDemo({ ...demo, title: target.title, theme: target.theme as DemoTheme });
      setSteps(target.steps);
      setSelectedStepId((current) => (target.steps.some((step) => step.id === current) ? current : target.steps[0]?.id ?? null));
      setSelectedHotspotId(null);
      setRestoreCount((value) => value + 1);
    } catch (restoreError) {
      // Put the history back the way it was.
      if (direction === 'undo') history.redo(target);
      else history.undo(target);
      toast.error(direction === 'undo' ? 'Could not undo.' : 'Could not redo.', {
        description: restoreError instanceof Error ? restoreError.message : undefined,
      });
    } finally {
      setRestoring(false);
      setHistoryVersion((value) => value + 1);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      // Inside a text field the browser's own undo applies.
      const target = event.target as HTMLElement | null;
      if (target && (target.closest('input, textarea, [contenteditable="true"]'))) return;
      event.preventDefault();
      void applyHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const theme = useMemo<DemoTheme>(() => demo?.theme ?? {}, [demo?.theme]);
  const primaryColor = theme.primaryColor || DEFAULT_COLOR;

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/login?return=/demo-studio/projects');
      return;
    }
    if (!demoId) return;

    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [demoRow, stepRows, hotspotRows] = await Promise.all([
          getDemo(demoId),
          listSteps(demoId),
          listHotspotsForDemo(demoId),
        ]);
        if (!active) return;
        if (!demoRow) {
          toast.error('Demo not found.');
          navigate(`/demo-studio/projects/${projectId}`);
          return;
        }
        if (demoRow.prototype) {
          // A working demo has no screens to edit here; it has its own page.
          navigate(`/demo-studio/projects/${projectId}/demos/${demoId}/build`, { replace: true });
          return;
        }
        const byStep = new Map<string, DemoStudioHotspot[]>();
        hotspotRows.forEach((h) => {
          const arr = byStep.get(h.step_id) ?? [];
          arr.push(h);
          byStep.set(h.step_id, arr);
        });
        const merged = stepRows.map((s) => ({ ...s, hotspots: byStep.get(s.id) ?? [] }));
        const [briefRow, projectRow] = projectId ? await Promise.all([getBrief(projectId), getProject(projectId)]) : [null, null];
        setDemo(demoRow);
        setBrief(briefRow);
        setProject(projectRow);
        if (projectRow?.validation_context_id) {
          void findJourneyHandoff('pmf_lab', demoRow.id).then((handoff) => setPmfHandoffId(handoff?.id ?? null)).catch(() => undefined);
        }
        setSteps(merged);
        setSelectedStepId((prev) => prev ?? merged[0]?.id ?? null);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Failed to load demo.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [authLoading, user, demoId, projectId, navigate]);

  const selectedStep = useMemo(
    () => steps.find((s) => s.id === selectedStepId) ?? null,
    [steps, selectedStepId],
  );
  const selectedHotspot = useMemo(
    () => selectedStep?.hotspots.find((h) => h.id === selectedHotspotId) ?? null,
    [selectedStep, selectedHotspotId],
  );
  const demoReadiness = useMemo(() => getDemoReadiness(steps, theme), [steps, theme]);
  // Pulse's view of this editor: the same readiness the publish panel shows.
  useEffect(() => {
    if (loading) return;
    publishPulseToolState(demoStudioPulseState({ status: demo?.status, readiness: demoReadiness, saveStatus: saveState.status }));
  }, [loading, demo?.status, demoReadiness, saveState.status]);
  useEffect(() => () => publishPulseToolState(null), []);
  const staleDays = useMemo(() => {
    const captures = steps.map((s) => s.asset_captured_at).filter(Boolean) as string[];
    if (captures.length === 0) return 0;
    const oldest = captures.reduce((a, b) => (a < b ? a : b));
    return Math.floor((Date.now() - new Date(oldest).getTime()) / 86_400_000);
  }, [steps]);
  const screenshotsStale = staleDays >= 30;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user || !demoId) return;
    recordHistory();
    setUploading(true);
    try {
      let position = steps.length;
      const created: DemoStepWithHotspots[] = [];
      const imageFiles = Array.from(files).filter((file) => file.type.startsWith('image/'));
      const selectedEmptyStep = selectedStep && !selectedStep.asset_url ? selectedStep : null;
      for (const [index, file] of imageFiles.entries()) {
        if (!file.type.startsWith('image/')) continue;
        const asset = await uploadStepAsset(user.id, file);
        if (index === 0 && selectedEmptyStep) {
          await updateStep(selectedEmptyStep.id, {
            asset_url: asset.url,
            asset_width: asset.width,
            asset_height: asset.height,
          });
          patchStepLocal(selectedEmptyStep.id, {
            asset_url: asset.url,
            asset_width: asset.width,
            asset_height: asset.height,
          });
          continue;
        }
        const step = await createStep(demoId, position, asset);
        created.push({ ...step, hotspots: [] });
        position += 1;
      }
      if (created.length > 0) {
        setSteps((prev) => [...prev, ...created]);
        setSelectedStepId((prev) => prev ?? created[0].id);
        trackDemoStudioFunnel('demo_step_added', { demoId, source: 'upload', count: created.length });
        toast.success(`Added ${created.length} step${created.length > 1 ? 's' : ''}.`);
      } else if (selectedEmptyStep && imageFiles.length > 0) {
        toast.success('Screenshot attached to storyboard step.');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- Screen capture (CaptureMethod 'screen', via getDisplayMedia) ---------
  useEffect(() => {
    captureStreamRef.current = captureStream;
  }, [captureStream]);
  useEffect(() => {
    keptFramesRef.current = keptFrames;
  }, [keptFrames]);
  // Stop sharing + free preview blobs if the editor unmounts mid-capture.
  useEffect(
    () => () => {
      stopStream(captureStreamRef.current);
      keptFramesRef.current.forEach((frame) => URL.revokeObjectURL(frame.previewUrl));
    },
    [],
  );
  // Attach the live screen-share stream to the dialog's <video>.
  useEffect(() => {
    const video = captureVideoRef.current;
    if (!captureOpen || !captureStream || !video) return;
    video.srcObject = captureStream;
    const play = () => {
      void video.play().catch(() => {});
    };
    if (video.readyState >= 1) play();
    else video.onloadedmetadata = play;
    return () => {
      video.onloadedmetadata = null;
    };
  }, [captureOpen, captureStream]);

  const closeCapture = useCallback(() => {
    stopStream(captureStreamRef.current);
    captureStreamRef.current = null;
    setCaptureStream(null);
    setCaptureOpen(false);
    setKeptFrames((prev) => {
      prev.forEach((frame) => URL.revokeObjectURL(frame.previewUrl));
      return [];
    });
  }, []);

  const handleStartCapture = async () => {
    if (!captureSupported) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      setKeptFrames([]);
      setCaptureStream(stream);
      setCaptureOpen(true);
      // When the user clicks the browser's "Stop sharing", drop the live preview
      // but keep the dialog so they can still add the frames they already kept.
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          setCaptureStream((current) => (current === stream ? null : current));
        });
      });
    } catch {
      // User dismissed the OS screen picker: nothing to do.
    }
  };

  const handleKeepFrame = async () => {
    const video = captureVideoRef.current;
    if (!video) return;
    try {
      const frame = await captureVideoFrame(video);
      setKeptFrames((prev) => [
        ...prev,
        { ...frame, id: `${Date.now()}-${prev.length}`, previewUrl: URL.createObjectURL(frame.blob) },
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not capture this frame.');
    }
  };

  const removeKeptFrame = (id: string) => {
    setKeptFrames((prev) => {
      const target = prev.find((frame) => frame.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((frame) => frame.id !== id);
    });
  };

  const handleConfirmCapture = async () => {
    if (!user || !demoId || keptFrames.length === 0) return;
    recordHistory();
    setCapturing(true);
    // We have the frames now, so stop the screen share immediately.
    stopStream(captureStreamRef.current);
    captureStreamRef.current = null;
    setCaptureStream(null);
    try {
      const inputs = mapFramesToStepInputs(keptFrames, steps.length);
      const created: DemoStepWithHotspots[] = [];
      for (const input of inputs) {
        const file = new File([input.blob], input.fileName, { type: 'image/jpeg' });
        const asset = await uploadStepAsset(user.id, file);
        const step = await createStep(demoId, input.position, asset);
        created.push({ ...step, hotspots: [] });
      }
      if (created.length > 0) {
        setSteps((prev) => [...prev, ...created]);
        setSelectedStepId((prev) => prev ?? created[0].id);
        trackDemoStudioFunnel('demo_step_added', { demoId, source: 'screen_capture', count: created.length });
        toast.success(`Added ${created.length} step${created.length > 1 ? 's' : ''} from screen capture.`);
        if (demo && demo.capture_method !== 'screen') {
          void updateDemo(demo.id, { capture_method: 'screen' })
            .then(() => setDemo((current) => (current ? { ...current, capture_method: 'screen' } : current)))
            .catch(() => {});
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add captured steps.');
    } finally {
      setCapturing(false);
      keptFrames.forEach((frame) => URL.revokeObjectURL(frame.previewUrl));
      setKeptFrames([]);
      setCaptureOpen(false);
    }
  };

  const handleReorder = async (orderedIds: string[]) => {
    recordHistory();
    setSteps((prev) => orderedIds.map((id, i) => ({ ...prev.find((s) => s.id === id)!, position: i })));
    try {
      await persistStepOrder(orderedIds);
    } catch {
      toast.error('Could not save the new order.');
    }
  };

  const handleDeleteStep = async (id: string) => {
    recordHistory();
    const prev = steps;
    setSteps((s) => s.filter((step) => step.id !== id));
    if (selectedStepId === id) setSelectedStepId(prev.find((s) => s.id !== id)?.id ?? null);
    try {
      await deleteStep(id);
    } catch {
      setSteps(prev);
      toast.error('Could not delete the step.');
    }
  };

  const handleDuplicateStep = async (id: string) => {
    const step = steps.find((item) => item.id === id);
    if (!step) return;
    recordHistory();
    try {
      const created = await duplicateStep(step, steps.length);
      setSteps((prev) => [...prev, created]);
      setSelectedStepId(created.id);
      setSelectedHotspotId(null);
      toast.success('Step duplicated.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not duplicate the step.');
    }
  };

  const handleApplyStoryboard = async () => {
    if (!demo || !brief?.ai_storyboard?.length) return;
    recordHistory();
    try {
      const created = await applyStoryboardToDemo(demo.id, brief.ai_storyboard, steps.length);
      setSteps((prev) => [...prev, ...created]);
      setSelectedStepId(created[0]?.id ?? selectedStepId);
      trackDemoStudioFunnel('demo_step_added', { demoId: demo.id, source: 'storyboard', count: created.length });
      toast.success('Storyboard steps added.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not apply the storyboard.');
    }
  };

  const patchStepLocal = useCallback((id: string, patch: Partial<DemoStepWithHotspots>) => {
    setSteps((prev) => prev.map((step) => (step.id === id ? { ...step, ...patch } : step)));
  }, []);

  const handleReplaceFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !user || !selectedStep) return;
    recordHistory();
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.');
      return;
    }
    setUploading(true);
    try {
      const asset = await replaceStepAsset(selectedStep.id, user.id, file);
      patchStepLocal(selectedStep.id, asset);
      toast.success('Screenshot replaced. Hotspots kept their positions.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not replace the screenshot.');
    } finally {
      setUploading(false);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleImportHtml = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !user || !demoId) return;
    recordHistory();
    if (!/\.html?$/i.test(file.name) && file.type !== 'text/html') {
      toast.error('Choose a saved .html page (e.g. exported with SingleFile).');
      return;
    }
    setUploading(true);
    try {
      const { url } = await uploadStepHtmlSnapshot(user.id, file);
      const selectedEmptyStep = selectedStep && !selectedStep.asset_url ? selectedStep : null;
      if (selectedEmptyStep) {
        await updateStep(selectedEmptyStep.id, { asset_type: 'html', asset_url: url, asset_captured_at: new Date().toISOString() });
        patchStepLocal(selectedEmptyStep.id, { asset_type: 'html', asset_url: url });
      } else {
        const step = await createStep(demoId, steps.length, { url, type: 'html' });
        setSteps((prev) => [...prev, { ...step, hotspots: [] }]);
        setSelectedStepId((prev) => prev ?? step.id);
      }
      trackDemoStudioFunnel('demo_step_added', { demoId, source: 'html_import' });
      if (demo && demo.capture_method !== 'extension') {
        void updateDemo(demo.id, { capture_method: 'extension' })
          .then(() => setDemo((current) => (current ? { ...current, capture_method: 'extension' } : current)))
          .catch(() => {});
      }
      toast.success('Webpage imported as a step.');
      setImportOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not import the page.');
    } finally {
      setUploading(false);
      if (htmlInputRef.current) htmlInputRef.current.value = '';
    }
  };

  const handleStepFieldCommit = async (
    id: string,
    patch: Partial<Pick<DemoStepWithHotspots, 'title' | 'caption' | 'speaker_notes'>>,
  ) => {
    patchStepLocal(id, patch);
    saveQueue.enqueue(`step:${id}`, patch, (queued) => updateStep(id, queued));
  };

  const patchHotspotLocal = useCallback((id: string, patch: Partial<DemoStudioHotspot>) => {
    setSteps((prev) =>
      prev.map((step) => ({
        ...step,
        hotspots: step.hotspots.map((h) => (h.id === id ? { ...h, ...patch } : h)),
      })),
    );
  }, []);

  const persistHotspot = useCallback((id: string, patch: Partial<DemoStudioHotspot>) => {
    saveQueue.enqueue(`hotspot:${id}`, patch, (queued) => updateHotspot(id, queued));
  }, [saveQueue]);

  const handleCreateHotspot = async (rect: Rect) => {
    if (!selectedStepId) return;
    recordHistory();
    try {
      const created = await createHotspot(selectedStepId, rect);
      setSteps((prev) =>
        prev.map((step) =>
          step.id === selectedStepId ? { ...step, hotspots: [...step.hotspots, created] } : step,
        ),
      );
      setSelectedHotspotId(created.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create hotspot.');
    }
  };

  const handleInspectorChange = (patch: Partial<DemoStudioHotspot>) => {
    if (!selectedHotspotId) return;
    recordHistoryThrottled();
    patchHotspotLocal(selectedHotspotId, patch);
    persistHotspot(selectedHotspotId, patch);
  };

  const handleDeleteHotspot = async (id: string) => {
    recordHistory();
    const prev = steps;
    setSteps((s) =>
      s.map((step) => ({ ...step, hotspots: step.hotspots.filter((h) => h.id !== id) })),
    );
    setSelectedHotspotId(null);
    saveQueue.discard(`hotspot:${id}`);
    try {
      await deleteHotspot(id);
    } catch {
      setSteps(prev);
      toast.error('Could not delete the hotspot.');
    }
  };

  const handleGeometryCommit = (id: string, rect: Rect) => {
    draggingRef.current = false;
    patchHotspotLocal(id, rect);
    persistHotspot(id, rect);
  };

  const updateTheme = async (patch: Partial<DemoTheme>) => {
    if (!demo) return;
    recordHistory();
    const nextTheme = { ...theme, ...patch };
    setDemo({ ...demo, theme: nextTheme });
    saveQueue.enqueue('demo', { theme: nextTheme }, (queued) => updateDemo(demo.id, queued));
  };

  const handleTitleBlur = async (value: string) => {
    if (!demo || value.trim() === demo.title) return;
    recordHistory();
    const title = value.trim() || 'Untitled demo';
    setDemo({ ...demo, title });
    saveQueue.enqueue('demo', { title }, (queued) => updateDemo(demo.id, queued));
  };

  const handlePublish = async () => {
    if (!demo) return;
    if (!demoReadiness.ready) {
      const count = demoReadiness.blockers.length;
      toast.error(count === 1 ? 'Fix 1 thing before publishing.' : `Fix ${count} things before publishing.`, {
        description: demoReadiness.blockers[0],
      });
      return;
    }
    setPublishing(true);
    // Publish what is saved, so the live demo matches the editor.
    if (!(await saveQueue.flush())) {
      setPublishing(false);
      toast.error('Some changes are not saved yet.', { description: 'Retry saving, then publish.' });
      return;
    }
    try {
      const updated = await publishDemo(demo.id, { ownerId: demo.owner_id, ownerPlan: planTier });
      setDemo(updated);
      // Publishing a demo is the common path, but only the Launch Composer ever recorded
      // a journey outcome — so the ordinary founder produced no outcome and no PMF
      // handoff. Recorded as a side effect: a journey-service outage must never turn a
      // successful publish into a failure. Mirrors LaunchComposerPage.
      try {
        const { qualityChecks, evaluation } = evaluateDemoArtifact({
          steps,
          theme: updated.theme,
          published: true,
          leadCaptureEnabled: Boolean(updated.theme?.endCtaHref?.trim()),
          analyticsEnabled: true,
          containsGeneratedPlaceholders: steps.some((step) => !step.asset_url || /placeholder/i.test(step.asset_url)),
        });
        const outcome = await upsertJourneyOutcome({
          userId: updated.owner_id,
          tool: 'demo_studio',
          artifactType: 'interactive_proof_page',
          artifactId: updated.id,
          validationContextId: project?.validation_context_id ?? null,
          artifactVersion: updated.updated_at,
          status: evaluation.status,
          qualityChecks,
          completionScore: evaluation.completionScore,
          verificationMode: evaluation.verificationMode,
          evidenceManifest: createJourneyEvidenceManifest([{
            sourceId: updated.id,
            sourceType: 'interactive_demo',
            version: updated.updated_at,
            capturedAt: new Date().toISOString(),
            confidence: evaluation.status === 'verified' ? 0.95 : 0.8,
            provenance: 'demo_studio',
            artifactType: 'interactive_proof_page',
            artifactId: updated.id,
            verificationMode: evaluation.verificationMode,
            label: updated.title,
            url: updated.public_id ? `${window.location.origin}/demo/${updated.public_id}` : null,
          }]),
        });
        if (['ready', 'verified'].includes(outcome.evaluation.status)) {
          const outcomeId = (outcome.outcome as { id?: string } | null)?.id;
          if (outcomeId) {
            const handoff = await createJourneyHandoff({
              sourceOutcomeId: outcomeId,
              destinationTool: 'pmf_lab',
              payload: {
                validationContextId: project?.validation_context_id ?? null,
                icpAnalysisId: project?.source_icp_analysis_id ?? null,
                demoProjectId: project?.id ?? updated.project_id,
                demoId: updated.id,
                surveyId: null,
                sourceArtifactId: updated.id,
                sourceArtifactVersion: updated.updated_at,
                destinationRoute: `/pmf-lab?context=${project?.validation_context_id ?? ''}&project=${project?.id ?? updated.project_id}&demo=${updated.id}`,
              },
              idempotencyKey: `demo:${updated.id}:pmf`,
            });
            setPmfHandoffId(handoff.id);
            if (project?.validation_context_id) trackPrebuildLineageEvent('prebuild_handoff_offered', {
              validationContextId: project.validation_context_id, handoffId: handoff.id,
              sourceTool: 'demo_studio', destinationTool: 'pmf_lab', artifactId: updated.id,
            });
          }
        }
      } catch (outcomeError) {
        console.error('Could not update journey outcome', outcomeError);
      }
      /**
       * Outside the try/catch above: a publish that succeeded must register as
       * an output even when the journey-outcome write failed, or `core_tool_value`
       * under-counts Demo Studio exactly when the chain is broken.
       */
      trackToolOutputCreated('demo_studio', 'interactive_proof_page', {
        artifact_id: updated.id,
        project_id: updated.project_id,
        surface: 'demo_editor',
      });
      showDashboardReturnToast({
        message: 'Demo published!',
        description: 'It now counts toward your startup journey.',
        tool: 'demo-studio',
        navigate,
      });
      // Trigger 4 (activation complete): publishing a demo is a milestone. For
      // free-tier founders, surface a light prompt for the plan that removes the
      // watermark and unlocks the next stage. Fired after the success toast so
      // it never interrupts the publish flow itself.
      if (normalizePlan(planTier) === 'rookie') {
        setTimeout(() => {
          openUpgradePrompt({
            reason: 'feature',
            featureName: 'Demo Studio',
            requiredTier: 'starter',
            description:
              'Your demo is live. Upgrade to remove the watermark and unlock the next steps in your launch journey.',
            contextualTrigger: 'activation_complete',
            sourceTool: 'demo_studio',
            contextLine: `"${updated.title ?? 'Your demo'}" is published and ready to share.`,
          });
        }, 1200);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Publish failed.');
    } finally {
      setPublishing(false);
    }
  };

  const shareUrl = demo?.public_id ? `${window.location.origin}/demo/${demo.public_id}` : '';
  const embedSnippet = demo?.public_id ? buildEmbedSnippet(demo.public_id, demo.title) : '';

  const copyShare = async (value: string, surface: 'link' | 'embed') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(surface);
      setTimeout(() => setCopiedKey(null), 1500);
      trackDemoStudioFunnel('demo_shared', { demoId: demo?.id, surface, location: 'editor' });
      toast.success('Copied to clipboard.');
    } catch {
      toast.error('Could not copy.');
    }
  };
  const hasStoryboard = Boolean(brief?.ai_storyboard?.length);
  const firstBlockedStepId = demoReadiness.steps.find((step) => !step.ready)?.stepId ?? null;
  const saveLabel = saveState.status === 'saving' ? 'Saving' : saveState.status === 'error' ? 'Not saved' : saveState.status === 'saved' ? 'Saved' : '';

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    // Rails stack below lg (see grid below); on touch, every control is a 44px tap target. Desktop unchanged.
    <div className="tool-theme-demo min-h-screen bg-background touch:[&_button]:min-h-[44px]">
      <SEO title={`${demo?.title ?? 'Demo'} | Demo Studio`} description="Build your interactive product demo." noindex url="/demo-studio" />

      {/* Top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8">
            <Link to={`/demo-studio/projects/${projectId}`} aria-label="Back to project">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <Input
            key={`title-${restoreCount}`}
            defaultValue={demo?.title ?? ''}
            onBlur={(e) => handleTitleBlur(e.target.value)}
            className="h-9 w-full min-w-0 flex-1 border-transparent bg-transparent text-sm font-semibold hover:border-border focus:border-border sm:w-48 sm:flex-none md:w-72"
          />
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {demo?.status === 'published' ? 'Published' : 'Draft'}
          </span>
          <span className="flex items-center gap-1.5 text-xs" role="status" aria-live="polite">
            {saveState.status === 'error' ? (
              <>
                <span className="text-destructive">Not saved</span>
                <button type="button" onClick={() => saveQueue.retry()} className="font-medium text-primary underline-offset-4 hover:underline">
                  Retry
                </button>
              </>
            ) : saveLabel ? (
              <span className="text-muted-foreground">{saveState.status === 'saving' ? <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden="true" /> : null}{saveLabel}</span>
            ) : null}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {demo?.status === 'published' && (
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link to={`/demo-studio/projects/${projectId}/demos/${demoId}/analytics`}>
                <BarChart3 className="h-4 w-4" /> <span className="hidden sm:inline">Analytics</span>
              </Link>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Undo"
            title="Undo (Ctrl or Cmd + Z)"
            disabled={restoring || !historyRef.current.canUndo()}
            onClick={() => void applyHistory('undo')}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Redo"
            title="Redo (Ctrl or Cmd + Shift + Z)"
            disabled={restoring || !historyRef.current.canRedo()}
            onClick={() => void applyHistory('redo')}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" /> <span className="hidden sm:inline">Preview</span>
          </Button>
          <Button size="sm" className="gap-1.5" onClick={handlePublish} disabled={publishing || saveState.status === 'error'}>
            {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
            {demo?.status === 'published' ? 'Republish' : 'Publish'}
          </Button>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleReplaceFile(e.target.files)}
      />
      <input
        ref={htmlInputRef}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={(e) => handleImportHtml(e.target.files)}
      />

      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* Left: steps */}
        <aside className="space-y-4 lg:sticky lg:top-[68px] lg:h-fit">
          {/* Only useful once a brief has drafted a storyboard; the brief is optional. */}
          {hasStoryboard ? (
            <StoryboardRail
              storyboard={brief?.ai_storyboard ?? []}
              disabled={!demo}
              onApply={handleApplyStoryboard}
            />
          ) : null}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-sm font-semibold">Before you publish</h4>
            {demoReadiness.blockers.length ? (
              <>
                <ul className="mt-2 space-y-1.5 text-sm text-foreground">
                  {demoReadiness.blockers.slice(0, 5).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {demoReadiness.blockers.length > 5 ? (
                  <p className="mt-1 text-xs text-muted-foreground">And {demoReadiness.blockers.length - 5} more.</p>
                ) : null}
                {firstBlockedStepId && firstBlockedStepId !== selectedStepId ? (
                  <button
                    type="button"
                    className="mt-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => {
                      setSelectedStepId(firstBlockedStepId);
                      setSelectedHotspotId(null);
                    }}
                  >
                    Go to the first screen to fix
                  </button>
                ) : null}
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Ready to publish.</p>
            )}
            {screensNeedingCaptions(steps).length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-auto w-full whitespace-normal py-2"
                disabled={draftingCaptions}
                onClick={() => void draftCaptions()}
              >
                {draftingCaptions ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                Draft captions with AI
              </Button>
            ) : null}
            {demoReadiness.suggestions.length ? (
              <div className="mt-3 border-t border-border/60 pt-3">
                <p className="text-xs font-medium text-muted-foreground">Optional</p>
                <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                  {demoReadiness.suggestions.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            ) : null}
            {screenshotsStale && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/5 px-2.5 py-2 text-xs text-warning">
                <RefreshCw className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>Screenshots are {staleDays} days old. Select a step and hit Replace to refresh it.</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || capturing}
            >
              <ImagePlus className="h-4 w-4" /> Upload
            </Button>
            {captureSupported && (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 gap-1.5"
                onClick={() => void handleStartCapture()}
                disabled={uploading || capturing}
              >
                <Monitor className="h-4 w-4" /> Capture screen
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => setImportOpen(true)}
              disabled={uploading || capturing}
            >
              <FileCode className="h-4 w-4" /> Import webpage
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
              onClick={() => setLiveCaptureOpen(true)}
              disabled={uploading || capturing}
            >
              <MousePointerClick className="h-4 w-4" /> Capture live site
            </Button>
          </div>
          <StepThumbnailList
            steps={steps}
            selectedStepId={selectedStepId}
            uploading={uploading}
            onSelect={(id) => {
              setSelectedStepId(id);
              setSelectedHotspotId(null);
            }}
            onReorder={handleReorder}
            onDelete={handleDeleteStep}
            onDuplicate={handleDuplicateStep}
            onAddClick={() => fileInputRef.current?.click()}
          />
        </aside>

        {/* Center: canvas */}
        <main className="min-w-0">
          {steps.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/20 px-6 py-20 text-center">
              <ImagePlus className="h-10 w-10 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-semibold">
                {hasStoryboard ? 'Add a screenshot for each storyboard screen' : 'Add your first screens'}
              </h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {hasStoryboard
                  ? 'Use the Storyboard panel to apply guided steps, then upload product screenshots for each step.'
                  : "Upload screenshots of your product. Each one becomes a screen. You can add click targets later if you want."}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button
                  className="gap-1.5"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || capturing}
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                  Upload screenshots
                </Button>
                {captureSupported && (
                  <Button
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => void handleStartCapture()}
                    disabled={uploading || capturing}
                  >
                    <Monitor className="h-4 w-4" /> Capture screen
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setImportOpen(true)}
                  disabled={uploading || capturing}
                >
                  <FileCode className="h-4 w-4" /> Import webpage
                </Button>
                <Button
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setLiveCaptureOpen(true)}
                  disabled={uploading || capturing}
                >
                  <MousePointerClick className="h-4 w-4" /> Capture live site
                </Button>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                PNG or JPG, up to 5MB each. Add as many as you like{captureSupported ? ', or capture frames from your screen' : ''}.
              </p>
            </div>
          ) : (
            <HotspotCanvas
              step={selectedStep}
              selectedHotspotId={selectedHotspotId}
              primaryColor={primaryColor}
              onSelectHotspot={setSelectedHotspotId}
              onCreateHotspot={handleCreateHotspot}
              onCommitGeometry={handleGeometryCommit}
              onPreviewGeometry={(id, rect) => {
                if (!draggingRef.current) {
                  draggingRef.current = true;
                  recordHistory();
                }
                patchHotspotLocal(id, rect);
              }}
            />
          )}
          {demo?.public_id && (
            <div className="mt-4 space-y-3 rounded-xl border border-border bg-card p-4">
              <h4 className="text-sm font-semibold">Share your demo</h4>
              <div className="flex items-center gap-2">
                <Input readOnly value={shareUrl} className="text-xs" />
                <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" onClick={() => copyShare(shareUrl, 'link')}>
                  {copiedKey === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Embed snippet</Label>
                <div className="flex items-start gap-2">
                  <code className="block flex-1 overflow-x-auto rounded-md bg-muted p-2 text-label">{embedSnippet}</code>
                  <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" onClick={() => copyShare(embedSnippet, 'embed')}>
                    {copiedKey === 'embed' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Paste this into any site: Webflow, Framer, WordPress, or plain HTML.
                </p>
              </div>
              {/* The PMF scorer already reads published-demo behavior as verified evidence,
                  but nothing in Demo Studio ever said so — founders had no reason to think
                  sharing this link fed their build decision. */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
                <p className="text-xs leading-5 text-muted-foreground">
                  Views, button clicks and signups on this demo count as evidence in PMF Lab.
                </p>
                <Button asChild size="sm" variant="outline" className="shrink-0 gap-1.5">
                  <Link to="/pmf-lab">
                    Score this evidence
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          )}
          {/* A published demo with no audience produces no evidence, so the share panel
              is followed immediately by where to send it. */}
          {demo?.public_id && (
            <DemoDistributionPanel
              shareUrl={shareUrl}
              demoTitle={demo.title}
              validationContextId={project?.validation_context_id}
              originatingHandoffId={pmfHandoffId}
              sourceIcpAnalysisId={project?.source_icp_analysis_id}
              projectId={project?.id}
              demoId={demo.id}
            />
          )}
        </main>

        {/* Right: inspector + theme */}
        <aside className="space-y-4 lg:sticky lg:top-[68px] lg:h-fit">
          {/* Two tabs instead of four stacked panels: the screen you are on, and
              how the demo ends. Selecting a click target opens "This screen". */}
          <div role="tablist" aria-label="Editor panels" className="grid grid-cols-2 rounded-lg border border-border bg-card p-1">
            {([['screen', 'This screen'], ['finish', 'Finish']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={rightTab === id}
                onClick={() => setRightTab(id)}
                className={rightTab === id
                  ? 'rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground'
                  : 'rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground'}
              >
                {label}
              </button>
            ))}
          </div>

          {rightTab === 'screen' ? (
            <>
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">{selectedStep ? `Screen ${steps.findIndex((step) => step.id === selectedStep.id) + 1}` : 'Screen'}</h4>
              {selectedStep && (
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1"
                    onClick={() => replaceInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <RefreshCw className="h-4 w-4" /> Replace
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 gap-1" onClick={() => handleDuplicateStep(selectedStep.id)}>
                    <CopyPlus className="h-4 w-4" /> Duplicate
                  </Button>
                </div>
              )}
            </div>
            {selectedStep ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="step-title">Screen title</Label>
                  <Input
                    id="step-title"
                    onFocus={recordHistory}
                    value={selectedStep.title ?? ''}
                    placeholder="e.g. Create your first project"
                    onChange={(e) => patchStepLocal(selectedStep.id, { title: e.target.value })}
                    onBlur={(e) => handleStepFieldCommit(selectedStep.id, { title: e.target.value || null })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="step-caption">Caption the viewer reads</Label>
                  <Textarea
                    id="step-caption"
                    onFocus={recordHistory}
                    rows={3}
                    value={selectedStep.caption ?? ''}
                    placeholder="Tell viewers what they are seeing and why it matters."
                    onChange={(e) => patchStepLocal(selectedStep.id, { caption: e.target.value })}
                    onBlur={(e) => handleStepFieldCommit(selectedStep.id, { caption: e.target.value || null })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker-notes">Speaker notes (optional)</Label>
                  <Textarea
                    id="speaker-notes"
                    onFocus={recordHistory}
                    rows={3}
                    value={selectedStep.speaker_notes ?? ''}
                    placeholder="What to say if you record a voice-over or pitch video."
                    onChange={(e) => patchStepLocal(selectedStep.id, { speaker_notes: e.target.value })}
                    onBlur={(e) => handleStepFieldCommit(selectedStep.id, { speaker_notes: e.target.value || null })}
                  />
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Pick a screen on the left to write its caption.</p>
            )}
          </div>

          <HotspotInspector
            hotspot={selectedHotspot}
            screens={steps.map((step, index) => ({ id: step.id, label: step.title?.trim() || `Screen ${index + 1}` }))}
            currentScreenId={selectedStepId}
            onChange={handleInspectorChange}
            onDelete={handleDeleteHotspot}
          />
            </>
          ) : (
            <>
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <h4 className="text-sm font-semibold">End button and colour</h4>
            <div className="space-y-1.5">
              <Label htmlFor="demo-cta-label">End button label</Label>
              <Input
                key={`cta-label-${restoreCount}`}
                id="demo-cta-label"
                defaultValue={theme.endCtaLabel ?? ''}
                placeholder="Join the waitlist"
                onBlur={(e) => updateTheme({ endCtaLabel: e.target.value || undefined })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="demo-cta-url">Where it goes</Label>
              <Input
                key={`cta-url-${restoreCount}`}
                id="demo-cta-url"
                defaultValue={theme.endCtaHref ?? ''}
                placeholder="https://yoursite.com/signup or /p/your-page"
                onBlur={(e) => updateTheme({ endCtaHref: e.target.value || undefined })}
              />
            </div>
            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label htmlFor="collect-email">Ask for email at the end</Label>
                  <p className="text-xs text-muted-foreground">Leads show up in this demo&apos;s results.</p>
                </div>
                <Switch
                  id="collect-email"
                  checked={theme.collectEmail === true}
                  onCheckedChange={(checked) => updateTheme({ collectEmail: checked })}
                />
              </div>
              {theme.collectEmail ? (
                <Input
                  aria-label="Line above the email box"
                  defaultValue={theme.collectEmailPrompt ?? ''}
                  placeholder="Want early access? Leave your email."
                  onBlur={(e) => updateTheme({ collectEmailPrompt: e.target.value.trim() || undefined })}
                />
              ) : null}
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="primary-color">Demo colour</Label>
              <input
                id="primary-color"
                type="color"
                value={primaryColor}
                onChange={(e) => updateTheme({ primaryColor: e.target.value })}
                className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label htmlFor="watermark">Show watermark</Label>
                {!canRemoveWatermark(planTier) && (
                  <p className="text-label text-muted-foreground">Upgrade to Rising or Pro to remove.</p>
                )}
              </div>
              <Switch
                id="watermark"
                checked={shouldShowWatermark(theme.watermark, planTier)}
                disabled={!canRemoveWatermark(planTier)}
                onCheckedChange={(checked) => updateTheme({ watermark: checked })}
              />
            </div>
          </div>

          <DashboardDisclosure title="Story notes" summary="Optional. Who this is for and the moment it should land.">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="brief-audience">Audience</Label>
              <Input
                id="brief-audience"
                defaultValue={theme.brief?.audience ?? ''}
                placeholder="Who needs to see this?"
                onBlur={(e) => updateTheme({ brief: { ...theme.brief, audience: e.target.value || undefined } })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brief-promise">Product promise</Label>
              <Textarea
                id="brief-promise"
                rows={2}
                defaultValue={theme.brief?.promise ?? ''}
                placeholder="The clear outcome your product creates."
                onBlur={(e) => updateTheme({ brief: { ...theme.brief, promise: e.target.value || undefined } })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="brief-aha">Aha moment</Label>
              <Textarea
                id="brief-aha"
                rows={2}
                defaultValue={theme.brief?.ahaMoment ?? ''}
                placeholder="The moment the viewer should understand the value."
                onBlur={(e) => updateTheme({ brief: { ...theme.brief, ahaMoment: e.target.value || undefined } })}
              />
            </div>
          </div>
          </DashboardDisclosure>
            </>
          )}
        </aside>
      </div>

      {/* Screen capture dialog */}
      <Dialog
        open={captureOpen}
        onOpenChange={(open) => {
          if (!open) closeCapture();
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Capture screen</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="overflow-hidden rounded-lg border border-border bg-black">
              <video
                ref={captureVideoRef}
                autoPlay
                muted
                playsInline
                className="block max-h-[50vh] w-full object-contain"
              />
            </div>
            {keptFrames.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {keptFrames.map((frame, index) => (
                  <div key={frame.id} className="relative shrink-0">
                    <img
                      src={frame.previewUrl}
                      alt={`Kept frame ${index + 1}`}
                      className="h-16 w-28 rounded border border-border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeKeptFrame(frame.id)}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-black/70 p-0.5 text-white"
                      aria-label={`Remove frame ${index + 1}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Click <strong>Keep frame</strong> at each moment you want to show. Each kept frame becomes a screen.
            </p>
            <div className="flex items-center justify-between gap-2">
              <Button variant="outline" onClick={closeCapture} disabled={capturing}>
                Cancel
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => void handleKeepFrame()}
                  disabled={capturing || !captureStream}
                >
                  <Camera className="h-4 w-4" /> Keep frame
                </Button>
                <Button
                  className="gap-1.5"
                  onClick={() => void handleConfirmCapture()}
                  disabled={capturing || keptFrames.length === 0}
                >
                  {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Add {keptFrames.length || ''} step{keptFrames.length === 1 ? '' : 's'}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Live click-through capture from the founder's published MVP */}
      {user && demoId && (
        <LiveCaptureDialog
          open={liveCaptureOpen}
          onOpenChange={setLiveCaptureOpen}
          userId={user.id}
          demoId={demoId}
          existingStepCount={steps.length}
          onImported={(imported) => {
            recordHistory();
            setSteps((prev) => [...prev, ...imported]);
            setSelectedStepId((prev) => prev ?? imported[0]?.id ?? null);
            trackDemoStudioFunnel('demo_step_added', { demoId, source: 'live_capture', count: imported.length });
            if (demo && demo.capture_method !== 'extension') {
              void updateDemo(demo.id, { capture_method: 'extension' })
                .then(() => setDemo((current) => (current ? { ...current, capture_method: 'extension' } : current)))
                .catch(() => {});
            }
          }}
        />
      )}

      {/* Import webpage (HTML) dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Import a webpage as a step</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              Capture your real product page, including logged-in screens, as a single, self-contained
              file, then upload it here. It renders as a crisp, interactive page (not a screenshot), and you
              can drop hotspots on top.
            </p>
            <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
              <li>
                Install the free{' '}
                <a
                  href="https://github.com/gildas-lormeau/SingleFile"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline-offset-4 hover:underline"
                >
                  SingleFile
                </a>{' '}
                browser extension.
              </li>
              <li>Open the page you want to demo and click SingleFile to save it as one <code>.html</code> file.</li>
              <li>Upload that file below. We sanitize it and render it safely (scripts are stripped).</li>
            </ol>
            <p className="text-xs text-muted-foreground">Max 15MB. The page is shown static (no live scripts), which is exactly what a demo step needs.</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportOpen(false)} disabled={uploading}>
                Cancel
              </Button>
              <Button className="gap-1.5" onClick={() => htmlInputRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCode className="h-4 w-4" />}
                Choose .html file
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Preview dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Preview: {demo?.title}</DialogTitle>
          </DialogHeader>
          <DemoPlayer
            steps={steps}
            theme={theme}
            mode="preview"
            showWatermark={shouldShowWatermark(theme.watermark, planTier)}
            allowExport
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
