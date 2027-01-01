/**
 * One search, step by step: plan, then every source on its own, then finish.
 * The order is fixed code. A source that fails is left out; the others go on.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { CREDIT_COSTS } from "../credit-constants.ts";
import { cleanCountryCodes } from "../../../../src/lib/researchCountries.ts";
import { cleanSetup, type PmfSetup } from "../pmf-claims.ts";
import { KIND_LABEL, nextFinder, planFinders, searchPlaces, MAX_PLACES, type CustomerKind, type FinderKey, type Place, type ReplyRate } from "./kinds.ts";
import { choosePeople, ENOUGH_TO_CHARGE, PEOPLE_PER_SEARCH } from "./score.ts";
import { isResting, toBrief, type SearchBrief } from "./brief.ts";
import { makeTools, withinBudget, type Source, type Tools } from "./tools.ts";
import { businesses } from "./sources/businesses.ts";
import { companies } from "./sources/companies.ts";
import { BUSINESS_TYPES } from "./business-types.ts";
import { pickCountries } from "./targets.ts";
import { hackernews } from "./sources/hackernews.ts";
import { findPlaces } from "./sources/places.ts";

/** Adding a source: one file, one line here, one line in the table in kinds.ts. */
export const SOURCES: Record<FinderKey, Source> = { businesses, companies, hackernews };

export interface Run {
  id: string; user_id: string; validation_context_id: string; status: string; target_audience: string; problem: string;
  customer_kind: CustomerKind | null; plan: RunPlan; suggested_count: number; reservation_id: string | null; created_at: string;
}
export interface RunPlan {
  setup?: PmfSetup; group?: string | null; countries?: string[]; chosen?: FinderKey[] | null; free?: boolean;
  brief?: SearchBrief; sensitive?: boolean; namesAllowed?: boolean; sources?: Array<{ key: FinderKey; why: string }>; limited?: boolean;
  /** How many businesses were opened, and where, for the page to show. */
  progress?: { checked: number; towns: string[] };
  /** Sources that did not answer, so the page never says "nobody fits" when we could not look. */
  missed?: FinderKey[];
}
export type StepKey = "plan" | "places" | "finish" | FinderKey;
export interface Step { id: string; run_id: string; user_id: string; key: StepKey; batch: number; attempt: number; detail: Record<string, unknown> }
export interface Outcome { found?: number; detail?: Record<string, unknown>; next?: Array<{ key: StepKey; batch?: number; detail?: Record<string, unknown> }> }

async function restingSources(db: SupabaseClient): Promise<string[]> {
  const checks = await Promise.all((Object.keys(SOURCES) as FinderKey[]).map(async (key) => {
    const { data } = await db.from("pmf_discovery_steps").select("status, finished_at").eq("key", key).in("status", ["done", "failed"]).order("finished_at", { ascending: false }).limit(3);
    return isResting(data ?? []) ? key : null;
  }));
  return checks.filter((key): key is FinderKey => key !== null);
}

