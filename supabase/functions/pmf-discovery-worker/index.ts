/**
 * Works through the people-search queue (pmf_discovery_steps). Service role
 * only: called by pmf-customer-discovery, by itself and by the one-minute
 * sweeper. Steps are leased, so a crashed step becomes due again; after three
 * tries a source is left out and the search goes on without it.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { withUnknownRegion } from "../_shared/visitor-region.ts";
import { isServiceRoleToken } from "../_shared/service-caller.ts";
import { emitBusinessEvent } from "../_shared/analytics.ts";
import { runStep, SOURCES, type Outcome, type Run, type Step } from "../_shared/discovery/run.ts";
import { kickDiscoveryWorker } from "../_shared/discovery/kick.ts";
import { makeTools } from "../_shared/discovery/tools.ts";
import { findPlaces } from "../_shared/discovery/sources/places.ts";
import { toBrief } from "../_shared/discovery/brief.ts";
import { pickCountries } from "../_shared/discovery/targets.ts";
import { scorePerson } from "../_shared/discovery/score.ts";
import { cleanSetup } from "../_shared/pmf-claims.ts";
import { nextFinder, type FinderKey } from "../_shared/discovery/kinds.ts";

const CLAIM_WINDOW_MS = 20_000;
const LEASE_SECONDS = 130;
const MAX_ATTEMPTS = 3;
// The free AI services refuse bursts for up to half a minute.
const RETRY_SECONDS = 35;
// "Busy" is not "broken": on the free plan every second question may have to wait its turn.
const MAX_BUSY_ATTEMPTS = 7;
const isBusy = (message: string) => /\b429\b|rate.?limit/i.test(message);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function add(db: SupabaseClient, step: Step, next: NonNullable<Outcome["next"]>) {
  if (!next.length) return;
  const { error } = await db.from("pmf_discovery_steps").upsert(
    next.map((item) => ({ run_id: step.run_id, user_id: step.user_id, key: item.key, batch: item.batch ?? 0, detail: item.detail ?? {} })),
    { onConflict: "run_id,key,batch", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

/** The last source to end closes the search. */
async function closeWhenDone(db: SupabaseClient, step: Step) {
  const { count } = await db.from("pmf_discovery_steps").select("id", { count: "exact", head: true }).eq("run_id", step.run_id).in("status", ["queued", "running"]);
  if (count === 0) await add(db, step, [{ key: "finish" }]);
}

async function processStep(db: SupabaseClient, step: Step): Promise<number> {
  const { data } = await db.from("pmf_customer_discovery").select("*").eq("id", step.run_id).maybeSingle();
  const run = data as Run | null;
  const end = (status: string, extra: Record<string, unknown> = {}) => db.from("pmf_discovery_steps")
    .update({ status, lease_until: null, finished_at: new Date().toISOString(), ...extra }).eq("id", step.id);
  if (!run || run.status !== "running") { await end("skipped"); return 0; }
  const report = (eventName: string, properties: Record<string, unknown>) => emitBusinessEvent({ eventName, userId: run.user_id, properties: { discovery_id: run.id, customer_kind: run.customer_kind, ...properties } })
    .catch((error: unknown) => console.warn("pmf-discovery event not sent", error instanceof Error ? error.message : error));
  try {
    // A step that crashed the worker three times is not tried again.
    if (step.attempt > MAX_BUSY_ATTEMPTS) throw new Error("This step stopped too many times");
    const outcome = await runStep(db, run, step);
    await add(db, step, outcome.next ?? []);
    await end("done", { found: outcome.found ?? 0, detail: outcome.detail ?? {}, error: null });
    if (step.key === "finish") {
      await report("pmf_customer_discovery_completed", { people_count: run.suggested_count, credits_used: outcome.detail?.charged ?? 0, sources: run.plan.sources?.map((item) => item.key) ?? [], duration_ms: Date.now() - Date.parse(run.created_at) });
      return 0;
    }
    await closeWhenDone(db, step);
    return Math.max(1, outcome.next?.length ?? 0);
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    console.error("pmf-discovery step failed", { run: run.id, key: step.key, batch: step.batch, attempt: step.attempt, message });
    // A source that cannot even start gives way at once when another one is waiting: the founder is watching.
    const tries = isBusy(message) ? MAX_BUSY_ATTEMPTS : step.batch === 0 && nextFinder(run.plan.sources, step.key, run.suggested_count) ? 1 : MAX_ATTEMPTS;
    if (step.attempt < tries) {
      await db.from("pmf_discovery_steps").update({ status: "queued", lease_until: null, error: message, next_attempt_at: new Date(Date.now() + RETRY_SECONDS * 1000).toISOString() }).eq("id", step.id);
      return 0;
    }
    await end("failed", { error: message });
    if (step.key === "plan" || step.key === "finish") {
      // Nothing was delivered, or it could not be closed: never keep the credits.
      if (run.reservation_id) await db.rpc("finalize_credit_reservation_v1", { p_reservation_id: run.reservation_id, p_charge: 0, p_metadata: { discoveryId: run.id, reason: "failed" } });
      await db.from("pmf_customer_discovery").update({ status: "failed", finished_at: new Date().toISOString() }).eq("id", run.id).eq("status", "running");
      await report("pmf_customer_discovery_failed", { step: step.key });
      return 0;
    }
    await report("pmf_customer_discovery_degraded", { step: step.key });
    // A source that failed hands over to the next one.
    const after = nextFinder(run.plan.sources, step.key, run.suggested_count);
    if (after) await add(db, step, [{ key: after }]);
    await closeWhenDone(db, step);
    return 1;
  }
}

