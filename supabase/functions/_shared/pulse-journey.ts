import type { PulseContext } from './pulse-context.ts';
import { availableImportRoutes, UNSUPPORTED_IMPORTS, type UnsupportedImport } from '../../../src/lib/projectImportRoutes.ts';

/**
 * Prompt rules for the two journeys: a Founder brings an existing project in,
 * a Builder starts from an idea. Both read context.journey (src/lib/pulseJourney.ts).
 */

export const JOURNEY_RULE =
  'journey (in the saved context) says where this person is. journey.answered lists onboarding answers they already gave: never ask for any of them again; use the values in activeProject.statedFocus or onboarding instead. ' +
  'A Builder (journey.userType "builder") starts from an idea, not a running product. When they ask what to do next or where to start, the step is journey.builderPath.next (say "step N of 3", name the tool and why it comes first), ahead of nextStep and evidenceGaps, unless their message is about something else. ' +
  'When journey.builderPath.complete is true, the idea has been picked, defined and tested: say Pulse Home offers the switch to Founder, and that their project and saved work carry over. ' +
  'A Founder (journey.userType "founder") already has a project: build on what is saved and never ask them to describe from scratch what is already there. ' +
  'When activeProject.imported is present, use it and say it comes from what they imported (with its date). When journey.projectImport is "not_started" and little is saved about the project, offer Project Setup (bring in their deck, one-pager or website) rather than a round of questions; when it is "dismissed", mention it only if they ask how to add their project. ' +
  'journey.founderId describes their public Founder ID profile. Bring it up only when they ask, or at most once per conversation right after a stage in journey.founderId.unsharedMilestones that was completed within 14 days of asOf (see journey.completedStages[].on): ' +
  'one closing sentence suggesting they share it as an update from their Founder ID. Never make it the next action while a build step is pending. Name only stages in journey.completedStages, never figures or progress that is not saved. Nothing is published unless they post it themselves.';

/** For a Founder whose project Pulse knows nothing about yet: offer the import, once, after answering. */
export const FOUNDER_COLD_START_RULE =
  'Nothing saved yet says what this Founder\'s existing project is or who it serves. Answer their message fully first, without inventing details about their business. ' +
  'Then, only when knowing the project would change the advice, end with one sentence offering Project Setup: they bring in their pitch deck, one-pager or website and check the details before anything is saved. Offer it at most once, never instead of answering.';

/** The ways to bring project data in that exist for this project, and the ones that do not exist at all. */
export function importRoutesRule(outcomes: PulseContext['outcomes']): string {
  const states = Object.fromEntries(Object.entries(outcomes).map(([key, source]) => [key, source.state]));
  return `Ways to bring an existing project's data into Creatives Takeover (verified product facts; no other import or connection exists): ${JSON.stringify(availableImportRoutes(states))}. ` +
    `Not available: ${JSON.stringify(UNSUPPORTED_IMPORTS.map(({ what, instead }) => ({ what, instead })))}. ` +
    'Suggest one only when it fits what they are doing (they mention a deck, interview notes, a CRM or spreadsheet export, research files) and only one marked available; a route that needs a saved GTM plan needs GTM Strategist first. ' +
    'When asked to connect a tool that is not available, say plainly that it is not available and offer the alternative listed. Never claim an import ran or that you can read their files or accounts.';
}

/**
 * A message that asks to connect something with no connection ("Can I connect
 * my CRM?"). The general import rule sits among many; this one sits next to the
 * question, names the supported route for this project, and whether its card
 * is shown. Live check 2026-12-21: with only the general rule, the answer said
 * "no integration" but never named the CSV import.
 */
export function connectionRequestRule(request: UnsupportedImport, outcomes: PulseContext['outcomes']): string {
  const states = Object.fromEntries(Object.entries(outcomes).map(([key, source]) => [key, source.state]));
  const route = request.routeId ? availableImportRoutes(states).find(item => item.id === request.routeId) : undefined;
  const supported = !route ? `The supported alternative: ${request.instead}. `
    : route.available
      ? `Then give the supported way, which works for this project now: ${route.title}. They bring ${route.brings}; it becomes ${route.produces}. Its card is shown under your answer. `
      : `Then give the supported way: ${route.title} (they bring ${route.brings}). It needs ${route.needs ?? 'a saved GTM plan'} first, so name GTM Strategist as the step before it. `;
  return `This message asks to connect ${request.what}. That connection does not exist in Creatives Takeover. Say so plainly in your first sentence. ` +
    supported +
    'Do not suggest other ways to bring that data in, and never imply the connection may work. Answer before asking anything; a question, if any, comes last.';
}

/** Import routes a next action card may open for this project, plus the Builder path's first step. */
export function journeyNextActionTools(context: PulseContext): string[] {
  if (context.account.userType !== 'founder' && context.account.userType !== 'builder') return [];
  const states = Object.fromEntries(Object.entries(context.outcomes).map(([key, source]) => [key, source.state]));
  return [
    ...availableImportRoutes(states).filter(route => route.available).map(route => route.id),
    ...(context.account.userType === 'builder' ? ['decision_sprint'] : []),
  ];
}
