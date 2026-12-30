// AI provider health check (2026-11-11).
//
// On 2026-11-11 OpenAI, Anthropic and Perplexity had all run out of credit and
// Gemini's search quota was exhausted, and nobody knew: ICP Builder, PMF, GTM
// and MVP Builder failed silently for founders. This check sends each provider
// one tiny request, records the result in public.ai_provider_health, and emails
// the admins only when a provider starts failing or recovers.
//
// Called daily by pg_cron (job ai-provider-health-daily) and on demand by an
// admin. Cost: a few tokens per provider and one Tavily search per run.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { Resend } from "npm:resend@2.0.0";
import { requireAdminOrWorker } from "../_shared/guards.ts";
import { escapeHtml } from "../_shared/email-voice.ts";
import { adminRecipients } from "../_shared/admin-recipients.ts";
import { callGemini, GEMINI_SEARCH_MODELS, GEMINI_TEXT_MODELS } from "../_shared/gemini.ts";
import { FAST_JSON_MODELS, isTransientGeminiError } from "../_shared/json-generation.ts";
import { providerPaused } from "../_shared/paused-providers.ts";
import { googleAllowed, withVisitorRegion } from "../_shared/visitor-region.ts";
import { PULSE_GEMINI_MODELS } from "../_shared/pulse-routing.ts";
import { checkPulseBackup } from "../_shared/pulse-llm.ts";

/** Gemini models mvp-builder-generate calls (FREE_DEFAULT_MODEL, GEMINI_FALLBACK_MODEL there). */
const MVP_BUILDER_GEMINI_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ProviderCheck {
  provider: string;
  /** What breaks for founders when this provider fails. */
  affects: string;
  run: () => Promise<void>;
}

interface CheckResult {
  provider: string;
  affects: string;
  ok: boolean;
  configured: boolean;
  message: string;
  latencyMs: number;
  /** We chose not to pay for it: not called, and never an alert. */
  paused?: boolean;
}

/** Each check of these is a paid search, so the daily run asks them on Mondays only. */
const WEEKLY_CHECKS = new Set(["tavily", "exa"]);

const TIMEOUT_MS = 20_000;

const fetchOnce = async (url: string, init: RequestInit) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

/** Waits before the 2nd and 3rd attempt when a provider has a passing outage. */
const RETRY_DELAYS_MS = [3_000, 8_000];

/**
 * One provider request with a timeout. A server error (5xx) or a dropped
 * connection is retried twice before it counts: on 2026-12-14 a single Resend
 * "500 Something went wrong" sent an URGENT alert although every auth email was
 * going out. Answers that mean something about our account (401, 403, 429 and
 * other 4xx) are returned at once.
 */
const withTimeout = async (url: string, init: RequestInit) => {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= RETRY_DELAYS_MS.length;
    try {
      const response = await fetchOnce(url, init);
      if (response.status < 500 || last) return response;
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      if (last) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
  }
};

/**
 * Pauses before asking a busy Gemini again. The tools retry and then use a
 * backup, so one burst is not a failure: on 2026-12-29 twelve seconds of 503
 * "high demand" sent a "Gemini failing" alert.
 */
const GEMINI_BUSY_PAUSES_MS = [5_000, 12_000];
/** The scheduler stops listening after 60 s, so every retry has to fit inside this. */
const GEMINI_CHECK_MS = 52_000;

/** Reads a provider error body into one short line, e.g. "429 credit_balance_exhausted". */
const describeFailure = async (response: Response) => {
  const text = await response.text().catch(() => "");
  let detail = "";
  try {
    const body = JSON.parse(text);
    const error = body?.error ?? body;
    detail = [error?.code, error?.type, error?.status, error?.message].filter((part) => typeof part === "string" && part).join(" · ");
  } catch {
    detail = text;
  }
  return `${response.status} ${detail}`.trim().slice(0, 300);
};

const env = (name: string) => Deno.env.get(name)?.trim() ?? "";

/** Every Gemini model id the edge functions name. Keep in sync when models change. */
const REQUIRED_GEMINI_MODELS = Array.from(new Set([
  ...GEMINI_TEXT_MODELS.map((spec) => spec.model),
  ...GEMINI_SEARCH_MODELS.map((spec) => spec.model),
  ...FAST_JSON_MODELS.map((spec) => spec.model),
  ...MVP_BUILDER_GEMINI_MODELS,
  // Pulse was left off this list and failed unnoticed for six weeks (2026-12-19).
  ...PULSE_GEMINI_MODELS,
]));