/** Grades one source without saving anything or touching an account. For the team, through the database only. */
async function probe(db: SupabaseClient, body: Record<string, unknown>) {
  const setup = cleanSetup(body.setup);
  if (!setup) return json({ error: "setup" }, 400);
  const tools = makeTools(db, null);
  const { brief, sensitive, namesAllowed } = toBrief((body.plan as Record<string, unknown> | undefined) ?? null, setup, null, (body.countries as string[] | undefined) ?? [], pickCountries((body.countries as string[] | undefined) ?? []));
  if (body.key === "places") return json({ sensitive, places: await findPlaces(tools, brief, true) });
  if (!namesAllowed) return json({ sensitive, people: [], placesOnly: true });
  const source = SOURCES[body.key as FinderKey];
  if (!source) return json({ error: "key" }, 400);
  const result = await source.search(tools, brief, { batch: Number(body.batch) || 0, detail: (body.detail as Record<string, unknown> | undefined) ?? {} });
  return json({ sensitive, more: result.more ?? false, state: result.state ?? null, detail: result.detail, people: result.people.map((person) => ({ role: person.role, company: person.company, place: person.place, signals: person.signals, score: scorePerson(person.signals), evidence: person.evidence.map((item) => item.kind) })) });
}

serve(withUnknownRegion(async (req: Request) => {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!isServiceRoleToken(token, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "")) return json({ error: "Forbidden" }, 403);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (body.action === "probe") return await probe(db, body);
  const started = Date.now();
  let processed = 0;
  while (Date.now() - started < CLAIM_WINDOW_MS) {
    const { data, error } = await db.rpc("claim_pmf_discovery_step_v1", { p_lease_seconds: LEASE_SECONDS });
    if (error) { console.error("pmf-discovery claim failed", error.message); break; }
    const step = (Array.isArray(data) ? data[0] : data) as Step | undefined;
    if (!step?.id) break;
    const waiting = await processStep(db, step);
    processed += 1;
    // Reading many websites uses most of one call's processor time: the next batch gets a fresh one.
    if (step.key === "businesses" || step.key === "companies") { kickDiscoveryWorker(waiting > 1 ? 2 : 1); return json({ processed }); }
    // This worker takes the next one itself; helpers take the rest.
    // One helper only: more at once and the AI services refuse the questions.
    if (waiting > 1) kickDiscoveryWorker(1);
  }
  if (processed > 0 && Date.now() - started >= CLAIM_WINDOW_MS) kickDiscoveryWorker();
  return json({ processed });
}));
