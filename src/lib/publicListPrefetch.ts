import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { PUBLIC_LIST_CACHE } from '@/lib/publicListCache';

/*
 * The Newspaper and Podcast lists used to be requested only once the page's own
 * code had downloaded and mounted, about 1.3-1.5 s into a cold visit (more when
 * signed in, as the workspace loads first). App boot now starts the request for
 * the route being opened, so the data downloads alongside the page code, and the
 * last list a visitor saw is kept in localStorage so a return visit shows it at
 * once while a fresh copy loads. Only published, public rows are stored.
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

export async function fetchPublishedStoryRows(signal?: AbortSignal) {
  let query = supabase.from('stories_articles')
    .select(STORY_LIST_FIELDS).eq('status', 'published')
    .order('published_at', { ascending: false });
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  const rows = data ?? [];
  writeListSnapshot('stories', rows);
  return rows;
}

export async function fetchPodcastEpisodeRows(signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  // podcast_episodes is not in the generated Supabase types yet.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any).from('podcast_episodes').select('*').order('created_at', { ascending: false });
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  if (error) throw error;
  const rows: Record<string, unknown>[] = Array.isArray(data) ? data : [];
  // The admin also receives unpublished episodes; those never go to storage.
  writeListSnapshot('podcast', rows.filter((row) => row.is_published === true));
  return rows;
}

/** Starts the list request for the route being opened, before its page code has loaded. */
export function prefetchPublicListForPath(pathname: string, queryClient: QueryClient) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/newspaper' || path.startsWith('/newspaper/tags/')) {
    void queryClient.prefetchQuery({ queryKey: STORY_LIST_QUERY_KEY, ...PUBLIC_LIST_CACHE, queryFn: ({ signal }) => fetchPublishedStoryRows(signal) });
  } else if (path === '/podcast') {
    void queryClient.prefetchQuery({ queryKey: PODCAST_LIST_QUERY_KEY, ...PUBLIC_LIST_CACHE, queryFn: ({ signal }) => fetchPodcastEpisodeRows(signal) });
  }
}
