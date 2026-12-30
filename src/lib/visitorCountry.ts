// Adds ?visitor_country=XX to calls that can reach an AI provider, so the server
// can keep to Google's country rule (supabase/functions/_shared/visitor-region.ts).
// It is part of the URL because a new header would fail the functions' CORS check.
// Without it a request still works: Lovable and Groq answer instead of Google.

/** Every function wrapped in withVisitorRegion; tests/visitor-region.test.ts keeps the two in step. */
export const AI_FUNCTIONS = new Set([
  'ai-model-router',
  'bizmap-analysis',
  'bizmap-assets',
  'bizmap-refine',
  'bizmap-structured',
  'chatbot-streaming',
  'community-ai-moderator',
  'demo-studio-generator',
  'ensure-daily-task-plan',
  'first-customer-sprint-assistant',
  'fundraising-readiness-analyzer',
  'generate-daily-mission',
  'gtm-analyzer',
  'gtm-plan-review',
  'gtm-research',
  'icp-analyzer',
  'mvp-builder-generate',
  'pitch-deck-analyzer',
  'pmf-analyzer',
  'pmf-customer-discovery',
  'pmf-evidence-scorer',
  'pmf-interview-extract',
  'pmf-survey-respond',
  'project-import-extract',
  'rag-chat',
  'rank-dashboard-actions',
  'request-icp-draft-email',
  'sprint-task-generator',
  'waitlist-generator',
  'web-search',
]);

const STORAGE_KEY = 'ct_visitor_country';
const LOOKUP_TIMEOUT_MS = 1500;
let lookup: Promise<string | null> | null = null;

const valid = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{2}$/.test(value);

function visitorCountry(): Promise<string | null> {
  lookup ??= (async () => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (valid(saved)) return saved;
    } catch { /* Storage can be blocked. */ }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
    try {
      const response = await fetch('/api/country', { signal: controller.signal });
      const country = (await response.json())?.country;
      if (!valid(country)) return null;
      try { sessionStorage.setItem(STORAGE_KEY, country); } catch { /* Asked again on the next page load. */ }
      return country;
    } catch {
      lookup = null; // Tried again on the next AI call.
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  return lookup;
}

/** The same URL, with the visitor's country when it goes to one of our AI functions. */
export async function withVisitorCountry(url: string): Promise<string> {
  const name = /\/functions\/v1\/([a-z0-9-]+)/.exec(url)?.[1];
  if (!name || !AI_FUNCTIONS.has(name)) return url;
  const country = await visitorCountry();
  return country ? `${url}${url.includes('?') ? '&' : '?'}visitor_country=${country}` : url;
}
