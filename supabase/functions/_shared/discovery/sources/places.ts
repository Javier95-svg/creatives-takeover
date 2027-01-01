/**
 * Where this customer already meets: associations, forums, groups and events.
 * No people are collected. Answers are shared between founders for 30 days,
 * under a scrambled key, because they say nothing about who asked.
 */
import type { Place, PlaceType } from "../kinds.ts";
import { whereText, type SearchBrief } from "../brief.ts";
import type { Tools } from "../tools.ts";
import { countryLabel, pairQueries } from "../targets.ts";

const TYPES: PlaceType[] = ["association", "forum", "group", "event"];
const KEEP_MS = 30 * 86_400_000;
const words = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);

const COMMUNITY_HOST = /(^|\.)(facebook|reddit|meetup|discord|slack|linkedin|groups\.io|circle\.so|mightynetworks)\.?/i;
const squash = (value: string) => words(value).join("");
/** "vetmg" for Veterinary Management Group: the start of each word, in order. */
const madeOfStarts = (label: string, parts: readonly string[]): boolean => (parts.length === 0 ? label === ""
  : Array.from({ length: Math.min(parts[0].length, label.length) }, (_, index) => index + 1).some((size) => label.startsWith(parts[0].slice(0, size)) && madeOfStarts(label.slice(size), parts.slice(1))));
/** Does this website belong to the place itself, by name or initials? A page that only mentions it does not count. */
export function isOwnSite(name: string, url: string): boolean {
  let host: string;
  try { const parsed = new URL(url); if (/\.(pdf|docx?|pptx?)$/i.test(parsed.pathname)) return false; host = parsed.hostname.replace(/^www\./, "").toLowerCase(); } catch { return false; }
  const label = host.split(".").slice(0, -1).join("").replace(/[^a-z0-9]/g, "");
  const plain = name.replace(/\([^)]*\)/g, " ");
  const parts = plain.split(/[^\p{L}\p{N}]+/u).filter((part) => part && !/^(the|of|and|for|in|a)$/i.test(part));
  const initials = [parts.map((part) => part[0]).join("").toLowerCase(), ...(name.match(/\b[A-Z]{3,}\b/g) ?? []).map((item) => item.toLowerCase())].filter((item) => item.length >= 3);
  const distinct = words(plain).filter((word) => word.length > 3 && !GENERIC.has(word));
  return label.includes(squash(plain)) || (parts.length >= 3 && parts.length <= 8 && madeOfStarts(label, parts.map((part) => part.toLowerCase()))) || initials.some((item) => label.startsWith(item) || label.endsWith(item))
    || (distinct.length > 0 && distinct.filter((word) => label.includes(word)).length * 2 >= distinct.length);
}
const GENERIC = new Set(["association", "society", "national", "british", "american", "international", "group", "conference", "congress", "forum", "independent", "annual", "event", "community"]);
const isRightLink = (place: Place) => isOwnSite(place.name, place.url)
  || ((place.type === "group" || place.type === "forum") && COMMUNITY_HOST.test(new URL(place.url).hostname));

/** Only places whose name is really in the result they point to. */
export function checkPlaces(answer: Record<string, unknown>, results: ReadonlyArray<{ url: string; title: string; snippet?: string }>): Place[] {
  const rows = Array.isArray(answer.places) ? answer.places as Array<Record<string, unknown>> : [];
  const seen = new Set<string>();
  return rows.flatMap((row): Place[] => {
    const result = results.find((item) => item.url === row.url);
    const name = typeof row.name === "string" ? row.name.replace(/\s+/g, " ").trim().slice(0, 100) : "";
    const type = TYPES.find((item) => item === row.type);
    if (!result || !type || name.length < 3) return [];
    const host = new URL(result.url).hostname.replace(/^www\./, "");
    const haystack = new Set(words(`${result.title} ${result.snippet ?? ""} ${host.replace(/\./g, " ")}`));
    const named = words(name);
    const key = `${host}|${type === "group" || type === "forum" ? new URL(result.url).pathname : ""}`;
    if ((named.length ? named.filter((word) => haystack.has(word)).length * 2 < named.length : !result.title.includes(name)) || seen.has(key)) return [];
    seen.add(key);
    return [{ name, url: result.url, type, why: typeof row.why === "string" ? row.why.replace(/\s+/g, " ").trim().slice(0, 140) : "" }];
  }).slice(0, 6);
}

async function keyFor(brief: SearchBrief): Promise<string> {
  const raw = `v3|${words(brief.customer).sort().join(" ")}|${brief.countries.length ? [...brief.targets].sort().join(",") : ""}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function findPlaces(tools: Tools, brief: SearchBrief, canSpend: boolean): Promise<Place[]> {
  const key = await keyFor(brief);
  const { data: saved } = await tools.db.from("pmf_source_places").select("places, found_at").eq("cache_key", key).maybeSingle();
  if (saved && Date.now() - Date.parse(saved.found_at) < KEEP_MS) return saved.places as Place[];
  if (!canSpend) return [];
  const where = whereText(brief);
  const lists = await Promise.allSettled(pairQueries(brief.placeQueries.slice(0, 3), brief.countries.length ? brief.targets : [], 3).map(({ query, country }) => tools.web(country ? `${query} ${countryLabel(country)}` : query, 8)));
  if (lists.every((list) => list.status === "rejected")) throw new Error("The web search did not answer");
  const results = lists.flatMap((list) => (list.status === "fulfilled" ? list.value : []));
  if (!results.length) return [];
  const answer = await tools.ask("pmf-discovery-places",
    `From web results, pick up to 6 places where ${brief.customer}${where ? ` in ${where}` : ""} meet each other: professional or trade associations, forums, online groups and events. Best first, and mix the types. Leave out companies that sell to them, blog posts, job boards, courses and directories. type is association, forum, group or event. why says in at most 12 plain words who takes part or what happens there, using only the result text. Never invent member numbers or dates.`,
    `${results.map((item) => `${item.url}\n${item.title}: ${(item.snippet ?? "").slice(0, 300)}`).join("\n\n")}\n\nReturn {"places":[{"name":"","url":"","type":"association","why":""}]}`, 2_000);
  const named = checkPlaces(answer, results);
  // Found on a page about something else: look once for the place's own website, or leave it out.
  let lookups = 0;
  const checked = await Promise.all(named.map(async (place): Promise<Place | null> => {
    // An association is reached through its front page, not an article on it.
    if (isOwnSite(place.name, place.url) && place.type === "association") return { ...place, url: new URL(place.url).origin };
    if (isRightLink(place)) return place;
    if (lookups >= 3) return null;
    lookups += 1;
    const own = (await tools.web(`${place.name} official website`, 5).catch(() => [])).find((item) => isOwnSite(place.name, item.url));
    return own ? { ...place, url: own.url } : null;
  }));
  const places = checked.filter((place, index): place is Place => place !== null && checked.findIndex((other) => other?.url === place.url) === index);
  if (places.length) await tools.db.from("pmf_source_places").upsert({ cache_key: key, places, found_at: new Date().toISOString() });
  return places;
}
