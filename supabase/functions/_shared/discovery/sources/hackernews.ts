/**
 * Comments on Hacker News, through its official public search. Useful only for
 * software people. Every word of a query must match, so queries are two or
 * three words long (a whole sentence finds nothing).
 */
import { quoteAppearsIn } from "../../../../../src/lib/gtmResearch.ts";
import type { Evidence, FoundPerson } from "../score.ts";
import type { Source } from "../tools.ts";

const API = "https://hn.algolia.com/api/v1/search";
const DAY = 86_400;
// Small enough for the free backup service (8,000 tokens a minute).
const MAX_READ = 26;

interface Hit { objectID?: string; author?: string; comment_text?: string | null; created_at_i?: number }
export interface Comment { id: string; author: string; text: string; at: number }

export const stripHtml = (value: string) => value.replace(/<p>/g, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_match, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " })[name as "amp"] ?? " ")
  .replace(/[ \t]+/g, " ").trim();

export function toComments(hits: readonly Hit[]): Comment[] {
  const seen = new Set<string>();
  return hits.flatMap((hit) => {
    const author = String(hit.author ?? "").trim(), text = stripHtml(String(hit.comment_text ?? "")), at = Number(hit.created_at_i) || 0;
    if (!hit.objectID || !author || !at || text.length < 60 || seen.has(author.toLowerCase())) return [];
    seen.add(author.toLowerCase());
    return [{ id: String(hit.objectID), author, text: text.slice(0, 900), at }];
  });
}

const ADVERT = /\b(remote|location|willing to relocate|résumé|resume|technologies)\s*:|\|\s*(full[- ]?time|remote|onsite|hybrid)\b|\bwe(['’]re| are) hiring\b/i;
const AT_WORK = /\b(at work|(my|our) (team|company|job|employer|startup|manager|on-?call|servers?|infra(structure)?|stack|alerts?|customers|clients|codebase|production|pipelines?)|I (work|run|manage|maintain|lead|operate|built|build|deploy)|we (run|use|used|maintain|deploy|have|had|switched|moved|built)|I(['’]m| am) (an?|the) [\w -]{0,30}(engineer|developer|admin|sysadmin|architect|scientist|analyst|sre|devops|cto|founder))\b/i;
/** No job adverts, and writers who speak about their own work first: they are the ones who can be recognised. */
export const worthReading = (comments: readonly Comment[]): Comment[] => {
  const kept = comments.filter((comment) => !ADVERT.test(comment.text));
  return [...kept.filter((comment) => AT_WORK.test(comment.text)), ...kept.filter((comment) => !AT_WORK.test(comment.text))];
};

async function query(words: string): Promise<Hit[]> {
  const params = new URLSearchParams({ query: words.slice(0, 80), tags: "comment", hitsPerPage: "40", numericFilters: `created_at_i>${Math.floor(Date.now() / 1000) - 365 * DAY}` });
  const response = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Hacker News answered ${response.status}`);
  const body = await response.json();
  return Array.isArray(body?.hits) ? body.hits : [];
}

const AGE = /\bI(['’]m| am)( only| just)? (1[0-7]|[5-9])( years? old| yo\b|\b(?=[,.!) ]*(and|but|so|$)))|\b(in|at) (high|middle) school\b/i;
/** Under 18 by their own words: never listed. */
export const soundsUnder18 = (text: string) => AGE.test(text);

/** Everything the AI pointed at is checked again in the comment before it counts. */
export function peopleOf(comments: readonly Comment[], answer: Record<string, unknown>, now = Date.now()): FoundPerson[] {
  const rows = Array.isArray(answer.people) ? answer.people as Array<Record<string, unknown>> : [];
  return rows.flatMap((row): FoundPerson[] => {
    const comment = comments.find((item) => item.id === String(row.id));
    if (!comment || row.isCustomer !== true || row.sells === true || row.under18 !== false || soundsUnder18(comment.text)) return [];
    const found = (value: unknown) => (typeof value === "string" && quoteAppearsIn(value, comment.text) ? value.replace(/\s+/g, " ").trim().slice(0, 300) : null);
    const url = `https://news.ycombinator.com/item?id=${comment.id}`, saidOn = new Date(comment.at * 1000).toISOString().slice(0, 10);
    const roleQuote = found(row.roleQuote), problemQuote = found(row.problemQuote), workaroundQuote = found(row.workaroundQuote);
    const evidence: Evidence[] = [];
    if (roleQuote) evidence.push({ kind: "role", quote: roleQuote, url, saidOn });
    if (problemQuote) evidence.push({ kind: "problem", quote: problemQuote, url, saidOn });
    if (workaroundQuote) evidence.push({ kind: "workaround", quote: workaroundQuote, url, saidOn });
    const problem = !problemQuote ? null : row.problem === "example" ? "example" : "general";
    return [{
      source: "hackernews", name: comment.author, role: roleQuote ? (typeof row.role === "string" ? row.role.trim().slice(0, 120) : null) : null, company: null, domain: null, place: null,
      profileUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(comment.author)}`, permalink: url, contactRoute: url, problemQuote, evidence,
      signals: { role: Boolean(roleQuote), organisation: false, place: "unknown", problem, workaround: Boolean(workaroundQuote), ageDays: Math.max(0, Math.floor((now / 1000 - comment.at) / DAY)), checked: evidence.length > 0 },
    }];
  });
}

export const hackernews: Source = {
  key: "hackernews",
  paid: false,
  async health() { try { await query("test"); return true; } catch { return false; } },
  async search(tools, brief) {
    const lists = await Promise.allSettled(brief.hnQueries.slice(0, 4).map(query));
    if (lists.length && lists.every((list) => list.status === "rejected")) throw new Error("Hacker News did not answer");
    // One from each query in turn, so one broad query does not fill the list.
    const hits = lists.map((list) => (list.status === "fulfilled" ? list.value : []));
    const mixed = Array.from({ length: Math.max(0, ...hits.map((list) => list.length)) }, (_, index) => hits.flatMap((list) => list[index] ?? [])).flat();
    const comments = worthReading(toComments(mixed)).slice(0, MAX_READ);
    if (!comments.length) return { people: [], detail: { read: 0 } };
    const answer = await tools.ask("pmf-discovery-comments",
      `You read public comments and pick the writers who are ${brief.customer}, or who do that work under another job title. isCustomer is true only when the comment itself, in the first person, says or clearly shows that the writer does this work now ("our on-call rotation", "I run the servers at my company"); roleQuote is that sentence. An opinion about the topic is not enough. problem is "example" when they tell about a time they had to deal with "${brief.topic}" (${brief.problem}), "general" when they only remark on it, "none" otherwise; problemQuote is their sentence about it. workaroundQuote: where they say they are unhappy with what they use, or built their own way around it. sells is true for vendors, recruiters and people promoting a product. under18 is true if they say they are under 18. Copy quotes word for word, at most 40 words, or leave them empty. Leave out writers who are not a match.`,
      `${comments.map((comment) => `### id: ${comment.id}\n${comment.text.slice(0, 600)}`).join("\n\n")}\n\nReturn {"people":[{"id":"","isCustomer":true,"role":"","roleQuote":"","problem":"example|general|none","problemQuote":"","workaroundQuote":"","sells":false,"under18":false}]}`, 2_800);
    return { people: peopleOf(comments, answer), detail: { read: comments.length, judged: Array.isArray(answer.people) ? answer.people.length : 0 } };
  },
};
