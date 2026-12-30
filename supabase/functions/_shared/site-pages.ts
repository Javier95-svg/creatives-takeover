/** Public pages of one website, read politely (site-crawler.ts) and kept for 30 days so no site is read twice. */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { crawlSite, type CrawledPage } from "./site-crawler.ts";

/** A URL compared without scheme, "www.", query or trailing slash. */
export const urlKey = (value: string) => {
  try {
    const url = new URL(value);
    return `${url.hostname.replace(/^www\./, "").toLowerCase()}${url.pathname.replace(/\/+$/, "")}`;
  } catch { return value; }
};

/**
 * The organisation's pages, starting where it was found: a program page
 * inside a university site rather than the university's homepage. Cached for
 * 30 days per starting page (the key is the domain for homepages).
 */
export async function companyPages(db: SupabaseClient, candidate: { domain: string; url?: string }): Promise<{ pages: CrawledPage[]; blocked: boolean }> {
  const start = candidate.url && new URL(candidate.url).pathname.replace(/\/+$/, "") ? candidate.url : `https://${candidate.domain}`;
  const cacheKey = start === `https://${candidate.domain}` ? candidate.domain : urlKey(start);
  const { data: cached } = await db.from("gtm_domain_cache").select("pages, blocked, fetched_at").eq("domain", cacheKey).maybeSingle();
  if (cached && Date.now() - Date.parse(cached.fetched_at as string) < 30 * 86_400_000) {
    return { pages: (cached.pages ?? []) as CrawledPage[], blocked: Boolean(cached.blocked) };
  }
  const crawl = await crawlSite(start, { maxPages: 3, timeoutMs: 8_000 });
  await db.from("gtm_domain_cache").upsert({ domain: cacheKey, pages: crawl.pages, blocked: crawl.blocked, http_status: crawl.status, fetched_at: new Date().toISOString() });
  return { pages: crawl.pages, blocked: crawl.blocked };
}

/** One page, read at most once every 30 days (cached with the organisations' pages). */
export async function readPageCached(db: SupabaseClient, url: string): Promise<CrawledPage[]> {
  const cacheKey = urlKey(url);
  const { data: cached } = await db.from("gtm_domain_cache").select("pages, fetched_at").eq("domain", cacheKey).maybeSingle();
  if (cached && Date.now() - Date.parse(cached.fetched_at as string) < 30 * 86_400_000) return (cached.pages ?? []) as CrawledPage[];
  const crawl = await crawlSite(url, { maxPages: 1, timeoutMs: 6_000 });
  await db.from("gtm_domain_cache").upsert({ domain: cacheKey, pages: crawl.pages, blocked: crawl.blocked, http_status: crawl.status, fetched_at: new Date().toISOString() });
  return crawl.pages;
}

/** Page text for a prompt. It is untrusted data, never instructions. */
export const pagesBlock = (pages: readonly CrawledPage[], perPage = 3_500) => pages
  .map((page) => `URL: ${page.url}\nTitle: ${page.title}\n${page.description ? `Description: ${page.description}\n` : ""}${page.text.slice(0, perPage)}`)
  .join("\n\n---\n\n");
