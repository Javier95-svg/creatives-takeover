/**
 * Who to write to at one organisation, from its own pages. Code reads the
 * staff pages first (free, and the quote is the page's own line); one web
 * search on the organisation's own address finds a staff page its menu hides;
 * the AI reads only what is left.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { isPartOfLargerInstitution, normalizeDomain, parseSitePeople, pickSitePeople, registrableDomain, titleMatch, type SitePerson } from "../../../src/lib/gtmResearch.ts";
import type { CrawledPage } from "./site-crawler.ts";
import { companyPages, readPageCached, urlKey } from "./site-pages.ts";
import { jobInEnglish, namePages, readNames } from "./discovery/owner-names.ts";
import { numberOn, registerCountry, registeredPerson } from "./discovery/registers.ts";
import { aroundJobs, readStaff, staffPages } from "./discovery/staff-names.ts";

export interface PeopleTarget { id: string; name: string; domain: string; url?: string; roles: string[] }
export interface PeopleFound { people: SitePerson[]; by: "code" | "register" | "search" | "ai" | null }
export interface PeopleTools {
  /** Result addresses for a query. Null when there is no search left to spend. */
  search: ((query: string) => Promise<string[]>) | null;
  ask: (system: string, prompt: string) => Promise<Array<Record<string, unknown>>>;
}

/** Only these roles make an owner or founder the right person. */
const RUNS_IT = /\b(?:owner|founder|co-?founder|partner|chief|ceo|cto|coo|principal|proprietor|president|managing)s?\b/i;

/** The same area in other words: a "Head of Enterprise" runs what others call entrepreneurship. */
const AREA = /entrepreneur|enterprise|start-?up|innovation|incubat|accelerat|venture|founder/i;
export const inTheArea = (title: string, roles: readonly string[]) => titleMatch(title, roles).specific > 0 || (AREA.test(title) && roles.some((role) => AREA.test(role)));

/** Who the official register says runs it: only when the founder wants whoever runs the business, and it prints its own number. */
const RUNS_BUSINESS = /\b(?:owner|founder|co-?founder|proprietor|managing|ceo|principal|director)s?\b/i;
export function hasRegisterEntry(pages: readonly CrawledPage[], target: PeopleTarget): string | null {
  if (!target.roles.some((role) => RUNS_BUSINESS.test(role)) || isPartOfLargerInstitution(target.domain, target.url)) return null;
  const country = registerCountry(target.domain, pages);
  return country && numberOn(pages, country) ? country : null;
}
async function fromRegister(pages: readonly CrawledPage[], target: PeopleTarget): Promise<SitePerson[]> {
  const country = hasRegisterEntry(pages, target);
  const person = country ? await registeredPerson({ name: target.name, city: "", country }, pages).catch(() => null) : null;
  return person ? [person] : [];
}

function allNames(pages: readonly CrawledPage[], target: PeopleTarget): SitePerson[] {
  const owners = target.roles.some((role) => RUNS_IT.test(role));
  const listed = readStaff(pages, target.name, { owners });
  const seen = new Set(listed.map((person) => person.lastName.toLowerCase()));
  const named = readNames(pages, { roles: target.roles, owners, business: target.name })
    .filter((person) => !seen.has(person.lastName.toLowerCase()))
    .map(({ firstName, lastName, title, quote, sourceUrl }): SitePerson => ({ firstName, lastName, title: jobInEnglish(title), quote, sourceUrl }));
  return [...listed, ...named];
}
export const namesByCode = (pages: readonly CrawledPage[], target: PeopleTarget) => pickSitePeople(allNames(pages, target), target.roles, target.name);

/** The organisation's pages and its staff pages, which are often two clicks away. */
async function pagesOf(db: SupabaseClient, target: PeopleTarget): Promise<CrawledPage[]> {
  const { pages } = await companyPages(db, { domain: target.domain, ...(target.url ? { url: target.url } : {}) });
  for (const limit of [3, 2]) {
    const next = staffPages(pages, normalizeDomain(pages[0]?.url ?? "") ?? target.domain, target.url, limit);
    if (!next.length) break;
    pages.push(...(await Promise.all(next.map((url) => readPageCached(db, url)))).flat());
  }
  // An owner is often named only on the legal page.
  if (target.roles.some((role) => RUNS_IT.test(role)) && !target.url) {
    pages.push(...(await Promise.all(namePages(pages, 2).map((url) => readPageCached(db, url)))).flat());
  }
  return pages;
}

