/**
 * Official company registers that are free to reuse: a last look for a
 * business whose own pages name nobody. Most countries make a business print
 * its registration number on its website, and that number leads to one company
 * without guessing. Norway (NLOD 2.0) and Czechia (open to everyone within
 * its limits) need no key; the UK needs the free COMPANIES_HOUSE_API_KEY and is
 * skipped without it. Slovakia's (CC BY 4.0) was tried on 1 January 2027 and left
 * out: it timed out or refused most questions. Birth dates and home
 * addresses in the answers are never read.
 */
export interface RegisteredPerson { firstName: string; lastName: string; title: string; quote: string; sourceUrl: string }
interface Business { name: string; city: string; country: string }
interface Page { url: string; text: string }
type Json = Record<string, any>;

const plain = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = (value: string) => plain(value).split(' ').filter((word) => word.length > 1 && !/^(as|asa|enk|da|ans|nuf|sa|og|the|avd|avdeling|ltd|limited|llp|and|co)$/.test(word));
/** A small business has one to three people in charge. With more, a director is nobody we can call the owner. */
const MOST_IN_CHARGE = 3;

const ukKey = () => Deno.env.get('COMPANIES_HOUSE_API_KEY')?.trim() ?? '';
export const hasRegister = (country: string) => ['NO', 'CZ'].includes(country) || (country === 'GB' && Boolean(ukKey()));

// ---- The number on the website ---------------------------------------------------------------

const LABELLED: Record<string, RegExp> = {
  CZ: /(?<![\p{L}])I[ČC]O?[ \t]*[:.]?\s{0,3}(\d{2}[ .]?\d{3}[ .]?\d{3}|\d{3}[ .]?\d{2}[ .]?\d{3})(?!\d)/giu,
  NO: /\borg(?:anisasjons)?(?:\.|\b)[^\n\d]{0,16}(\d{3}[ .]?\d{3}[ .]?\d{3})(?!\d)/gi,
  GB: /\b(?:compan(?:y|ies)|registration|registered|reg\.?|incorporated)\b[^\n\d]{0,70}?((?:SC|NI|OC|SO)[ ]?\d{6}|[01]\d{7})(?!\d)/gi,
};
/** Somebody else's number: who built the site, takes the bookings or the payments; a charity, tax or phone number. */
const NOT_THEIRS = /(web ?(?:design|agency|site by)|designed by|created by|powered by|tvorba web|webov[éy]ch str[áa]n|vytvo[řr]il|hosting|payment|platebn|platobn|processor|zpracovatel|sprostredkovate|nettside av|levert av)[^\n]{0,90}$/i;
const NOT_A_COMPANY = /(charity|vat|tel|phone|fax|ico|fca|cqc|gdc|gphc)[^\n\d]{0,32}$/i;

/** The last digit of these numbers is a check on the others, so a phone number or a typing error is not looked up. */
function checks(country: string, number: string): boolean {
  if (country === 'GB') return true;
  const weights = country === 'NO' ? [3, 2, 7, 6, 5, 4, 3, 2] : [8, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((total, weight, index) => total + weight * Number(number[index]), 0);
  const last = country === 'NO' ? (11 - (sum % 11)) % 11 : (11 - (sum % 11)) % 10;
  return last < 10 && last === Number(number[weights.length]);
}

/** The registration number this business prints about itself. Two different ones prove nothing. */
export function numberOn(pages: readonly Page[], country: string): string | null {
  const pattern = LABELLED[country];
  if (!pattern) return null;
  const found = new Set<string>();
  for (const { text } of pages) for (const match of text.matchAll(pattern)) {
    const at = match.index! + match[0].length - match[1].length;
    const before = text.slice(Math.max(0, match.index! - 110), at);
    if (NOT_THEIRS.test(before) || (country === 'GB' && NOT_A_COMPANY.test(before))) continue;
    const number = match[1].replace(/[ .]/g, '').toUpperCase();
    if (checks(country, number)) found.add(number);
  }
  return found.size === 1 ? [...found][0] : null;
}

/** For a company whose country we were not told: its address, or the words of British law. */
export function registerCountry(domain: string, pages: readonly Page[]): string | null {
  const end = /\.(no|cz|uk)$/i.exec(domain)?.[1].toLowerCase();
  if (end) return end === 'uk' ? 'GB' : end.toUpperCase();
  return pages.some((page) => /registered in (?:england|scotland|wales|northern ireland)/i.test(page.text)) ? 'GB' : null;
}

// ---- Asking a register -----------------------------------------------------------------------

/** One question at a time per register: the Czech one blocks callers that send many at once. */
const lines = new Map<string, Promise<unknown>>();
const restUntil = new Map<string, number>();
const REST_MS = 60_000;
const WAIT_MS = 12_000;

function inLine<T>(register: string, work: () => Promise<T | null>): Promise<T | null> {
  const asked = Date.now();
  const turn = (lines.get(register) ?? Promise.resolve()).then(() => {
    // The founder is watching: a name that comes too late is left for the next search.
    if (Date.now() - asked > WAIT_MS || Date.now() < (restUntil.get(register) ?? 0)) return null;
    return work();
  }).catch(() => null);
  lines.set(register, turn);
  return turn;
}

async function get(register: string, url: string, headers: Record<string, string> = {}): Promise<Json | null> {
  const response = await fetch(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(4_000) });
  if (response.ok) return await response.json();
  await response.body?.cancel();
  // Refused or too many: leave it alone for a minute.
  if ([401, 403, 429].includes(response.status)) { restUntil.set(register, Date.now() + REST_MS); console.warn(`register ${register}: answered ${response.status}`); }
  return null;
}

