import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PUBLIC_LIST_CACHE } from '@/lib/publicListCache';
import { PODCAST_LIST_QUERY_KEY, fetchPublishedPodcastRows, readListSnapshot } from '@/lib/publicListPrefetch';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import {
  normalizeGuestWebsite,
  normalizeInstagramUrl,
  normalizeLinkedInUrl,
  parseYouTubeId,
} from '@/lib/podcast';
import { generateMentorSlug } from '@/utils/mentorSlug';

export interface PodcastEpisode {
  id: string;
  title: string;
  description: string;
  youtube_url: string;
  youtube_video_id: string;
  /** Slug of the mentor featured in this episode; empty when it is not an interview. */
  mentor_slug: string;
  /** Guest featured in this episode; empty when there is no guest. */
  guest_name: string;
  /** Absolute URL of the guest's project site; empty when unknown. */
  guest_website: string;
  /** Absolute URL of the guest's LinkedIn profile; empty when unknown. */
  guest_linkedin: string;
  /** Absolute URL of the guest's Instagram profile; empty when unknown. */
  guest_instagram: string;
  hashtags: string[];
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface PodcastEpisodeInput {
  title: string;
  description: string;
  youtube_url: string;
  hashtags: string[];
  mentor_slug?: string;
  guest_name?: string;
  guest_website?: string;
  guest_linkedin?: string;
  guest_instagram?: string;
  is_published?: boolean;
}

const PODCAST_ADMIN_EMAIL = 'admin@creatives-takeover.com';

// podcast_episodes isn't in the generated Supabase types yet; cast through `any`
// (same pattern as the other freshly-added tables in this codebase).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (supabase as any).from('podcast_episodes');

function mapRow(row: Record<string, unknown>): PodcastEpisode {
  return {
    id: String(row.id),
    title: typeof row.title === 'string' ? row.title : '',
    description: typeof row.description === 'string' ? row.description : '',
    youtube_url: typeof row.youtube_url === 'string' ? row.youtube_url : '',
    youtube_video_id: typeof row.youtube_video_id === 'string' ? row.youtube_video_id : '',
    hashtags: Array.isArray(row.hashtags) ? (row.hashtags as string[]) : [],
    mentor_slug: typeof row.mentor_slug === 'string' ? row.mentor_slug : '',
    guest_name: typeof row.guest_name === 'string' ? row.guest_name : '',
    guest_website: typeof row.guest_website === 'string' ? row.guest_website : '',
    guest_linkedin: typeof row.guest_linkedin === 'string' ? row.guest_linkedin : '',
    guest_instagram: typeof row.guest_instagram === 'string' ? row.guest_instagram : '',
    is_published: Boolean(row.is_published),
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
  };
}

// The mentor profile matches on the exact slug, so accept whatever the admin
// pastes — the slug, the mentor's name, or the full /mentorship/<slug> URL — and
// store the slug form.
function normalizeMentorSlug(value: string | undefined): string | null {
  const lastSegment = (value ?? '').trim().split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() ?? '';
  return generateMentorSlug(lastSegment) || null;
}

// The podcast is a chronological feed: an episode's upload time is its source
// of truth, rather than a manually assigned position.
function newestFirst(episodes: PodcastEpisode[]): PodcastEpisode[] {
  return [...episodes].sort((a, b) => {
    const newest = Date.parse(b.created_at) - Date.parse(a.created_at);
    return Number.isNaN(newest) ? 0 : newest;
  });
}

export function usePodcastEpisodes() {
  const { user } = useAuth();
  const isAdmin = user?.email?.toLowerCase() === PODCAST_ADMIN_EMAIL;

  const queryClient = useQueryClient();
  // Shows at once: the list App boot already fetched, else the last published
  // list this browser saw; a fresh copy replaces it (see publicListPrefetch).
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>(() => newestFirst((
    queryClient.getQueryData<Record<string, unknown>[]>(PODCAST_LIST_QUERY_KEY)
    ?? readListSnapshot<Record<string, unknown>>('podcast') ?? []).map(mapRow)));
  const [isLoading, setIsLoading] = useState(() => episodes.length === 0);
  const [isSaving, setIsSaving] = useState(false);

  const fetchEpisodes = useCallback(async () => {
    try {
      // Reuses the request App boot started for /podcast (public, no session).
      const published = await queryClient.fetchQuery({
        queryKey: PODCAST_LIST_QUERY_KEY,
        ...PUBLIC_LIST_CACHE,
        queryFn: ({ signal }) => fetchPublishedPodcastRows(signal),
      });
      setEpisodes(newestFirst(published.map(mapRow)));
      setIsLoading(false);
      if (isAdmin) {
        // Unpublished episodes need the admin's session; they join the list
        // when that answer arrives, without holding the published ones back.
        const { data, error } = await table().select('*').order('created_at', { ascending: false });
        if (error) throw error;
        setEpisodes(newestFirst((Array.isArray(data) ? data : []).map(mapRow)));
      }
    } catch (error) {
      // Keep whatever is on screen (the saved list, if any).
      console.error('Error fetching podcast episodes:', error);
    } finally {
      setIsLoading(false);
    }
  }, [queryClient, isAdmin]);

  useEffect(() => {
    void fetchEpisodes();
  }, [fetchEpisodes]);

  // After an admin change the cached list is out of date for the next visit.
  const dropCachedList = useCallback(() => queryClient.removeQueries({ queryKey: PODCAST_LIST_QUERY_KEY }), [queryClient]);

  const createEpisode = useCallback(
    async (input: PodcastEpisodeInput): Promise<PodcastEpisode | null> => {
      if (!isAdmin) {
        toast.error('Only the admin can add episodes');
        return null;
      }
      const videoId = parseYouTubeId(input.youtube_url);
      if (!videoId) {
        toast.error('Enter a valid YouTube link');
        return null;
      }
      setIsSaving(true);
      try {
        const payload = {
          title: input.title.trim(),
          description: input.description.trim(),
          youtube_url: input.youtube_url.trim(),
          youtube_video_id: videoId,
          hashtags: input.hashtags,
          mentor_slug: normalizeMentorSlug(input.mentor_slug),
          guest_name: input.guest_name?.trim() || null,
          guest_website: normalizeGuestWebsite(input.guest_website),
          guest_linkedin: normalizeLinkedInUrl(input.guest_linkedin),
          guest_instagram: normalizeInstagramUrl(input.guest_instagram),
          is_published: input.is_published ?? true,
        };
        const { data, error } = await table().insert([payload]).select().single();
        if (error) throw error;
        const created = mapRow(data);
        setEpisodes((prev) => newestFirst([created, ...prev]));
        dropCachedList();
        toast.success('Episode published');
        return created;
      } catch (error) {
        console.error('Error creating podcast episode:', error);
        toast.error('Failed to publish episode');
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [isAdmin, dropCachedList]
  );

  const updateEpisode = useCallback(
    async (id: string, input: PodcastEpisodeInput): Promise<PodcastEpisode | null> => {
      if (!isAdmin) {
        toast.error('Only the admin can edit episodes');
        return null;
      }
      const videoId = parseYouTubeId(input.youtube_url);
      if (!videoId) {
        toast.error('Enter a valid YouTube link');
        return null;
      }
      setIsSaving(true);
      try {
        const payload: Record<string, unknown> = {
          title: input.title.trim(),
          description: input.description.trim(),
          youtube_url: input.youtube_url.trim(),
          youtube_video_id: videoId,
          hashtags: input.hashtags,
          mentor_slug: normalizeMentorSlug(input.mentor_slug),
          guest_name: input.guest_name?.trim() || null,
          guest_website: normalizeGuestWebsite(input.guest_website),
          guest_linkedin: normalizeLinkedInUrl(input.guest_linkedin),
          guest_instagram: normalizeInstagramUrl(input.guest_instagram),
        };
        if (input.is_published !== undefined) payload.is_published = input.is_published;
        const { data, error } = await table().update(payload).eq('id', id).select().single();
        if (error) throw error;
        const updated = mapRow(data);
        setEpisodes((prev) => newestFirst(prev.map((ep) => (ep.id === id ? updated : ep))));
        dropCachedList();
        toast.success('Episode updated');
        return updated;
      } catch (error) {
        console.error('Error updating podcast episode:', error);
        toast.error('Failed to update episode');
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [isAdmin, dropCachedList]
  );

  const deleteEpisode = useCallback(
    async (id: string): Promise<boolean> => {
      if (!isAdmin) {
        toast.error('Only the admin can delete episodes');
        return false;
      }
      try {
        const { error } = await table().delete().eq('id', id);
        if (error) throw error;
        setEpisodes((prev) => prev.filter((ep) => ep.id !== id));
        dropCachedList();
        toast.success('Episode removed');
        return true;
      } catch (error) {
        console.error('Error deleting podcast episode:', error);
        toast.error('Failed to remove episode');
        return false;
      }
    },
    [isAdmin, dropCachedList]
  );

  return {
    episodes,
    isLoading,
    isSaving,
    isAdmin,
    fetchEpisodes,
    createEpisode,
    updateEpisode,
    deleteEpisode,
  };
}