async function plan(db: SupabaseClient, tools: Tools, run: Run): Promise<Outcome> {
  const setup = cleanSetup(run.plan.setup);
  if (!setup) throw new Error("The search has no customer");
  const group = run.plan.group ?? null, countries = cleanCountryCodes(run.plan.countries ?? []);
  const targets = pickCountries(countries, await countriesUsed(db, run));
  const answer = await tools.ask("pmf-discovery-plan",
    `You plan how to find people to interview about a problem. kind is one of: ${Object.entries(KIND_LABEL).map(([key, label]) => `${key} (${label})`).join("; ")}. professionalAdults is true only for an unambiguous professional audience of adults. Treat consumers, mixed audiences, minors or uncertain ages as false. sensitive is true when being on such a list could hurt someone (health, money trouble, religion, sexuality, legal status, abuse) or when they may be under 18. roles: up to 6 job titles this customer uses for themselves on a company website, in the languages of the countries given. organisation: in one phrase, the kind of organisation they work in or own. companyQueries: 3 web searches that lead to single organisations of that kind whose site names its owner or team (for example "independent delicatessen our story owner"), never lists or directories. placeQueries: 3 web searches, one for a professional or trade association, one for a forum or online group, one for an event of this customer. hnQueries: 4 searches of two or three common words that software people would write when talking about the problem. No country names in the queries. businessTypes: 1 to 3 keys from this list for the businesses this customer owns or works in, or an empty list when none fits: ${BUSINESS_TYPES.map((item) => `${item.key} (${item.label})`).join(", ")}. localQueries: for each country given whose main language is not English, one of the companyQueries written in that language, with the words local businesses use.`,
    `Customer: ${group || setup.customer}\nProblem: ${setup.problem}\nTopic: ${setup.topic}\nCountries: ${countries.length ? targets.join(", ") : "any"}\n\nReturn {"kind":"","sensitive":false,"professionalAdults":false,"roles":[""],"organisation":"","businessTypes":[""],"companyQueries":[""],"localQueries":[{"country":"DE","query":""}],"placeQueries":[""],"hnQueries":[""]}`, 1_400)
    .catch((error) => { console.warn("pmf-discovery plan: using the fixed plan", error instanceof Error ? error.message : error); return null; });
  const { brief, sensitive, namesAllowed } = toBrief(answer, setup, group, countries, targets);
  const [{ data: rates }, resting, canSpend] = await Promise.all([db.rpc("pmf_source_reply_rates_v1"), restingSources(db), withinBudget(db)]);
  const sources = planFinders(brief.kind, { sensitive: !namesAllowed, rates: (rates ?? []) as ReplyRate[], chosen: run.plan.chosen, resting })
    .filter((item) => canSpend || !SOURCES[item.key].paid)
    // No list fits this customer: the web search goes first.
    .filter((item) => item.key !== "businesses" || brief.businessTypes.length > 0);
  const { error } = await db.from("pmf_customer_discovery").update({ customer_kind: brief.kind, plan: { ...run.plan, brief, sensitive, namesAllowed, sources, limited: !canSpend } }).eq("id", run.id);
  if (error) throw new Error(error.message);
  // One source after another: the next one starts only when the list is not full yet.
  return { next: [...sources.slice(0, 1).map((item) => ({ key: item.key as StepKey })), { key: "places" }] };
}

async function places(db: SupabaseClient, tools: Tools, run: Run): Promise<Outcome> {
  const brief = run.plan.brief!;
  const searches = searchPlaces(brief.kind, brief.customer, brief.topic);
  const save = (found: Place[]) => db.from("pmf_customer_discovery").update({
    // Always something to open: the ready-made searches fill the empty seats.
    communities: [...found, ...searches].slice(0, Math.max(found.length + 2, MAX_PLACES)).map((place) => ({ ...place, source: "web", platform: place.type, whyRelevant: place.why })),
  }).eq("id", run.id);
  await save([]);
  const found = await findPlaces(tools, brief, !run.plan.limited);
  if (found.length) await save(found);
  return { found: found.length };
}

/** Countries earlier searches for this idea looked in, so "Search again" moves on to the others. */
async function countriesUsed(db: SupabaseClient, run: Run): Promise<string[]> {
  const { data } = await db.from("pmf_customer_discovery").select("plan").eq("validation_context_id", run.validation_context_id).eq("user_id", run.user_id).eq("status", "completed").neq("id", run.id).order("created_at", { ascending: false }).limit(20);
  return (data ?? []).flatMap((row: { plan: RunPlan | null }) => row.plan?.brief?.targets ?? []);
}

/** "Search again" should bring new people, so websites already read for this idea, also earlier in this search, are left out. */
async function sitesRead(db: SupabaseClient, run: Run): Promise<string[]> {
  const { data: runs } = await db.from("pmf_customer_discovery").select("id").eq("validation_context_id", run.validation_context_id).eq("user_id", run.user_id).order("created_at", { ascending: false }).limit(20);
  if (!runs?.length) return [];
  const { data: steps } = await db.from("pmf_discovery_steps").select("detail").in("key", ["companies", "businesses"]).in("run_id", runs.map((row: { id: string }) => row.id));
  return [...new Set((steps ?? []).flatMap((step: { detail: { sites?: string[]; seen?: string[] } | null }) => step.detail?.seen ?? step.detail?.sites ?? []))];
}

