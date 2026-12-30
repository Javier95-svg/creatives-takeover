// Shared by the Privacy Policy and the Cookie settings page, so both always
// show the same lists.

// Each row names a company that processes personal data or user content for us.
// Keep it to providers the code actually calls (edge-function secrets and
// src/lib/analytics.ts); verified 2026-12-16.
export const SERVICE_PROVIDERS: Array<{ name: string; role: string }> = [
  { name: "Supabase", role: "Database, sign-in and file storage for the platform." },
  { name: "Vercel", role: "Hosts the website; Web Analytics only if you accept analytics." },
  { name: "Stripe", role: "Payments and subscriptions. Card details go to Stripe, not to us." },
  { name: "Resend", role: "Sends our emails: sign-in links, notices, confirmations and reminders." },
  { name: "PostHog", role: "Visit counting (cookieless) and, if you accept, product analytics and session recordings." },
  { name: "Amplitude", role: "Product analytics, only if you accept analytics." },
  { name: "Cloudflare", role: "Routes our analytics traffic and checks waitlist forms for bots." },
  { name: "Google", role: "Gemini AI models for our AI features; Google Calendar and Meet for Discovery Calls." },
  { name: "Lovable AI gateway, Groq, OpenAI and Anthropic", role: "AI models that generate results in our AI features; OpenAI also powers audio features, and Groq turns PMF Lab recordings into text." },
  { name: "Tavily, Exa and Perplexity", role: "Web search for research features. They receive the search queries, not your account details." },
  { name: "Hunter", role: "Finds one named business contact when a founder asks for it in GTM Strategist (off unless enabled)." },
  { name: "Typeform and Cal.com", role: "The short questionnaire and calendar used when a program books a call with us." },
];

export type StorageKind = "essential" | "functional" | "analytics";

// Names and lifetimes checked in src/lib/consent.ts, src/lib/analytics.ts,
// src/lib/publicListPrefetch.ts and the Supabase client on 2026-12-16.
export const BROWSER_STORAGE: Array<{ name: string; provider: string; kind: StorageKind; purpose: string; lasts: string }> = [
  { name: "sb-…-auth-token", provider: "Supabase", kind: "essential", purpose: "Keeps you signed in", lasts: "Until you sign out" },
  { name: "ct_cookie_consent_v1", provider: "Creatives Takeover", kind: "essential", purpose: "Remembers your cookie choice", lasts: "12 months" },
  { name: "theme-preference", provider: "Creatives Takeover", kind: "functional", purpose: "Light or dark mode", lasts: "Until you clear it" },
  { name: "ct_account_context_v1:…", provider: "Creatives Takeover", kind: "functional", purpose: "Opens your workspace faster", lasts: "Until you sign out" },
  { name: "ct-public-list:…", provider: "Creatives Takeover", kind: "functional", purpose: "Shows Newspaper and Podcast lists at once", lasts: "Up to 14 days" },
  { name: "ct_reel_popup_v2", provider: "Creatives Takeover", kind: "functional", purpose: "Remembers that you saw or closed our video, so it stays away", lasts: "Until you clear it" },
  { name: "ct_reel_popup_group_v1", provider: "Creatives Takeover", kind: "analytics", purpose: "Which version of the site you see in a test, only if you accept", lasts: "Removed when you reject" },
  { name: "ph_…", provider: "PostHog", kind: "analytics", purpose: "Product analytics, only if you accept", lasts: "Removed when you reject" },
  { name: "AMP_…", provider: "Amplitude", kind: "analytics", purpose: "Product analytics, only if you accept", lasts: "Up to 12 months" },
  { name: "ct_first_touch_v1", provider: "Creatives Takeover", kind: "analytics", purpose: "How you first found us, only if you accept", lasts: "Removed when you reject" },
];

export const STORAGE_KIND_LABEL: Record<StorageKind, string> = {
  essential: "Essential",
  functional: "Functional",
  analytics: "Analytics",
};
