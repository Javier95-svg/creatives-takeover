/**
 * Owners and managers of real businesses. Starts from the open business list
 * (every country has thousands of them) instead of web articles, and reads each
 * business's own legal, about and team pages.
 */
import { takeTurns } from "../targets.ts";
import { hasLists, listedBusinesses, type ListedBusiness } from "../business-lists.ts";
import { SITES_AT_ONCE, readSites } from "../read-sites.ts";
import type { Source, SourceResult } from "../tools.ts";
import { PEOPLE_PER_SEARCH } from "../score.ts";
import { titleFits } from "./companies.ts";

/** Most businesses one search may visit. */
export const MAX_BUSINESSES = 300;
/** After this many without one name, more of the same will not help. */
const GIVE_UP_AFTER = 150;

interface State { sites: ListedBusiness[]; waiting: ListedBusiness[]; counts: Record<string, number>; tried: Record<string, number>; checked: number; people: number }

/** After this many in one country without one name, the other countries go first. */
const DRY_AFTER = 30;

/** Countries under their share go first, so the first round is never all from one place. */
export function nextSites(waiting: readonly ListedBusiness[], counts: Readonly<Record<string, number>>, countries: number, size = SITES_AT_ONCE, tried: Readonly<Record<string, number>> = {}): { batch: ListedBusiness[]; rest: ListedBusiness[] } {
  const share = Math.max(4, Math.ceil(PEOPLE_PER_SEARCH / Math.max(1, countries)));
  const dry = (country: string) => (tried[country] ?? 0) >= DRY_AFTER && !counts[country];
  const names = waiting.filter((site) => !dry(site.country)), under = names.filter((site) => (counts[site.country] ?? 0) < share);
  const pool = under.length ? under : names.length ? names : waiting;
  const batch = takeTurns([...new Set(pool.map((site) => site.country))].map((country) => pool.filter((site) => site.country === country)), size);
  const taken = new Set(batch.map((site) => site.domain));
  return { batch, rest: waiting.filter((site) => !taken.has(site.domain)) };
}

export const businesses: Source = {
  key: "businesses",
  paid: false,
  health: () => Promise.resolve(true),

  async search(tools, brief, step): Promise<SourceResult> {
    const countries = brief.targets;
    let state = step.detail as unknown as State;
    if (step.batch === 0) {
      if (!brief.businessTypes.length || !countries.length) return { people: [], detail: { checked: 0 } };
      const listed = await listedBusinesses(tools.db, brief.businessTypes, countries, { skip: brief.skipSites, limit: MAX_BUSINESSES });
      if (!listed.length && !(await hasLists(tools.db))) throw new Error("The business list is missing");
      const { data: blocked } = await tools.db.from("gtm_suppressions").select("domain").is("email", null).is("profile_url", null).in("domain", listed.map((item) => item.domain));
      const hidden = new Set((blocked ?? []).map((row: { domain: string }) => row.domain));
      state = { sites: [], waiting: listed.filter((item) => !hidden.has(item.domain)), counts: {}, tried: {}, checked: 0, people: 0 };
    }
    const { batch, rest } = nextSites(state.waiting ?? [], state.counts ?? {}, countries.length, SITES_AT_ONCE, state.tried ?? {});
    if (!batch.length) return { people: [], detail: { checked: state.checked ?? 0 } };
    const { people, opened, unnamed } = await readSites(batch, brief, (title) => titleFits(title, brief.roles, brief.kind));
    const counts = { ...state.counts };
    for (const person of people) { const country = batch.find((site) => site.domain === person.domain)?.country; if (country) counts[country] = (counts[country] ?? 0) + 1; }
    const tried = { ...state.tried };
    for (const site of batch) tried[site.country] = (tried[site.country] ?? 0) + 1;
    const checked = (state.checked ?? 0) + batch.length, total = (state.people ?? 0) + people.length;
    return {
      people, detail: { seen: batch.map((site) => site.domain), opened: opened.length, unnamed: unnamed.length, checked, towns: [...new Set(batch.map((site) => site.city).filter(Boolean))].slice(0, 3) },
      state: { waiting: rest, counts, tried, checked, people: total },
      more: rest.length > 0 && !(total === 0 && checked >= GIVE_UP_AFTER),
    };
  },
};