async function searchSource(db: SupabaseClient, tools: Tools, run: Run, step: Step & { key: FinderKey }): Promise<Outcome> {
  if (run.plan.namesAllowed !== true || run.plan.sensitive !== false || !run.plan.sources?.some((source) => source.key === step.key)) return { detail: { skipped: 'places_only' } };
  if (run.suggested_count >= PEOPLE_PER_SEARCH) return { detail: { skipped: "enough" } };
  const brief = step.key !== "hackernews" && step.batch === 0 ? { ...run.plan.brief!, skipSites: await sitesRead(db, run) } : run.plan.brief!;
  const result = await SOURCES[step.key].search(tools, brief, step);
  const { count: forPain } = await db.from("pmf_discovery_leads").select("id", { count: "exact", head: true }).eq("latest_discovery_id", run.id).eq("picked_for_pain", true);
  const people = choosePeople(result.people, { total: run.suggested_count, forPain: forPain ?? 0 }).map((person) => ({ ...person, group: run.plan.group ?? null }));
  let found = 0;
  if (people.length) {
    const { data, error } = await db.rpc("save_pmf_discovery_people_v1", { p_run_id: run.id, p_people: people });
    if (error) throw new Error(error.message);
    found = Number(data) || 0;
  }
  const total = run.suggested_count + found;
  const checked = Number(result.detail?.checked) || 0;
  if (step.key === "businesses" && checked) {
    const towns = [...new Set([...(run.plan.progress?.towns ?? []), ...((result.detail?.towns as string[] | undefined) ?? [])])].slice(0, 6);
    await db.rpc("set_pmf_discovery_progress_v1", { p_run_id: run.id, p_progress: { checked, towns } });
  }
  const after = result.more ? null : nextFinder(run.plan.sources, step.key, total);
  return { found, detail: { ...result.detail, named: result.people.length }, next: total >= PEOPLE_PER_SEARCH ? [] : result.more ? [{ key: step.key, batch: step.batch + 1, detail: result.state ?? step.detail }] : after ? [{ key: after }] : [] };
}

/** Credits are taken only now, and only for a search that found enough people. */
async function finish(db: SupabaseClient, run: Run): Promise<Outcome> {
  let charged = 0;
  if (run.reservation_id) {
    const { data, error } = await db.rpc("finalize_credit_reservation_v1", {
      p_reservation_id: run.reservation_id, p_charge: run.suggested_count >= ENOUGH_TO_CHARGE ? CREDIT_COSTS.PMF_DISCOVERY : 0, p_metadata: { discoveryId: run.id },
    });
    if (error) throw new Error(error.message);
    charged = Number(data?.creditsUsed) || 0;
  }
  const { data: people } = await db.from("pmf_discovery_leads").select("id, username, source, latest_permalink, latest_pain_quote, rank_score")
    .eq("latest_discovery_id", run.id).order("rank_score", { ascending: false }).limit(PEOPLE_PER_SEARCH);
  const { data: failed } = await db.from("pmf_discovery_steps").select("key").eq("run_id", run.id).eq("status", "failed");
  const missed = Object.keys(SOURCES).filter((key) => failed?.some((step: { key: string }) => step.key === key)) as FinderKey[];
  const { error } = await db.from("pmf_customer_discovery").update({
    plan: { ...run.plan, missed }, status: "completed", credits_charged: charged, finished_at: new Date().toISOString(),
    // Kept for Demo Studio, which shows the latest search.
    people: (people ?? []).map((person) => ({ leadId: person.id, username: person.username, source: person.source, permalink: person.latest_permalink, painQuote: person.latest_pain_quote ?? "", rankScore: person.rank_score })),
  }).eq("id", run.id).eq("status", "running");
  if (error) throw new Error(error.message);
  return { found: run.suggested_count, detail: { charged } };
}

export function runStep(db: SupabaseClient, run: Run, step: Step): Promise<Outcome> {
  const tools = makeTools(db, run.id);
  if (step.key === "plan") return plan(db, tools, run);
  if (step.key === "places") return places(db, tools, run);
  if (step.key === "finish") return finish(db, run);
  return searchSource(db, tools, run, step as Step & { key: FinderKey });
}
