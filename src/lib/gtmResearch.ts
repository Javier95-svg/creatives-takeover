/**
 * GTM Strategist research agent: the rules shared by the app and the edge
 * functions (docs/gtm-research-agent-plan.md). Everything here is pure and
 * import-free so node tests and Deno load the same file.
 *
 * The agent finds companies, not people: contact routes are company-level
 * (a contact page or an address the company publishes for enquiries).
 */

import { cleanCountryCodes, countriesInText, countryByCode, countryFromDomain, describeCountries } from './researchCountries.ts';
import { toE164 } from './phoneNumbers.ts';

export type ResearchRunStatus = 'analyzing' | 'needs_review' | 'queued' | 'running' | 'partial' | 'completed' | 'failed' | 'cancelled';
export type ResearchStepKey = 'read_site' | 'understand_business' | 'find_competitors' | 'propose_segments'
  | 'discover_companies' | 'qualify_companies' | 'find_signals' | 'find_people' | 'draft_outreach' | 'finalize';
/**
 * initial: a full run after the founder confirms a segment (also a second
 * segment started from an earlier analysis). The rest add companies to an
 * initial run: more (+10, same search), similar (seeded from companies the
 * founder shortlisted), rerun (free, once, after most results were rejected
 * with a reason), refresh (the weekly check for new companies).
 */
export type ResearchRunKind = 'initial' | 'more' | 'similar' | 'rerun' | 'refresh';
export type ResearchStepStatus = 'queued' | 'running' | 'done' | 'partial' | 'failed' | 'skipped';
export type FitTier = 'A' | 'B' | 'C';
export type Verdict = 'met' | 'not_met' | 'unknown';

/** A claim about the founder's business, with the page it came from. */
export interface SourcedClaim { text: string; sourceUrl: string | null }

export interface BusinessProfile {
  name: string;
  offering: SourcedClaim;
  audience: SourcedClaim;
  valueProposition: SourcedClaim;
  industry: string;
  businessModel: string;
  pricing: SourcedClaim | null;
  proof: SourcedClaim[];
  geography: string;
  languages: string[];
  /** Where the founder's own ICP, PMF or project context changed or confirmed the reading. */
  contextNotes: string[];
}

export interface SegmentCriterion { id: string; label: string; mustHave: boolean }

export interface Segment {
  id: string;
  name: string;
  pain: string;
  criteria: SegmentCriterion[];
  /** Free-text place from the model; the countries below are what research enforces. */
  geography: string;
  /**
   * ISO country codes the founder chose. Empty means any country. Research
   * searches across them and keeps only organisations whose location is
   * confirmed in one of them.
   */
  countries: string[];
  sizeBand: string;
  roles: string[];
  examples: string[];
  /**
   * Kinds of organisation that look similar but are not this segment (a
   * licensing office for a startup-program segment). Older segments have
   * none and use defaultExcludedKinds.
   */
  excludedKinds?: OrganisationKind[];
}

// ---- What kind of organisation it is (Phase 2, 2026-11-30 audit) -----------------------------

export const ORGANISATION_KINDS = ['company', 'program', 'agency', 'association', 'whole_institution', 'tech_transfer', 'research_facility', 'careers_service', 'admissions', 'other'] as const;
export type OrganisationKind = (typeof ORGANISATION_KINDS)[number];

/** What each kind means, for the prompts. */
export const ORGANISATION_KIND_TEXT: Record<OrganisationKind, string> = {
  company: 'a company or practice selling its own products or services',
  program: 'a program, centre, accelerator, incubator or hub with its own offering (also one inside a university)',
  agency: 'an agency, studio or consultancy serving clients',
  association: 'an association, network, chamber or community organisation',
  whole_institution: 'a whole university, college or institution as such, with no specific program named',
  tech_transfer: 'a technology transfer, licensing or IP commercialisation office',
  research_facility: 'a research institute, lab, building or campus',
  careers_service: 'a careers or employability service',
  admissions: 'admissions, recruitment or a degree course',
  other: 'something else',
};

export function cleanKinds(value: unknown): OrganisationKind[] {
  return Array.isArray(value) ? [...new Set(value.filter((kind): kind is OrganisationKind => (ORGANISATION_KINDS as readonly unknown[]).includes(kind)))] : [];
}

const PROGRAM_SEGMENT = /\b(programs?|programmes?|accelerators?|incubators?|entrepreneurship|venture|startup (centre|center|hub)|innovation (centre|center|hub)|hubs?)\b/i;

/**
 * For a segment saved before excludedKinds existed: a segment of programs
 * (accelerators, incubators, entrepreneurship centres) is never a whole
 * university, a licensing office, a research building, careers or admissions.
 */
export function defaultExcludedKinds(segment: Pick<Segment, 'name' | 'criteria'>): OrganisationKind[] {
  const text = `${segment.name} ${segment.criteria.map((criterion) => criterion.label).join(' ')}`;
  return PROGRAM_SEGMENT.test(text) ? ['whole_institution', 'tech_transfer', 'research_facility', 'careers_service', 'admissions'] : [];
}

/**
 * Whether an organisation is left out for being the wrong kind. The model's
 * judgement counts only with a quote found on its own pages; a whole
 * university also counts when it was reached only through an academic
 * homepage (no program page), which is itself the evidence.
 */
export function excludedByKind(
  kind: OrganisationKind | null, quoteProven: boolean, segment: Pick<Segment, 'name' | 'criteria' | 'excludedKinds'>,
  where: { domain: string; programUrl?: string | null },
): boolean {
  const excluded = segment.excludedKinds?.length ? segment.excludedKinds : defaultExcludedKinds(segment);
  if (!kind || !excluded.includes(kind)) return false;
  if (quoteProven) return true;
  return kind === 'whole_institution' && /(\.edu|\.ac\.[a-z]{2}|\.edu\.[a-z]{2})$/i.test(where.domain) && !hasSpecificPage(where.programUrl);
}

/** True when the organisation was found on a page of its own inside a larger site (not a homepage). */
export function hasSpecificPage(programUrl: string | null | undefined): boolean {
  try { return Boolean(programUrl && new URL(programUrl).pathname.replace(/\/+$/, '')); } catch { return false; }
}

/**
 * A 0-100 score with real spread for ranking (the tier stays the must-have
 * rule): verified must-haves 60, nice-to-haves 15, then what makes it
 * reachable and specific. A unit of a large institution reached only through
 * the institution's homepage loses points: nobody there owns the program.
 */
export function prospectScore(input: {
  verdicts: readonly CriterionVerdict[]; criteria: readonly SegmentCriterion[]; partOfLarger: boolean; specificPage: boolean;
  hasContactRoute: boolean; signals?: number; people?: number;
}): number {
  const byId = new Map(input.verdicts.map((verdict) => [verdict.criterionId, verdict.verdict]));
  const must = input.criteria.filter((criterion) => criterion.mustHave);
  const nice = input.criteria.filter((criterion) => !criterion.mustHave);
  const met = must.filter((criterion) => byId.get(criterion.id) === 'met').length;
  const unknown = must.filter((criterion) => (byId.get(criterion.id) ?? 'unknown') === 'unknown').length;
  const mustShare = must.length ? (met + unknown * 0.35) / must.length : 1;
  const niceShare = nice.length ? nice.filter((criterion) => byId.get(criterion.id) === 'met').length / nice.length : 0;
  let score = mustShare * 60 + niceShare * 15;
  if (!input.partOfLarger || input.specificPage) score += 5;
  if (input.partOfLarger && !input.specificPage) score -= 10;
  if (input.hasContactRoute) score += 5;
  if ((input.signals ?? 0) > 0) score += 5;
  if ((input.people ?? 0) > 0) score += 10;
  return Math.max(1, Math.min(100, Math.round(score)));
}

const orgWords = (name: string) => normaliseText(name).split(' ').filter((word) => word.length > 1 && !['the', 'of', 'and', 'at', 'for', 'der', 'die', 'de', 'la', 'le'].includes(word));

/**
 * Two rows that are the same organisation under different addresses
 * ("Imperial Enterprise" and "Imperial Enterprise Lab"): same main domain and
 * one name inside the other, or nearly the same words. Different programs of
 * one university keep their own rows.
 */
export function sameOrganisation(a: { name: string; domain: string }, b: { name: string; domain: string }): boolean {
  if (a.domain === b.domain) return true;
  const left = orgWords(a.name);
  const right = orgWords(b.name);
  if (!left.length || !right.length) return false;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  const contained = ` ${longer.join(' ')} `.includes(` ${shorter.join(' ')} `);
  if (registrableDomain(a.domain) !== registrableDomain(b.domain)) {
    // Different addresses: only a distinctive multi-word name inside the other
    // ("Imperial Enterprise" / "Imperial Enterprise Lab" at imperial.ac.uk and
    // imperialenterpriselab.com, 2026-11-30 audit). "Acme" / "Acme Labs" stay two.
    return contained && shorter.length >= 2 && shorter.join(' ').length >= 12 && shorter[0] === longer[0];
  }
  if (shorter.join(' ').length >= 6 && contained) return true;
  const shared = shorter.filter((word) => longer.includes(word)).length;
  return shared / new Set([...left, ...right]).size >= 0.8;
}

