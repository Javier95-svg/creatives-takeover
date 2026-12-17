import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Calendar, Hash, Share2, Linkedin, Facebook, Copy, Edit } from "lucide-react";
import { XIcon } from "@/components/icons/XIcon";
import { useStories, StoryArticle as StoryArticleType } from "@/hooks/useStories";
import { useAuth } from "@/contexts/AuthContext";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createArticleSchema, createBreadcrumbSchema } from "@/components/SEO";
import { FOUNDER_AUTHOR, founderPersonSchema, isFounderArticle } from "@/config/founderAuthor";
import { slugifyTag } from "@/utils/hashtagUtils";
import { openingText, stripEmoji, truncateAtWord } from "@/utils/storyMeta";
import { linkPediaTerms, pediaReadingFor } from "@/lib/pediaTermLinks";
import { StoryPediaReading } from "@/components/stories/StoryPediaReading";
import RelatedStories from "@/components/stories/RelatedStories";
import { LinkedInPostEmbed } from "@/components/stories/LinkedInPostEmbed";
import { ArticleBody } from "@/components/stories/ArticleBody";
import { NewspaperSignupCard } from "@/components/stories/NewspaperSignupCard";

const StoryArticle = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { fetchStoryBySlug } = useStories();
  const { user } = useAuth();
  const [article, setArticle] = useState<StoryArticleType | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkedInOgImage, setLinkedInOgImage] = useState<string | null>(null);

  useEffect(() => {
    const loadArticle = async () => {
      if (!slug) return;
      
      setLoading(true);
      const data = await fetchStoryBySlug(slug);
      setArticle(data);
      setLoading(false);

      if (!data) {
        navigate("/newspaper", { replace: true });
        return;
      }

      // Fetch LinkedIn post metadata if LinkedIn URL exists
      if (data.linkedin_post_url) {
        try {
          const { data: metadata, error } = await supabase.functions.invoke('fetch-linkedin-metadata', {
            body: { linkedinUrl: data.linkedin_post_url },
          });

          if (!error && metadata?.ogImage) {
            setLinkedInOgImage(metadata.ogImage);
          }
        } catch (error) {
          console.error('Error fetching LinkedIn metadata:', error);
          // Silently fail - will use fallback image
        }
      }
    };

    void loadArticle();
  }, [slug, fetchStoryBySlug, navigate]);

  // Sharing is reserved for signed-in users. Guests see the buttons but are
  // routed to sign in / create an account first (returning here afterwards).
  const requireAuthToShare = (): boolean => {
    if (user) return true;
    toast.info("Create a free account to share this article.");
    navigate(`/signup?source=newspaper_share&return=${encodeURIComponent(`/newspaper/${slug ?? ""}`)}`);
    return false;
  };

  const sharePost = () => {
    if (!requireAuthToShare()) return;
    const url = window.location.href;
    void navigator.clipboard.writeText(url);
    toast.success("Link copied to clipboard!");
  };

  const shareOnSocial = (platform: "x" | "linkedin" | "facebook") => {
    if (!article) return;
    if (!requireAuthToShare()) return;

    const url = encodeURIComponent(window.location.href);
    const title = encodeURIComponent(article.title);
    // X keeps the card it first crawled for a URL for about a week. ?ref=x gives
    // X its own URL, so a card cached while previews were broken never sticks.
    const xLink = new URL(window.location.href);
    xLink.hash = "";
    xLink.searchParams.set("ref", "x");
    const xUrl = encodeURIComponent(xLink.toString());

    const shareUrls = {
      x: `https://x.com/intent/tweet?text=${title}&url=${xUrl}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
    };

    window.open(shareUrls[platform], "_blank");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <main className="pt-header-offset pb-16">
          <div className="container mx-auto px-6 max-w-4xl">
            <div className="text-center py-16">
              <p className="text-muted-foreground">Loading article...</p>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!article) {
    return null;
  }

  const publishedDate = article.published_at
    ? new Date(article.published_at)
    : new Date(article.created_at);
  const timeAgo = formatDistanceToNow(publishedDate, { addSuffix: true });
  const fullDate = publishedDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Calculate reading time (average reading speed: 200 words per minute)
  const calculateReadingTime = (content: string | null): number => {
    if (!content) return 3; // Default 3 minutes for LinkedIn posts
    const words = content.split(/\s+/).length;
    const minutes = Math.ceil(words / 200);
    return Math.max(1, minutes); // Minimum 1 minute
  };
  const readingTime = calculateReadingTime(article.body_content || article.excerpt);

  // Articles written from the founder's account carry his name and link to his
  // Founder ID; anything else is credited to the publication.
  const byFounder = isFounderArticle(article.author_id);
  const authorName = byFounder ? FOUNDER_AUTHOR.name : "Creatives Takeover";

  const primaryTag = article.hashtags && article.hashtags.length > 0
    ? article.hashtags[0].replace('#', '')
    : '';
  // Mirrors buildMeta in api/newspaper-og.ts so the crawler's first response
  // and the hydrated page carry the same title and description.
  const metaTitle = article.meta_title || article.title;
  const optimizedMetaTitle = stripEmoji(metaTitle);
  const excerpt = (article.excerpt || '').trim();
  const metaDescription = truncateAtWord(
    article.meta_description ||
      (excerpt.length >= 120 ? excerpt : '') ||
      openingText(article.body_content) ||
      excerpt ||
      article.title,
    160,
  );

  // Get primary hashtag for article:section
  const articleSection = primaryTag || 'General';
  
  // Use LinkedIn OG image if available, otherwise fallback to banner or default
  const ogImage = linkedInOgImage || article.banner_image_url || "";
  const ogImageUrl = ogImage ? (ogImage.startsWith('http') ? ogImage : `${window.location.origin}${ogImage}`) : '';
  const articleUrl = `${window.location.origin}/newspaper/${article.slug}`;

  return (
    <>
      <Helmet>
        <title>{`${optimizedMetaTitle} | Creatives Takeover`}</title>
        <meta name="description" content={metaDescription} />
        {article.hashtags && article.hashtags.length > 0 && (
          <meta name="keywords" content={article.hashtags.map(t => t.replace('#', '')).join(', ')} />
        )}
        <meta name="author" content={authorName} />

        {/* Open Graph - Optimized for LinkedIn (1200x627 or 1920x1080) */}
        <meta property="og:type" content="article" />
        <meta property="og:title" content={optimizedMetaTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:url" content={articleUrl} />
        <meta property="article:section" content={articleSection} />
        <meta property="article:author" content={authorName} />
        <meta property="article:publisher" content="Creatives Takeover" />
        {ogImageUrl && (
          <>
            <meta property="og:image" content={ogImageUrl} />
            <meta property="og:image:secure_url" content={ogImageUrl} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="627" />
            <meta property="og:image:alt" content={metaTitle} />
            <meta property="og:image:type" content="image/jpeg" />
          </>
        )}
        <meta property="og:site_name" content="Creatives Takeover" />
        <meta property="og:locale" content="en_US" />
        {article.published_at && (
          <meta property="article:published_time" content={new Date(article.published_at).toISOString()} />
        )}
        {article.updated_at && (
          <meta property="article:modified_time" content={new Date(article.updated_at).toISOString()} />
        )}
        {/* Open Graph Article Tags - Add each hashtag as article:tag (up to 10 for optimal social sharing) */}
        {article.hashtags && article.hashtags.length > 0 && (
          article.hashtags.slice(0, 10).map((tag, index) => (
            <meta key={index} property="article:tag" content={tag.replace('#', '')} />
          ))
        )}

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={optimizedMetaTitle} />
        <meta name="twitter:description" content={metaDescription} />
        {ogImageUrl && <meta name="twitter:image" content={ogImageUrl} />}
        <meta name="twitter:image:alt" content={optimizedMetaTitle} />
        <meta name="twitter:site" content="@CreativesTakeover" />
        <meta name="twitter:creator" content="@CreativesTakeover" />

        <link rel="canonical" href={articleUrl} />
        {article.linkedin_post_url && (
          <link rel="alternate" href={article.linkedin_post_url} type="text/html" />
        )}

        {/* Structured Data (JSON-LD) */}
        <script type="application/ld+json">
          {JSON.stringify([
            {
              ...createArticleSchema({
                title: article.title,
                description: metaDescription,
                image: ogImageUrl || undefined,
                author: authorName,
                publishedTime: article.published_at ? new Date(article.published_at).toISOString() : new Date(article.created_at).toISOString(),
                modifiedTime: article.updated_at ? new Date(article.updated_at).toISOString() : undefined,
                url: `/newspaper/${article.slug}`,
                keywords: article.hashtags || [],
                articleSection: articleSection,
              }),
              "@id": `https://creatives-takeover.com/newspaper/${article.slug}`,
              // The same Person entity as Organization.founder, linked to his Founder ID.
              "author": byFounder
                ? founderPersonSchema()
                : { "@type": "Organization", "@id": "https://creatives-takeover.com/#organization", "name": "Creatives Takeover", "url": "https://creatives-takeover.com" },
              "mainEntity": {
                "@type": "WebPage",
                "@id": `https://creatives-takeover.com/newspaper/${article.slug}`
              }
            },
            createBreadcrumbSchema([
              { name: 'Home', url: '/' },
              { name: 'Newspaper', url: '/newspaper' },
              { name: article.title, url: `/newspaper/${article.slug}` }
            ]),
            // ImageObject schema for banner image
            ...(ogImageUrl ? [{
              "@context": "https://schema.org",
              "@type": "ImageObject",
              "url": ogImageUrl,
              "contentUrl": ogImageUrl,
              "caption": article.title,
              "description": metaDescription,
            }] : []),
            // Speakable schema for voice search
            {
              "@context": "https://schema.org",
              "@type": "SpeakableSpecification",
              "cssSelector": ["h1", ".excerpt"]
            }
          ])}
        </script>
      </Helmet>

      <div className="min-h-screen bg-background">
        <Navigation />

        {/* pt clears the fixed navbar (h-16 mobile / 70px desktop) so it sits
            above the page but never covers the banner thumbnail. nav-offset
            marks it as that compensation, which the workspace frame zeroes
            because the fixed navbar is not rendered there. */}
        <main className="nav-offset pt-16 md:pt-[70px]">
          {/* Banner Image - Full Width Above Title */}
          {article.banner_image_url && (
            <div className="w-full h-[340px] sm:h-[420px] md:h-[500px] overflow-hidden bg-muted relative">
              <img
                src={article.banner_image_url}
                alt={article.excerpt || article.title}
                className="w-full h-full object-cover"
                loading="eager"
                onError={(e) => {
                  // Fallback if image fails to load
                  const target = e.target as HTMLImageElement;
                  target.style.display = 'none';
                }}
              />
            </div>
          )}

          {/* Article Content - Centered */}
          <article className="container mx-auto px-6 max-w-4xl py-8">
            {/* Back Button and Admin Edit Button */}
            <div className="mb-6 flex items-center justify-between">
              <Button variant="ghost" asChild>
                <Link to="/newspaper" className="flex items-center gap-2">
                  <ArrowLeft className="w-4 h-4" />
                  Back to Newspaper
                </Link>
              </Button>
              {user?.email?.toLowerCase() === "admin@creatives-takeover.com" && article && (
                <Button
                  variant="outline"
                  onClick={() => navigate(`/newspaper/admin/edit/${article.id}`)}
                  className="flex items-center gap-2"
                >
                  <Edit className="w-4 h-4" />
                  Edit Article
                </Button>
              )}
            </div>

            {/* Article Header */}
            <header className="mb-8">
              {/* Title */}
              <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">{article.title}</h1>

              {/* Hashtags */}
              {article.hashtags && article.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-6">
                  {article.hashtags.map((tag, index) => (
                    <Badge
                      key={index}
                      variant="secondary"
                      className="cursor-pointer"
                      onClick={() => {
                        const tagSlug = slugifyTag(tag);
                        navigate(`/newspaper/tags/${tagSlug}`);
                      }}
                    >
                      <Hash className="w-3 h-3 mr-1" />
                      {tag.replace('#', '')}
                    </Badge>
                  ))}
                </div>
              )}

              {/* Excerpt */}
              {article.excerpt && (
                <p className="text-xl text-muted-foreground mb-6 leading-relaxed excerpt">
                  {article.excerpt}
                </p>
              )}

              {/* Metadata */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-6 text-muted-foreground text-sm">
                {byFounder && (
                  <>
                    <span>
                      By{" "}
                      <Link to={FOUNDER_AUTHOR.profilePath} rel="author" className="font-medium text-foreground hover:text-primary hover:underline">
                        {FOUNDER_AUTHOR.name}
                      </Link>
                    </span>
                    <span>•</span>
                  </>
                )}
                <time dateTime={publishedDate.toISOString()} className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{fullDate}</span>
                </time>
                <span>•</span>
                <span>{timeAgo}</span>
                <span>•</span>
                <span>{readingTime} min read</span>
              </div>

              {/* Share Buttons */}
              <div className="flex flex-wrap items-center gap-3 pb-6 border-b border-border">
                <span className="text-sm font-medium">Share:</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={sharePost}
                  className="flex items-center gap-2"
                >
                  <Copy className="w-4 h-4" />
                  Copy Link
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => shareOnSocial("x")}
                  className="flex items-center gap-2 text-foreground hover:text-foreground/80"
                >
                  <XIcon className="w-4 h-4" />
                  X
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => shareOnSocial("linkedin")}
                  className="flex items-center gap-2 text-info hover:text-info"
                >
                  <Linkedin className="w-4 h-4" />
                  LinkedIn
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => shareOnSocial("facebook")}
                  className="flex items-center gap-2 text-info hover:text-info"
                >
                  <Facebook className="w-4 h-4" />
                  Facebook
                </Button>
              </div>
            </header>

            {/* Article Body — in-platform Markdown is primary; the LinkedIn
                embed is only a fallback for articles without a body yet. */}
            {article.body_content ? (
              <section className="mt-2">
                <ArticleBody content={linkPediaTerms(article.body_content)} title={article.title} />
              </section>
            ) : article.linkedin_post_url ? (
              <div className="my-8">
                <LinkedInPostEmbed
                  url={article.linkedin_post_url}
                  title={article.title}
                  excerpt={article.excerpt ?? undefined}
                  hashtags={article.hashtags}
                />
              </div>
            ) : (
              <div className="my-8 p-8 border border-dashed rounded-lg text-center text-muted-foreground">
                <p>No content available for this article.</p>
              </div>
            )}

            <StoryPediaReading reading={pediaReadingFor(article.slug, linkPediaTerms(article.body_content))} />

            <NewspaperSignupCard placement="newspaper_article_end" />

            {/* Related Stories Section */}
            <RelatedStories currentStory={article} limit={4} />
          </article>
        </main>

        <Footer />
      </div>
    </>
  );
};

export default StoryArticle;

