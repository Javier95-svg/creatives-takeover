import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, FolderInput, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';

import { CreditCostNotice } from '@/components/CreditCostNotice';
import { PmfWinningCustomer } from '@/components/gtm/PmfWinningCustomer';
import GTMContextSourcePicker from '@/components/gtm/GTMContextSourcePicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import type { GTMMVPProjectOption } from '@/hooks/useGTMStrategist';
import { usePmfHandover } from '@/hooks/usePmfHandover';
import { captureEvent } from '@/lib/analytics';
import { segmentText, winningCustomer, withInterviewNotes, withoutLegacyInterviewNotes } from '@/lib/pmfHandover';
import { cn } from '@/lib/utils';
import type { GTMBusinessModel, GTMIntakeV2 } from '@/lib/gtmV2';
import { icpCoversGtmMarket } from '@/lib/icpToGtmIntake';
import { DashboardDisclosure } from '@/components/dashboard/DashboardDisclosure';

interface GTMWorkspaceIntakeProps {
  prefill: Partial<GTMIntakeV2>;
  draftScope?: string;
  isSubmitting?: boolean;
  isRegeneration?: boolean;
  onSubmit: (intake: GTMIntakeV2) => void;
  onCancel?: () => void;
  cancelLabel?: string;
  mvpProjects?: GTMMVPProjectOption[];
  isLoadingMvpProjects?: boolean;
  selectedMvpProjectId?: string | null;
  onImportProject?: (projectId: string) => void;
  /** The open project, whose PMF Lab interviews can fill in the customer. */
  projectId?: string | null;
}

const MODELS: Array<{ value: GTMBusinessModel; label: string }> = [
  { value: 'b2b_saas', label: 'B2B SaaS' },
  { value: 'b2c_product', label: 'B2C product / app' },
  { value: 'marketplace', label: 'Marketplace' },
  { value: 'ecommerce', label: 'E-commerce' },
  { value: 'service', label: 'Agency / service' },
  { value: 'media', label: 'Content / media' },
];

const STRENGTHS = ['Writing', 'Speaking / Video', 'Networking', 'Coding / Technical', 'Design', 'Cold outreach'];
// 'details' is the ICP quick start: one step with only what the ICP cannot know.
type IntakeStep = 'details' | 'product' | 'market' | 'constraints' | 'outcome' | 'confirm';
const STEP_LABELS: Record<IntakeStep, string> = {
  details: 'A few details', product: 'Product', market: 'Market', constraints: 'Constraints', outcome: 'Outcome', confirm: 'Confirm',
};

type GTMIntakeFormState = Omit<
  GTMIntakeV2,
  'lifecycle' | 'businessModel' | 'averageCustomerValue' | 'weeklyTimeHours' | 'monthlyBudget' | 'averageOrderValue' | 'subscriberGoal'
> & {
  lifecycle: GTMIntakeV2['lifecycle'] | '';
  businessModel: GTMBusinessModel | '';
  averageCustomerValue: number | '';
  weeklyTimeHours: number | '';
  monthlyBudget: number | '';
  averageOrderValue?: number | '';
  subscriberGoal?: number | '';
};

const defaults: GTMIntakeFormState = {
  productName: '',
  productUrl: '',
  lifecycle: '',
  businessModel: '',
  targetSegment: '',
  geography: '',
  problem: '',
  solution: '',
  buyerRole: '',
  userRole: '',
  buyingTrigger: '',
  pricing: '',
  averageCustomerValue: '',
  currentTraction: '',
  weeklyTimeHours: '',
  monthlyBudget: '',
  founderStrengths: [],
  knownCompetitors: [],
  sixWeekOutcome: '',
};

const GTM_INTAKE_DRAFT_VERSION = 2;

interface GTMIntakeDraft {
  version: typeof GTM_INTAKE_DRAFT_VERSION;
  intake: GTMIntakeFormState;
  evidenceNotes: string;
  updatedAt: number;
}

const readIntakeDraft = (storageKey: string): GTMIntakeDraft | null => {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (!saved) return null;
    const draft = JSON.parse(saved) as Partial<GTMIntakeDraft>;
    if (draft.version !== GTM_INTAKE_DRAFT_VERSION || !draft.intake || typeof draft.intake !== 'object') return null;
    return draft as GTMIntakeDraft;
  } catch (error) {
    console.warn('Could not restore the saved GTM intake draft.', error);
    return null;
  }
};

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div className="space-y-2">
    <Label>{label}</Label>
    {children}
    {hint ? <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
  </div>
);

