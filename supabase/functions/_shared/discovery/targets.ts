/**
 * Which countries one search looks in. A list of countries is never put into a
 * query: on 1 January 2027 "Albania, Andorra and 43 more" was, and all of Europe
 * gave four websites. Each query names one country, in its own language.
 */
import { countryByCode } from '../../../../src/lib/researchCountries.ts';

export const COUNTRIES_PER_SEARCH = 6;
/** Nobody chose where: large English-speaking markets first, then the rest of the table. */
const ANYWHERE = ['GB', 'US', 'IE', 'CA', 'AU', 'NZ'];

/** Countries whose businesses most often name who runs them on their own site come first (law and habit, measured January 2027). */
const NAMED_MORE = ['DE', 'FR', 'AT', 'NO', 'CZ', 'CH', 'GB', 'SE', 'DK', 'PT', 'ES', 'IE', 'NL', 'HU', 'BE', 'IT', 'SK', 'PL', 'FI', 'LU', 'US', 'CA', 'AU', 'NZ', 'MX', 'BR', 'AR', 'CO', 'CL', 'PE', 'ZA', 'IN', 'SG', 'AE'];
const place = (code: string) => { const at = NAMED_MORE.indexOf(code); return at < 0 ? NAMED_MORE.length : at; };

/** Up to six countries, not used by earlier searches for the same idea while there are others left. */
export function pickCountries(wanted: readonly string[], used: readonly string[] = [], limit = COUNTRIES_PER_SEARCH): string[] {
  const pool = [...new Set(wanted.length ? wanted : [...ANYWHERE, ...NAMED_MORE])];
  const order = wanted.length ? pool.map((code, index) => ({ code, index })).sort((a, b) => place(a.code) - place(b.code) || a.index - b.index).map((item) => item.code) : pool;
  const fresh = order.filter((code) => !used.includes(code));
  // A short list is searched again in full: there are always more businesses in it.
  return (fresh.length >= Math.min(limit, 2) || fresh.length === order.length ? fresh : [...fresh, ...order.filter((code) => !fresh.includes(code))]).slice(0, limit);
}

export const countryLabel = (code: string) => countryByCode(code)?.name ?? code;
/** "Germany, France and Spain": for people to read, never for a search. */
export const listCountries = (codes: readonly string[]) => { const names = codes.map(countryLabel); return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`; };

/** One item from each list in turn, so no country or town fills the search alone. */
export function takeTurns<T>(lists: ReadonlyArray<readonly T[]>, limit: number): T[] {
  const result: T[] = [];
  for (let index = 0; result.length < limit && lists.some((list) => index < list.length); index += 1) {
    for (const list of lists) if (index < list.length && result.length < limit) result.push(list[index]);
  }
  return result;
}

/** Queries and countries in pairs: every query runs in one country, every country gets a turn. */
export function pairQueries(queries: readonly string[], countries: readonly string[], limit = 8): Array<{ query: string; country: string | null }> {
  if (!countries.length) return queries.slice(0, limit).map((query) => ({ query, country: null }));
  const pairs: Array<{ query: string; country: string }> = [];
  for (let round = 0; round < queries.length && pairs.length < limit; round += 1) countries.forEach((country, index) => {
    if (pairs.length < limit) pairs.push({ query: queries[(round + index) % queries.length], country });
  });
  return pairs;
}
