/**
 * People named on their own company's website, found by web search. First the
 * sites that match, in several countries and languages; then code reads them,
 * eight at a time; the AI reads only those where code found nobody.
 */
import { checkLocation, extractContactRoutes, normalizeDomain, parseSitePeople, quoteAppearsIn, teamPageLinks } from "../../../../../src/lib/gtmResearch.ts";
import { countryByCode } from "../../../../../src/lib/researchCountries.ts";
import { companyPages, pagesBlock, readPageCached } from "../../site-pages.ts";
import type { CrawledPage } from "../../site-crawler.ts";
import type { CustomerKind } from "../kinds.ts";
import { scorePerson, type Evidence, type FoundPerson } from "../score.ts";
import { takeTurns } from "../targets.ts";
import { webQueries, whereText } from "../brief.ts";
import { jobInEnglish, readNames } from "../owner-names.ts";
import { readSite } from "../read-sites.ts";
import type { Source, SourceResult } from "../tools.ts";

// Two at a time: question and answer together must stay under the 8,000 tokens a minute of the free backup (Groq).
export const SITES_PER_STEP = 2;
export const MAX_SITES = 32;
const SITES_BY_CODE = 8;
/** Each AI reading may wait half a minute on the free plan, so only the best few get one. */
const MAX_SITES_BY_AI = 10;

/** Lists, shops, news and networks: pages about companies, not a company's own site. */
const NOT_A_COMPANY = /(^|\.)(linkedin|facebook|instagram|twitter|x|youtube|tiktok|pinterest|reddit|quora|medium|substack|wikipedia|yelp|tripadvisor|trustpilot|glassdoor|indeed|crunchbase|bloomberg|forbes|theguardian|bbc|nytimes|amazon|ebay|etsy|google|apple|microsoft|github|eventbrite|meetup|yell|yellowpages|clutch|g2|capterra|producthunt|zoominfo|apollo|rocketreach|dnb|opencorporates|companieshouse|slideshare|issuu|scribd)\.[a-z.]{2,8}$/i;
const PUBLIC_BODY = /\.(gov|edu|mil|ac|gob|gouv)(\.[a-z]{2})?$/i;
export const isCompanySite = (domain: string) => !NOT_A_COMPANY.test(domain) && !PUBLIC_BODY.test(domain);

const OWNER = /\b(owner|co-?owner|founder|co-?founder|proprietor|managing director|director|principal|partner|dueñ[oa]|propietari[oa]|fundador[a]?|inhaber(in)?|geschäftsführer(in)?|gérante?|propriétaire|fondat(eur|rice)|titolare|proprietari[oa]|eigenaar|eigenaresse)\b/i;
const NOT_THE_ROLE = /\b(former|ex-|retired|assistant to|intern|student|ambassador|advis(e|o)r)\b/i;
const STOP = new Set(["and", "the", "of", "for", "in", "at", "a", "an", "small", "independent", "local", "medium", "business", "company", "companies", "people", "who", "with"]);
const stems = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !STOP.has(word)).map((word) => word.replace(/(ies|es|s)$/, "").slice(0, 7));

/** Does this job title belong to the customer? Code decides; the AI's opinion is not enough. */
export function titleFits(title: string, roles: readonly string[], kind: CustomerKind): boolean {
  if (NOT_THE_ROLE.test(title)) return false;
  if ((kind === "local_owner" || kind === "founder_creator") && OWNER.test(title)) return true;
  const words = new Set(stems(title));
  return roles.some((role) => {
    const wanted = stems(role);
    return wanted.length > 0 && wanted.filter((word) => words.has(word)).length >= Math.min(2, wanted.length);
  });
}