const hasValue = (value: unknown) => {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return value > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  return value !== undefined && value !== null;
};

const missingForModel = (prefill: Partial<GTMIntakeFormState>, model: GTMBusinessModel | '') => {
  const missing: Record<Exclude<IntakeStep, 'confirm' | 'details'>, boolean> = {
    product: !hasValue(prefill.productName) || !hasValue(prefill.lifecycle) || !hasValue(prefill.businessModel)
      || (!hasValue(prefill.pricing) && !hasValue(prefill.averageCustomerValue)),
    market: !hasValue(prefill.targetSegment) || !hasValue(prefill.problem) || !hasValue(prefill.solution)
      || !hasValue(prefill.geography) || !hasValue(prefill.buyingTrigger),
    constraints: !hasValue(prefill.weeklyTimeHours) || !hasValue(prefill.founderStrengths),
    outcome: !hasValue(prefill.currentTraction) || !hasValue(prefill.sixWeekOutcome),
  };
  if (model === 'b2b_saas') missing.market ||= !hasValue(prefill.salesCycle);
  if (model === 'marketplace') missing.market ||= !hasValue(prefill.marketplaceSide);
  if (model === 'ecommerce') missing.market ||= !hasValue(prefill.averageOrderValue) || !hasValue(prefill.repeatPurchaseModel);
  if (model === 'service') missing.market ||= !hasValue(prefill.serviceCapacity);
  if (model === 'media') missing.market ||= !hasValue(prefill.subscriberGoal);
  return missing;
};