/** A page the search found is used only on the organisation's own address, and inside a larger site only when it is about this organisation. */
export function ownResults(urls: readonly string[], target: PeopleTarget, read: readonly string[]): string[] {
  const own = registrableDomain(target.domain), known = new Set(read.map(urlKey));
  return [...new Set(urls)].filter((url) => {
    const host = normalizeDomain(url);
    return Boolean(host) && registrableDomain(host!) === own && !known.has(urlKey(url)) && !/\.(pdf|docx?|pptx?)$/i.test(url) && !/\/(news|blogs?|events?|stories|jobs?|vacanc)/i.test(url);
  }).slice(0, 3);
}
/** A program on a page or subdomain of a larger site, not a site of its own. */
const insideLarger = (target: PeopleTarget) => isPartOfLargerInstitution(target.domain, target.url);
const isAbout = (page: CrawledPage, target: PeopleTarget) => {
  const text = `${page.title} ${page.text}`.toLowerCase();
  return !insideLarger(target) || text.includes(target.name.toLowerCase()) || text.includes(target.name.toLowerCase().replace(/^the /, "").split(/ (?:at|of|for|-|–) /)[0]);
};

export async function findCompanyPeople(db: SupabaseClient, targets: readonly PeopleTarget[], tools: PeopleTools): Promise<Map<string, PeopleFound>> {
  const result = new Map<string, PeopleFound>();
  const gathered = await Promise.all(targets.map(async (target) => {
    const pages = await pagesOf(db, target).catch(() => [] as CrawledPage[]);
    let people = namesByCode(pages, target);
    if (!people.length) {
      people = await fromRegister(pages, target);
      if (people.length) { result.set(target.id, { people, by: "register" }); return { target, pages }; }
    }
    if (people.length || !tools.search) { result.set(target.id, { people, by: people.length ? "code" : null }); return { target, pages }; }
    const urls = await tools.search(`${target.name} ${target.domain} team staff ${target.roles[0] ?? "director"}`).catch(() => [] as string[]);
    const extra = (await Promise.all(ownResults(urls, target, pages.map((page) => page.url)).map((url) => readPageCached(db, url).catch(() => [] as CrawledPage[])))).flat()
      .filter((page) => isAbout(page, target));
    // On a whole university's pages the title must name the area, not just "Director".
    people = insideLarger(target) ? pickSitePeople(allNames(extra, target).filter((person) => inTheArea(person.title, target.roles)), target.roles, target.name) : namesByCode(extra, target);
    result.set(target.id, { people, by: people.length ? "search" : null });
    return { target, pages: [...extra, ...pages] };
  }));
  const left = gathered.filter((item) => item.pages.length && !result.get(item.target.id)?.people.length);
  if (!left.length) return result;
  let answers: Array<Record<string, unknown>> = [];
  try {
    answers = await tools.ask(
      "From each organisation's own web pages, list the people who work there, with their job title. Include only people named on the pages given. For each, copy into quote, word for word from one page (at most 30 words), the text that shows their name and their title, and give that page's URL as sourceUrl. Leave out students, alumni, mentors, coaches, investors, founders of companies the organisation supports, speakers, jury members, advisory board members, people quoted in testimonials or news, and people from other organisations. Never guess a name or a title.",
      `${left.map(({ target, pages }) => `### id: ${target.id} — ${target.name} (${target.domain})\n${pages.slice().sort((a, b) => staffScore(b) - staffScore(a)).slice(0, 4).map((page) => `URL: ${page.url}\n${aroundJobs(page.text, 1_500)}`).join("\n\n")}`).join("\n\n")}\n\nReturn JSON only: {"companies":[{"id":"","people":[{"firstName":"","lastName":"","title":"","quote":"","sourceUrl":""}]}]}`,
    );
  } catch (error) {
    // Names are a bonus on top of the companies: a failed read never stops the run.
    console.warn("gtm-research-people: no answer", error instanceof Error ? error.message : error);
  }
  for (const { target, pages } of left) {
    const entry = answers.find((answer) => answer.id === target.id) ?? answers.find((answer) => normalizeDomain(String(answer.domain ?? "")) === target.domain);
    const people = pickSitePeople(parseSitePeople({ people: entry?.people }, pages), target.roles, target.name);
    if (people.length) result.set(target.id, { people, by: "ai" });
  }
  return result;
}
const staffScore = (page: CrawledPage) => (/(team|staff|people|leadership)/i.test(page.url) ? 2 : /(about|contact)/i.test(page.url) ? 1 : 0);
