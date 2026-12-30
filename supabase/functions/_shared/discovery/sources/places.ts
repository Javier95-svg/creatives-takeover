/**
 * Where this customer already meets: associations, forums, groups and events.
 * No people are collected. Answers are shared between founders for 30 days,
 * under a scrambled key, because they say nothing about who asked.
 */
import type { Place, PlaceType } from "../kinds.ts";
import { whereText, type SearchBrief } from "../brief.ts";
import type { Tools } from "../tools.ts";

const TYPES: PlaceType[] = ["association", "forum", "group", "event"];
const KEEP_MS = 30 * 86_400_000;
const words = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);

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
  const raw = `${words(brief.customer).sort().join(" ")}|${[...brief.countries].sort().join(",")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function findPlaces(tools: Tools, brief: SearchBrief, canSpend: boolean): Promise<Place[]> {
  const key = await keyFor(brief);
  const { data: saved } = await tools.db.from("pmf_source_places").select("places, found_at").eq("cache_key", key).maybeSingle();
  if (saved && Date.now() - Date.parse(saved.found_at) < KEEP_MS) return saved.places as Place[];
  if (!canSpend) return [];
  const where = whereText(brief);
  const lists = await Promise.allSettled(brief.placeQueries.slice(0, 3).map((query) => tools.web(`${query}${where ? ` ${where}` : ""}`, 8)));
  if (lists.every((list) => list.status === "rejected")) throw new Error("The web search did not answer");
  const results = lists.flatMap((list) => (list.status === "fulfilled" ? list.value : []));
  if (!results.length) return [];
  const answer = await tools.ask("pmf-discovery-places",
    `From web results, pick up to 6 places where ${brief.customer}${where ? ` in ${where}` : ""} meet each other: professional or trade associations, forums, online groups and events. Best first, and mix the types. Leave out companies that sell to them, blog posts, job boards, courses and directories. type is association, forum, group or event. why says in at most 12 plain words who takes part or what happens there, using only the result text. Never invent member numbers or dates.`,
    `${results.map((item) => `${item.url}\n${item.title}: ${(item.snippet ?? "").slice(0, 300)}`).join("\n\n")}\n\nReturn {"places":[{"name":"","url":"","type":"association","why":""}]}`, 1_200);
  const places = checkPlaces(answer, results);
  if (places.length) await tools.db.from("pmf_source_places").upsert({ cache_key: key, places, found_at: new Date().toISOString() });
  return places;
}