export default function GTMWorkspaceIntake({
  prefill,
  draftScope = 'manual',
  isSubmitting = false,
  isRegeneration = false,
  onSubmit,
  onCancel,
  cancelLabel = 'Cancel',
  mvpProjects = [],
  isLoadingMvpProjects = false,
  selectedMvpProjectId = null,
  onImportProject,
  projectId = null,
}: GTMWorkspaceIntakeProps) {
  const { user } = useAuth();
  const interviews = usePmfHandover({ projectId });
  const winner = useMemo(() => interviews ? winningCustomer(interviews) : null, [interviews]);
  const [winnerUsed, setWinnerUsed] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const draftStorageKey = `gtm-strategist-intake-draft:${user?.id ?? 'guest'}:${draftScope}`;
  const savedDraft = useMemo(
    () => isRegeneration ? null : readIntakeDraft(draftStorageKey),
    [draftStorageKey, isRegeneration],
  );
  const effectivePrefill = useMemo<Partial<GTMIntakeFormState>>(
    () => {
      const merged = { ...prefill };
      for (const [key, value] of Object.entries(savedDraft?.intake ?? {})) {
        const field = key as keyof GTMIntakeFormState;
        const isDefaultValue = !hasValue(value) || JSON.stringify(value) === JSON.stringify(defaults[field]);
        if (!isDefaultValue || !hasValue(merged[field])) {
          (merged as Record<string, unknown>)[field] = value;
        }
      }
      return merged;
    },
    [prefill, savedDraft],
  );
  const [step, setStep] = useState(0);
  const [intake, setIntake] = useState<GTMIntakeFormState>({ ...defaults, ...effectivePrefill });
  const [competitors, setCompetitors] = useState((effectivePrefill.knownCompetitors ?? []).join(', '));
  const [evidenceNotes, setEvidenceNotes] = useState(() => withoutLegacyInterviewNotes(savedDraft?.evidenceNotes ?? (effectivePrefill.firstPartyEvidence ?? []).find((item) => item.id === 'founder-research-notes')?.content ?? ''));
  const activeSteps = useMemo<IntakeStep[]>(() => {
    const missing = missingForModel(effectivePrefill, effectivePrefill.businessModel ?? defaults.businessModel);
    // With the customer, problem, solution and trigger from the ICP, everything
    // left fits on one screen instead of four.
    if (!isRegeneration && icpCoversGtmMarket(effectivePrefill)) {
      return Object.values(missing).some(Boolean) ? ['details', 'confirm'] : ['confirm'];
    }
    return [
      ...(Object.keys(missing) as Array<Exclude<IntakeStep, 'confirm' | 'details'>>).filter((key) => missing[key]),
      'confirm',
    ];
  }, [effectivePrefill, isRegeneration]);
  const currentStep = activeSteps[step] ?? 'confirm';
  const activeStepsKey = activeSteps.join('|');
  useEffect(() => {
    setIntake((current) => {
      const next = { ...current };
      for (const [key, value] of Object.entries(effectivePrefill)) {
        const field = key as keyof GTMIntakeFormState;
        const currentValue = current[field];
        if (value !== undefined && value !== null && (currentValue === '' || currentValue === undefined || currentValue === defaults[field])) {
          (next as Record<string, unknown>)[field] = value;
        }
      }
      return next;
    });
    if ((effectivePrefill.knownCompetitors?.length ?? 0) > 0) setCompetitors(effectivePrefill.knownCompetitors!.join(', '));
    const importedEvidenceNotes = effectivePrefill.firstPartyEvidence?.find((item) => item.id === 'founder-research-notes')?.content;
    if (importedEvidenceNotes) setEvidenceNotes((current) => current || importedEvidenceNotes);
  }, [effectivePrefill]);

  useEffect(() => {
    setStep(0);
  }, [activeStepsKey]);

  const canContinue = useMemo(() => {
    if (currentStep === 'details') return intake.productName.trim().length > 1 && Boolean(intake.businessModel) && Boolean(intake.lifecycle)
      && (Boolean(intake.pricing?.trim()) || (typeof intake.averageCustomerValue === 'number' && intake.averageCustomerValue > 0))
      && Boolean(intake.geography.trim())
      && typeof intake.weeklyTimeHours === 'number' && intake.weeklyTimeHours > 0
      && typeof intake.monthlyBudget === 'number' && intake.monthlyBudget >= 0 && intake.founderStrengths.length > 0
      && intake.currentTraction.trim().length > 3 && intake.sixWeekOutcome.trim().length > 10;
    if (currentStep === 'product') return intake.productName.trim().length > 1 && Boolean(intake.businessModel) && Boolean(intake.lifecycle)
      && (Boolean(intake.pricing?.trim()) || (typeof intake.averageCustomerValue === 'number' && intake.averageCustomerValue > 0));
    if (currentStep === 'market') return intake.targetSegment.trim().length > 10 && intake.problem.trim().length > 10
      && intake.solution.trim().length > 10 && Boolean(intake.geography.trim()) && Boolean(intake.buyingTrigger?.trim());
    if (currentStep === 'constraints') return typeof intake.weeklyTimeHours === 'number' && intake.weeklyTimeHours > 0
      && typeof intake.monthlyBudget === 'number' && intake.monthlyBudget >= 0 && intake.founderStrengths.length > 0;
    if (currentStep === 'outcome') return intake.currentTraction.trim().length > 3 && intake.sixWeekOutcome.trim().length > 10;
    return intake.productName.trim().length > 1 && intake.targetSegment.trim().length > 10
      && intake.problem.trim().length > 10 && intake.solution.trim().length > 10
      && typeof intake.weeklyTimeHours === 'number' && intake.weeklyTimeHours > 0
      && typeof intake.monthlyBudget === 'number' && intake.monthlyBudget >= 0
      && intake.founderStrengths.length > 0 && intake.sixWeekOutcome.trim().length > 10;
  }, [currentStep, intake]);

  const update = <K extends keyof GTMIntakeFormState>(key: K, value: GTMIntakeFormState[K]) => {
    setIntake((current) => ({ ...current, [key]: value }));
  };

  const toggleStrength = (strength: string) => {
    update('founderStrengths', intake.founderStrengths.includes(strength)
      ? intake.founderStrengths.filter((item) => item !== strength)
      : [...intake.founderStrengths, strength]);
  };

  const buildDraftIntake = (): GTMIntakeFormState => {
    const priorEvidence = (intake.firstPartyEvidence ?? []).filter((item) => item.id !== 'founder-research-notes');
    return {
      ...intake,
      knownCompetitors: competitors.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 8),
      firstPartyEvidence: evidenceNotes.trim().length >= 20 ? [...priorEvidence, {
        id: 'founder-research-notes',
        kind: 'founder_note',
        title: 'Founder research notes',
        content: evidenceNotes.trim().slice(0, 12_000),
        verified: false,
        createdAt: new Date().toISOString(),
      }] : priorEvidence,
    };
  };

  const buildIntake = (): GTMIntakeV2 => {
    const draft = buildDraftIntake();
    return {
      ...draft,
      lifecycle: draft.lifecycle as GTMIntakeV2['lifecycle'],
      businessModel: draft.businessModel as GTMBusinessModel,
      averageCustomerValue: draft.averageCustomerValue === '' ? undefined : draft.averageCustomerValue,
      weeklyTimeHours: Number(draft.weeklyTimeHours),
      monthlyBudget: Number(draft.monthlyBudget),
      averageOrderValue: draft.averageOrderValue === '' ? undefined : draft.averageOrderValue,
      subscriberGoal: draft.subscriberGoal === '' ? undefined : draft.subscriberGoal,
    };
  };

  const saveDraft = () => {
    if (typeof window === 'undefined') return;
    const payload: GTMIntakeDraft = {
      version: GTM_INTAKE_DRAFT_VERSION,
      intake: buildDraftIntake(),
      evidenceNotes,
      updatedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
      toast.success('GTM progress saved on this device.');
    } catch (error) {
      console.error('Could not save the GTM intake draft.', error);
      toast.error('Could not save your GTM progress right now.');
    }
  };

  const submit = () => {
    onSubmit(buildIntake());
  };

  const importProjectContext = (projectId: string) => {
    const project = mvpProjects.find((item) => item.id === projectId);
    if (project) {
      setIntake({ ...defaults, ...project.prefill });
      setCompetitors((project.prefill.knownCompetitors ?? []).join(', '));
      setEvidenceNotes(project.prefill.firstPartyEvidence?.find((item) => item.id === 'founder-research-notes')?.content ?? '');
      setStep(0);
    }
    onImportProject?.(projectId);
    setIsImportOpen(false);
  };

  const useWinner = () => {
    if (!winner || !interviews) return;
    setIntake((current) => ({ ...current, targetSegment: segmentText(winner, interviews.setup), problem: interviews.setup.problem }));
    setEvidenceNotes((notes) => withInterviewNotes(notes, winner));
    setWinnerUsed(true);
    captureEvent('gtm_pmf_customer_used', { people: winner.people, verdict: winner.verdict, firm: winner.firm });
  };

  const selectedMvpProject = mvpProjects.find((project) => project.id === selectedMvpProjectId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">{isRegeneration ? 'Edit your answers' : 'Tell us about your product'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {activeSteps.length === 1 ? 'One quick check.' : `${activeSteps.length} short steps.`} Your answers become a six-week plan you can edit at any time.
        </p>
      </div>

      {winner && interviews ? <PmfWinningCustomer customer={winner} setup={interviews.setup} contextId={interviews.contextId} used={winnerUsed} onUse={useWinner} /> : null}

      <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <FolderInput className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="font-medium">{selectedMvpProject ? `Context imported from ${selectedMvpProject.title}` : 'Have an MVP Builder project?'}</p>
            <p className="mt-1 text-sm text-muted-foreground">Import its saved product context into this GTM form.</p>
          </div>
        </div>
        <Button type="button" variant="outline" className="shrink-0" onClick={() => setIsImportOpen(true)}>
          <FolderInput className="mr-2 h-4 w-4" />Import context
        </Button>
      </div>

      <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import context from MVP Builder</DialogTitle>
            <DialogDescription>Select one saved MVP Builder project. Nothing is imported until you confirm your selection.</DialogDescription>
          </DialogHeader>
          <GTMContextSourcePicker
            projects={mvpProjects}
            isLoading={isLoadingMvpProjects}
            onImportProject={importProjectContext}
          />
        </DialogContent>
      </Dialog>

      <div className="flex items-center gap-2" aria-label={`Step ${step + 1} of ${activeSteps.length}`}>
        {activeSteps.map((stepId, index) => (
          <div key={stepId} className="flex flex-1 items-center gap-2">
            <button type="button" onClick={() => index < step && setStep(index)} className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold', index < step ? 'bg-primary text-primary-foreground' : index === step ? 'border-2 border-primary bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
              {index < step ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
            </button>
            <span className="hidden text-xs text-muted-foreground sm:inline">{STEP_LABELS[stepId]}</span>
            {index < activeSteps.length - 1 ? <div className={cn('h-px flex-1', index < step ? 'bg-primary' : 'bg-border')} /> : null}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-5 sm:p-7">
        {currentStep === 'details' ? (
          <p className="mb-5 text-sm text-muted-foreground">
            Your customer, their problem, your solution and what makes them buy are filled in from your customer profile. Add the rest below.
          </p>
        ) : null}

        {currentStep === 'product' || currentStep === 'details' ? (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Product name"><Input value={intake.productName} onChange={(event) => update('productName', event.target.value)} placeholder="Acme" /></Field>
            <Field label="Product URL" hint="Optional for launch-ready products; live products should include the public URL."><Input type="url" value={intake.productUrl ?? ''} onChange={(event) => update('productUrl', event.target.value)} placeholder="https://…" /></Field>
            <Field label="Lifecycle">
              <Select value={intake.lifecycle} onValueChange={(value) => update('lifecycle', value as GTMIntakeV2['lifecycle'])}><SelectTrigger><SelectValue placeholder="Select lifecycle" /></SelectTrigger><SelectContent><SelectItem value="launch_ready">Launch-ready</SelectItem><SelectItem value="live">Live product</SelectItem></SelectContent></Select>
            </Field>
            <Field label="Business model">
              <Select value={intake.businessModel} onValueChange={(value) => update('businessModel', value as GTMBusinessModel)}><SelectTrigger><SelectValue placeholder="Select business model" /></SelectTrigger><SelectContent>{MODELS.map((model) => <SelectItem key={model.value} value={model.value}>{model.label}</SelectItem>)}</SelectContent></Select>
            </Field>
            <Field label="Pricing or packaging"><Input value={intake.pricing ?? ''} onChange={(event) => update('pricing', event.target.value)} placeholder="$29/month, free trial, project fee…" /></Field>
            <Field label="Average customer value" hint="Use expected annual value for B2B/services or order value for transactional products."><Input type="number" min="0" value={intake.averageCustomerValue} onChange={(event) => update('averageCustomerValue', event.target.value === '' ? '' : Number(event.target.value))} placeholder="Enter value" /></Field>
          </div>
        ) : null}

        {currentStep === 'market' ? (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="md:col-span-2"><Field label="Best-fit target segment"><Textarea value={intake.targetSegment} onChange={(event) => update('targetSegment', event.target.value)} rows={3} placeholder="Role, company/customer context, and the situation that makes the problem acute." /></Field></div>
            <Field label="Geography"><Input value={intake.geography} onChange={(event) => update('geography', event.target.value)} placeholder="Global, US, Colombia…" /></Field>
            <Field label="Buying trigger"><Input value={intake.buyingTrigger ?? ''} onChange={(event) => update('buyingTrigger', event.target.value)} placeholder="What makes them act now?" /></Field>
            <Field label="Buyer role"><Input value={intake.buyerRole ?? ''} onChange={(event) => update('buyerRole', event.target.value)} placeholder="Who controls budget?" /></Field>
            <Field label="User role"><Input value={intake.userRole ?? ''} onChange={(event) => update('userRole', event.target.value)} placeholder="Who experiences the value?" /></Field>
            <Field label="Problem"><Textarea value={intake.problem} onChange={(event) => update('problem', event.target.value)} rows={4} placeholder="Describe the costly status quo." /></Field>
            <Field label="Solution and differentiated mechanism"><Textarea value={intake.solution} onChange={(event) => update('solution', event.target.value)} rows={4} placeholder="What changes, and why can your product deliver it?" /></Field>
            <div className="md:col-span-2"><Field label="Known competitors or alternatives" hint="Comma-separated. Include spreadsheets, agencies, manual work, or doing nothing."><Input value={competitors} onChange={(event) => setCompetitors(event.target.value)} placeholder="Competitor A, spreadsheets, internal workflow" /></Field></div>
            {intake.businessModel === 'b2b_saas' ? <Field label="Expected sales cycle"><Input value={intake.salesCycle ?? ''} onChange={(event) => update('salesCycle', event.target.value)} placeholder="Self-serve, 14 days, 2 months…" /></Field> : null}
            {intake.businessModel === 'marketplace' ? <Field label="Which side needs focus first?"><Select value={intake.marketplaceSide ?? ''} onValueChange={(value) => update('marketplaceSide', value as GTMIntakeV2['marketplaceSide'])}><SelectTrigger><SelectValue placeholder="Select marketplace side" /></SelectTrigger><SelectContent><SelectItem value="supply">Supply</SelectItem><SelectItem value="demand">Demand</SelectItem><SelectItem value="both">Both</SelectItem></SelectContent></Select></Field> : null}
            {intake.businessModel === 'ecommerce' ? <><Field label="Average order value"><Input type="number" min="0" value={intake.averageOrderValue ?? ''} onChange={(event) => update('averageOrderValue', event.target.value === '' ? '' : Number(event.target.value))} placeholder="Enter value" /></Field><Field label="Repeat purchase model"><Input value={intake.repeatPurchaseModel ?? ''} onChange={(event) => update('repeatPurchaseModel', event.target.value)} placeholder="Monthly replenishment, one-off…" /></Field></> : null}
            {intake.businessModel === 'service' ? <Field label="Delivery capacity"><Input value={intake.serviceCapacity ?? ''} onChange={(event) => update('serviceCapacity', event.target.value)} placeholder="e.g. 4 new clients/month" /></Field> : null}
            {intake.businessModel === 'media' ? <Field label="Six-week subscriber goal"><Input type="number" min="0" value={intake.subscriberGoal ?? ''} onChange={(event) => update('subscriberGoal', event.target.value === '' ? '' : Number(event.target.value))} placeholder="Enter goal" /></Field> : null}
          </div>
        ) : null}

        {currentStep === 'details' ? (
          <div className="mt-6 space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Geography"><Input value={intake.geography} onChange={(event) => update('geography', event.target.value)} placeholder="Global, US, Colombia…" /></Field>
            </div>
            <DashboardDisclosure title="Check customer and problem" summary="Filled in from your customer profile">
              <div className="grid gap-5 md:grid-cols-2">
                <div className="md:col-span-2"><Field label="Best-fit target segment"><Textarea value={intake.targetSegment} onChange={(event) => update('targetSegment', event.target.value)} rows={2} /></Field></div>
                <Field label="Problem"><Textarea value={intake.problem} onChange={(event) => update('problem', event.target.value)} rows={3} /></Field>
                <Field label="Solution"><Textarea value={intake.solution} onChange={(event) => update('solution', event.target.value)} rows={3} /></Field>
                <Field label="Buying trigger"><Input value={intake.buyingTrigger ?? ''} onChange={(event) => update('buyingTrigger', event.target.value)} /></Field>
                <Field label="Known competitors or alternatives"><Input value={competitors} onChange={(event) => setCompetitors(event.target.value)} /></Field>
              </div>
            </DashboardDisclosure>
          </div>
        ) : null}

        {currentStep === 'constraints' || currentStep === 'details' ? (
          <div className={cn('space-y-6', currentStep === 'details' && 'mt-6')}>
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Founder hours available per week"><Input type="number" min="1" max="80" value={intake.weeklyTimeHours} onChange={(event) => update('weeklyTimeHours', event.target.value === '' ? '' : Number(event.target.value))} placeholder="Enter hours" /></Field>
              <Field label="Monthly GTM budget (USD)"><Input type="number" min="0" value={intake.monthlyBudget} onChange={(event) => update('monthlyBudget', event.target.value === '' ? '' : Number(event.target.value))} placeholder="Enter budget" /></Field>
            </div>
            <Field label="Founder advantages" hint="Channel eligibility and scoring use these strengths.">
              <div className="flex flex-wrap gap-2">{STRENGTHS.map((strength) => <button key={strength} type="button" onClick={() => toggleStrength(strength)} className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', intake.founderStrengths.includes(strength) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:border-primary/50')}>{strength}</button>)}</div>
            </Field>
          </div>
        ) : null}

        {currentStep === 'outcome' || currentStep === 'details' ? (
          <div className={cn('space-y-5', currentStep === 'details' && 'mt-6')}>
            <Field label="Current measured traction"><Textarea value={intake.currentTraction} onChange={(event) => update('currentTraction', event.target.value)} rows={4} placeholder="Users, revenue, conversion, retention, channel results, or ‘no measured traction yet’." /></Field>
            <Field label="One outcome for the next six weeks" hint="Make it measurable: qualified calls, activated users, transactions, purchases, or subscribers."><Textarea value={intake.sixWeekOutcome} onChange={(event) => update('sixWeekOutcome', event.target.value)} rows={3} placeholder="e.g. Reach 30 activated teams and retain at least 12 into week two." /></Field>
          </div>
        ) : null}

        {currentStep === 'confirm' ? (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Check your answers</h2>
              <p className="mt-1 text-sm text-muted-foreground">We research your market, pick the channels that fit your time and budget, and write the first week&apos;s tasks. Nothing is sent or posted for you.</p>
            </div>
            <dl className="divide-y divide-border/60 rounded-lg border border-border/60 text-sm">
              {[
                ['Product', `${intake.productName}, ${MODELS.find((model) => model.value === intake.businessModel)?.label ?? intake.businessModel}`],
                ['Customer', intake.targetSegment],
                ['Six-week goal', intake.sixWeekOutcome],
                ['Time and budget', `${intake.weeklyTimeHours} hours a week, $${intake.monthlyBudget} a month`],
              ].map(([label, value]) => (
                <div key={label} className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-foreground">{value || 'Not provided'}</dd>
                </div>
              ))}
            </dl>
            <Field label="Anything customers told you (optional)" hint="Their words, interview notes, pricing reactions or past channel results. You can add files later."><Textarea rows={4} value={evidenceNotes} onChange={(event) => setEvidenceNotes(event.target.value)} placeholder="Customers kept saying… / Our last LinkedIn test got…" /></Field>
            <CreditCostNotice feature="GTM_ANALYSIS" featureName="GTM Strategist" />
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          {step > 0 ? <Button type="button" variant="outline" onClick={() => setStep((current) => current - 1)}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button> : onCancel ? <Button type="button" variant="outline" onClick={onCancel}><ArrowLeft className="mr-2 h-4 w-4" />{cancelLabel}</Button> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={saveDraft}>
            <Save className="mr-2 h-4 w-4" />Save
          </Button>
          <Button type="button" disabled={!canContinue || isSubmitting} onClick={() => step < activeSteps.length - 1 ? setStep((current) => current + 1) : submit()}>
            {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Building your plan…</> : step < activeSteps.length - 1 ? <>Continue<ArrowRight className="ml-2 h-4 w-4" /></> : <>{isRegeneration ? 'Rebuild my plan' : 'Build my plan'}<ArrowRight className="ml-2 h-4 w-4" /></>}
          </Button>
        </div>
      </div>
      {isSubmitting ? <GTMBuildProgress /> : null}
    </div>
  );
}

/**
 * What the generator is doing while the founder waits (19 to 59 seconds in
 * November 2026), named in the order gtm-analyzer does it: live research,
 * channel scoring, writing the plays, checking claims against the sources.
 * Paced by elapsed time; the request itself reports no progress.
 */
export const GTM_BUILD_STEPS = [
  { label: 'Researching your market and competitors', startsAt: 0 },
  { label: 'Scoring channels against your time, budget and strengths', startsAt: 15 },
  { label: 'Writing your plays and first outreach', startsAt: 25 },
  { label: 'Checking every claim against the sources', startsAt: 45 },
] as const;

function GTMBuildProgress() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const current = GTM_BUILD_STEPS.reduce((index, step, i) => (elapsed >= step.startsAt ? i : index), 0);

  return (
    <div className="rounded-lg border border-border/60 bg-muted/30 p-4" role="status" aria-live="polite">
      <p className="text-sm font-medium text-foreground">Building your plan. This usually takes under a minute.</p>
      <ol className="mt-3 space-y-2">
        {GTM_BUILD_STEPS.map((step, index) => (
          <li key={step.label} className="flex items-center gap-2 text-sm">
            {index < current ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            ) : index === current ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full border border-border" aria-hidden="true" />
            )}
            <span className={index <= current ? 'text-foreground' : 'text-muted-foreground'}>{step.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
