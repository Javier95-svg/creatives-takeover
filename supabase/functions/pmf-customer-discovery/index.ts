/**
 * Finding people to interview (PMF Lab). This function only starts a search
 * and reports on the sources; pmf-discovery-worker does the work, and the page
 * follows the run's row. The founder's first search per idea is free, and a
 * search that finds fewer than three people never costs credits.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { CREDIT_COSTS } from "../_shared/credit-constants.ts";
import { getUserFromAuth } from "../_shared/credit-deduction.ts";
import { emitBusinessEvent } from "../_shared/analytics.ts";
import { cleanSetup } from "../_shared/pmf-claims.ts";
import { ENOUGH_TO_CHARGE } from "../_shared/discovery/score.ts";
import { kickDiscoveryWorker } from "../_shared/discovery/kick.ts";
import { cleanCountryCodes } from "../../../src/lib/researchCountries.ts";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key" };
const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const refuse = (error: string, errorCode: string, status: number, extra: Record<string, unknown> = {}) => json({ success: false, error, errorCode, ...extra }, status);

const SEARCHES_PER_DAY = 5;
const FINDERS = ["businesses", "companies", "hackernews"];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const user = await getUserFromAuth(req);
  if (!user) return refuse("Sign in first.", "AUTHENTICATION_REQUIRED", 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const report = (eventName: string, properties: Record<string, unknown>) => emitBusinessEvent({ eventName, userId: user.id, properties })
    .catch((error: unknown) => console.warn("pmf-customer-discovery event not sent", error instanceof Error ? error.message : error));

  if (body.action === "health") {
    const { data: admin } = await db.from("user_roles").select("id").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!admin) return refuse("Admin access required", "ADMIN_REQUIRED", 403);
    const has = (key: string) => Boolean(Deno.env.get(key)?.trim());
    const [hackernews, { data: steps }] = await Promise.all([
      fetch("https://hn.algolia.com/api/v1/search?query=test&hitsPerPage=1", { signal: AbortSignal.timeout(6_000) }).then((response) => response.ok, () => false),
      db.from("pmf_discovery_steps").select("key, status, finished_at").in("status", ["done", "failed"]).order("finished_at", { ascending: false }).limit(30),
    ]);
    const lastFailed = (key: string) => steps?.find((step) => step.key === key)?.status === "failed";
    const sources = [
      { name: "Web search", ready: has("TAVILY_API_KEY") && !lastFailed("companies") }, { name: "Hacker News", ready: hackernews },
      { name: "AI reading", ready: has("LOVABLE_API_KEY") || has("GROQ_API_KEY") },
    ];
    await report("pmf_customer_discovery_health_checked", { ready: sources.filter((source) => source.ready).length });
    return json({ success: true, checkedAt: new Date().toISOString(), sources });
  }

  const contextId = typeof body.validationContextId === "string" ? body.validationContextId : "";
  const { data: context } = contextId ? await db.from("prebuild_validation_contexts").select("id, pmf_setup, label").eq("id", contextId).eq("user_id", user.id).maybeSingle() : { data: null };
  if (!context) return refuse("Open an idea first.", "INVALID_CONTEXT", 404);
  const setup = cleanSetup(context.pmf_setup);
  if (!setup) return refuse("Confirm what you are testing first.", "NOT_CONFIRMED", 409);

  // Pressing twice, or in two tabs, follows the search already running.
  const running = async () => (await db.from("pmf_customer_discovery").select("id").eq("validation_context_id", contextId).eq("user_id", user.id).eq("status", "running").maybeSingle()).data;
  const open = await running();
  if (open) { kickDiscoveryWorker(); return json({ success: true, id: open.id, alreadyRunning: true }); }

  const { count: today } = await db.from("pmf_customer_discovery").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("engine", 2).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((today ?? 0) >= SEARCHES_PER_DAY) return refuse(`You can search ${SEARCHES_PER_DAY} times a day. Write to the people you have first; tomorrow you can search again.`, "DAILY_LIMIT", 429);

  const { count: delivered } = await db.from("pmf_customer_discovery").select("id", { count: "exact", head: true })
    .eq("validation_context_id", contextId).eq("user_id", user.id).eq("engine", 2).eq("status", "completed").gte("suggested_count", ENOUGH_TO_CHARGE);
  const free = !delivered;
  const id = crypto.randomUUID();
  let reservationId: string | null = null;
  if (!free) {
    const { data: held, error } = await db.rpc("reserve_credits_v1", { p_user_id: user.id, p_feature: "PMF_DISCOVERY", p_amount: CREDIT_COSTS.PMF_DISCOVERY, p_idempotency_key: `pmf-discovery:${id}`, p_metadata: { discoveryId: id }, p_ttl_minutes: 60 });
    if (error || !held?.success) {
      return refuse(`A search needs ${CREDIT_COSTS.PMF_DISCOVERY} credits.`, held?.errorCode ?? "DEDUCTION_FAILED", 402, { creditError: true, requiredCredits: CREDIT_COSTS.PMF_DISCOVERY });
    }
    reservationId = held.reservationId;
  }
  const release = () => reservationId ? db.rpc("finalize_credit_reservation_v1", { p_reservation_id: reservationId, p_charge: 0, p_metadata: { reason: "not_started" } }) : null;

  const group = setup.groups.find((item) => item === body.group) ?? null;
  const chosen = Array.isArray(body.finders) ? FINDERS.filter((key) => (body.finders as unknown[]).includes(key)) : null;
  const handoff = typeof body.originatingHandoffId === "string" ? body.originatingHandoffId : null;
  const { data: ownedHandoff } = handoff ? await db.from("journey_handoffs").select("id").eq("id", handoff).eq("user_id", user.id).maybeSingle() : { data: null };
  const { error } = await db.from("pmf_customer_discovery").insert({
    id, user_id: user.id, validation_context_id: contextId, originating_handoff_id: ownedHandoff?.id ?? null, engine: 2, status: "running",
    product_name: context.label, target_audience: group ?? setup.customer, problem: setup.problem, reservation_id: reservationId,
    plan: { setup, group, countries: cleanCountryCodes(body.countries), chosen, free },
  });
  if (error) {
    await release();
    const other = error.code === "23505" ? await running() : null;
    if (other) return json({ success: true, id: other.id, alreadyRunning: true });
    console.error("pmf-customer-discovery could not start", error.message);
    return refuse("The search could not start. Nothing was charged.", "START_FAILED", 500);
  }
  const { error: queueError } = await db.from("pmf_discovery_steps").insert({ run_id: id, user_id: user.id, key: "plan" });
  if (queueError) {
    await release();
    await db.from("pmf_customer_discovery").update({ status: "failed", finished_at: new Date().toISOString() }).eq("id", id);
    console.error("pmf-customer-discovery could not queue", queueError.message);
    return refuse("The search could not start. Nothing was charged.", "START_FAILED", 500);
  }
  kickDiscoveryWorker();
  await report("pmf_customer_discovery_started", { discovery_id: id, free, countries: cleanCountryCodes(body.countries).length });
  return json({ success: true, id, free });
});
