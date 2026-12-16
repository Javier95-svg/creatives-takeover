import type { QueryClient } from '@tanstack/react-query';
import { supabaseBrowserConfig } from '@/integrations/supabase/env';
import { PUBLIC_LIST_CACHE } from '@/lib/publicListCache';

/*
 * The Newspaper and Podcast lists used to be requested only once the page's own
 * code had downloaded and mounted, and signed in that came after the workspace
 * shell, so the episodes appeared ~6 s into a throttled visit. Three things now
 * keep them fast:
 * - App boot starts the list request and the page code for the route being
 *   opened, so both download alongside the workspace instead of after it.
 * - The lists are public, so they are read with the public key over plain
 *   fetch. They never wait for the browser session to load or refresh, which
 *   every supabase-js request does first.
 * - The last list a visitor saw is kept in localStorage, so a return visit
 *   shows it at once while a fresh copy loads. Only published rows are stored.
 */

export const STORY_LIST_FIELDS = 'id,slug,title,banner_image_url,linkedin_post_url,excerpt,hashtags,author_id,status,published_at,meta_title,meta_description,created_at,updated_at';
export const STORY_LIST_QUERY_KEY = ['public-stories', 'list'] as const;
export const PODCAST_LIST_QUERY_KEY = ['podcast-episodes', 'list'] as const;

const SNAPSHOT_PREFIX = 'ct-public-list:';
const SNAPSHOT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
type SnapshotName = 'stories' | 'podcast';

export function readListSnapshot<T>(name: SnapshotName): T[] | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_PREFIX + name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; rows?: unknown };
    if (!Array.isArray(parsed.rows) || !parsed.rows.length) return null;
    if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > SNAPSHOT_MAX_AGE_MS) return null;
    return parsed.rows as T[];
  } catch {
    return null;
  }
}

function writeListSnapshot(name: SnapshotName, rows: unknown[]) {
  try {
    localStorage.setItem(SNAPSHOT_PREFIX + name, JSON.stringify({ savedAt: Date.now(), rows }));
  } catch {
    /* storage full or unavailable: the page still loads from the network */
  }
}

/** A public-key read: what a signed-out visitor may see, whoever is signed in. */
async function readPublicRows(pathAndQuery: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const { url, publishableKey } = supabaseBrowserConfig;
  const response = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${publishableKey}`, Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`Public list request failed (${response.status})`);
  const data: unknown = await response.json();
  return Array.isArray(data) ? data as Record<string, unknown>[] : [];
}

export async function fetchPublishedStoryRows(signal?: AbortSignal) {
  const rows = await readPublicRows(`stories_articles?select=${STORY_LIST_FIELDS}&status=eq.published&order=published_at.desc`, signal);
  writeListSnapshot('stories', rows);
  return rows;
}

export async function fetchPublishedPodcastRows(signal?: AbortSignal) {
  const rows = await readPublicRows('podcast_episodes?select=*&is_published=eq.true&order=created_at.desc', signal);
  writeListSnapshot('podcast', rows);
  return rows;
}

/** Starts the list request and the page code for the route being opened. */
export function prefetchPublicListForPath(pathname: string, queryClient: QueryClient) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/newspaper' || path.startsWith('/newspaper/tags/')) {
    void queryClient.prefetchQuery({ queryKey: STORY_LIST_QUERY_KEY, ...PUBLIC_LIST_CACHE, queryFn: ({ signal }) => fetchPublishedStoryRows(signal) });
    // Same module App's lazy route loads; fetching it now overlaps the shell.
    if (path === '/newspaper') void import('@/pages/Stories').catch(() => undefined);
    else void import('@/pages/StoryTagPage').catch(() => undefined);
  } else if (path === '/podcast') {
    void queryClient.prefetchQuery({ queryKey: PODCAST_LIST_QUERY_KEY, ...PUBLIC_LIST_CACHE, queryFn: ({ signal }) => fetchPublishedPodcastRows(signal) });
    void import('@/pages/Podcast').catch(() => undefined);
  }
}
