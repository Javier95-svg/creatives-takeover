/**
 * What each core tool tells Pulse about its open screen (see pulseToolState.ts).
 *
 * Pure mappers from a tool's own state to a few labelled facts: where the
 * founder is, what is missing, what is saved. The page publishes the result;
 * the widget sends it with each message and the server validates it again.
 * Demo Studio has its own mapper in demoStudio/pulseState.ts. MVP Builder has
 * none: it has its own chat and no Pulse widget.
 */
import type { PulseToolState } from './pulseToolState.ts';

const now = () => new Date().toISOString();

const ICP_SCREENS: Record<string, string> = {
  mode_select: 'Choosing fast or guided mode',
  fast_input: 'Fast mode: describing the business',
  guided_seed: 'Guided mode: the idea',
  guided_persona: 'Guided mode: the customer',
  guided_pain: 'Guided mode: the pain',
  guided_workaround: 'Guided mode: the current workaround',
  gate: 'Draft ready to unlock and save',
};

export function icpBuilderPulseState(session: {
  currentScreen: string; mode: string | null; draftPreview: unknown; savedAnalysisId: string | null; unlockRequired: boolean;
}): PulseToolState {
  return { tool: 'icp_builder', asOf: now(), summary: {
    screen: ICP_SCREENS[session.currentScreen] ?? session.currentScreen,
    mode: session.mode ?? 'not chosen',
    draftReady: Boolean(session.draftPreview),
    saved: Boolean(session.savedAnalysisId),
    needsSignInToSave: session.unlockRequired,
  } };
}

export function pmfLabPulseState(input: {
  confirmed: boolean; customer: string | null; conversations: number; toCheck: number; peopleToContact: number;
  verdict: string; firm: boolean; confidence: string | null; missing: string | null; claims: string[];
}): PulseToolState {
  return { tool: 'pmf_lab', asOf: now(), summary: {
    screen: input.confirmed ? 'Conversations and verdict' : 'Confirming what to test',
    ...(input.customer ? { customer: input.customer } : {}),
    conversations: input.conversations,
    findingsToCheck: input.toCheck,
    peopleToContact: input.peopleToContact,
    verdict: input.confidence ? `${input.verdict} (${input.firm ? 'firm' : 'provisional'}, ${input.confidence} confidence)` : input.verdict,
    ...(input.confirmed ? { claims: input.claims } : {}),
    ...(input.missing ? { missing: input.missing } : {}),
  } };
}

export function gtmStrategistPulseState(input: {
  phase: 'intake' | 'analyzing' | 'results'; workspace: 'plan' | 'find_customers' | 'first_customer_proof'; planSaved: boolean;
  plays: { channelName: string; status: string }[];
}): PulseToolState {
  const active = input.plays.filter(play => play.status === 'active');
  return { tool: 'gtm_strategist', asOf: now(), summary: {
    screen: input.workspace === 'find_customers' ? 'Find customers workspace'
      : input.workspace === 'first_customer_proof' ? 'First Customer Proof workspace'
      : input.phase === 'intake' ? 'Plan intake questions' : input.phase === 'analyzing' ? 'Generating the plan' : 'Plan',
    hasPlan: input.phase === 'results',
    planSaved: input.planSaved,
    plays: input.plays.length,
    activePlays: active.length,
    activeChannels: active.map(play => play.channelName).slice(0, 4),
    completedPlays: input.plays.filter(play => play.status === 'completed').length,
  } };
}

export function tractionEnginePulseState(input: {
  activeSprintChannels: string[]; experimentsDrafted: number; weeksLogged: number; loggedThisWeek: boolean;
  consecutiveWeeks: number; lastScore: number | null;
}): PulseToolState {
  return { tool: 'traction_engine', asOf: now(), summary: {
    activeSprints: input.activeSprintChannels.length,
    activeChannels: input.activeSprintChannels.slice(0, 4),
    experimentsDrafted: input.experimentsDrafted,
    weeksLogged: input.weeksLogged,
    loggedThisWeek: input.loggedThisWeek,
    consecutiveWeeks: input.consecutiveWeeks,
    ...(input.lastScore === null ? {} : { lastScore: input.lastScore }),
  } };
}
