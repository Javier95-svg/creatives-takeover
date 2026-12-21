// What a Founder ID needs before it is worth sharing, and what the founder's
// own work elsewhere can fill in. Pure, so node tests can read it.

export type FounderIdItem = 'name' | 'tagline' | 'description' | 'links' | 'support' | 'update';

export interface FounderIdFields {
  startup_name: string | null;
  startup_tagline: string | null;
  startup_description: string | null;
  startup_links: Record<string, string | undefined> | null;
  website_url: string | null;
}

export interface FounderIdSuggestions {
  name: string | null;
  tagline: string | null;
  description: string | null;
}

export const FOUNDER_ID_ITEMS: ReadonlyArray<{ key: FounderIdItem; label: string; hint: string }> = [
  { key: 'name', label: 'Project name', hint: 'The first thing visitors read beside your name.' },
  { key: 'tagline', label: 'One-line pitch', hint: 'What it is, in a sentence. It also shows on your share card.' },
  { key: 'description', label: 'What it does', hint: 'A short paragraph on the problem and who it is for.' },
  { key: 'links', label: 'Project links', hint: 'Website, demo, Loom video, pitch deck or waitlist.' },
  { key: 'support', label: 'Funding link', hint: 'Patreon, PayPal, Buy Me a Coffee and others, so people can back you.' },
  { key: 'update', label: 'First project update', hint: 'One post shows visitors you are moving.' },
];

// Placeholder titles the workspace gives a project before the founder names it.
const GENERIC_PROJECT_NAMES = /^(my project|untitled( project)?|new project|project|my startup|my idea)$/i;

/** A project or Demo Studio name worth offering, or null for a placeholder. */
export function usableProjectName(value: string | null | undefined): string | null {
  const name = value?.trim() ?? '';
  if (name.length < 2 || name.length > 120 || GENERIC_PROJECT_NAMES.test(name)) return null;
  return name;
}

const filled = (value: string | null | undefined) => Boolean(value && value.trim());

export function founderIdCompletion(
  fields: FounderIdFields,
  extras: { hasSupportLink: boolean; hasUpdate: boolean },
) {
  const items: Record<FounderIdItem, boolean> = {
    name: filled(fields.startup_name),
    tagline: filled(fields.startup_tagline),
    description: filled(fields.startup_description),
    links: filled(fields.website_url) || Object.values(fields.startup_links ?? {}).some((link) => filled(link)),
    support: extras.hasSupportLink,
    update: extras.hasUpdate,
  };
  const total = FOUNDER_ID_ITEMS.length;
  const done = Object.values(items).filter(Boolean).length;
  return { items, done, total, remaining: total - done };
}

// ---- The Founder ID start card on Pulse Home, and the first update it prepares ----

/** "Not now" hides the card for two weeks. */
export const FOUNDER_ID_CARD_SNOOZE_DAYS = 14;

export type FounderIdCardReason = 'stage' | 'import' | 'day2';

export interface FounderIdCardInput {
  userType: string | null;
  /** Updates already posted: the card is for the first one. */
  updates: number;
  /** Journey stages completed (a saved, ready tool result). */
  completedStages: number;
  /** The active project was brought in through Project Setup. */
  projectImported: boolean;
  /** Project Setup's own card is still waiting for this founder: one card per visit. */
  projectSetupPending: boolean;
  createdAt: string | null;
  dismissedAt: string | null;
  now?: Date;
}

/**
 * Shown to Founders and Builders who never posted, once there is something to
 * say: a completed stage, an imported project, or from their second day.
 * Never beside the Project Setup card, and not for two weeks after "Not now".
 */
export function founderIdCardState(input: FounderIdCardInput): { show: boolean; reason: FounderIdCardReason | null } {
  const hidden = { show: false, reason: null };
  if (input.userType !== 'founder' && input.userType !== 'builder') return hidden;
  if (input.updates > 0) return hidden;
  if (input.userType === 'founder' && input.projectSetupPending) return hidden;
  const now = (input.now ?? new Date()).getTime();
  const dismissed = input.dismissedAt ? Date.parse(input.dismissedAt) : NaN;
  if (Number.isFinite(dismissed) && now - dismissed < FOUNDER_ID_CARD_SNOOZE_DAYS * 86_400_000) return hidden;
  if (input.completedStages > 0) return { show: true, reason: 'stage' };
  if (input.projectImported) return { show: true, reason: 'import' };
  const created = input.createdAt ? Date.parse(input.createdAt) : NaN;
  if (Number.isFinite(created) && now - created >= 86_400_000) return { show: true, reason: 'day2' };
  return hidden;
}

/** What onboarding's goals mean in a first update. */
export const GOAL_PHRASE: Record<string, string> = {
  validate_problem: 'Validating that the problem is urgent for the people I want to serve',
  win_first_customer: 'Winning the first paying customer',
  reach_three_customers: 'Reaching three paying customers',
  repeatable_growth: 'Finding a repeatable way to grow',
  build_product: 'Shipping the smallest useful version',
  launch: 'Launching and finding the first channel',
  raise: 'Preparing to raise funding',
};

const line = (value: string | null | undefined, max = 280) => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * The first update, from saved fields only: the project's name, pitch and
 * problem and what they are working on. Never customers, traction, team or
 * research, which the founder chooses to share. Gaps stay blank to fill in.
 */
export function introUpdateDraft(type: 'founder' | 'builder', fields: { name?: string | null; pitch?: string | null; problem?: string | null; goal?: string | null }): string {
  const name = line(fields.name, 80);
  const pitch = line(fields.pitch).replace(/[.!]+$/, '');
  const problem = line(fields.problem);
  const goal = line(fields.goal, 160).replace(/[.!]+$/, '');
  if (type === 'builder') {
    return [
      `I'm starting to build something new${name ? `: ${name}` : ''}.`,
      '',
      `The problem I want to solve: ${problem || pitch}`,
      `What I'm doing first: ${goal}`,
      '',
      "I'll share what I learn here as I go.",
    ].join('\n');
  }
  return [
    name ? `Introducing ${name}${pitch ? `: ${pitch}` : ''}.` : `Introducing my project${pitch ? `: ${pitch}` : ''}.`,
    '',
    `The problem we're solving: ${problem}`,
    `What I'm working on now: ${goal}`,
    '',
    "I'll share progress here as it happens.",
  ].join('\n');
}
