import { builderPath, hasChosenIdea, BUILDER_STEPS } from './builderPath.ts';
import { deriveFounderProgress, type JourneyOutcomeSignal } from './founderProgress.ts';
import { founderIdCompletion, type FounderIdFields, type FounderIdItem } from './founderIdCompletion.ts';

/**
 * Where a founder or builder is in their journey, from what is saved: so Pulse
 * gives a Founder (existing project) and a Builder (starting from an idea)
 * different first steps, never asks an onboarding question again, and knows
 * when a Founder ID update would be timely. Pure: the edge function passes the
 * rows it read, tests pass fixtures.
 */

export type JourneyMilestone = 'IDENTITY' | 'PROTOTYPE' | 'VALIDATING' | 'BUILDING' | 'LAUNCH' | 'TRACTION';

/** What finishing each stage means, in words safe to show publicly: no figures, no names. */
export const MILESTONE_LABEL: Record<JourneyMilestone, string> = {
  IDENTITY: 'Defined the first customer (ICP Builder)',
  PROTOTYPE: 'Made a demo (Demo Studio)',
  VALIDATING: 'Tested the idea with real people (PMF Lab)',
  BUILDING: 'Built a first version (MVP Builder)',
  LAUNCH: 'Earned first customer proof (GTM Strategist)',
  TRACTION: 'Measured traction (Traction Engine)',
};
const MILESTONES = Object.keys(MILESTONE_LABEL) as JourneyMilestone[];

// The onboarding answers Pulse would otherwise ask about: the project's
// (projects.context.answers) and the profile's older quiz keys.
const ANSWER_KEYS = ['startupBrief', 'businessModel', 'evidenceState', 'productState', 'productStatus', 'customerCountBand', 'customerTesting',
  'tractionSignal', 'primaryGoal', 'mainFocus', 'blocker', 'weeklyCapacityHours', 'runwayMonths', 'revenueBand', 'fundraisingStatus',
  'cofounderSituation', 'sectors', 'country'] as const;

export const JOURNEY_BASIS = 'Where this account is in its journey, from saved data: account type, onboarding answers already given, Project Setup status, Builder path step, completed stages (saved tool results, not proof of demand) and Founder ID status.';

export interface PulseJourney {
  basis: string;
  userType: 'founder' | 'builder';
  daysSinceSignup: number | null;
  /** Onboarding answers already given: never ask these again; their values are in the context. */
  answered: string[];
  /** Founders: whether the project was brought in from their own files or site. */
  projectImport?: 'saved' | 'dismissed' | 'not_started';
  /** Builders: the 3-step path (idea, customer, validation) before the move to Founder. */
  builderPath?: { step: number | null; of: number; done: number; next: { tool: string; title: string; route: string } | null; complete: boolean };
  completedStages: { stage: JourneyMilestone; label: string; on: string }[];
  founderId: {
    /** A public link exists (the account has a username). */
    hasLink: boolean;
    /** Profile items still empty (the funding link is not checked here). */
    missing: Exclude<FounderIdItem, 'support'>[];
    updates: number;
    lastUpdateOn: string | null;
    /** Stages completed since the last update (all of them when there is none). */
    unsharedMilestones: JourneyMilestone[];
  };
}

const filled = (value: unknown) => Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && String(value).trim() !== '';
const asRecord = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function buildPulseJourney(input: {
  userType: 'founder' | 'builder';
  profile: FounderIdFields & { created_at?: string | null; username?: string | null; user_preferences?: unknown };
  /** Answer sets to check (projects.context.answers, profiles.quiz_answers_v2.answers, ...): a key counts when any set fills it. */
  answers: unknown[];
  /** Whether the selected project holds a Project Setup import; null when no project is selected. */
  projectImported?: boolean | null;
  outcomes: readonly JourneyOutcomeSignal[];
  posts: { count: number; lastAt: string | null };
  now?: Date;
}): PulseJourney {
  const now = input.now ?? new Date();
  const preferences = asRecord(input.profile.user_preferences);
  const created = input.profile.created_at ? Date.parse(input.profile.created_at) : NaN;
  const answerSets = input.answers.map(asRecord);
  const answered = ANSWER_KEYS.filter(key => answerSets.some(set => filled(set[key])));

  const progress = deriveFounderProgress({ outcomes: input.outcomes, firstCustomerSprintCompletedAt: null,
    fundraisingReadinessCompletedAt: null, pitchDeckCompletedAt: null, savedInvestorCount: 0 });
  const completedStages = MILESTONES.filter(stage => progress.completedAt[stage])
    .map(stage => ({ stage, label: MILESTONE_LABEL[stage], on: String(progress.completedAt[stage]).slice(0, 10) }));

  const completion = founderIdCompletion(input.profile, { hasSupportLink: true, hasUpdate: input.posts.count > 0 });
  const lastUpdate = input.posts.lastAt ? Date.parse(input.posts.lastAt) : NaN;
  const journey: PulseJourney = {
    basis: JOURNEY_BASIS,
    userType: input.userType,
    daysSinceSignup: Number.isFinite(created) ? Math.max(0, Math.floor((now.getTime() - created) / 86_400_000)) : null,
    answered: [...answered],
    completedStages,
    founderId: {
      hasLink: filled(input.profile.username),
      missing: (Object.entries(completion.items) as [FounderIdItem, boolean][])
        .filter(([item, done]) => !done && item !== 'support').map(([item]) => item as Exclude<FounderIdItem, 'support'>),
      updates: input.posts.count,
      lastUpdateOn: input.posts.lastAt ? input.posts.lastAt.slice(0, 10) : null,
      unsharedMilestones: completedStages
        .filter(item => !Number.isFinite(lastUpdate) || Date.parse(String(progress.completedAt[item.stage])) > lastUpdate)
        .map(item => item.stage),
    },
  };

  if (input.userType === 'founder') {
    // The preference is account-wide; the import itself belongs to one project.
    const imported = input.projectImported ?? Boolean(preferences.project_import_completed_at);
    journey.projectImport = imported ? 'saved' : preferences.project_import_dismissed_at ? 'dismissed' : 'not_started';
  } else {
    const path = builderPath({
      ideaChosen: hasChosenIdea(preferences),
      customerDefined: Boolean(progress.completedAt.IDENTITY),
      validated: Boolean(progress.completedAt.VALIDATING),
    });
    journey.builderPath = {
      step: path.next ? BUILDER_STEPS.findIndex(step => step.key === path.next!.key) + 1 : null,
      of: BUILDER_STEPS.length,
      done: path.doneCount,
      next: path.next ? { tool: path.next.tool, title: path.next.title, route: path.next.route } : null,
      complete: path.complete,
    };
  }
  return journey;
}
