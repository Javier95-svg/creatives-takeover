/**
 * The ways a founder can bring existing project data into Creatives Takeover,
 * and the ones that do not exist. One list for Pulse's prompt, the next action
 * card ("Open ...") and the UI, so Pulse never recommends an import that is not
 * there or claims a connector the product does not have.
 *
 * Pure and import-free: edge functions bundle it.
 */

export type ProjectImportRouteId = 'project_setup' | 'pmf_notes' | 'gtm_pipeline_csv' | 'gtm_evidence_files';

export interface ProjectImportRoute {
  id: ProjectImportRouteId;
  title: string;
  /** What the founder brings, in their words. */
  brings: string;
  /** What it becomes in the workspace. */
  produces: string;
  route: string;
  /** The project outcome that must exist first (the GTM imports live inside a saved plan). */
  requires: 'gtm' | null;
}

export const PROJECT_IMPORT_ROUTES: readonly ProjectImportRoute[] = [
  {
    id: 'project_setup', title: 'Project Setup',
    brings: 'a pitch deck, one-pager or business plan (PDF, DOC, DOCX, TXT or MD) and the project website',
    produces: 'the project\'s problem, customer, stage, model, traction and team, drafted for the founder to check before saving',
    route: '/project-setup', requires: null,
  },
  {
    id: 'pmf_notes', title: 'PMF Lab: paste interview notes',
    brings: 'notes or transcripts from customer interviews they already ran',
    produces: 'structured conversations in PMF Lab that count as validation evidence',
    route: '/pmf-lab?step=interviews', requires: null,
  },
  {
    id: 'gtm_pipeline_csv', title: 'GTM pipeline: import CSV',
    brings: 'a CSV of leads or deals exported from a CRM or spreadsheet (name, stage, value, channel, date, notes)',
    produces: 'the GTM plan\'s pipeline, measured against the plan\'s channels',
    route: '/go-to-market?view=review&open=pipeline', requires: 'gtm',
  },
  {
    id: 'gtm_evidence_files', title: 'GTM evidence: import files',
    brings: 'research, survey results or sales notes as TXT, MD, CSV, JSON or PDF',
    produces: 'evidence attached to the GTM plan',
    route: '/go-to-market?view=plan&open=evidence', requires: 'gtm',
  },
];

export type UnsupportedImportKey = 'crm' | 'analytics' | 'github' | 'survey';

export interface UnsupportedImport {
  key: UnsupportedImportKey;
  what: string;
  instead: string;
  /** The supported import that replaces it, when there is one. */
  routeId: ProjectImportRouteId | null;
}

/** Connections people ask for that do not exist, with what to do instead. */
export const UNSUPPORTED_IMPORTS: readonly UnsupportedImport[] = [
  { key: 'crm', what: 'CRM connections (HubSpot, Salesforce, Pipedrive and others)', instead: 'export a CSV and import it in the GTM pipeline (needs a saved GTM plan), or describe the pipeline to Pulse', routeId: 'gtm_pipeline_csv' },
  { key: 'analytics', what: 'Analytics or revenue connections (Google Analytics, PostHog, Stripe and others)', instead: 'log weekly numbers in Traction Engine; visits to apps published from MVP Builder are measured automatically', routeId: null },
  { key: 'github', what: 'Reading a GitHub repository as project context', instead: 'MVP Builder can connect GitHub to push and import its own project code; describe the product and stack to Pulse or in Project Setup', routeId: null },
  { key: 'survey', what: 'Survey tool connections (Typeform, Google Forms and others)', instead: 'paste the answers as notes in PMF Lab, or import them as an evidence file on the GTM plan', routeId: 'pmf_notes' },
];

// Names that identify each missing connection. Stripe is left out on purpose:
// "connect Stripe" is often about payments in an app being built.
const CONNECTION_NAMES: Record<UnsupportedImportKey, RegExp> = {
  crm: /\b(crms?|hubspot|salesforce|pipedrive|zoho|attio|close\.com|freshsales|copper crm)\b/i,
  analytics: /\b(google analytics|ga4|posthog|mixpanel|amplitude|plausible|analytics)\b/i,
  github: /\b(github|gitlab|bitbucket)\b/i,
  survey: /\b(typeform|google forms?|tally forms?|surveymonkey|jotform)\b/i,
};
const CONNECTION_VERB = /\b(connect\w*|integrat\w*|sync\w*|link\w*|hook\w* (it )?up|plug\w* (it )?in|import\w*|pull\w*|bring\w* (it |them |that )?in|attach\w*|read|see|access)\b/i;

/**
 * "Can I connect my CRM?": the missing connection a message asks for, or null.
 * Needs both a connecting verb and a named tool, so "Should I use HubSpot?" is
 * a normal question. Pure: no model call.
 */
export function unsupportedConnectionRequest(message: string): UnsupportedImport | null {
  if (typeof message !== 'string' || !CONNECTION_VERB.test(message)) return null;
  return UNSUPPORTED_IMPORTS.find(item => CONNECTION_NAMES[item.key].test(message)) ?? null;
}

export function projectImportRouteById(id: unknown): ProjectImportRoute | undefined {
  return typeof id === 'string' ? PROJECT_IMPORT_ROUTES.find(route => route.id === id) : undefined;
}

/** The routes with whether this project can use them now (the GTM ones need a saved plan). */
export function availableImportRoutes(outcomeStates: Readonly<Record<string, string | undefined>>) {
  return PROJECT_IMPORT_ROUTES.map(route => ({
    id: route.id, title: route.title, brings: route.brings, produces: route.produces,
    available: route.requires === null || outcomeStates[route.requires] === 'available',
    ...(route.requires ? { needs: 'a saved GTM plan' } : {}),
  }));
}