/** "NOVÁK" is Novák, "O'BRIEN-SMITH" is O'Brien-Smith. A name already in small letters is left alone. */
const calm = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[ '’-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()).replace(/\bMc(\p{L})/gu, (_, letter) => `Mc${letter.toUpperCase()}`) : name);
const clean = (name: unknown) => calm((Array.isArray(name) ? name.join(' ') : String(name ?? '')).replace(/\s+/g, ' ').trim()).slice(0, 60);

function person(company: string, first: unknown, last: unknown, title: string, register: string, sourceUrl: string): RegisteredPerson | null {
  const firstName = clean(first), lastName = clean(last);
  if (!/\p{L}{2}/u.test(firstName) || !/\p{L}{2}/u.test(lastName)) return null;
  return { firstName, lastName, title, quote: `${company.slice(0, 120)}: ${firstName} ${lastName}, ${title.toLowerCase()} (${register})`, sourceUrl };
}

/** A sole trader is registered under their own name: "Ing. Jana Nováková - Květiny". */
export function soleTrader(registered: string): { first: string; last: string } | null {
  const own = registered.split(/\s+[-–]\s+|,/)[0].split(/\s+/).filter((word) => word && !/\.$|^(MBA|PhD|CSc|DiS|LLM)$/i.test(word));
  if (own.length < 2 || own.length > 3 || !own.every((word) => /^\p{Lu}[\p{L}'’-]+$/u.test(word))) return null;
  return { first: own.slice(0, -1).join(' '), last: own[own.length - 1] };
}

// ---- Norway ----------------------------------------------------------------------------------

const NORWAY = 'https://data.brreg.no/enhetsregisteret/api/enheter';
/** Who runs it, most useful first. Chairs of the board and accountants are not asked about the kitchen. */
const ROLES: Array<[string, string]> = [['INNH', 'Owner'], ['DAGL', 'Managing director']];

/** Only the same name in the same town counts: a near miss would name a stranger. */
export function sameBusiness(listed: { name: string; city: string }, registered: { navn?: string; forretningsadresse?: { kommune?: string; poststed?: string } }): boolean {
  const ours = words(listed.name), theirs = words(registered.navn ?? ''), towns = plain(`${registered.forretningsadresse?.kommune ?? ''} ${registered.forretningsadresse?.poststed ?? ''}`);
  return ours.length > 0 && ours.length === theirs.length && ours.every((word) => theirs.includes(word)) && Boolean(listed.city) && towns.includes(plain(listed.city));
}

async function norway(business: Business, printed: string | null): Promise<RegisteredPerson | null> {
  let company: Json | null = null;
  if (printed) company = await get('NO', `${NORWAY}/${printed}`);
  else {
    const found = await get('NO', `${NORWAY}?${new URLSearchParams({ navn: business.name.slice(0, 80), size: '10', konkurs: 'false' })}`);
    const same = ((found?._embedded?.enheter ?? []) as Json[]).filter((item) => sameBusiness(business, item));
    company = same.length === 1 ? same[0] : null;
  }
  if (!company || company.konkurs || company.slettedato || !/^\d{9}$/.test(company.organisasjonsnummer ?? '')) return null;
  const all = (((await get('NO', `${NORWAY}/${company.organisasjonsnummer}/roller`))?.rollegrupper ?? []) as Json[]).flatMap((group) => (group.roller ?? []) as Json[]);
  for (const [code, title] of ROLES) {
    const name = all.find((item) => item.type?.kode === code && !item.fratraadt && !item.avregistrert && !item.person?.erDoed && item.person?.navn?.etternavn)?.person.navn;
    const named = name && person(company.navn, [name.fornavn, name.mellomnavn].filter(Boolean).join(' '), name.etternavn, title, 'Norwegian business register', `https://virksomhet.brreg.no/nb/oppslag/enheter/${company.organisasjonsnummer}`);
    if (named) return named;
  }
  return null;
}

// ---- Czechia ---------------------------------------------------------------------------------

const CZECH = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest';
/** People in charge today, from the whole history the register sends. */
export function czechDirectors(answer: Json | null): Array<{ first: string; last: string }> {
  const records = (answer?.zaznamy ?? []) as Json[];
  const record = records.find((item) => item.primarniZaznam) ?? records[0];
  return ((record?.statutarniOrgany ?? []) as Json[]).filter((body) => !body.datumVymazu && body.typOrganu === 'STATUTARNI_ORGAN')
    .flatMap((body) => (body.clenoveOrganu ?? []) as Json[])
    .filter((member) => !member.datumVymazu && !member.clenstvi?.clenstvi?.zanikClenstvi && !member.clenstvi?.funkce?.zanikFunkce && member.fyzickaOsoba?.prijmeni)
    .map((member) => ({ first: String(member.fyzickaOsoba.jmeno ?? ''), last: String(member.fyzickaOsoba.prijmeni) }));
}
async function czechia(number: string): Promise<RegisteredPerson | null> {
  const company = await get('CZ', `${CZECH}/ekonomicke-subjekty/${number}`);
  if (!company || company.datumZaniku) return null;
  const named = (who: { first: string; last: string }, title: string) => person(String(company.obchodniJmeno ?? ''), who.first, who.last, title, 'Czech business register', `https://ares.gov.cz/ekonomicke-subjekty?ico=${number}`);
  if (/^10\d$/.test(company.pravniForma ?? '')) { const who = soleTrader(String(company.obchodniJmeno ?? '')); return who && named(who, 'Owner'); }
  if (company.seznamRegistraci?.stavZdrojeVr !== 'AKTIVNI') return null;
  const directors = czechDirectors(await get('CZ', `${CZECH}/ekonomicke-subjekty-vr/${number}`));
  return directors.length && directors.length <= MOST_IN_CHARGE ? named(directors[0], 'Managing director') : null;
}

// ---- United Kingdom --------------------------------------------------------------------------

const UK = 'https://api.company-information.service.gov.uk';
/** "SMITH, John Paul" in a list that also holds secretaries, companies and everyone who ever left. */
export function ukDirectors(answer: Json | null): Array<{ first: string; last: string }> {
  return ((answer?.items ?? []) as Json[]).filter((item) => !item.resigned_on && /^(director|llp-member|llp-designated-member)$/.test(item.officer_role ?? '') && String(item.name ?? '').includes(','))
    .map((item) => { const [last, first] = String(item.name).split(','); return { first: first.trim().split(/\s+/)[0] ?? '', last: last.trim() }; });
}
/** The register's search answers with near misses: only the same name in the same town counts. */
export const sameUkCompany = (business: { name: string; city: string }, item: Json) => {
  const ours = words(business.name), theirs = words(String(item.title ?? ''));
  return item.company_status === 'active' && ours.length > 0 && ours.length === theirs.length && ours.every((word) => theirs.includes(word))
    && Boolean(business.city) && ` ${plain(String(item.address_snippet ?? ''))} `.includes(` ${plain(business.city)} `);
};
async function unitedKingdom(business: Business, printed: string | null): Promise<RegisteredPerson | null> {
  const headers = { Authorization: `Basic ${btoa(`${ukKey()}:`)}` };
  let company: Json | null = null;
  if (printed) company = await get('GB', `${UK}/company/${printed}`, headers);
  else {
    const found = await get('GB', `${UK}/search/companies?${new URLSearchParams({ q: business.name.slice(0, 80), items_per_page: '10' })}`, headers);
    const same = ((found?.items ?? []) as Json[]).filter((item) => sameUkCompany(business, item));
    company = same.length === 1 ? { ...same[0], company_name: same[0].title } : null;
  }
  if (!company || company.company_status !== 'active' || !/^[A-Z0-9]{8}$/.test(company.company_number ?? '')) return null;
  const directors = ukDirectors(await get('GB', `${UK}/company/${company.company_number}/officers?items_per_page=50`, headers));
  if (!directors.length || directors.length > MOST_IN_CHARGE) return null;
  return person(clean(company.company_name), directors[0].first, directors[0].last, 'Director', 'Companies House', `https://find-and-update.company-information.service.gov.uk/company/${company.company_number}/officers`);
}

/** Who runs this business, from the official register of its country. Null when it is not certain. */
export function registeredPerson(business: Business, pages: readonly Page[]): Promise<RegisteredPerson | null> {
  const { country } = business;
  if (!hasRegister(country)) return Promise.resolve(null);
  const printed = numberOn(pages, country);
  if (country === 'NO') return inLine('NO', () => norway(business, printed));
  if (country === 'GB') return inLine('GB', () => unitedKingdom(business, printed));
  return printed ? inLine(country, () => czechia(printed)) : Promise.resolve(null);
}