/** City and region from "Boston, MA" / "Leeds, United Kingdom" style text; the country is kept as its code. */
export function locationParts(location: string | null | undefined, country: string | null | undefined): { city: string | null; region: string | null; countryCode: string | null } {
  const parts = clean(location, 160).split(',').map((part) => part.trim()).filter(Boolean)
    .filter((part) => !countriesInText(part).length && !/^(usa|u\.s\.a?\.?|uk|u\.k\.)$/i.test(part));
  const code = cleanCountryCodes([country])[0] ?? countriesInText(location)[0] ?? null;
  return { city: parts[0] ?? null, region: parts[1] ?? null, countryCode: code };
}

export interface Competitor { name: string; domain: string; why: string }

export interface CriterionVerdict {
  criterionId: string;
  criterion: string;
  verdict: Verdict;
  quote: string | null;
  sourceUrl: string | null;
}

export interface ContactRoute { kind: 'contact_page' | 'generic_email' | 'careers'; value: string; sourceUrl: string }

/**
 * An organisation to check. `url` is the page where it was found when that is
 * more specific than its homepage (a program inside a university site); the
 * check starts there.
 */
export interface Candidate { name: string; domain: string; foundVia: string; url?: string }

/**
 * The list in a model answer: the answer itself when it is a bare array,
 * otherwise the first of `keys` that holds an array.
 */
export function listFrom(raw: unknown, ...keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];
  const value = raw as Record<string, unknown>;
  for (const key of keys) if (Array.isArray(value[key])) return value[key] as unknown[];
  return [];
}

export const ANALYSIS_STEPS: readonly ResearchStepKey[] = ['read_site', 'understand_business', 'find_competitors', 'propose_segments'];
export const RESEARCH_STEPS: readonly ResearchStepKey[] = ['discover_companies', 'qualify_companies', 'find_signals', 'find_people', 'draft_outreach', 'finalize'];

/** What each step is called on the timeline. */
export const STEP_TITLES: Record<ResearchStepKey, string> = {
  read_site: 'Read your website',
  understand_business: 'Understand your business',
  find_competitors: 'Find your competitors',
  propose_segments: 'Propose who to target',
  discover_companies: 'Find companies',
  qualify_companies: 'Check each company',
  find_signals: 'Look for recent news',
  find_people: 'Find the people to contact',
  draft_outreach: 'Write outreach drafts',
  finalize: 'Prepare your results',
};

export const RESEARCH_RUN_CREDITS = 10;
export const MORE_RUN_CREDITS = 5;
export const CONTACT_FIND_CREDITS = 1;
export const QUALIFY_BATCH_SIZE = 5;
export const MAX_CANDIDATES = 60;
/** A 10-query plan plus one wider round of 6 when the first finds too few. */
export const MAX_SEARCHES_PER_RUN = 16;
/** Recent-news searches per run, one per top company (Phase B signals). */
export const MAX_SIGNAL_SEARCHES = 5;
/** Companies a follow-up run (more, similar, refresh) aims to add. */
export const FOLLOW_UP_TARGET = 10;

/**
 * Credits charged when a run ends: the full price from ten qualified
 * companies, otherwise half a credit per company (at least 2), and nothing
 * when none qualified.
 */
export function creditsForRun(qualified: number, listedPrice = RESEARCH_RUN_CREDITS): number {
  const count = Math.max(0, Math.floor(qualified));
  if (count === 0) return 0;
  if (count >= 10) return listedPrice;
  return Math.min(listedPrice, Math.max(2, Math.ceil(count / 2)));
}

/** What a follow-up run that adds companies charges: half a credit each, at most 5, nothing for none. */
export function creditsForFollowUp(qualified: number): number {
  const count = Math.max(0, Math.floor(qualified));
  return count === 0 ? 0 : Math.min(MORE_RUN_CREDITS, Math.ceil(count / 2));
}

/** The listed price and the charge rule for each kind of run. */
export function runPrice(kind: ResearchRunKind): { feature: 'GTM_RESEARCH_RUN' | 'GTM_RESEARCH_MORE' | null; credits: number } {
  if (kind === 'rerun') return { feature: null, credits: 0 };
  if (kind === 'initial') return { feature: 'GTM_RESEARCH_RUN', credits: RESEARCH_RUN_CREDITS };
  return { feature: 'GTM_RESEARCH_MORE', credits: MORE_RUN_CREDITS };
}

export function chargeForRun(kind: ResearchRunKind, qualified: number): number {
  if (kind === 'rerun') return 0;
  return kind === 'initial' ? creditsForRun(qualified) : creditsForFollowUp(qualified);
}

/**
 * The free re-run: offered once per search when the founder rejected at least
 * half of its strong and good fits with a reason ("Looks off").
 */
export function rerunEligible(prospects: ReadonlyArray<{ fit_tier: FitTier; status: string; feedback: { reason?: string } | null }>, alreadyUsed: boolean): boolean {
  if (alreadyUsed) return false;
  const fits = prospects.filter((prospect) => prospect.fit_tier !== 'C');
  if (fits.length < 2) return false;
  const rejected = fits.filter((prospect) => prospect.status === 'dismissed' && prospect.feedback?.reason).length;
  return rejected * 2 >= fits.length;
}

/**
 * What the founder rejected and why, as lines for the next search's prompts
 * (Phase B feedback learning). Most recent first, capped.
 */
export function feedbackLessons(rows: ReadonlyArray<{ domain: string; name?: string | null; feedback: { reason?: string; at?: string } | null }>, limit = 15): string[] {
  return rows
    .filter((row) => row.feedback?.reason)
    .sort((a, b) => String(b.feedback?.at ?? '').localeCompare(String(a.feedback?.at ?? '')))
    .slice(0, limit)
    .map((row) => `${clean(row.name ?? row.domain, 80) || row.domain} (${row.domain}): ${clean(row.feedback?.reason, 60)}`);
}

// ---- Domains ---------------------------------------------------------------

/** "https://www.Acme.co.uk/about" -> "acme.co.uk"; null when it is not a public host name. */
export function normalizeDomain(input: string | null | undefined): string | null {
  let raw = (input ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(raw)) raw = `https://${raw}`;
  let host: string;
  try { host = new URL(raw).hostname; } catch { return null; }
  host = host.replace(/\.$/, '').replace(/^www\d?\./, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || host.includes('..')) return null;
  return host;
}

/**
 * Sites that are never a prospect: social networks, marketplaces, review and
 * data directories, publishers and big platforms. They are useful as places to
 * find companies, not as companies to contact.
 */
const NOT_A_PROSPECT = [
  'linkedin.com', 'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'tiktok.com', 'youtube.com', 'pinterest.com',
  'reddit.com', 'quora.com', 'medium.com', 'substack.com', 'wikipedia.org', 'wikimedia.org', 'github.com', 'gitlab.com',
  'crunchbase.com', 'pitchbook.com', 'g2.com', 'capterra.com', 'getapp.com', 'trustpilot.com', 'producthunt.com',
  'clutch.co', 'goodfirms.co', 'yelp.com', 'tripadvisor.com', 'glassdoor.com', 'indeed.com', 'angel.co', 'wellfound.com',
  'google.com', 'apple.com', 'amazon.com', 'microsoft.com', 'play.google.com', 'apps.apple.com', 'ycombinator.com',
  'forbes.com', 'techcrunch.com', 'businessinsider.com', 'bloomberg.com', 'nytimes.com', 'theguardian.com', 'bbc.co.uk',
  'wordpress.com', 'wix.com', 'squarespace.com', 'shopify.com', 'blogspot.com', 'notion.site', 'canva.com',
  'yellowpages.com', 'bbb.org', 'zoominfo.com', 'apollo.io', 'owler.com', 'similarweb.com', 'statista.com',
];

// Two-label endings under which organisations register their own name.
const SECOND_LEVEL = /\.(co|ac|org|gov|net|com|edu|ltd|plc|sch|nhs|or|ne|go)\.[a-z]{2}$/;

/** The organisation's main domain: "innovate.umd.edu" -> "umd.edu", "cs.ox.ac.uk" -> "ox.ac.uk". Staff email addresses use it. */
export function registrableDomain(domain: string): string {
  const labels = domain.toLowerCase().split('.').filter(Boolean);
  const keep = SECOND_LEVEL.test(`.${labels.slice(-2).join('.')}`) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

// ---- The founder's already-contacted list (Phase 4, 2026-11-30 audit) -------------------------

// Webmail: an address there says nothing about which organisation was contacted.
const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.es', 'hotmail.com', 'hotmail.co.uk', 'hotmail.es', 'outlook.com', 'outlook.es', 'live.com',
  'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.de', 'gmx.net', 'gmx.com', 'web.de', 't-online.de',
  'yandex.com', 'yandex.ru', 'mail.com', 'zoho.com', 'qq.com', '163.com', 'libero.it', 'orange.fr', 'free.fr', 'laposte.net', 'hey.com', 'fastmail.com',
]);