const STORY_PAGE = /\/[^/]*(our-story|the-story|history|about|who-we-are|meet-|founder|owner|team)[^/]*\/?$/i;
const NOT_STORY = /\/(products?|collections?|blogs?|news|shop|events?|recipes?|services?)\//i;
/** Small sites name their owner on "Our story", which a team-page search misses. */
export function storyLinks(pages: ReadonlyArray<{ url: string; links?: readonly string[] }>, domain: string, limit = 2): string[] {
  const key = (value: string) => value.replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
  const read = new Set(pages.map((page) => key(page.url))), found = new Map<string, string>();
  for (const link of pages.flatMap((page) => page.links ?? [])) {
    if (normalizeDomain(link) !== domain) continue;
    let path: string;
    try { path = new URL(link).pathname; } catch { continue; }
    if (STORY_PAGE.test(path) && !NOT_STORY.test(path) && !read.has(key(link))) found.set(key(link), link.replace(/[?#].*$/, ""));
  }
  return [...found.values()].slice(0, limit);
}

const JOB_WORD = /\b(owners?|co-?owners?|owned by|run by|opened by|started by|set up by|founders?|co-?founders?|founded|proprietors?|directors?|managers?|presidents?|principals?|partners?|propietari[oa]s?|fundador(es|a)?|dueñ[oa]s?|inhaber(in)?|gérante?s?|titolar[ei]|eigenaar)\b/gi;
const WORD = "\\p{Lu}[\\p{L}'’.-]*";
/** "Amy Clough", alone on its line. */
const NAME_LINE = new RegExp(`^(?:(?:Dr|Mr|Mrs|Ms|Prof)\\.? )?${WORD}(?: ${WORD}){1,3}$`, "u");
/** "Amy Clough » President", "Sven – Property Manager". */
const NAME_THEN_JOB = new RegExp(`^${WORD}(?: ${WORD}){0,3}\\s*(?:&raquo;|[»|,:(–—-])`, "u");
const NAME_INLINE = new RegExp(`${WORD} ${WORD}\\W{1,4}(?:${WORD}\\W{1,4}){0,2}$`, "u");
const MENU = /\b(home|about|services?|contact|portal|login|log in|resources?|blog|careers?|team|properties|tenants?|testimonials?|policies|menu|faqs?)\b/i;
/** How likely a job word at this place belongs to a named person: 3 on a team list, 2 in a sentence, 0 in a menu. */
function namedScore(text: string, at: number, word: string): number {
  const start = text.lastIndexOf("\n", at - 1) + 1, stop = text.indexOf("\n", at);
  const line = text.slice(start, stop < 0 ? text.length : stop).trim();
  const previous = text.slice(text.lastIndexOf("\n", Math.max(0, start - 2)) + 1, Math.max(0, start - 1)).trim();
  if (line.length <= 120 && NAME_THEN_JOB.test(line) && !MENU.test(line.slice(0, at - start))) return 3;
  if (line.length <= 90 && NAME_LINE.test(previous) && !MENU.test(previous) && !new RegExp(JOB_WORD.source, "i").test(previous)) return 3;
  if (/ by$/i.test(word)) return 2;
  return !/s$/i.test(word) && NAME_INLINE.test(text.slice(Math.max(start, at - 60), at)) ? 2 : 0;
}
/** The start of a page plus the lines around job words, so a long team page is not cut before the owner. */
export function aroundJobs(text: string, roles: readonly string[], max = 2_200): string {
  if (text.length <= max) return text;
  const spans: Array<[number, number]> = [[0, 400]];
  const roleWords = roles.map((role) => role.toLowerCase()).filter((role) => role.length > 3);
  const lower = text.toLowerCase();
  const found = new Map<number, number>();
  const add = (at: number, word: string, role: boolean) => found.set(at, Math.max(found.get(at) ?? 0, namedScore(text, at, word) * 2 + (role ? 1 : 0)));
  for (const role of roleWords) for (let at = lower.indexOf(role); at >= 0; at = lower.indexOf(role, at + role.length)) add(at, role, true);
  for (const match of text.matchAll(JOB_WORD)) add(match.index ?? 0, match[0], false);
  const hits = [...found].sort((x, y) => y[1] - x[1] || x[0] - y[0]).map(([at]) => at);
  for (const at of hits) spans.push([Math.max(0, at - 100), Math.min(text.length, at + 100)]);
  // The likeliest lines come first, so they survive the limit; then reading order.
  const kept: Array<[number, number]> = [];
  let size = 0;
  for (const span of spans) { if (size + span[1] - span[0] > max) break; kept.push(span); size += span[1] - span[0]; }
  // Whatever room is left goes to the start of the page, where the story is.
  if (kept.length) kept[0] = [0, 400 + Math.max(0, max - size)];
  const merged: Array<[number, number]> = [];
  for (const [from, to] of kept.sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to); else merged.push([from, to]);
  }
  return merged.map(([from, to]) => text.slice(from, to)).join(" … ");
}

// Owning or running it today. "Founded by Carlo in 1987" does not say Carlo is still there.
const OWNS = /\b(owners?|co-?owners?|owned (and run )?by|run by|proprietors?)\b/i;
const LONG_AGO = /\b(1[89]\d\d|former(ly)?|late|original(ly)?|began|begins|used to|retired)\b/i;
/** "Run by Giorgio and Vicky": enough to ask for Giorgio at that shop, when the page says so. */
export function firstNameOwners(raw: unknown, pages: readonly CrawledPage[]): Array<{ firstName: string; title: string; quote: string; sourceUrl: string }> {
  return (Array.isArray(raw) ? raw as Array<Record<string, unknown>> : []).flatMap((row) => {
    const firstName = text(row.firstName, 40), quote = text(row.quote, 300), title = text(row.title, 80);
    if (text(row.lastName, 60) || !/^\p{Lu}\p{Ll}[\p{L}'’-]*$/u.test(firstName) || !OWNER.test(title) || NOT_THE_ROLE.test(title) || !OWNS.test(quote) || LONG_AGO.test(quote)) return [];
    if (!new RegExp(`(^|[^\\p{L}])${firstName}([^\\p{L}]|$)`, "u").test(quote)) return [];
    const page = pages.find((item) => quoteAppearsIn(quote, item.text));
    return page ? [{ firstName, title, quote, sourceUrl: page.url }] : [];
  });
}

export const companies: Source = {
  key: "companies",
  paid: true,
  health: () => Promise.resolve(Boolean(Deno.env.get("TAVILY_API_KEY"))),

  async search(tools, brief, step): Promise<SourceResult> {
    const where = whereText(brief);
    if (step.batch === 0) {
      const results = (await Promise.all(webQueries(brief).map(({ query }) => tools.web(query, 20).catch((error) => {
        console.warn("pmf-discovery company search failed", error instanceof Error ? error.message : error);
        return null;
      }))));
      if (results.every((list) => list === null)) throw new Error("The web search did not answer");
      const seen = new Map<string, { url: string; title: string; snippet?: string }>();
      // Results take turns, so the first country does not use up the room.
      for (const item of takeTurns(results.map((list) => list ?? []), 90)) {
        const domain = normalizeDomain(item.url);
        if (domain && isCompanySite(domain) && !brief.skipSites?.includes(domain) && !seen.has(domain)) seen.set(domain, item);
      }
      if (!seen.size) return { people: [], detail: { sites: [] } };
      const answer = await tools.ask("pmf-discovery-sites",
        `From web results, pick the websites that belong to one organisation of this kind: ${brief.organisation}. ${where ? `Prefer organisations based in ${where}. ` : ""}Leave out directories, marketplaces, magazines, job boards, associations, software vendors and agencies that sell to them. Best match first.`,
        `${[...seen].map(([domain, item]) => `${domain} — ${item.title}: ${(item.snippet ?? "").slice(0, 220)}`).join("\n")}\n\nReturn {"domains":["example.com"]}`, 1_600);
      const picked = (Array.isArray(answer.domains) ? answer.domains : []).map((value) => normalizeDomain(String(value))).filter((domain): domain is string => Boolean(domain && seen.has(domain)));
      const { data: blocked } = await tools.db.from("gtm_suppressions").select("domain").is("email", null).is("profile_url", null).in("domain", picked);
      const hidden = new Set((blocked ?? []).map((row: { domain: string }) => row.domain));
      const sites = [...new Set(picked)].filter((domain) => !hidden.has(domain)).slice(0, MAX_SITES);
      return { people: [], detail: { sites }, state: { sites, titles: Object.fromEntries(sites.map((domain) => [domain, (seen.get(domain)?.title ?? "").slice(0, 120)])), left: [], at: 0, asked: 0 }, more: sites.length > 0 };
    }

    const state = step.detail as { sites?: string[]; titles?: Record<string, string>; left?: string[]; at?: number; asked?: number };
    const sites = state.sites ?? [], left = state.left ?? [], at = state.at ?? 0, asked = state.asked ?? 0;
    if (at < sites.length) {
      const batch = sites.slice(at, at + SITES_BY_CODE);
      const read = await Promise.all(batch.map(async (domain) => {
        const pages = await readSite({ domain, url: `https://${domain}` }).catch(() => [] as CrawledPage[]);
        const title = state.titles?.[domain] ?? "";
        const named = readNames(pages, { roles: brief.roles, business: title }).filter((person) => titleFits(jobInEnglish(person.title), brief.roles, brief.kind) || titleFits(person.title, brief.roles, brief.kind));
        const home = pages[0]?.title || title;
        const people = named.length ? peopleOf(domain, pages, { matches: true, name: nameFrom(home, domain), matchQuote: home, people: named }, brief) : [];
        return { domain, open: pages.length > 0, people: people.filter((person) => scorePerson(person.signals).suggested) };
      }));
      const still = [...left, ...read.filter((item) => item.open && !item.people.length).map((item) => item.domain)];
      return { people: read.flatMap((item) => item.people), detail: { seen: batch, checked: at + batch.length }, state: { ...state, left: still, at: at + batch.length },
        more: at + batch.length < sites.length || still.length > 0 };
    }
    const batch = left.slice(0, SITES_PER_STEP);
    const done = { detail: { checked: sites.length, asked: asked + batch.length }, state: { ...state, left: left.slice(SITES_PER_STEP), asked: asked + batch.length }, more: left.length > SITES_PER_STEP && asked + batch.length < MAX_SITES_BY_AI };
    const read = await Promise.all(batch.map(async (domain) => {
      const { pages } = await companyPages(tools.db, { domain });
      const links = [...new Set([...teamPageLinks(pages, domain, null), ...storyLinks(pages, domain)])].slice(0, 2);
      const extra = (await Promise.all(links.map((url) => readPageCached(tools.db, url)))).flat();
      return { domain, pages: [...extra, ...pages] };
    }));
    const readable = read.filter((item) => item.pages.length);
    if (!readable.length) return { people: [], ...done };
    const answer = await tools.ask("pmf-discovery-people",
      `For each organisation, using only its own pages: say whether it is this kind of organisation: ${brief.organisation}, with a quote that shows it; where it is based, with a quote (an address or a place name); and list the people who work there as: ${brief.roles.join(", ")}. Copy every quote word for word (at most 30 words). A person's quote must contain their name as written and their job, or the words that say they own, run or founded it. List at most 3 people per organisation, the best match first. When only a first name is given for an owner, leave lastName empty. Leave out people from other organisations, customers in testimonials, writers of articles, former staff, and anyone under 18. Never guess a name, a job or a place.`,
      `${readable.map((item) => `### id: ${item.domain}\n${pagesBlock(item.pages.slice(0, 4).map((page) => ({ ...page, text: aroundJobs(page.text, brief.roles, 1_500) })), 1_700)}`).join("\n\n")}\n\nReturn {"organisations":[{"id":"","name":"","matches":true,"matchQuote":"","country":"GB","place":"","placeQuote":"","people":[{"firstName":"","lastName":"","title":"","quote":"","sourceUrl":""}]}]}`, 2_200);
    const entries = Array.isArray(answer.organisations) ? answer.organisations as Array<Record<string, unknown>> : [];
    const people = readable.flatMap((item) => {
      const entry = entries.find((candidate) => normalizeDomain(String(candidate?.id ?? "")) === item.domain);
      return entry ? peopleOf(item.domain, item.pages, entry, brief) : [];
    });
    // Counts only, to see at which stage people are lost.
    const pointed = entries.reduce((sum, entry) => sum + (Array.isArray(entry?.people) ? entry.people.length : 0), 0);
    return { people, ...done, detail: { ...done.detail, read: readable.length, answered: entries.length, wrongKind: entries.filter((entry) => entry?.matches === false).length, pointed, named: people.length } };
  },
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "Reyes Fine Foods | Home" is Reyes Fine Foods. */
const nameFrom = (title: string, domain: string) => title.split(/\s[|–—-]\s|\s*[|•]\s*/).map((part) => part.trim()).find((part) => part.length > 2 && !/^(home|welcome|startseite|accueil|inicio)$/i.test(part))?.slice(0, 80) ?? domain;

/** Everything the AI pointed at is checked again on the page before it counts. */
export function peopleOf(domain: string, pages: readonly CrawledPage[], entry: Record<string, unknown>, brief: { roles: string[]; kind: CustomerKind; countries: string[] }): FoundPerson[] {
  if (entry.matches === false) return [];
  const on = (quote: string) => pages.find((page) => quoteAppearsIn(quote, `${page.title}\n${page.description}\n${page.text}`));
  const matchQuote = text(entry.matchQuote, 300);
  const matchPage = on(matchQuote);
  const location = checkLocation({ country: entry.country, quote: entry.placeQuote }, domain, pages, brief.countries);
  const placeQuote = text(entry.placeQuote, 200);
  const placePage = on(placeQuote);
  // A place is only shown when the quote names it.
  const town = text(entry.place, 80);
  const place = town && placePage && placeQuote.toLowerCase().includes(town.split(",")[0].toLowerCase()) ? town : location.country ? countryByCode(location.country)?.name ?? null : null;
  const contact = extractContactRoutes(pages, domain)[0]?.value ?? null;
  const named = parseSitePeople({ people: entry.people }, pages, 6).map((person) => ({ ...person, name: `${person.firstName} ${person.lastName}` }));
  const owners = brief.kind === "local_owner" && !named.length ? firstNameOwners(entry.people, pages).map((person) => ({ ...person, name: person.firstName })) : [];
  const ageRisk = /\b(?:minor|under.?18|teenager|teen|high school|menor de edad|adolescente|(?:[5-9]|1[0-7])[- ](?:years?[- ]old|a[nñ]os))\b/i;
  return [...named, ...owners].filter((person) => !ageRisk.test(person.quote) && titleFits(person.title, brief.roles, brief.kind)).slice(0, 2).map((person): FoundPerson => {
    const evidence: Evidence[] = [{ kind: "role", quote: person.quote, url: person.sourceUrl }];
    if (matchPage) evidence.push({ kind: "organisation", quote: matchQuote, url: matchPage.url });
    if (placePage) evidence.push({ kind: "place", quote: placeQuote, url: placePage.url });
    return {
      source: "company", name: person.name, role: jobInEnglish(person.title), company: text(entry.name, 120) || domain, domain, place,
      profileUrl: person.sourceUrl, permalink: person.sourceUrl, contactRoute: contact, problemQuote: null, evidence,
      signals: {
        role: true, organisation: Boolean(matchPage), problem: null, workaround: false, ageDays: null, checked: true,
        place: !brief.countries.length ? "not_asked" : location.country === null ? "unknown" : location.inScope ? "confirmed" : "elsewhere",
      },
    };
  });
}
