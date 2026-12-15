import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Plus, Mic, ChevronLeft, ChevronRight } from "lucide-react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import PodcastWallpaper from "@/components/wallpapers/PodcastWallpaper";
import PodcastHero from "@/components/podcast/PodcastHero";
import PodcastEpisodeBanner from "@/components/podcast/PodcastEpisodeBanner";
import PodcastPlayerModal from "@/components/podcast/PodcastPlayerModal";
import PodcastEpisodeFormDialog from "@/components/podcast/PodcastEpisodeFormDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  PODCAST_PAGE_SIZE,
  PODCAST_TOPICS,
  clampPodcastPage,
  episodeMatchesTopic,
  podcastPageCount,
  podcastTopicById,
} from "@/lib/podcast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  usePodcastEpisodes,
  type PodcastEpisode,
  type PodcastEpisodeInput,
} from "@/hooks/usePodcastEpisodes";

const Podcast = () => {
  const {
    episodes,
    isLoading,
    isSaving,
    isAdmin,
    createEpisode,
    updateEpisode,
    deleteEpisode,
  } = usePodcastEpisodes();

  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedEpisode, setPlaying] = useState<PodcastEpisode | null>(null);
  const linkedEpisodeId = searchParams.get('episode');
  const playing = linkedEpisodeId
    ? episodes.find(episode => episode.id === linkedEpisodeId && episode.is_published) ?? null
    : selectedEpisode;
  const closePlayer = () => {
    setPlaying(null);
    if (linkedEpisodeId) setSearchParams(params => { params.delete('episode'); return params; }, { replace: true });
  };
  // Topic filter and page live in the URL (?topic=…&page=…) so a filtered
  // page can be shared and the back button returns to it.
  const activeTopic = podcastTopicById(searchParams.get('topic'));
  const topicsWithEpisodes = useMemo(
    () => PODCAST_TOPICS
      .map(topic => ({ topic, count: episodes.filter(episode => episodeMatchesTopic(episode, topic)).length }))
      .filter(({ count }) => count > 0),
    [episodes],
  );
  const filteredEpisodes = useMemo(
    () => (activeTopic ? episodes.filter(episode => episodeMatchesTopic(episode, activeTopic)) : episodes),
    [episodes, activeTopic],
  );
  const pageCount = podcastPageCount(filteredEpisodes.length);
  const currentPage = clampPodcastPage(searchParams.get('page'), pageCount);
  const pageStart = (currentPage - 1) * PODCAST_PAGE_SIZE;
  const pageEpisodes = filteredEpisodes.slice(pageStart, pageStart + PODCAST_PAGE_SIZE);
  const episodesTopRef = useRef<HTMLDivElement>(null);

  const selectTopic = (topicId: string | null) => {
    setSearchParams(params => {
      if (topicId) params.set('topic', topicId);
      else params.delete('topic');
      params.delete('page');
      return params;
    }, { replace: true });
  };

  const goToPage = (page: number) => {
    setSearchParams(params => {
      if (page > 1) params.set('page', String(page));
      else params.delete('page');
      return params;
    });
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    episodesTopRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PodcastEpisode | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PodcastEpisode | null>(null);
  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (episode: PodcastEpisode) => {
    setEditing(episode);
    setFormOpen(true);
  };

  const handleSubmit = (input: PodcastEpisodeInput) =>
    editing ? updateEpisode(editing.id, input) : createEpisode(input);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await deleteEpisode(pendingDelete.id);
    setPendingDelete(null);
  };

  return (
    <>
      <Helmet>
        <title>Founders Unleashed — Podcast | Creatives Takeover</title>
        <meta
          name="description"
          content="Founders Unleashed: conversations with founders building real products, told as stories, not pitches. Unusual paths, contrarian bets, and the hard moments behind the company — watch every episode inside Creatives Takeover."
        />
        <meta property="og:title" content="Founders Unleashed — Podcast | Creatives Takeover" />
        <meta
          property="og:description"
          content="A series of conversations with founders building real products, told as stories, not pitches."
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://creatives-takeover.com/podcast" />
        <meta property="og:site_name" content="Creatives Takeover" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="canonical" href="https://creatives-takeover.com/podcast" />
        {/* Warm up YouTube connections so the in-platform player starts faster on click. */}
        <link rel="preconnect" href="https://www.youtube.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />
        <link rel="preconnect" href="https://www.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://googlevideo.com" />
        <link rel="dns-prefetch" href="https://yt3.ggpht.com" />
      </Helmet>

      <div className="min-h-screen bg-background">
        <PodcastWallpaper />
        <Navigation />

        <main className="relative pb-20">
          {/* Hero */}
          <section className="relative flex min-h-[78vh] items-center justify-center overflow-hidden sm:min-h-[82vh] z-10">
            <PodcastHero />
          </section>

          {/* Episodes */}
          <section className="relative z-10 -mt-6">
            <div ref={episodesTopRef} className="container mx-auto max-w-5xl scroll-mt-24 px-4 sm:px-6">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-foreground sm:text-3xl">Episodes</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Tap any episode to watch it right here.
                  </p>
                </div>
                {isAdmin && (
                  <Button onClick={openAdd} className="gap-2">
                    <Plus className="h-4 w-4" />
                    Add episode
                  </Button>
                )}
              </div>

              {!isLoading && topicsWithEpisodes.length > 0 && (
                <div className="mb-8" role="group" aria-label="Filter episodes by topic">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    What are you looking for?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[{ topic: null, count: episodes.length }, ...topicsWithEpisodes].map(({ topic, count }) => {
                      const isActive = (topic?.id ?? null) === (activeTopic?.id ?? null);
                      return (
                        <button
                          key={topic?.id ?? 'all'}
                          type="button"
                          onClick={() => selectTopic(topic?.id ?? null)}
                          aria-pressed={isActive}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive
                              ? "border-primary bg-primary text-primary-foreground shadow-sm"
                              : "border-border/70 bg-card/70 text-foreground backdrop-blur-sm hover:-translate-y-0.5 hover:border-primary/50 hover:text-primary motion-reduce:hover:translate-y-0"
                          )}
                        >
                          {topic?.label ?? 'All episodes'}
                          <span
                            className={cn(
                              "rounded-full px-1.5 text-xs tabular-nums",
                              isActive ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground"
                            )}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isLoading ? (
                <div className="space-y-5">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="flex flex-col gap-4 rounded-2xl border border-border/60 bg-card/50 p-4 sm:flex-row"
                    >
                      <div className="aspect-video w-full shrink-0 animate-pulse rounded-xl bg-muted sm:w-72 lg:w-80" />
                      <div className="flex-1 space-y-3 py-2">
                        <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
                        <div className="h-4 w-full animate-pulse rounded bg-muted" />
                        <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : episodes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 px-6 py-16 text-center">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Mic className="h-6 w-6" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground">No episodes yet</h3>
                  <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                    {isAdmin
                      ? "Add your first episode to kick off Founders Unleashed."
                      : "New episodes are on the way. Check back soon."}
                  </p>
                  {isAdmin && (
                    <Button onClick={openAdd} className="mt-5 gap-2">
                      <Plus className="h-4 w-4" />
                      Add episode
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {pageEpisodes.map((episode, index) => (
                    <PodcastEpisodeBanner
                      key={episode.id}
                      episode={episode}
                      priority={index < 2}
                      isAdmin={isAdmin}
                      onPlay={episode => {
                        if (linkedEpisodeId) setSearchParams(params => { params.delete('episode'); return params; }, { replace: true });
                        setPlaying(episode);
                      }}
                      onEdit={openEdit}
                      onDelete={setPendingDelete}
                    />
                  ))}
                </div>
              )}

              {!isLoading && pageCount > 1 && (
                <nav aria-label="Episode pages" className="mt-10 flex flex-col items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() => goToPage(currentPage - 1)}
                      disabled={currentPage === 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    {Array.from({ length: pageCount }, (_, index) => index + 1).map(page => (
                      <button
                        key={page}
                        type="button"
                        onClick={() => goToPage(page)}
                        aria-current={page === currentPage ? 'page' : undefined}
                        aria-label={`Page ${page}`}
                        className={cn(
                          "inline-flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          page === currentPage
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "border border-border/70 bg-card/70 text-foreground hover:border-primary/50 hover:text-primary"
                        )}
                      >
                        {page}
                      </button>
                    ))}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 rounded-full"
                      onClick={() => goToPage(currentPage + 1)}
                      disabled={currentPage === pageCount}
                      aria-label="Next page"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Episodes {pageStart + 1}–{pageStart + pageEpisodes.length} of {filteredEpisodes.length}
                  </p>
                </nav>
              )}
            </div>
          </section>
        </main>

        <Footer />
      </div>

      {/* In-platform player */}
      {playing && (
        <PodcastPlayerModal
          videoId={playing.youtube_video_id}
          title={playing.title}
          onClose={closePlayer}
        />
      )}

      {/* Admin add / edit */}
      {isAdmin && (
        <PodcastEpisodeFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          episode={editing}
          isSaving={isSaving}
          onSubmit={handleSubmit}
        />
      )}

      {/* Admin delete confirm */}
      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this episode?</AlertDialogTitle>
            <AlertDialogDescription>
              “{pendingDelete?.title}” will be removed from the podcast. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default Podcast;