export interface ContactedEntry { kind: 'domain' | 'email'; value: string }

/**
 * Domains and addresses from any CSV or text export (Instantly, a CRM, a
 * spreadsheet): every email address, plus the organisation's main domain for
 * work addresses, plus cells that are a website. Social networks and
 * platforms are never listed as organisations.
 */
export function parseContactedList(text: string, limit = 20_000): ContactedEntry[] {
  const seen = new Set<string>();
  const entries: ContactedEntry[] = [];
  const add = (entry: ContactedEntry) => {
    const key = `${entry.kind}:${entry.value}`;
    if (seen.has(key) || entries.length >= limit) return;
    seen.add(key);
    entries.push(entry);
  };
  const addDomain = (host: string | null) => {
    if (!host || FREE_MAIL.has(host)) return;
    const main = registrableDomain(host);
    if (FREE_MAIL.has(main) || isExcludedDomain(main)) return;
    add({ kind: 'domain', value: main });
  };
  for (const match of text.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) {
    const email = match[0].toLowerCase().replace(/^[._%+-]+/, '');
    if (email.length > 254) continue;
    add({ kind: 'email', value: email });
    addDomain(normalizeDomain(email.split('@')[1]));
  }
  for (const cell of text.split(/[\n\r,;\t"]+/)) {
    const value = cell.trim();
    if (!value || value.includes('@') || /\s/.test(value)) continue;
    if (!/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(value)) continue;
    addDomain(normalizeDomain(value));
  }
  return entries;
}

export function isExcludedDomain(domain: string, alsoExclude: readonly string[] = []): boolean {
  const matches = (blocked: string) => domain === blocked || domain.endsWith(`.${blocked}`);
  return NOT_A_PROSPECT.some(matches) || alsoExclude.some((blocked) => blocked && matches(blocked));
}

/** Unique, valid, non-excluded candidates, in order, at most `limit`. */
export function dedupeCandidates(candidates: readonly Candidate[], exclude: readonly string[], limit = MAX_CANDIDATES): Candidate[] {
  const seen = new Set<string>();
  const result: Candidate[] = [];
  for (const candidate of candidates) {
    const domain = normalizeDomain(candidate.domain);
    if (!domain || seen.has(domain) || isExcludedDomain(domain, exclude)) continue;
    seen.add(domain);
    const url = candidate.url && normalizeDomain(candidate.url) === domain ? candidate.url.slice(0, 500) : undefined;
    result.push({ name: clean(candidate.name, 120) || domain, domain, foundVia: clean(candidate.foundVia, 300), ...(url ? { url } : {}) });
    if (result.length >= limit) break;
  }
  return result;
}

// ---- Evidence ----------------------------------------------------------------

const normaliseText = (value: string) => value.toLowerCase()
  .replace(/[‘’“”"'`]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

/** True when the quote really appears in the page text (ignoring case, punctuation and spacing). */
export function quoteAppearsIn(quote: string | null | undefined, pageText: string): boolean {
  const needle = normaliseText(quote ?? '');
  if (needle.length < 12) return false;
  return normaliseText(pageText).includes(needle);
}

/**
 * Keeps a "met" verdict only when its quote is found on the page it cites;
 * anything else becomes "unknown". The model may judge, but only the page
 * may prove.
 */
export function verifyVerdicts(verdicts: readonly CriterionVerdict[], pages: ReadonlyArray<{ url: string; text: string }>): CriterionVerdict[] {
  return verdicts.map((verdict) => {
    if (verdict.verdict !== 'met') return verdict;
    const page = pages.find((candidate) => candidate.url === verdict.sourceUrl) ?? null;
    const proven = page ? quoteAppearsIn(verdict.quote, page.text) : pages.some((candidate) => quoteAppearsIn(verdict.quote, candidate.text));
    if (!proven) return { ...verdict, verdict: 'unknown', quote: null, sourceUrl: null };
    const source = page ?? pages.find((candidate) => quoteAppearsIn(verdict.quote, candidate.text))!;
    return { ...verdict, sourceUrl: source.url };
  });
}

/**
 * Fit from verified verdicts on the must-have criteria:
 *   - any must-have "not met", or nothing met at all: not a prospect (null)
 *   - A: every must-have met
 *   - B: one must-have unknown, the rest met
 *   - C: more unknowns, at least one met
 * Nice-to-haves only add to the score.
 */
export function scoreFit(verdicts: readonly CriterionVerdict[], criteria: readonly SegmentCriterion[]): { score: number; tier: FitTier } | null {
  const byId = new Map(verdicts.map((verdict) => [verdict.criterionId, verdict.verdict]));
  const must = criteria.filter((criterion) => criterion.mustHave);
  const nice = criteria.filter((criterion) => !criterion.mustHave);
  const mustVerdicts = must.map((criterion) => byId.get(criterion.id) ?? 'unknown');
  if (mustVerdicts.includes('not_met')) return null;
  const met = mustVerdicts.filter((verdict) => verdict === 'met').length;
  const unknown = mustVerdicts.length - met;
  const niceMet = nice.filter((criterion) => byId.get(criterion.id) === 'met').length;
  if (met === 0 && niceMet === 0) return null;
  if (must.length > 0 && met === 0) return null;
  const mustShare = must.length ? (met + unknown * 0.4) / must.length : 1;
  const niceShare = nice.length ? niceMet / nice.length : 0;
  const score = Math.round(Math.min(100, mustShare * 85 + niceShare * 15));
  const tier: FitTier = unknown === 0 ? 'A' : unknown === 1 ? 'B' : 'C';
  return { score, tier };
}

// ---- Where: the founder's countries -------------------------------------------------

export interface LocationCheck {
  /** The country we could confirm, or null. */
  country: string | null;
  /** True when no countries were chosen, or the confirmed country is one of them. */
  inScope: boolean;
  /** Shown with the other criteria when countries were chosen. */
  verdict: CriterionVerdict | null;
}

/**
 * Where an organisation is based, confirmed the same way as every criterion:
 * the model's country counts only when its quote (an address, "City,
 * Country") is on the organisation's own page; otherwise a country web
 * ending (.es, .co.uk) decides. Nothing else is guessed. With countries
 * chosen, an organisation whose country can't be confirmed is out of scope.
 */
export function checkLocation(
  claim: { country?: unknown; quote?: unknown; sourceUrl?: unknown },
  domain: string,
  pages: ReadonlyArray<{ url: string; text: string }>,
  wanted: readonly string[],
): LocationCheck {
  const claimed = cleanCountryCodes([claim.country])[0] ?? null;
  const quote = clean(claim.quote, 200) || null;
  const quotePage = quote ? pages.find((page) => quoteAppearsIn(quote, page.text)) ?? null : null;
  const fromQuote = quotePage ? (countriesInText(quote)[0] ?? claimed) : null;
  const fromDomain = countryFromDomain(domain);
  const country = fromQuote ?? fromDomain;
  const inScope = !wanted.length || (country !== null && wanted.includes(country));
  if (!wanted.length) return { country, inScope, verdict: null };
  const evidence = fromQuote
    ? { quote, sourceUrl: typeof claim.sourceUrl === 'string' && pages.some((page) => page.url === claim.sourceUrl) ? claim.sourceUrl : quotePage!.url }
    : fromDomain ? { quote: `Website address ends in .${domain.split('.').pop()} (${countryByCode(fromDomain)?.name})`, sourceUrl: `https://${domain}` } : { quote: null, sourceUrl: null };
  return {
    country,
    inScope,
    verdict: {
      criterionId: 'where', criterion: `Based in ${describeCountries(wanted)}`,
      verdict: inScope ? 'met' : country ? 'not_met' : 'unknown', ...evidence,
    },
  };
}

// ---- Model output validation ---------------------------------------------------

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanList(value: unknown, maxItems: number, maxLength: number): string[] {
  return Array.isArray(value) ? value.map((item) => clean(item, maxLength)).filter(Boolean).slice(0, maxItems) : [];
}

function claim(value: unknown, allowedUrls: ReadonlySet<string>, max = 400): SourcedClaim | null {
  if (!value || typeof value !== 'object') return null;
  const { text, sourceUrl } = value as Record<string, unknown>;
  const body = clean(text, max);
  if (!body) return null;
  return { text: body, sourceUrl: typeof sourceUrl === 'string' && allowedUrls.has(sourceUrl) ? sourceUrl : null };
}

/** The business profile from the model; source URLs must be pages we actually read. */
export function parseBusinessProfile(raw: unknown, allowedUrls: ReadonlySet<string>): BusinessProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const offering = claim(value.offering, allowedUrls);
  const audience = claim(value.audience, allowedUrls);
  const valueProposition = claim(value.valueProposition, allowedUrls);
  if (!offering || !audience || !valueProposition) return null;
  return {
    name: clean(value.name, 120) || 'Your business',
    offering, audience, valueProposition,
    industry: clean(value.industry, 120),
    businessModel: clean(value.businessModel, 80),
    pricing: claim(value.pricing, allowedUrls, 240),
    proof: (Array.isArray(value.proof) ? value.proof : []).map((item) => claim(item, allowedUrls, 240)).filter((item): item is SourcedClaim => Boolean(item)).slice(0, 5),
    geography: clean(value.geography, 120),
    languages: cleanList(value.languages, 5, 20),
    // Internal ids (a project's UUID) mean nothing to the founder.
    contextNotes: cleanList(value.contextNotes, 5, 240).filter((note) => !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\bproject id\b/i.test(note)),
  };
}

export function parseCompetitors(raw: unknown, ownDomain: string | null): Competitor[] {
  const list = listFrom(raw, 'competitors', 'companies');
  const seen = new Set<string>();
  const result: Competitor[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const domain = normalizeDomain(String((item as Record<string, unknown>).domain ?? ''));
    if (!domain || domain === ownDomain || seen.has(domain) || isExcludedDomain(domain)) continue;
    seen.add(domain);
    result.push({ name: clean((item as Record<string, unknown>).name, 120) || domain, domain, why: clean((item as Record<string, unknown>).why, 240) });
    if (result.length >= 10) break;
  }
  return result;
}

const slug = (value: string, fallback: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;

const LOCATION_CRITERION = /^(located|based|headquartered|operates|operating|situated)\b.*\b(in|globally|worldwide|internationally)\b/i;

export function parseSegments(raw: unknown): Segment[] {
  // Models sometimes answer with a bare array or a different top-level key.
  const container = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const list = Array.isArray(raw) ? raw
    : (['segments', 'groups', 'targetSegments', 'targets'].map((key) => container[key]).find(Array.isArray) as unknown[] | undefined) ?? [];
  return list.flatMap((item, index): Segment[] => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const name = clean(value.name ?? value.title ?? value.segment, 100);
    // Location is the "Where" filter, not a criterion: a criterion such as
    // "Located in Spain" moves its countries to the filter and is dropped.
    const placesFromCriteria: string[] = [];
    const criteria = (Array.isArray(value.criteria) ? value.criteria : []).flatMap((criterion): SegmentCriterion[] => {
      const label = typeof criterion === 'string' ? clean(criterion, 160)
        : criterion && typeof criterion === 'object' ? clean((criterion as Record<string, unknown>).label, 160) : '';
      if (!label) return [];
      if (LOCATION_CRITERION.test(label)) { placesFromCriteria.push(...countriesInText(label)); return []; }
      const mustHave = criterion && typeof criterion === 'object' ? (criterion as Record<string, unknown>).mustHave !== false : true;
      return [{ id: '', label, mustHave }];
    }).slice(0, 6).map((criterion, criterionIndex) => ({ ...criterion, id: `c${criterionIndex + 1}` }));
    if (!name || criteria.filter((criterion) => criterion.mustHave).length === 0) return [];
    // A countries list given explicitly (the founder's pick, even an empty
    // "any country") wins; otherwise countries are read from the place text.
    const explicit = Array.isArray(value.countries) && (value.countries.length > 0 || value.countriesChosen === true);
    const countries = explicit
      ? cleanCountryCodes(value.countries)
      : cleanCountryCodes([...countriesInText(clean(value.geography, 120)), ...placesFromCriteria]);
    return [{
      id: slug(name, `segment-${index + 1}`),
      name,
      pain: clean(value.pain, 300),
      criteria,
      geography: describeCountries(countries),
      countries,
      sizeBand: clean(value.sizeBand, 60),
      roles: cleanList(value.roles, 4, 60),
      examples: cleanList(value.examples, 3, 120),
      ...(Array.isArray(value.excludedKinds) ? { excludedKinds: cleanKinds(value.excludedKinds) } : {}),
    }];
  }).slice(0, 3);
}

/** A segment as edited by the founder: same validation, ids renumbered, their country pick kept as is (empty = any country). */
export function sanitizeSegment(raw: unknown): Segment | null {
  const value = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>), countriesChosen: true } : raw;
  return parseSegments({ segments: [value] })[0] ?? null;
}

export function parseCandidates(raw: unknown, foundVia: string): Candidate[] {
  return listFrom(raw, 'companies', 'organisations', 'organizations', 'results').flatMap((item): Candidate[] => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const domain = normalizeDomain(clean(value.domain ?? value.website ?? value.url, 200));
    if (!domain) return [];
    const page = clean(value.url ?? value.page, 500);
    // The phrase from the results that shows what the organisation is, when given.
    return [{ name: clean(value.name, 120) || domain, domain, foundVia: clean(value.evidence, 300) || foundVia,
      ...(page && /^https?:\/\//i.test(page) ? { url: page } : {}) }];
  });
}

export function parseVerdicts(raw: unknown, criteria: readonly SegmentCriterion[]): CriterionVerdict[] {
  const list = listFrom(raw, 'verdicts', 'criteria');
  return criteria.map((criterion) => {
    const found = list.find((item) => item && typeof item === 'object' && (item as Record<string, unknown>).criterionId === criterion.id) as Record<string, unknown> | undefined;
    const verdict: Verdict = found && ['met', 'not_met', 'unknown'].includes(String(found.verdict)) ? found.verdict as Verdict : 'unknown';
    return {
      criterionId: criterion.id,
      criterion: criterion.label,
      verdict,
      quote: clean(found?.quote, 300) || null,
      sourceUrl: typeof found?.sourceUrl === 'string' ? found.sourceUrl : null,
    };
  });
}

export function parseDraft(raw: unknown): { subject: string; body: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const subject = clean((raw as Record<string, unknown>).subject, 120);
  const body = typeof (raw as Record<string, unknown>).body === 'string'
    ? ((raw as Record<string, unknown>).body as string).replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000) : '';
  if (!subject || body.length < 40) return null;
  return { subject, body };
}

// ---- Contact routes (company-level only) ---------------------------------------

const PERSONAL_EMAIL = /^(?!info|hello|contact|sales|support|team|office|admin|enquiries|enquiry|inquiries|hi|press|partners|partnerships|business|bookings|reservations|help|careers|jobs)[a-z]+[._-]?[a-z]*@/i;

// Inboxes for recruiting, admissions and housekeeping: they reach HR or a
// robot, never someone who buys (2026-11-30 audit: careers@, jobs@).
const NOT_A_SALES_INBOX = new Set([
  'career', 'careers', 'job', 'jobs', 'hr', 'humanresources', 'recruit', 'recruiting', 'recruitment', 'talent', 'vacancies', 'vacancy',
  'admission', 'admissions', 'apply', 'applications', 'bewerbung', 'karriere', 'empleo', 'empleos', 'noreply', 'donotreply', 'no',
  'webmaster', 'postmaster', 'abuse', 'privacy', 'datenschutz', 'gdpr', 'dpo', 'accessibility', 'barrierefreiheit', 'payroll', 'accounts', 'invoices',
]);

/** True for an address that reaches recruiting, admissions or housekeeping rather than the organisation. */
export function isNonSalesInbox(email: string): boolean {
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  return local.split(/[._+-]+/).some((token) => NOT_A_SALES_INBOX.has(token.replace(/\d+$/, '')));
}

// Pages that are not a way to reach the organisation: jobs, HR, legal notices,
// house rules, accessibility and opening hours (2026-11-30 audit).
const NOT_A_CONTACT_PAGE = /(career|\bjobs?\b|vacanc|recruit|human-resources|\bhr\b|stellen|karriere|bewerb|impressum|imprint|legal|privacy|datenschutz|cookie|terms|hausordnung|barrierefreiheit|accessibility|campus-hours|opening-hours|oeffnungszeiten|faculty-staff)/i;
const CONTACT_PAGE = /\/(contact|contact-us|contactus|get-in-touch|kontakt|contacto|contactanos|contactenos|contatti|contato|contactez-nous|nous-contacter)\/?(?:[?#]|$)/i;

/** A page that is itself the organisation's contact page, not a page filed under it. */
export function isContactPageUrl(url: string): boolean {
  let path: string;
  try { path = new URL(url).pathname; } catch { return false; }
  return CONTACT_PAGE.test(path) && !NOT_A_CONTACT_PAGE.test(path);
}

/** Whether a stored route still counts: older rows carry careers pages and pages filed under /kontakt/. */
export function isUsableRoute(route: ContactRoute): boolean {
  return route.kind === 'contact_page' && isContactPageUrl(route.value);
}

/**
 * Company-level pages to reach an organisation: its contact page. Email
 * addresses and phone numbers are kept apart (extractContactDetails) because
 * only some plans receive them. Careers pages are no longer collected (they
 * reach HR, not a buyer); older rows may still carry "careers" and
 * "generic_email" routes, which isUsableRoute leaves out.
 */
export function extractContactRoutes(pages: ReadonlyArray<{ url: string; text: string; links?: readonly string[] }>, domain: string): ContactRoute[] {
  const routes: ContactRoute[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    for (const link of page.links ?? []) {
      if (normalizeDomain(link) !== domain || !isContactPageUrl(link)) continue;
      const key = link.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      routes.push({ kind: 'contact_page', value: link, sourceUrl: page.url });
    }
  }
  return routes.slice(0, 2);
}

// ---- Published email addresses and phone numbers (plan-gated) -----------------------

export interface ContactPoint { value: string; sourceUrl: string }
/** Kept apart from the rest of a prospect: only plans that include contact data receive it. */
export interface ContactDetails { emails: ContactPoint[]; phones: ContactPoint[] }

/**
 * A number in international form (+ country code), completing a local number
 * from the organisation's confirmed country; null when that can't be done
 * with certainty. Never written with a spreadsheet escape.
 */
export function cleanPhone(raw: string, country?: string | null): string | null {
  return toE164(raw, country);
}

/**
 * The enquiry addresses and phone numbers an organisation publishes on its
 * own pages: mailto: and tel: links first, then international numbers (+...)
 * and addresses in the text. Addresses must be at the organisation's own
 * domain and look like a shared inbox that reaches the organisation (not
 * recruiting or admissions); named people come only from the contact lookup.
 * Phones are stored in international form; a local number is kept only when
 * the organisation's country is known.
 */
export function extractContactDetails(pages: ReadonlyArray<{ url: string; text: string; mailto?: readonly string[]; tel?: readonly string[] }>, domain: string, country?: string | null): ContactDetails {
  const main = registrableDomain(domain);
  const emails = new Map<string, ContactPoint>();
  const phones = new Map<string, ContactPoint>();
  const addEmail = (raw: string, sourceUrl: string) => {
    const email = raw.trim().toLowerCase();
    const host = normalizeDomain(email.split('@')[1]);
    if (!host || registrableDomain(host) !== main || PERSONAL_EMAIL.test(email) || isNonSalesInbox(email) || emails.has(email)) return;
    emails.set(email, { value: email, sourceUrl });
  };
  const addPhone = (raw: string, sourceUrl: string) => {
    const phone = cleanPhone(raw, country);
    if (phone && !phones.has(phone)) phones.set(phone, { value: phone, sourceUrl });
  };
  for (const page of pages) {
    for (const email of page.mailto ?? []) addEmail(email, page.url);
    for (const phone of page.tel ?? []) addPhone(phone, page.url);
  }
  for (const page of pages) {
    for (const match of page.text.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) addEmail(match[0], page.url);
    // Only numbers written in international form: a bare run of digits is
    // as likely a postcode, a price or a registration number.
    for (const match of page.text.matchAll(/\+\d[\d\s().-]{6,18}\d/g)) addPhone(match[0], page.url);
  }
  return { emails: [...emails.values()].slice(0, 3), phones: [...phones.values()].slice(0, 2) };
}

export const EMPTY_CONTACT_DETAILS: ContactDetails = { emails: [], phones: [] };

/**
 * Stored contact data held to today's rules: rows saved before 2026-11-30
 * carry careers pages, pages filed under /kontakt/, HR inboxes and phones
 * written for local dialling.
 */
export function cleanStoredContacts(
  row: { domain: string; location: string | null; contact_routes: readonly ContactRoute[] | null },
  details: ContactDetails | null,
): { routes: ContactRoute[]; details: ContactDetails | null } {
  const routes = (row.contact_routes ?? []).filter(isUsableRoute);
  if (!details) return { routes, details };
  const phones = new Map<string, ContactPoint>();
  for (const item of details.phones) {
    const value = phoneForExport(item.value, row.location, row.domain);
    if (value && !phones.has(value)) phones.set(value, { ...item, value });
  }
  return { routes, details: { emails: details.emails.filter((item) => !isNonSalesInbox(item.value)), phones: [...phones.values()] } };
}

// ---- Outreach language -----------------------------------------------------------

// Letter-aware boundaries: \b treats accented letters as non-word characters,
// so "Perú" or "México" at the end of a location never matched.
const countryPattern = (names: string) => new RegExp(`(?<!\\p{L})(${names})(?!\\p{L})`, 'iu');

const LANGUAGE_BY_COUNTRY: Array<[RegExp, string]> = [
  [countryPattern('spain|españa|mexico|méxico|argentina|peru|perú|colombia|chile|uruguay|ecuador|bolivia|paraguay|venezuela|costa rica|guatemala|panama|panamá|dominican'), 'es'],
  [countryPattern("france|belgique|québec|quebec|luxembourg|sénégal|senegal|côte d'ivoire|maroc|morocco|tunisia"), 'fr'],
  [countryPattern('germany|deutschland|austria|österreich'), 'de'],
  [countryPattern('italy|italia'), 'it'],
  [countryPattern('portugal|brazil|brasil'), 'pt'],
  [countryPattern('netherlands|nederland'), 'nl'],
];

/** The outreach language for a prospect's location; English when unclear. */
export function languageForLocation(location: string | null | undefined): string {
  const text = location ?? '';
  return LANGUAGE_BY_COUNTRY.find(([pattern]) => pattern.test(text))?.[1] ?? 'en';
}

// ---- Recent news about a company (Phase B signals) -----------------------------------

export type SignalKind = 'hiring' | 'funding' | 'launch' | 'expansion' | 'partnership' | 'news';
export interface BuyingSignal { kind: SignalKind; text: string; sourceUrl: string; date: string }
const SIGNAL_KINDS: readonly SignalKind[] = ['hiring', 'funding', 'launch', 'expansion', 'partnership', 'news'];

/**
 * Dated, sourced news about one company. A signal is kept only when its link
 * is one of the search results we were given and its date is within the last
 * twelve months; undated claims are dropped rather than guessed.
 */
export function parseSignals(raw: unknown, allowedUrls: ReadonlySet<string>, now = new Date()): BuyingSignal[] {
  const list = listFrom(raw, 'signals', 'events', 'news');
  const oldest = now.getTime() - 366 * 86_400_000;
  const result: BuyingSignal[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    const sourceUrl = typeof value.sourceUrl === 'string' ? value.sourceUrl : '';
    const text = clean(value.text, 200);
    const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(clean(value.date, 30));
    if (!text || !allowedUrls.has(sourceUrl) || !match) continue;
    const date = `${match[1]}-${match[2]}-${match[3] ?? '01'}`;
    const time = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(time) || time < oldest || time > now.getTime() + 86_400_000) continue;
    const kind = SIGNAL_KINDS.includes(value.kind as SignalKind) ? value.kind as SignalKind : 'news';
    result.push({ kind, text, sourceUrl, date });
    if (result.length >= 3) break;
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}

// ---- Named decision-makers (Phase B, contact-data provider) ------------------------

export interface ContactCandidate { firstName: string; lastName: string; position: string; email: string; confidence: number; sources: string[]; linkedinUrl?: string | null }

/** People a domain search returned; generic inboxes and nameless rows are left out. */
export function parseDomainSearchPeople(raw: unknown, domain: string): ContactCandidate[] {
  const emails = (raw as { data?: { emails?: unknown } } | null)?.data?.emails;
  if (!Array.isArray(emails)) return [];
  return emails.flatMap((item): ContactCandidate[] => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const email = clean(value.value, 200).toLowerCase();
    const firstName = clean(value.first_name, 60);
    const emailDomain = normalizeDomain(email.split('@')[1]);
    if (value.type === 'generic' || !firstName || !/^[^@\s]+@[^@\s]+$/.test(email) || !emailDomain || registrableDomain(emailDomain) !== registrableDomain(domain)) return [];
    const sources = (Array.isArray(value.sources) ? value.sources : [])
      .map((source) => (source && typeof source === 'object' ? clean((source as Record<string, unknown>).uri, 300) : ''))
      .filter(Boolean).slice(0, 3);
    const linkedin = clean(value.linkedin, 300);
    return [{ firstName, lastName: clean(value.last_name, 60), position: clean(value.position, 120), email, confidence: Number(value.confidence) || 0, sources,
      linkedinUrl: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//i.test(linkedin) ? linkedin : null }];
  });
}

const SENIOR = /\b(founder|co-founder|owner|ceo|chief|president|director|head|partner|principal|vp|manager|lead)\b/i;
const words = (value: string) => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);

// Title words every department has: on their own they say nothing about
// whether a director runs the program or the car parks.
const GENERIC_TITLE_WORDS = new Set([
  'director', 'directors', 'manager', 'head', 'lead', 'leader', 'officer', 'coordinator', 'senior', 'executive', 'assistant', 'associate',
  'chief', 'vice', 'deputy', 'interim', 'acting', 'principal', 'partner', 'managing', 'general', 'program', 'programme', 'programs', 'programmes',
  'and', 'the', 'for', 'office', 'team', 'department', 'university', 'college', 'school', 'centre', 'center', 'institute',
]);

/**
 * How well a job title matches the roles to contact. `specific` counts the
 * words that name the area (entrepreneurship, incubator, practice) from the
 * roles or the organisation's own name, not the generic "director".
 */
export function titleMatch(title: string, roles: readonly string[], organisationName = ''): { overlap: number; specific: number; senior: boolean; score: number } {
  const wanted = new Set(roles.flatMap(words));
  const named = new Set(words(organisationName).filter((word) => !GENERIC_TITLE_WORDS.has(word)));
  const titleWords = words(title);
  const overlap = titleWords.filter((word) => wanted.has(word)).length;
  const specific = titleWords.filter((word) => !GENERIC_TITLE_WORDS.has(word) && (wanted.has(word) || named.has(word) || [...named].some((name) => name.length > 5 && word.startsWith(name.slice(0, 6))))).length;
  const senior = SENIOR.test(title);
  return { overlap, specific, senior, score: overlap * 10 + specific * 8 + (senior ? 5 : 0) };
}

/**
 * The person whose job title best matches the roles to contact; senior titles
 * break ties. `strict` is for a large institution's whole staff (a university
 * domain): the title must name the area, so a "Director of Facilities" is not
 * picked for an incubator (2026-11-30 audit).
 */
export function pickDecisionMaker(people: readonly ContactCandidate[], roles: readonly string[], options: { strict?: boolean; organisationName?: string } = {}): ContactCandidate | null {
  let best: { person: ContactCandidate; score: number } | null = null;
  for (const person of people) {
    if (!person.position) continue;
    const match = titleMatch(person.position, roles, options.organisationName);
    if (options.strict ? match.specific === 0 : match.overlap === 0 && !match.senior) continue;
    const score = match.score + person.confidence / 100;
    if (!best || score > best.score) best = { person, score };
  }
  return best?.person ?? null;
}

// ---- Named people on the organisation's own pages (Phase 1, 2026-11-30) ------------------

/** Someone the organisation names on its own site, with the words that prove it. */
export interface SitePerson { firstName: string; lastName: string; title: string; quote: string; sourceUrl: string }

const TEAM_PAGE = /\/(team|our-team|the-team|meet-the-team|staff|our-staff|people|our-people|leadership|management|who-we-are|about|about-us|contact|contact-us|kontakt|ansprechpartner|ansprechpersonen|mitarbeiter|mitarbeitende|personen|team-und-kontakt|ueber-uns|uber-uns|equipo|nuestro-equipo|quienes-somos|equipe|notre-equipe|chi-siamo|organisatie|organisation|staff-directory|faculty-and-staff)(\/|$)/i;
const STRONG_TEAM_PAGE = /\/(team|our-team|the-team|meet-the-team|staff|our-staff|people|our-people|leadership|ansprechpartner|ansprechpersonen|mitarbeiter|mitarbeitende|equipo|nuestro-equipo|equipe|notre-equipe)(\/|$)/i;
const pageKey = (value: string) => value.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

/**
 * The organisation's team, staff or about pages not read yet, best first.
 * Inside a larger site (a program on a university domain) only pages in the
 * program's own section count: the university's about page names its rector.
 */
export function teamPageLinks(pages: ReadonlyArray<{ url: string; links?: readonly string[] }>, domain: string, programUrl: string | null | undefined, limit = 2): string[] {
  const read = new Set(pages.map((page) => pageKey(page.url)));
  let section = '';
  try { section = programUrl ? new URL(programUrl).pathname.replace(/\/+$/, '') : ''; } catch { section = ''; }
  const scored = new Map<string, number>();
  for (const page of pages) {
    for (const link of page.links ?? []) {
      if (normalizeDomain(link) !== domain) continue;
      let path: string;
      try { path = new URL(link).pathname; } catch { continue; }
      if (!TEAM_PAGE.test(path) || NOT_A_CONTACT_PAGE.test(path) || read.has(pageKey(link))) continue;
      const inSection = Boolean(section) && path.startsWith(`${section}/`);
      if (section && !inSection) continue;
      const url = link.replace(/[?#].*$/, '');
      const score = (STRONG_TEAM_PAGE.test(path) ? 2 : 1) + (inSection ? 1 : 0);
      if ((scored.get(url) ?? 0) < score) scored.set(url, score);
    }
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([url]) => url);
}

const NAME_PART = /^[\p{Lu}][\p{L}'’.-]*(?:[ -][\p{L}'’.-]+){0,3}$/u;

/**
 * People named on the pages we read. Each is kept only when the quote is on
 * one of those pages and contains the person's last name and job title: the
 * model may read, only the page may prove.
 */
export function parseSitePeople(raw: unknown, pages: ReadonlyArray<{ url: string; text: string }>, limit = 6): SitePerson[] {
  const seen = new Set<string>();
  const result: SitePerson[] = [];
  for (const item of listFrom(raw, 'people', 'team', 'contacts')) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    const firstName = clean(value.firstName ?? value.first_name, 40);
    const lastName = clean(value.lastName ?? value.last_name, 60);
    const title = clean(value.title ?? value.position ?? value.role, 120);
    const quote = clean(value.quote, 300);
    if (!NAME_PART.test(firstName) || !NAME_PART.test(lastName) || firstName.replace(/[^\p{L}]/gu, '').length < 2 || lastName.replace(/[^\p{L}]/gu, '').length < 2) continue;
    if (title.length < 3 || /@|https?:/i.test(`${firstName} ${lastName} ${title}`)) continue;
    const quoteText = normaliseText(quote);
    if (!quoteText.includes(normaliseText(lastName))) continue;
    const titleWords = words(title);
    if (!titleWords.length || titleWords.filter((word) => quoteText.includes(normaliseText(word))).length * 2 < titleWords.length) continue;
    const cited = typeof value.sourceUrl === 'string' ? pages.find((page) => page.url === value.sourceUrl) : undefined;
    const page = cited && quoteAppearsIn(quote, cited.text) ? cited : pages.find((candidate) => quoteAppearsIn(quote, candidate.text));
    if (!page) continue;
    const key = `${firstName} ${lastName}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ firstName, lastName, title, quote, sourceUrl: page.url });
    if (result.length >= limit) break;
  }
  return result;
}

/** The (at most two) people on the organisation's own pages whose titles best match the roles to contact. */
export function pickSitePeople(people: readonly SitePerson[], roles: readonly string[], organisationName = '', limit = 2): SitePerson[] {
  return people
    .map((person) => ({ person, match: titleMatch(person.title, roles, organisationName) }))
    .filter(({ match }) => match.overlap > 0 || match.specific > 0 || match.senior)
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, limit)
    .map(({ person }) => person);
}

const ACADEMIC_DOMAIN = /(\.edu|\.edu\.[a-z]{2}|\.ac\.[a-z]{2}|\.ac\.[a-z]{2}\.[a-z]{2})$/i;

/**
 * True when the organisation is a unit of a larger institution: a university
 * domain, a subdomain, or a program page inside a larger site. Its domain's
 * staff list is the whole institution, so a domain-wide people search needs a
 * title that names the program's area.
 */
export function isPartOfLargerInstitution(domain: string, programUrl?: string | null): boolean {
  if (ACADEMIC_DOMAIN.test(domain) || registrableDomain(domain) !== domain) return true;
  try { return Boolean(programUrl && new URL(programUrl).pathname.replace(/\/+$/, '')); } catch { return false; }
}

/** The address the provider's email finder returned for one named person, at the organisation's domain. */
export function parseEmailFinder(raw: unknown, domain: string): { email: string; linkedinUrl: string | null; sources: string[] } | null {
  const data = (raw as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object') return null;
  const email = clean(data.email, 200).toLowerCase();
  const host = normalizeDomain(email.split('@')[1]);
  if (!/^[^@\s]+@[^@\s]+$/.test(email) || !host || registrableDomain(host) !== registrableDomain(domain)) return null;
  const sources = (Array.isArray(data.sources) ? data.sources : [])
    .map((source) => (source && typeof source === 'object' ? clean((source as Record<string, unknown>).uri, 300) : ''))
    .filter(Boolean).slice(0, 3);
  const linkedin = clean(data.linkedin_url ?? data.linkedin, 300);
  return { email, linkedinUrl: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//i.test(linkedin) ? linkedin : null, sources };
}

/** Only deliverable answers are kept: "valid", or a domain that accepts every address. */
export function emailStatusFromVerifier(raw: unknown): 'valid' | 'catch_all' | null {
  const status = (raw as { data?: { status?: unknown } } | null)?.data?.status;
  return status === 'valid' ? 'valid' : status === 'accept_all' ? 'catch_all' : null;
}

// ---- Outreach drafts (Phase 3, 2026-11-30 audit) ---------------------------------------------

// Greetings and register per language. German, French, Italian and Dutch keep
// the formal "you" throughout; with no name, a greeting that needs none.
const GREETINGS: Record<string, { named: (name: string) => string; fallback: string; register: string }> = {
  en: { named: (name) => `Hi ${name},`, fallback: 'Hi there,', register: 'plain, friendly English' },
  de: { named: (name) => `Hallo ${name},`, fallback: 'Guten Tag,', register: 'formal German, "Sie" throughout, never "du"' },
  fr: { named: (name) => `Bonjour ${name},`, fallback: 'Bonjour,', register: 'formal French, "vous" throughout' },
  es: { named: (name) => `Hola ${name},`, fallback: 'Hola,', register: 'Spanish with "usted" throughout' },
  it: { named: (name) => `Buongiorno ${name},`, fallback: 'Buongiorno,', register: 'formal Italian, "Lei" throughout' },
  pt: { named: (name) => `Olá ${name},`, fallback: 'Olá,', register: 'Portuguese with "você" throughout' },
  nl: { named: (name) => `Beste ${name},`, fallback: 'Goedendag,', register: 'formal Dutch, "u" throughout' },
};

const greetingSet = (language: string | null | undefined) => GREETINGS[(language ?? 'en').slice(0, 2).toLowerCase()] ?? GREETINGS.en;

/** The opening line: the person's first name when known, otherwise a greeting that needs no name. */
export function greetingFor(language: string | null | undefined, firstName: string | null | undefined): string {
  const name = (firstName ?? '').trim();
  return name ? greetingSet(language).named(name) : greetingSet(language).fallback;
}

export function registerFor(language: string | null | undefined): string {
  return greetingSet(language).register;
}

const ROLE_LABEL: Record<string, string> = { founder: 'Founder', 'co-founder': 'Co-founder', ceo: 'CEO', cto: 'CTO' };

/** "Jane Doe, Founder" then the business: a person signs, not a brand. Business only when the profile has no name. */
export function signatureFor(founder: { fullName?: string | null; founderRole?: string | null }, businessName: string): string {
  const name = clean(founder.fullName, 80);
  const role = ROLE_LABEL[clean(founder.founderRole, 30).toLowerCase()] ?? '';
  const business = clean(businessName, 80);
  return [name ? `${name}${role ? `, ${role}` : ''}` : '', business].filter(Boolean).join('\n');
}

const PLACEHOLDER = /\{\{[^}]*\}\}|\[[^\]]*(name|company|nombre|vorname)[^\]]*\]|<[^>]*name[^>]*>|\bfirst[ _-]?name\b|\bvorname\b|\bprénom\b|\bnombre de pila\b/i;

/**
 * Fills the greeting and the signature: a known first name replaces
 * {{first_name}}; with none, the greeting line becomes one that needs no name
 * ("Hi there,", "Guten Tag,"). Any other merge tag is removed with its line
 * position kept. The signature is added when the model left it out.
 */
export function finishDraft(body: string, options: { firstName?: string | null; language?: string | null; signature?: string | null }): string {
  const name = (options.firstName ?? '').trim();
  let text = body.replace(/\r\n/g, '\n').trim();
  if (name) text = text.replace(/\{\{\s*first_name\s*\}\}/gi, name);
  else {
    const lines = text.split('\n');
    const first = lines.findIndex((line) => line.trim());
    // Only the greeting is replaced ("Hi {{first_name}}," -> "Hi there,"): the rest of the line stays.
    if (first >= 0) lines[first] = lines[first].replace(/^.*?(\{\{\s*first_name\s*\}\}|\bfirst[ _-]?name\b|\[name\])\s*[,:!]?/i, greetingFor(options.language, null));
    text = lines.join('\n').replace(/\s*\{\{\s*first_name\s*\}\}/gi, '');
  }
  const signature = (options.signature ?? '').trim();
  if (signature) {
    const flat = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!flat(text).endsWith(flat(signature))) {
      // A sign-off with the business alone ("BrightSmile") becomes the full signature.
      const lines = text.split('\n');
      const sigLines = signature.split('\n').map(flat);
      while (lines.length > 1 && sigLines.includes(flat(lines[lines.length - 1]))) lines.pop();
      text = `${lines.join('\n').trimEnd()}\n\n${signature}`;
    }
  }
  return text.replace(/\n{3,}/g, '\n\n');
}

/** Why a finished draft can't be sent as written; empty when it can. */
export function draftProblems(draft: { subject: string; body: string }, signature = ''): string[] {
  const problems: string[] = [];
  if (PLACEHOLDER.test(draft.subject) || PLACEHOLDER.test(draft.body)) problems.push('placeholder');
  const content = signature && draft.body.endsWith(signature) ? draft.body.slice(0, -signature.length) : draft.body;
  if (content.split(/\s+/).filter(Boolean).length > 130) problems.push('too long');
  if ((draft.body.match(/https?:\/\/|www\./gi) ?? []).length > 1) problems.push('more than one link');
  return problems;
}

/**
 * Puts the person's first name into a draft written with {{first_name}}.
 * With no name, the greeting becomes one that needs none, so nothing is ever
 * shown or exported as "Hi {{first_name}}," (2026-11-30 audit).
 */
export function personalizeDraft(text: string, firstName: string | null | undefined, language?: string | null): string {
  return finishDraft(text, { firstName, language });
}

// ---- A/B drafts (Phase C) ------------------------------------------------------------

export type DraftStatus = 'draft' | 'approved' | 'sent_manually' | 'replied';

/** Sent and replied counts per draft version, from the founder's own marks. */
export function variantStats(drafts: ReadonlyArray<{ status: DraftStatus; chosen_variant: 'a' | 'b' }>): Record<'a' | 'b', { sent: number; replied: number }> {
  const stats = { a: { sent: 0, replied: 0 }, b: { sent: 0, replied: 0 } };
  for (const draft of drafts) {
    if (draft.status !== 'sent_manually' && draft.status !== 'replied') continue;
    stats[draft.chosen_variant].sent += 1;
    if (draft.status === 'replied') stats[draft.chosen_variant].replied += 1;
  }
  return stats;
}

// ---- Pulse summary ---------------------------------------------------------------------

export interface ResearchSummary {
  targetGroup: string | null;
  status: string;
  finishedAt: string | null;
  weeklyCheck: boolean;
  counts: { matches: number; shortlisted: number; inPipeline: number; contacted: number; replied: number; rejected: number };
  nextToContact: Array<{ name: string; domain: string; fit: string }>;
}

/** What Pulse may say about the founder's customer research: counts and the next companies to contact. */
export function researchSummary(
  run: { status: string; selected_segment: { name?: string } | null; completed_at: string | null; auto_refresh?: boolean | null },
  prospects: ReadonlyArray<{ name: string; domain: string; fit_tier: FitTier; status: string; draftStatus?: string | null }>,
): ResearchSummary {
  const fits = prospects.filter((prospect) => prospect.fit_tier !== 'C');
  const active = fits.filter((prospect) => prospect.status !== 'dismissed');
  const count = (status: string) => fits.filter((prospect) => prospect.status === status).length;
  const fitText: Record<FitTier, string> = { A: 'strong fit', B: 'good fit', C: 'possible fit' };
  return {
    targetGroup: run.selected_segment?.name ?? null,
    status: run.status,
    finishedAt: run.completed_at,
    weeklyCheck: Boolean(run.auto_refresh),
    counts: {
      matches: active.length, shortlisted: count('shortlisted'), inPipeline: count('in_pipeline'), contacted: count('contacted'),
      replied: fits.filter((prospect) => prospect.draftStatus === 'replied').length, rejected: count('dismissed'),
    },
    nextToContact: active.filter((prospect) => prospect.status === 'new' || prospect.status === 'shortlisted').slice(0, 3)
      .map((prospect) => ({ name: clean(prospect.name, 80), domain: prospect.domain, fit: fitText[prospect.fit_tier] })),
  };
}

// ---- Export ------------------------------------------------------------------------

/** Every confirmed reason with the words on the organisation's page that prove it, for exports. */
export function whyItFitsText(criteria: readonly CriterionVerdict[]): string {
  return criteria.filter((item) => item.verdict === 'met')
    .map((item) => (item.quote ? `${item.criterion}: “${item.quote}”` : item.criterion))
    .join('; ');
}

/** A stored phone in international form; older rows were saved as written on the page. */
export function phoneForExport(value: string | null | undefined, location: string | null | undefined, domain = ''): string | null {
  return toE164(value, countriesInText(location)[0] ?? countryFromDomain(domain));
}

/**
 * Whether a lead can be emailed: "ready" with a named person and a
 * deliverable address, "needs_email" when someone is named but has no
 * address yet, "needs_contact" when nobody is named (2026-11-30 audit).
 */
export type ContactStatus = 'ready' | 'needs_email' | 'needs_contact';

/** One lead as exported. Built from the app's prospect row by exportLeadFrom. */
export interface ExportLead {
  name: string; domain: string; website: string; parentDomain: string; programName: string | null;
  city: string | null; region: string | null; countryCode: string | null; location: string | null; kind: string | null;
  fitTier: FitTier; fitScore: number; whyItFits: string; status: string;
  person: { firstName: string; lastName: string; title: string | null; email: string | null; emailStatus: string | null; linkedinUrl: string | null; source: 'team_page' | 'provider' | 'site' } | null;
  contactStatus: ContactStatus;
  publishedEmail: string | null; phone: string | null; contactPage: string | null;
  draftSubject: string; draftBody: string;
}

/** What the export needs from a prospect row (structural, so the app's row type fits). */
export interface ExportSource {
  name: string; domain: string; fit_tier: FitTier; fit_score: number; criteria: readonly CriterionVerdict[]; location: string | null;
  program_url?: string | null; parent_domain?: string | null; city?: string | null; region?: string | null; country_code?: string | null; organisation_kind?: string | null;
  people?: readonly SitePerson[] | null;
  contact: { full_name: string; first_name?: string | null; last_name?: string | null; role: string | null; email: string; email_status: string; linkedin_url?: string | null; source?: string | null } | null;
  contact_details: ContactDetails | null; contact_routes: readonly ContactRoute[];
  draft: { subject: string; body: string; variant_b_subject: string | null; variant_b_body: string | null; chosen_variant: 'a' | 'b'; language: string } | null;
}

export function exportLeadFrom(prospect: ExportSource, statusText: string): ExportLead {
  const sitePerson = prospect.people?.[0] ?? null;
  const contact = prospect.contact;
  const [first, ...rest] = (contact?.full_name ?? '').split(' ');
  const person: ExportLead['person'] = contact
    ? { firstName: contact.first_name ?? first, lastName: contact.last_name ?? rest.join(' '), title: contact.role, email: contact.email, emailStatus: contact.email_status,
      linkedinUrl: contact.linkedin_url ?? null, source: contact.source === 'team_page' ? 'team_page' : 'provider' }
    : sitePerson ? { firstName: sitePerson.firstName, lastName: sitePerson.lastName, title: sitePerson.title, email: null, emailStatus: null, linkedinUrl: null, source: 'site' } : null;
  const parts = locationParts(prospect.location, prospect.country_code);
  const draft = prospect.draft;
  const variantB = draft?.chosen_variant === 'b' && draft.variant_b_body;
  return {
    name: prospect.name, domain: prospect.domain,
    website: prospect.program_url || `https://${prospect.domain}`,
    parentDomain: prospect.parent_domain || registrableDomain(prospect.domain),
    programName: hasSpecificPage(prospect.program_url) ? prospect.name : null,
    city: prospect.city ?? parts.city, region: prospect.region ?? parts.region, countryCode: prospect.country_code ?? parts.countryCode,
    location: prospect.location, kind: prospect.organisation_kind ?? null,
    fitTier: prospect.fit_tier, fitScore: prospect.fit_score, whyItFits: whyItFitsText(prospect.criteria), status: statusText,
    person,
    contactStatus: person?.email ? 'ready' : person ? 'needs_email' : 'needs_contact',
    publishedEmail: prospect.contact_details?.emails[0]?.value ?? null,
    phone: prospect.contact_details?.phones[0]?.value ?? null,
    contactPage: prospect.contact_routes[0]?.value ?? null,
    draftSubject: (variantB ? draft?.variant_b_subject : draft?.subject) ?? '',
    // Never exported as "Hi {{first_name}},": the person's name, or a greeting that needs none.
    draftBody: draft ? personalizeDraft((variantB ? draft.variant_b_body : draft.body) ?? '', person?.firstName ?? null, draft.language) : '',
  };
}

// ---- Lead list quality (Phase 6, 2026-11-30 audit) ----------------------------------------------

/**
 * The audit's measures for a list, so every search can be compared with the
 * 2026-11-30 baseline (28 leads: 0 named, 1 personal email, 9 careers routes,
 * 5 placeholder drafts, 1 duplicate).
 */
export interface LeadQuality {
  total: number;
  /** A named person (from their site or the contact lookup). */
  named: number;
  /** A named person with a deliverable email. */
  ready: number;
  /** Nobody named; only a shared inbox. */
  sharedInboxOnly: number;
  /** Nobody named and no email, phone or contact page. */
  noRoute: number;
  /** Contact pages that are careers, HR or legal pages (should be 0). */
  badRoutes: number;
  /** Drafts that still carry a placeholder (should be 0). */
  placeholderDrafts: number;
  /** Pairs of rows that are the same organisation (should be 0). */
  duplicates: number;
  /** Phones not in international form (should be 0). */
  localPhones: number;
}

export function leadQuality(leads: readonly ExportLead[]): LeadQuality {
  let duplicates = 0;
  leads.forEach((lead, index) => {
    if (leads.slice(index + 1).some((other) => sameOrganisation({ name: lead.name, domain: lead.domain }, { name: other.name, domain: other.domain }))) duplicates += 1;
  });
  return {
    total: leads.length,
    named: leads.filter((lead) => lead.person).length,
    ready: leads.filter((lead) => lead.contactStatus === 'ready').length,
    sharedInboxOnly: leads.filter((lead) => !lead.person && lead.publishedEmail).length,
    noRoute: leads.filter((lead) => !lead.person && !lead.publishedEmail && !lead.phone && !lead.contactPage).length,
    badRoutes: leads.filter((lead) => lead.contactPage && !isContactPageUrl(lead.contactPage)).length,
    placeholderDrafts: leads.filter((lead) => lead.draftBody && PLACEHOLDER.test(lead.draftBody)).length,
    duplicates,
    localPhones: leads.filter((lead) => lead.phone && !/^\+[1-9]\d{7,14}$/.test(lead.phone)).length,
  };
}

// A value that is only a phone number in international form cannot run as a
// formula, so it is written as is for Instantly, Clay and other importers.
const PHONE_VALUE = /^\+\d{7,15}$/;

const csvCell = (value: string | number | null | undefined) => {
  const text = value === null || value === undefined ? '' : String(value);
  // Leading = + - @ would run as a formula in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(text) && !PHONE_VALUE.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const toCsv = (header: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>) =>
  [header.map(csvCell).join(','), ...rows.map((row) => row.map(csvCell).join(','))].join('\n');

const CONTACT_STATUS_TEXT: Record<ContactStatus, string> = { ready: 'Ready', needs_email: 'Needs email', needs_contact: 'Needs contact' };

/** Every organisation, one row each: the account list, with whoever is named so far. */
export function prospectsToCsv(rows: readonly ExportLead[]): string {
  return toCsv(
    ['Company', 'Website', 'Parent domain', 'Kind', 'City', 'Region', 'Country', 'Fit tier', 'Fit score', 'Why it fits',
      'Contact status', 'First name', 'Last name', 'Job title', 'Email', 'Email status', 'LinkedIn', 'Published email', 'Phone', 'Contact page',
      'Status', 'Draft subject', 'Draft email'],
    rows.map((row) => [row.name, row.website, row.parentDomain, row.kind, row.city, row.region, row.countryCode, row.fitTier, row.fitScore, row.whyItFits,
      CONTACT_STATUS_TEXT[row.contactStatus], row.person?.firstName, row.person?.lastName, row.person?.title, row.person?.email, row.person?.emailStatus,
      row.person?.linkedinUrl, row.publishedEmail, row.phone, row.contactPage, row.status, row.draftSubject, row.draftBody]),
  );
}

/**
 * Only leads with a named person and a deliverable address, one row per
 * person, in the columns Instantly and Clay import (2026-11-30 audit). Never
 * a shared inbox, never a row without a name.
 */
export function readyToSendCsv(rows: readonly ExportLead[]): string {
  const ready = rows.filter((row) => row.contactStatus === 'ready' && row.person?.email);
  return toCsv(
    ['Email', 'First Name', 'Last Name', 'Job Title', 'Company Name', 'Program Name', 'Website', 'Parent Domain', 'LinkedIn', 'City', 'Country',
      'Fit Tier', 'Fit Score', 'Why It Fits', 'Email Status', 'Source', 'Status', 'Subject', 'Email Body'],
    ready.map((row) => [row.person!.email, row.person!.firstName, row.person!.lastName, row.person!.title, row.name, row.programName, row.website, row.parentDomain,
      row.person!.linkedinUrl, row.city, row.countryCode, row.fitTier, row.fitScore, row.whyItFits, row.person!.emailStatus,
      row.person!.source === 'team_page' ? 'Their website + verified' : 'Contact database + verified', row.status, row.draftSubject, row.draftBody]),
  );
}
