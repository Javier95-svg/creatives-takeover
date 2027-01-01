/**
 * Real businesses to start from: our own copy of an open list (Overture Maps
 * places), one file per kind of business and country. It names no people.
 * Built by scripts/build-business-lists.mjs.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { normalizeDomain } from "../../../../src/lib/gtmResearch.ts";
import { takeTurns } from "./targets.ts";

export const LISTS_BUCKET = "business-lists";
/** One business: what the queue keeps about it while a search runs. */
export interface ListedBusiness { domain: string; url: string; name: string; country: string; city: string; phone: string; type: string }

/** "MAUERBACH" is Mauerbach, and a postcode is no town. */
export const townName = (town: string) => (!/\p{L}{2}/u.test(town) ? "" : town.length > 3 && town === town.toUpperCase() ? town.toLowerCase().replace(/(^|[ -])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase()) : town);

/** Businesses of these kinds in these countries, towns and countries taking turns, without the websites already read. */
export async function listedBusinesses(db: SupabaseClient, types: readonly string[], countries: readonly string[], options: { skip?: readonly string[]; limit: number; seed?: number }): Promise<ListedBusiness[]> {
  const skip = new Set(options.skip ?? []);
  const perCountry = await Promise.all(countries.map(async (country) => {
    const lists = await Promise.all(types.map(async (type) => {
      const { data, error } = await db.storage.from(LISTS_BUCKET).download(`v1/${type}/${country}.json`);
      // No file means no such business in that country: not a failure.
      if (error || !data) return { missing: true, rows: [] as ListedBusiness[] };
      const raw = JSON.parse(await data.text()) as string[][];
      const rows = raw.flatMap(([name, url, city, phone]): ListedBusiness[] => {
        const domain = normalizeDomain(url);
        return domain && !skip.has(domain) ? [{ domain, url: /^https?:/i.test(url) ? url : `https://${url}`, name, country, city: townName(city), phone, type }] : [];
      });
      return { missing: false, rows };
    }));
    return takeTurns(lists.map((list) => list.rows), options.limit);
  }));
  const seen = new Set<string>();
  return takeTurns(perCountry, options.limit * 2).filter((row) => !seen.has(row.domain) && Boolean(seen.add(row.domain))).slice(0, options.limit);
}

/** Is the copy there at all? Used by the health check. */
export async function hasLists(db: SupabaseClient): Promise<boolean> {
  const { data } = await db.storage.from(LISTS_BUCKET).list("v1/restaurant", { limit: 1 });
  return Boolean(data?.length);
}