const CHECKS: ProviderCheck[] = [
  {
    // Every 10 minutes on its own (job ai-provider-health-auth-email-hourly)
    // as well as daily. Since 2026-11-16 Supabase Auth emails go through
    // auth_email_outbox and auth-email-worker (Resend API), not SMTP.
    provider: "auth_email",
    affects: "Signup confirmation, password reset and email-change emails",
    run: async () => {
      // 1. The key: an invalid key is rejected; a sending-only key answers
      //    restricted_api_key, which still sends.
      const response = await withTimeout("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}` },
      });
      if (!response.ok) {
        const failure = await describeFailure(response);
        // Only Resend refusing the key is a key problem. A 5xx that outlasted
        // the retries is Resend itself being down, which still stops emails.
        if (response.status >= 500) throw new Error(`Resend unavailable: ${failure}`);
        if (!/restricted_api_key/i.test(failure)) {
          throw new Error(response.status === 401 || response.status === 403 ? `Resend key rejected: ${failure}` : `Resend check failed: ${failure}`);
        }
      }
      // 2. The queue: nothing failed lately, nothing stuck. The admins' own
      // new-signup notices share the queue but are not auth emails, so a bad
      // admin address cannot raise this alert.
      const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
      const since = new Date(Date.now() - 2 * 3600_000).toISOString();
      const stuckBefore = new Date(Date.now() - 10 * 60_000).toISOString();
      const [failed, stuck] = await Promise.all([
        admin.from("auth_email_outbox").select("id", { count: "exact", head: true }).eq("status", "failed").neq("email_action_type", "admin_new_signup").gte("created_at", since),
        admin.from("auth_email_outbox").select("id", { count: "exact", head: true }).in("status", ["pending", "sending"]).neq("email_action_type", "admin_new_signup").lt("created_at", stuckBefore),
      ]);
      if (failed.error || stuck.error) throw new Error(`Could not read auth_email_outbox: ${(failed.error ?? stuck.error)?.message}`);
      const problems = [
        failed.count ? `${failed.count} auth email${failed.count === 1 ? "" : "s"} failed in the last 2 hours` : null,
        stuck.count ? `${stuck.count} auth email${stuck.count === 1 ? "" : "s"} waiting more than 10 minutes` : null,
      ].filter(Boolean);
      if (problems.length) throw new Error(problems.join("; "));
    },
  },
  {
    provider: "gemini_text",
    affects: "First choice of ICP Builder, PMF Lab, GTM Strategist, Pulse, Pitch Deck Analyzer and Fundraising Readiness, MVP Builder",
    run: async () => {
      const deadline = Date.now() + GEMINI_CHECK_MS;
      for (let attempt = 0; ; attempt++) {
        try {
          await callGemini({
            models: FAST_JSON_MODELS,
            parts: [{ text: 'Return {"ok":true}' }],
            maxOutputTokens: 20,
            json: true,
            timeoutMs: Math.min(TIMEOUT_MS, deadline - Date.now()),
          });
          return;
        } catch (error) {
          const wait = GEMINI_BUSY_PAUSES_MS[attempt];
          if (wait === undefined || !isTransientGeminiError(error) || deadline - Date.now() - wait < 5_000) throw error;
          await new Promise((resolve) => setTimeout(resolve, wait));
        }
      }
    },
  },
  {
    // Listing models is free. Catches a model our code names being retired
    // or never existing for this key (MVP Builder failed this way in Oct 2026).
    provider: "gemini_models",
    affects: "Any tool whose Gemini model is missing falls back or fails",
    run: async () => {
      const response = await withTimeout("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", {
        headers: { "x-goog-api-key": env("GEMINI_API_KEY") },
      });
      if (!response.ok) throw new Error(await describeFailure(response));
      const body = await response.json();
      const available = new Set((body?.models ?? []).map((model: { name?: string }) => String(model?.name ?? "").replace(/^models\//, "")));
      const missing = REQUIRED_GEMINI_MODELS.filter((model) => !available.has(model));
      if (missing.length) throw new Error(`Missing models: ${missing.join(", ")}`);
    },
  },
  {
    // No provider is called. Proves that the visitor's country survives awaits,
    // streams and parallel requests in this runtime; if it did not, visitors in
    // the EEA, the UK and Switzerland would reach Google's free plan unnoticed.
    provider: "visitor_region",
    affects: "Keeping EEA, UK and Swiss visitors off Google's free AI plan",
    run: async () => {
      const probe = withVisitorRegion(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const stream = new ReadableStream<string>({
          async start(controller) {
            await new Promise((resolve) => setTimeout(resolve, 5));
            controller.enqueue(String(googleAllowed()));
            controller.close();
          },
        });
        return (await stream.getReader().read()).value;
      });
      const ask = (country: string) => probe(new Request("https://probe.invalid", { headers: { "cf-ipcountry": country } }));
      const answers = await Promise.all(["GB", "US", "DE", "BR"].map(ask));
      if (answers.join() !== "false,true,false,true") throw new Error(`The visitor's country is lost: ${answers.join()}`);
    },
  },
  {
    provider: "gemini_search",
    affects: "Search fallback after Tavily (needs a paid Gemini key)",
    run: async () => {
      await callGemini({
        models: GEMINI_SEARCH_MODELS,
        parts: [{ text: "Name one search engine." }],
        maxOutputTokens: 30,
        googleSearch: true,
        timeoutMs: TIMEOUT_MS,
      });
    },
  },
  {
    provider: "tavily",
    affects: "Web research in ICP Builder, GTM Strategist and Customer Discovery",
    run: async () => {
      const response = await withTimeout("https://api.tavily.com/search", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("TAVILY_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: "startup customer interview guide", max_results: 1, search_depth: "basic" }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
  {
    provider: "openai",
    affects: "Demo voiceovers; last text and search backup",
    run: async () => {
      const response = await withTimeout("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("OPENAI_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-4o-mini", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
  {
    provider: "anthropic",
    affects: "MVP Builder generation, retention email personalisation",
    run: async () => {
      const response = await withTimeout("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-6", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
  {
    provider: "groq",
    affects: "Second free backup when Gemini fails, after the Lovable gateway",
    // Groq retires model ids often, so ask which chat models this key has
    // and ping one of them rather than naming a model that may be gone.
    run: async () => {
      const headers = { Authorization: `Bearer ${env("GROQ_API_KEY")}`, "Content-Type": "application/json" };
      const listed = await withTimeout("https://api.groq.com/openai/v1/models", { headers });
      if (!listed.ok) throw new Error(await describeFailure(listed));
      const ids: string[] = ((await listed.json())?.data ?? [])
        .filter((model: { active?: boolean }) => model?.active !== false)
        .map((model: { id?: string }) => String(model?.id ?? ""))
        .filter((id: string) => id && !/whisper|tts|guard|playai|orpheus|distil/i.test(id));
      const model = ids.find((id) => /llama.*instant/i.test(id)) ?? ids.find((id) => /llama/i.test(id)) ?? ids[0];
      if (!model) throw new Error("Key works but no chat models are listed");
      const response = await withTimeout("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers,
        body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
      });
      if (!response.ok) throw new Error(`${model}: ${await describeFailure(response)}`);
    },
  },
  {
    provider: "pulse_backup",
    affects: "Pulse answering when Gemini and Lovable are both busy",
    run: () => checkPulseBackup(20_000),
  },
  {
    // videos.list costs 1 unit of the 10,000 daily quota (search costs 100).
    provider: "youtube",
    affects: "Customer discovery from YouTube (added 2026-11-12, not wired into tools yet)",
    run: async () => {
      const response = await withTimeout("https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1", {
        headers: { "x-goog-api-key": env("YOUTUBE_API_KEY") },
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
  {
    provider: "lovable_gateway",
    affects: "First backup when Gemini fails; also business insights, market validation, outreach generator, community feedback",
    run: async () => {
      const response = await withTimeout("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("LOVABLE_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "google/gemini-2.5-flash", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
  {
    // One result, no page text: the cheapest real search Exa offers.
    provider: "exa",
    affects: "GTM Strategist Find customers: finding organisations (falls back to web search)",
    run: async () => {
      const response = await withTimeout("https://api.exa.ai/search", {
        method: "POST",
        headers: { "x-api-key": env("EXA_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ query: "a university startup incubator in Leeds", type: "auto", category: "company", numResults: 1 }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
      const body = await response.json();
      if (!Array.isArray(body?.results) || !body.results.length) throw new Error("Key works but the search returned no results");
    },
  },
  {
    // The account endpoint is free and shows what the plan has left.
    provider: "hunter",
    affects: "GTM Strategist Find customers: finding the right person (named contacts)",
    run: async () => {
      const response = await withTimeout(`https://api.hunter.io/v2/account?api_key=${encodeURIComponent(env("HUNTER_API_KEY"))}`, {});
      if (!response.ok) throw new Error(await describeFailure(response));
      const data = (await response.json())?.data ?? {};
      const searches = data?.requests?.searches;
      const verifications = data?.requests?.verifications;
      const left = (usage: { used?: number; available?: number } | undefined) => usage && typeof usage.available === "number" ? usage.available - (usage.used ?? 0) : null;
      if (left(searches) === 0 || left(verifications) === 0) {
        throw new Error(`No ${left(searches) === 0 ? "searches" : "verifications"} left this period on the ${data?.plan_name ?? "current"} plan`);
      }
    },
  },
  {
    provider: "perplexity",
    affects: "No founder tool: only the admin article generator (its scheduled job was switched off on 2026-12-29)",
    run: async () => {
      const response = await withTimeout("https://api.perplexity.ai/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("PERPLEXITY_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "sonar", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
      });
      if (!response.ok) throw new Error(await describeFailure(response));
    },
  },
];

const KEY_FOR: Record<string, string> = {
  auth_email: "RESEND_API_KEY",
  gemini_text: "GEMINI_API_KEY",
  gemini_models: "GEMINI_API_KEY",
  gemini_search: "GEMINI_API_KEY",
  tavily: "TAVILY_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  groq: "GROQ_API_KEY",
  pulse_backup: "GROQ_API_KEY",
  youtube: "YOUTUBE_API_KEY",
  lovable_gateway: "LOVABLE_API_KEY",
  perplexity: "PERPLEXITY_API_KEY",
  exa: "EXA_API_KEY",
  hunter: "HUNTER_API_KEY",
};

async function runCheck(check: ProviderCheck): Promise<CheckResult> {
  const started = Date.now();
  if (providerPaused(check.provider)) {
    return { provider: check.provider, affects: check.affects, ok: false, configured: true, paused: true, message: "Paused: no credit, so not called (AI_PAUSED_PROVIDERS)", latencyMs: 0 };
  }
  if (KEY_FOR[check.provider] && !env(KEY_FOR[check.provider])) {
    return { provider: check.provider, affects: check.affects, ok: false, configured: false, message: `${KEY_FOR[check.provider]} is not set`, latencyMs: 0 };
  }
  try {
    await check.run();
    return { provider: check.provider, affects: check.affects, ok: true, configured: true, message: "ok", latencyMs: Date.now() - started };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { provider: check.provider, affects: check.affects, ok: false, configured: true, message: message.slice(0, 300), latencyMs: Date.now() - started };
  }
}


interface MonthSpend {
  month: string;
  byProvider: Array<{ provider: string; usd: number; calls: number }>;
  aiUsd: number;
  aiBudgetUsd: number;
}

/**
 * Month-to-date spend from provider_spend_ledger (estimates, not invoices).
 * "llm:*" rows count against AI_MONTHLY_BUDGET_USD; over it, the shared AI
 * chain (_shared/json-generation.ts) skips the paid providers.
 */
async function monthSpend(admin: ReturnType<typeof createClient>): Promise<MonthSpend | null> {
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const { data, error } = await admin.from("provider_spend_ledger").select("provider, est_cost_usd").gte("created_at", month);
  if (error) {
    console.error("ai-provider-health could not read provider_spend_ledger:", error.message);
    return null;
  }
  const totals = new Map<string, { usd: number; calls: number }>();
  for (const row of (data ?? []) as Array<{ provider: string; est_cost_usd: number | string }>) {
    const entry = totals.get(row.provider) ?? { usd: 0, calls: 0 };
    entry.usd += Number(row.est_cost_usd) || 0;
    entry.calls += 1;
    totals.set(row.provider, entry);
  }
  const byProvider = [...totals.entries()].map(([provider, entry]) => ({ provider, ...entry })).sort((a, b) => b.usd - a.usd);
  return {
    month,
    byProvider,
    aiUsd: byProvider.filter((entry) => entry.provider.startsWith("llm:")).reduce((sum, entry) => sum + entry.usd, 0),
    aiBudgetUsd: Number(Deno.env.get("AI_MONTHLY_BUDGET_USD") ?? "25") || 25,
  };
}

interface PulseFailures { count: number; byStage: Record<string, number>; since: string }

/**
 * Pulse turns that failed in the last 24 hours: pulse-home.ts marks the
 * founder's saved message with metadata.failure when no answer was produced.
 * Provider checks can pass while Pulse still fails (a bad prompt, a save
 * error), so this counts what users actually hit.
 */
async function pulseFailures(admin: ReturnType<typeof createClient>): Promise<PulseFailures | null> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin.from("chatbot_messages")
    .select("metadata, chatbot_conversations!inner(purpose)")
    .eq("role", "user")
    .eq("chatbot_conversations.purpose", "pulse_home")
    .gte("metadata->failure->>at", since)
    .limit(500);
  if (error) {
    console.error("ai-provider-health could not count Pulse failures:", error.message);
    return null;
  }
  const byStage: Record<string, number> = {};
  for (const row of (data ?? []) as Array<{ metadata: { failure?: { stage?: string } } | null }>) {
    const stage = row.metadata?.failure?.stage ?? "unknown";
    byStage[stage] = (byStage[stage] ?? 0) + 1;
  }
  return { count: (data ?? []).length, byStage, since };
}

function pulseFailureEmail(failures: PulseFailures) {
  const rows = Object.entries(failures.byStage).sort((a, b) => b[1] - a[1]).map(([stage, count]) => `
    <tr><td style="padding:6px 10px;border-bottom:1px solid #eee">${escapeHtml(stage)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee">${count}</td></tr>`).join("");
  return `
    <div style="font-family:Arial,sans-serif;max-width:720px">
      <h2 style="margin:0 0 8px">Pulse could not answer ${failures.count} ${failures.count === 1 ? "message" : "messages"} in the last 24 hours</h2>
      <p style="margin:0 0 16px;color:#444">Each is a founder's saved message with no answer. By the step that failed:</p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">${rows}</table>
      <p style="margin-top:16px;color:#666;font-size:12px">Sent by the daily ai-provider-health check when the count is above 0. Queries: docs/pulse-health.md. Logs: pulse_home_operation in chatbot-streaming.</p>
    </div>`;
}

function spendTable(spend: MonthSpend | null) {
  if (!spend) return "";
  const total = spend.byProvider.reduce((sum, entry) => sum + entry.usd, 0);
  const rows = spend.byProvider.map((entry) => `
    <tr>
      <td style="padding:6px 10px;border-bottom:1px solid #eee">${escapeHtml(entry.provider)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #eee">${entry.calls}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #eee">$${entry.usd.toFixed(2)}</td>
    </tr>`).join("");
  return `
      <p style="margin:20px 0 8px;color:#444">Estimated spend since ${escapeHtml(spend.month)}: <strong>$${total.toFixed(2)}</strong>. AI text: $${spend.aiUsd.toFixed(2)} of the $${spend.aiBudgetUsd.toFixed(2)} cap (AI_MONTHLY_BUDGET_USD).</p>
      <table style="border-collapse:collapse;width:100%;font-size:13px">${rows || '<tr><td style="padding:6px 10px;color:#666">Nothing recorded yet.</td></tr>'}</table>`;
}

function budgetEmail(kind: "warning" | "paused", spend: MonthSpend) {
  return `
    <div style="font-family:Arial,sans-serif;max-width:720px">
      <h2 style="margin:0 0 8px">${kind === "paused" ? "AI spend cap reached" : "AI spend at 80% of the monthly cap"}</h2>
      <p style="margin:0 0 8px;color:#444">${kind === "paused"
        ? "Paid AI providers (Gemini, OpenAI) are now skipped until the 1st. The tools keep working on the free providers (Lovable gateway, Groq), which can be slower or weaker. Raise AI_MONTHLY_BUDGET_USD to lift the cap."
        : "Nothing changes yet. At 100% the paid providers are skipped and the tools run on the free ones until the 1st."}</p>
      ${spendTable(spend)}
      <p style="margin-top:16px;color:#666;font-size:12px">Sent once per month and level by the daily ai-provider-health check. Source: provider_spend_ledger (estimates, not invoices).</p>
    </div>`;
}

/** Says plainly whether founders are affected when Gemini is down. */
function geminiNote(changes: Array<CheckResult & { recovered: boolean }>, all: CheckResult[]) {
  if (!changes.some((change) => change.provider === "gemini_text" && !change.ok)) return "";
  const backups = all.filter((result) => result.ok && (result.provider === "lovable_gateway" || result.provider === "groq")).length;
  return `<p style="margin:0 0 16px;color:#444"><strong>${backups
    ? "Most tools keep working: the backups are answering. They can be slower or weaker."
    : "The free backups are failing too, so the AI tools are likely down for founders."}</strong></p>`;
}

function alertEmail(changes: Array<CheckResult & { recovered: boolean }>, all: CheckResult[], spend: MonthSpend | null = null) {
  const row = (r: CheckResult & { recovered?: boolean }) => `
    <tr>
      <td style="padding:6px 10px;border-bottom:1px solid #eee"><strong>${escapeHtml(r.provider)}</strong></td>
      <td style="padding:6px 10px;border-bottom:1px solid #eee">${r.ok ? (r.recovered ? "Recovered" : "OK") : r.paused ? "Paused" : "Failing"}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #eee">${escapeHtml(r.ok ? "" : r.message)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #eee;color:#666">${escapeHtml(r.affects)}</td>
    </tr>`;
  return `
    <div style="font-family:Arial,sans-serif;max-width:720px">
      <h2 style="margin:0 0 8px">AI provider status changed</h2>
      <p style="margin:0 0 16px;color:#444">These changed since the last check:</p>
      ${geminiNote(changes, all)}
      <table style="border-collapse:collapse;width:100%;font-size:14px">${changes.map(row).join("")}</table>
      <p style="margin:20px 0 8px;color:#444">All providers now:</p>
      <table style="border-collapse:collapse;width:100%;font-size:13px">${all.map(row).join("")}</table>
      ${spendTable(spend)}
      <p style="margin-top:16px;color:#666;font-size:12px">Sent by the daily ai-provider-health check. Full status: /admin/adoption.</p>
    </div>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = await requireAdminOrWorker(req);
  if (denied) return denied;

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    // { "only": ["auth_email"] } runs just those checks (the hourly job).
    const body = await req.json().catch(() => ({}));
    const only: string[] | null = Array.isArray(body?.only) ? body.only.filter((name: unknown) => typeof name === "string") : null;
    const selected = only ? CHECKS.filter((check) => only.includes(check.provider))
      : CHECKS.filter((check) => !WEEKLY_CHECKS.has(check.provider) || new Date().getUTCDay() === 1);
    const results = await Promise.all(selected.map(runCheck));
    const now = new Date().toISOString();

    // Without the previous state every run would look like a first run and
    // email about every failing provider, so a read failure stops here.
    const { data: previousRows, error: readError } = await admin.from("ai_provider_health").select("provider, ok, failing_since, last_ok_at");
    if (readError) {
      return new Response(JSON.stringify({
        success: false,
        error: `Could not read ai_provider_health, nothing saved or emailed: ${readError.message}`,
        results: results.map(({ provider, ok, configured, message, latencyMs }) => ({ provider, ok, configured, message, latencyMs })),
      }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const previous = new Map((previousRows ?? []).map((row: { provider: string; ok: boolean; failing_since: string | null; last_ok_at: string | null }) => [row.provider, row]));

    const changes: Array<CheckResult & { recovered: boolean }> = [];
    for (const result of results) {
      const before = previous.get(result.provider);
      // A first run reports every failing provider; later runs only changes.
      if (!result.paused && (!before ? !result.ok : before.ok !== result.ok)) {
        changes.push({ ...result, recovered: Boolean(before && !before.ok && result.ok) });
      }
      const { error: writeError } = await admin.from("ai_provider_health").upsert({
        provider: result.provider,
        ok: result.ok,
        configured: result.configured,
        message: result.message,
        affects: result.affects,
        latency_ms: result.latencyMs,
        checked_at: now,
        last_ok_at: result.ok ? now : before?.last_ok_at ?? null,
        failing_since: result.ok ? null : before?.failing_since ?? now,
      }, { onConflict: "provider" });
      if (writeError) console.error(`ai-provider-health could not save ${result.provider}:`, writeError.message);
    }

    // forceEmail re-sends the current failures, e.g. after an email that did
    // not go out (the state is already saved, so it would not count as a change).
    if (body?.forceEmail === true && changes.length === 0) {
      changes.push(...results.filter((result) => !result.ok && !result.paused).map((result) => ({ ...result, recovered: false })));
    }

    // Spend is reported by the full daily run only.
    const spend = only ? null : await monthSpend(admin);

    let emailed = false;
    let budgetAlert: "warning" | "paused" | null = null;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("FROM_EMAIL") || "onboarding@resend.dev";
    const fromName = Deno.env.get("FROM_NAME") || "Creatives Takeover";
    if (changes.length > 0 && resendKey) {
      const recipients = adminRecipients(Deno.env.get("ADMIN_NOTIFICATION_EMAILS"), "ai-provider-health");
      const failing = changes.filter((change) => !change.ok).map((change) => change.provider);
      const recovered = changes.filter((change) => change.recovered).map((change) => change.provider);
      const authEmailFailing = changes.some((change) => change.provider === "auth_email" && !change.ok);
      const subject = authEmailFailing
        ? "URGENT: Signup and password emails are not going out"
        : failing.length
          ? `AI provider failing: ${failing.join(", ")}`
          : `AI provider recovered: ${recovered.join(", ")}`;
      const sent = await new Resend(resendKey).emails.send({
        from: `${fromName} <${fromEmail}>`,
        to: recipients,
        subject,
        html: alertEmail(changes, results, spend),
      });
      emailed = !sent.error;
      if (sent.error) console.error("ai-provider-health email failed:", sent.error);
    }

    // Pulse failures: the full daily run only, one email when any turn failed.
    const pulse = only ? null : await pulseFailures(admin);
    let pulseEmailed = false;
    if (pulse && pulse.count > 0 && resendKey) {
      const sent = await new Resend(resendKey).emails.send({
        from: `${fromName} <${fromEmail}>`,
        to: adminRecipients(Deno.env.get("ADMIN_NOTIFICATION_EMAILS"), "ai-provider-health"),
        subject: `Pulse: ${pulse.count} failed ${pulse.count === 1 ? "turn" : "turns"} in the last 24 hours`,
        html: pulseFailureEmail(pulse),
      });
      pulseEmailed = !sent.error;
      if (sent.error) console.error("ai-provider-health Pulse email failed:", sent.error);
    }

    // One email per month and level when AI text spend reaches 80% and 100%
    // of AI_MONTHLY_BUDGET_USD (provider_spend_alerts dedupes).
    if (spend && resendKey) {
      const kind = spend.aiUsd >= spend.aiBudgetUsd ? "paused" : spend.aiUsd >= spend.aiBudgetUsd * 0.8 ? "warning" : null;
      if (kind) {
        const { data: fresh } = await admin.from("provider_spend_alerts")
          .upsert({ feature: "AI_TEXT", month: spend.month, kind }, { onConflict: "feature,month,kind", ignoreDuplicates: true })
          .select("kind");
        if (fresh?.length) {
          budgetAlert = kind;
          const sent = await new Resend(resendKey).emails.send({
            from: `${fromName} <${fromEmail}>`,
            to: adminRecipients(),
            subject: kind === "paused" ? "AI spend cap reached: paid providers paused" : "AI spend at 80% of the monthly cap",
            html: budgetEmail(kind, spend),
          });
          if (sent.error) console.error("ai-provider-health budget email failed:", sent.error);
        }
      }
    }

    return new Response(JSON.stringify({
      success: true,
      checkedAt: now,
      results: results.map(({ provider, ok, configured, message, latencyMs }) => ({ provider, ok, configured, message, latencyMs })),
      changes: changes.map((change) => change.provider),
      emailed,
      spend: spend ? { month: spend.month, aiUsd: Number(spend.aiUsd.toFixed(2)), aiBudgetUsd: spend.aiBudgetUsd, byProvider: spend.byProvider.map((entry) => ({ ...entry, usd: Number(entry.usd.toFixed(2)) })) } : null,
      budgetAlert,
      pulseFailures: pulse ? { count: pulse.count, byStage: pulse.byStage, since: pulse.since, emailed: pulseEmailed } : null,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("ai-provider-health error:", error);
    return new Response(JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
