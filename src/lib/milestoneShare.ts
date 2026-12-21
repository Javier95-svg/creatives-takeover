import { BIZMAP_STAGE_ORDER, FOUNDER_STAGE_LABELS } from './bizmapStageOrder.ts';

/**
 * "You completed a stage. Share it as an update?", offered on the Dashboard
 * (FounderJourneyPanel) and on Pulse Home. Both read and write the same
 * per-stage key in this browser, so a stage handled on one surface is never
 * offered again on the other.
 */

/** What finishing each stage gives the founder, in words safe to post: no figures, no names. */
export const STAGE_OUTPUT: Record<string, string> = {
  IDENTITY: 'a clear picture of my first customer',
  PROTOTYPE: 'a demo people can see',
  VALIDATING: 'evidence from real conversations',
  BUILDING: 'a first working version',
  LAUNCH: 'proof from a first customer',
  TRACTION: 'measured traction',
};

export function stageLabel(stage: string): string {
  return FOUNDER_STAGE_LABELS[BIZMAP_STAGE_ORDER.indexOf(stage as (typeof BIZMAP_STAGE_ORDER)[number])] ?? stage;
}

/** The key the Dashboard prompt has used since it shipped: kept so earlier answers still count. */
export const stageSharePromptKey = (userId: string, stage: string) => `ct:stage-update-prompt:v1:${userId}:${stage}`;
const lastPromptKey = (userId: string) => `ct:stage-update-prompt-last:v1:${userId}`;

export function stageShareHandled(userId: string, stage: string): boolean {
  try { return localStorage.getItem(stageSharePromptKey(userId, stage)) === '1'; } catch { return false; }
}

/** Written or dismissed: never offered again for this stage, and no other stage for a week. */
export function markStageShareHandled(userId: string, stage: string, now = new Date()) {
  try {
    localStorage.setItem(stageSharePromptKey(userId, stage), '1');
    localStorage.setItem(lastPromptKey(userId), now.toISOString());
  } catch { /* storage blocked */ }
}

export function lastStageSharePrompt(userId: string): string | null {
  try { return localStorage.getItem(lastPromptKey(userId)); } catch { return null; }
}

const DAY = 86_400_000;

/**
 * The stage to offer on Pulse Home, or null: one the founder completed after
 * their last update and within 14 days, not handled yet, at most once a week.
 * Only for founders who already posted; a first update has its own card.
 */
export function milestoneShareStage(input: {
  updates: number;
  /** journey.founderId.unsharedMilestones: stages completed after the last update. */
  unshared: readonly string[];
  completedStages: readonly { stage: string; on: string }[];
  handled: (stage: string) => boolean;
  lastPromptAt: string | null;
  now?: Date;
}): string | null {
  if (input.updates < 1) return null;
  const now = (input.now ?? new Date()).getTime();
  const lastPrompt = input.lastPromptAt ? Date.parse(input.lastPromptAt) : NaN;
  if (Number.isFinite(lastPrompt) && now - lastPrompt < 7 * DAY) return null;
  const candidates = input.completedStages
    .filter(item => input.unshared.includes(item.stage) && item.stage in STAGE_OUTPUT)
    .filter(item => now - Date.parse(item.on) <= 14 * DAY)
    .filter(item => !input.handled(item.stage));
  // The furthest stage is the one worth telling people about.
  return candidates.sort((a, b) => BIZMAP_STAGE_ORDER.indexOf(b.stage as never) - BIZMAP_STAGE_ORDER.indexOf(a.stage as never))[0]?.stage ?? null;
}
