/**
 * Reads many small business websites at once and names who runs them. Code
 * reads first; the AI is asked only about the sites where code found nobody,
 * and only when the list is not full yet.
 */
import { extractContactDetails, extractContactRoutes } from "../../../../src/lib/gtmResearch.ts";
import { countryByCode } from "../../../../src/lib/researchCountries.ts";
import { crawlSite, type CrawledPage } from "../site-crawler.ts";
import { businessType } from "./business-types.ts";
import type { ListedBusiness } from "./business-lists.ts";
import { isOwnPage, jobInEnglish, namePages, readNames, type NamedPerson } from "./owner-names.ts";
import { norwayRunsIt } from "./registers.ts";
import type { CustomerKind } from "./kinds.ts";
import type { Evidence, FoundPerson } from "./score.ts";

/** Thirty at a time: about 7 ms of processor time each, far under the limit of one call. */
export const SITES_AT_ONCE = 30;
/** One slow website must not hold up the others. */
const SITE_DEADLINE_MS = 7_000;
const KEEP_TEXT = 9_000;

export async function readSite(business: Pick<ListedBusiness, "url" | "domain">): Promise<CrawledPage[]> {
  let home: CrawledPage[] = [], timer: ReturnType<typeof setTimeout> | undefined;
  // Out of time: whatever the home page says is still used.
  const late = new Promise<CrawledPage[]>((resolve) => { timer = setTimeout(() => resolve(home), SITE_DEADLINE_MS); });
  const crawl = crawlSite(business.url, { maxPages: 4, timeoutMs: 4_500, robotsTimeoutMs: 2_500, pick: (page) => { home = [page]; return namePages([page]); } }).then((result) => result.pages);
  const pages = await Promise.race([crawl, late]).finally(() => clearTimeout(timer));
  return pages.map((page) => ({ ...page, text: page.text.slice(0, KEEP_TEXT) }));
}

const lineWith = (pages: readonly CrawledPage[], word: string) => {
  if (word.length < 3) return null;
  for (const page of pages) {
    const at = page.text.toLowerCase().indexOf(word.toLowerCase());
    if (at < 0) continue;
    const start = Math.max(page.text.lastIndexOf("\n", at) + 1, at - 60), stop = page.text.indexOf("\n", at);
    const quote = page.text.slice(start, Math.min(stop < 0 ? page.text.length : stop, at + 80)).replace(/\s+/g, " ").trim();
    if (quote.length >= 8) return { quote: quote.slice(0, 180), url: page.url };
  }
  return null;
};

/** An owner search may ask for "florist" too, but that word is on every page of a flower shop. */
const RUNS = /owner|founder|principal|director|proprietor|patron|partner|inhaber|betreiber|geschäftsf|gérant|propri|propiet|dueñ|titular|titolare|fundador|fondat|eigenaar|daglig|innehav|ägare|ejer|właściciel|majitel/i;

/** The people one website names, as the search saves them. One at most. */
export function peopleAt(business: ListedBusiness, pages: readonly CrawledPage[], brief: { roles: readonly string[]; kind: CustomerKind }, fits: (title: string) => boolean): FoundPerson[] {
  if (!pages.length || !isOwnPage(business.name, business.domain, pages, business.url)) return [];
  const runsIt = brief.kind === "local_owner" || brief.kind === "founder_creator";
  return foundAt(business, pages, readNames(pages, { roles: runsIt ? brief.roles.filter((role) => RUNS.test(role)) : brief.roles, site: runsIt, business: business.name })
    .map((person) => ({ ...person, job: jobInEnglish(person.title) }))
    .filter((person) => (runsIt && person.rank < 4) || fits(person.job) || fits(person.title)));
}

function foundAt(business: ListedBusiness, pages: readonly CrawledPage[], named: ReadonlyArray<NamedPerson & { job: string }>): FoundPerson[] {
  if (!named.length) return [];
  const label = businessType(business.type)?.label ?? "businesses";
  const country = countryByCode(business.country)?.name ?? business.country;
  const where = [business.city, country].filter(Boolean).join(", ");
  const town = lineWith(pages, business.city);
  const contact = extractContactRoutes(pages, business.domain)[0]?.value ?? null;
  const phone = business.phone || (extractContactDetails(pages, business.domain, business.country).phones[0]?.value ?? "");
  // Unasked email to a business can break the law in Germany and Austria, so the phone comes first there.
  const route = (["DE", "AT"].includes(business.country) ? phone || contact : contact || phone) || null;
  // One person per business: twenty people should be twenty businesses.
  return named.slice(0, 1).map((person): FoundPerson => {
    const evidence: Evidence[] = [
      { kind: "role", quote: person.quote, url: person.sourceUrl },
      { kind: "organisation", quote: `Listed under ${label} in ${where} (open business list)`, url: business.url },
      { kind: "place", quote: town?.quote ?? `${where} (open business list)`, url: town?.url ?? business.url },
    ];
    return {
      source: "company", name: `${person.firstName} ${person.lastName}`, role: person.job, company: business.name, domain: business.domain, place: where,
      profileUrl: person.sourceUrl, permalink: person.sourceUrl, contactRoute: route, problemQuote: null, evidence,
      signals: { role: true, organisation: true, problem: null, workaround: false, ageDays: null, checked: true, place: "confirmed" },
    };
  });
}

export interface SitesRead { people: FoundPerson[]; opened: string[]; /** Opened, but code found nobody. */ unnamed: string[] }
export async function readSites(businesses: readonly ListedBusiness[], brief: { roles: readonly string[]; kind: CustomerKind }, fits: (title: string) => boolean): Promise<SitesRead> {
  const read = await Promise.all(businesses.map(async (business) => {
    // A website that fails is normal; a fault in our own reading must be seen, not counted as "nobody".
    const pages = await readSite(business).catch(() => [] as CrawledPage[]);
    const people = peopleAt(business, pages, brief, fits);
    if (people.length || !pages.length || business.country !== "NO" || !(brief.kind === "local_owner" || brief.kind === "founder_creator")) return { business, pages, people };
    const person = await norwayRunsIt(business).catch(() => null);
    return { business, pages, people: person ? foundAt(business, pages, [{ ...person, job: person.title, rank: 1 }]) : [] };
  }));
  return {
    people: read.flatMap((item) => item.people), opened: read.filter((item) => item.pages.length).map((item) => item.business.domain),
    unnamed: read.filter((item) => item.pages.length && !item.people.length).map((item) => item.business.domain),
  };
}
