// Vercel Edge Function — injects per-article Open Graph / Twitter meta tags into
// the SPA shell for /newspaper/:slug requests.
//
// Why: social crawlers (X/Twitter, LinkedIn, Facebook, Slack, …) do not execute
// JavaScript, so the per-article tags set client-side by react-helmet never run for
// them. They only read the static index.html, which ships generic site-wide OG tags.
// This function fetches the article and rewrites the <head> so shares show the real
// title and banner. Humans get the same correct tags and the SPA boots normally.
//
// Wired up via a rewrite in vercel.json: /newspaper/:slug -> /api/newspaper-og?slug=:slug

export const config = { runtime: 'edge' };

// --- Founder author: a copy of src/config/founderAuthor.ts ---
// The Edge bundler cannot import that file ("unsupported modules", deploys of
// 2026-11-19 failed), so the values live here too. tests/newspaper-og.test.ts
// keeps them identical to the source file.
const SITE_FOR_AUTHOR = 'https://creatives-takeover.com';

export const FOUNDER_AUTHOR = {
  profileId: 'b87c3c91-de0e-404b-b321-6dc918c0eb91',
  name: 'Javier Alonso',
  jobTitle: 'Founder and CEO',
  profilePath: '/profile/javier',
  sameAs: ['https://www.linkedin.com/in/javier-digital-marketing/', 'https://x.com/JavierForge'],
} as const;

export const founderPersonSchema = () => ({
  '@type': 'Person',
  '@id': `${SITE_FOR_AUTHOR}/about#founder`,
  name: FOUNDER_AUTHOR.name,
  jobTitle: FOUNDER_AUTHOR.jobTitle,
  url: `${SITE_FOR_AUTHOR}${FOUNDER_AUTHOR.profilePath}`,
  sameAs: [...FOUNDER_AUTHOR.sameAs],
});

const isFounderArticle = (authorId: string | null | undefined) => authorId === FOUNDER_AUTHOR.profileId;
// --- end of the copy ---

// --- Startup Pedia term links: a copy of src/lib/pediaTermLinks.ts ---
// The server-rendered article body links the first mention of a few Startup
// Pedia terms, exactly as the SPA does. tests/pedia-term-links.test.ts keeps
// this block identical to the source file.
interface PediaTermLink {
  /** Regular expression source, matched on word boundaries. */
  pattern: string;
  /** Acronyms match case-sensitively; phrases ignore case. */
  caseSensitive?: boolean;
  slug: string;
}

// Specific phrases first, then acronyms. Short acronyms that are also ordinary
// words or initials (IP, PE, SAM, SOM) are left out to avoid wrong links.
export const PEDIA_TERM_LINKS: PediaTermLink[] = [
  { pattern: "product[- ]market fit", slug: "product-market-fit" },
  { pattern: "minimum viable products?", slug: "minimum-viable-product" },
  { pattern: "customer acquisition costs?", slug: "customer-acquisition-cost" },
  { pattern: "(?:customer )?lifetime value", slug: "customer-lifetime-value" },
  { pattern: "go[- ]to[- ]market(?: strategy)?", slug: "go-to-market-strategy" },
  { pattern: "ideal customer profiles?", slug: "ideal-customer-profile" },
  { pattern: "unique selling (?:proposition|point)", slug: "unique-selling-proposition" },
  { pattern: "total addressable market", slug: "tam-sam-som" },
  { pattern: "monthly recurring revenue", slug: "mrr-and-arr" },
  { pattern: "annual recurring revenue", slug: "mrr-and-arr" },
  { pattern: "average order value", slug: "average-order-value" },
  { pattern: "return on ad spend", slug: "roi-and-roas" },
  { pattern: "net promoter score", slug: "net-promoter-score" },
  { pattern: "venture capital(?:ists?)?", slug: "venture-capital-vs-private-equity" },
  { pattern: "private equity", slug: "venture-capital-vs-private-equity" },
  { pattern: "pre-seed", slug: "pre-seed-vs-seed-funding" },
  { pattern: "series a", slug: "startup-funding-stages" },
  { pattern: "initial public offering", slug: "startup-funding-stages" },
  { pattern: "pitch decks?", slug: "pitch-deck-outline" },
  { pattern: "employee stock options?", slug: "employee-stock-option-plan" },
  { pattern: "non-disclosure agreements?", slug: "nda-and-intellectual-property" },
  { pattern: "intellectual property", slug: "nda-and-intellectual-property" },
  { pattern: "customer interviews?", slug: "customer-interview-questions" },
  { pattern: "customer discovery", slug: "measuring-customer-discovery-progress" },
  { pattern: "(?:startup |business )?incubators?", slug: "accelerator-vs-incubator" },
  { pattern: "cold emails?", slug: "cold-email-for-startups" },
  { pattern: "co-?founder agreements?", slug: "cofounder-agreement" },
  { pattern: "(?:founder )?vesting (?:schedules?|cliffs?)", slug: "founder-vesting" },
  { pattern: "(?:co-?founder )?equity splits?", slug: "cofounder-equity-split" },
  { pattern: "technical co-?founders?", slug: "how-to-evaluate-a-technical-cofounder" },
  { pattern: "letters? of intent", slug: "pre-sales-and-letters-of-intent" },
  { pattern: "angel investors?", slug: "how-to-raise-from-angels" },
  { pattern: "founder-led sales", slug: "sales-for-technical-founders" },
  { pattern: "uncapped safes?", slug: "accelerator-terms-explained" },
  { pattern: "waitlists?", slug: "waitlist-before-mvp" },
  { pattern: "tech stacks?", slug: "how-to-choose-a-startup-tech-stack" },
  { pattern: "software as a service", slug: "saas" },
  { pattern: "MVPs?", caseSensitive: true, slug: "minimum-viable-product" },
  { pattern: "PMF", caseSensitive: true, slug: "product-market-fit" },
  { pattern: "CAC", caseSensitive: true, slug: "customer-acquisition-cost" },
  { pattern: "LTV", caseSensitive: true, slug: "customer-lifetime-value" },
  { pattern: "GTM", caseSensitive: true, slug: "go-to-market-strategy" },
  { pattern: "ICPs?", caseSensitive: true, slug: "ideal-customer-profile" },
  { pattern: "TAM", caseSensitive: true, slug: "tam-sam-som" },
  { pattern: "MRR", caseSensitive: true, slug: "mrr-and-arr" },
  { pattern: "ARR", caseSensitive: true, slug: "mrr-and-arr" },
  { pattern: "AOV", caseSensitive: true, slug: "average-order-value" },
  { pattern: "ROAS", caseSensitive: true, slug: "roi-and-roas" },
  { pattern: "NPS", caseSensitive: true, slug: "net-promoter-score" },
  { pattern: "KPIs?", caseSensitive: true, slug: "kpis-and-okrs" },
  { pattern: "OKRs?", caseSensitive: true, slug: "kpis-and-okrs" },
  { pattern: "DAU|MAU", caseSensitive: true, slug: "dau-and-mau" },
  { pattern: "B2B|B2C|D2C|DTC", caseSensitive: true, slug: "b2b-b2c-d2c" },
  { pattern: "SaaS", caseSensitive: true, slug: "saas" },
  { pattern: "ESOPs?", caseSensitive: true, slug: "employee-stock-option-plan" },
  { pattern: "NDAs?", caseSensitive: true, slug: "nda-and-intellectual-property" },
  { pattern: "IPOs?", caseSensitive: true, slug: "startup-funding-stages" },
];

/** A few links per article: enough to help readers and search engines, not enough to clutter the story. */
export const MAX_PEDIA_LINKS_PER_ARTICLE = 4;

// Spans that must never gain a link: images and links, inline code, bare URLs.
const PROTECTED = /(!?\[[^\]]*\]\([^)]*\)|`[^`]*`|https?:\/\/\S+)/;

/**
 * Returns the markdown with the first mention of up to MAX_PEDIA_LINKS_PER_ARTICLE
 * different entries linked. `base` is "" for in-app links and the site origin
 * where only absolute links are allowed (the server-rendered article body).
 */
export function linkPediaTerms(markdown: string | null | undefined, base = ""): string {
  if (!markdown) return "";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const linkedSlugs = new Set<string>();
  let inFence = false;

  for (const term of PEDIA_TERM_LINKS) {
    if (linkedSlugs.size >= MAX_PEDIA_LINKS_PER_ARTICLE) break;
    if (linkedSlugs.has(term.slug)) continue;
    const matcher = new RegExp(`(^|[^\\w-])(${term.pattern})(?![\\w-])`, term.caseSensitive ? "" : "i");

    inFence = false;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      // Headings, fenced code and block quotes keep their text untouched.
      if (inFence || /^\s*(#|>)/.test(line)) continue;

      const parts = line.split(PROTECTED);
      let replaced = false;
      for (let part = 0; part < parts.length && !replaced; part += 2) {
        const match = matcher.exec(parts[part]);
        if (!match) continue;
        const start = match.index + match[1].length;
        const text = match[2];
        parts[part] = `${parts[part].slice(0, start)}[${text}](${base}/startup-pedia/${term.slug})${parts[part].slice(start + text.length)}`;
        replaced = true;
      }
      if (replaced) {
        lines[index] = parts.join("");
        linkedSlugs.add(term.slug);
        break;
      }
    }
  }

  return lines.join("\n");
}

export interface PediaReading {
  slug: string;
  /** The entry's title, kept equal to it by tests/pedia-term-links.test.ts. */
  title: string;
}

/**
 * Hand-picked Startup Pedia entries for Newspaper case studies that AI answers
 * cite (Bing AI Performance, Sep–Dec 2026) but whose text names no Pedia term,
 * so the term linker gives readers who click through nowhere to go next. Only
 * entries that genuinely fit the story's lesson; stories without one are left out.
 */
export const STORY_PEDIA_READING: Record<string, PediaReading[]> = {
  "whats-gone-wrong-at-starbucks": [
    { slug: "kpis-and-okrs", title: "KPIs vs OKRs: What They Are and Which Ones a Startup Needs" },
    { slug: "net-promoter-score", title: "Net Promoter Score (NPS): Formula, Survey and Examples" },
  ],
  "why-red-bull-hired-students-instead-of-marketers": [
    { slug: "how-to-get-your-first-100-users", title: "How to Get Your First 100 Users" },
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "fewer-customers-sometimes-means-higher-revenue": [
    { slug: "ideal-customer-profile", title: "Ideal Customer Profile (ICP): What It Is and How to Define One" },
    { slug: "customer-lifetime-value", title: "Customer Lifetime Value (LTV): Formula and the LTV:CAC Ratio" },
  ],
  "why-myspace-couldnt-adapt-the-story-of-the-internets-first-giant": [
    { slug: "product-market-fit", title: "Product-Market Fit (PMF): What It Means and How to Measure It" },
    { slug: "kpis-and-okrs", title: "KPIs vs OKRs: What They Are and Which Ones a Startup Needs" },
  ],
  "nokia-had-50-of-the-global-market-then-it-had-nothing": [
    { slug: "startup-positioning-examples", title: "Startup Positioning: A Simple Formula and Examples" },
  ],
  "chinese-ai-model-beats-claude-at-coding": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
  "12-startups-12-months-one-survived": [
    { slug: "how-to-validate-a-startup-idea", title: "How to Validate a Startup Idea Before You Build" },
    { slug: "minimum-viable-product", title: "What Is an MVP? Minimum Viable Product Meaning and Examples" },
  ],
  "he-built-a-1-8-billion-telehealth-company-with-two-employees": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
  "why-ai-browsers-could-not-dethrone-chrome": [
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "raising-money-too-early-is-not-a-milestone-it-is-a-trap": [
    { slug: "what-vcs-look-for", title: "What Do VCs Look For in a Startup?" },
    { slug: "startup-funding-stages", title: "Startup Funding Stages: Pre-Seed, Seed, Series A to IPO" },
  ],
  "base44-sold-before-100m-revenue-heres-why-it-mattered": [
    { slug: "sales-for-technical-founders", title: "Sales for Technical Founders: How to Sell When You'd Rather Build" },
  ],
  "how-a-young-swiss-brand-out-marketed-nike-and-adidas-on-a-fraction-of-the-budget": [
    { slug: "startup-positioning-examples", title: "Startup Positioning: A Simple Formula and Examples" },
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "how-to-find-willingness-to-pay-before-you-build-anything": [
    { slug: "customer-interview-questions", title: "Customer Interview Questions That Reveal Real Demand" },
    { slug: "pre-sales-and-letters-of-intent", title: "Pre-Sales and Letters of Intent: Validation That Pays" },
  ],
  "cold-email-2026-startup-client-acquisition": [
    { slug: "how-to-get-your-first-100-users", title: "How to Get Your First 100 Users" },
  ],
  "what-whatsapp-did-5-engineers-meta-could-do-thousands": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
};

/** Reading for a story, minus entries its body already links to. */
export function pediaReadingFor(storySlug: string | null | undefined, linkedMarkdown = ""): PediaReading[] {
  if (!storySlug) return [];
  return (STORY_PEDIA_READING[storySlug] ?? []).filter((entry) => !linkedMarkdown.includes(`/startup-pedia/${entry.slug})`));
}
// --- end of Startup Pedia term links ---

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://rcjlaybjnozqbsoxzboa.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.SUPABASE_ANON_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_KEY ??
  '';
const SITE_ORIGIN = 'https://creatives-takeover.com';

// Single-segment paths under /newspaper that are real routes, not article slugs.
const RESERVED_SLUGS = new Set(['rss.xml', 'tags', 'admin']);

interface StoryRecord {
  slug: string;
  title: string;
  banner_image_url: string | null;
  excerpt: string | null;
  meta_title: string | null;
  meta_description: string | null;
  hashtags: string[] | null;
  published_at: string | null;
  updated_at: string | null;
  body_content: string | null;
  /** Missing from older responses; then the article is credited to the publication. */
  author_id?: string | null;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Replace the content of an existing <meta {attr}="{key}" content="..."> tag, or
// inject the tag before </head> if it is not already present.
function setMeta(html: string, attr: 'property' | 'name', key: string, value: string): string {
  const re = new RegExp(
    `(<meta\\s+${attr}=["']${escapeRegExp(key)}["']\\s+content=["'])[^"']*(["'])`,
    'i',
  );
  if (re.test(html)) {
    return html.replace(re, `$1${escapeAttr(value)}$2`);
  }
  return html.replace(
    '</head>',
    `    <meta ${attr}="${key}" content="${escapeAttr(value)}" />\n  </head>`,
  );
}

function setTitle(html: string, value: string): string {
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(value)}</title>`);
  }
  return html.replace('</head>', `    <title>${escapeAttr(value)}</title>\n  </head>`);
}

function setCanonical(html: string, url: string): string {
  const re = /(<link\s+rel=["']canonical["']\s+href=["'])[^"']*(["'])/i;
  if (re.test(html)) {
    return html.replace(re, `$1${escapeAttr(url)}$2`);
  }
  return html.replace('</head>', `    <link rel="canonical" href="${escapeAttr(url)}" />\n  </head>`);
}

// Inject a JSON-LD <script> before </head>.
function injectJsonLd(html: string, data: unknown): string {
  const script = `    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n  </head>`;
  return html.replace('</head>', script);
}

// Minimal, safe Markdown -> HTML for crawler-visible article body. Handles
// headings, lists, bold/italic, links, and paragraphs. All text is escaped first.
function markdownToHtml(markdown: string): string {
  const escaped = escapeAttr(markdown);
  const lines = escaped.split(/\r?\n/);
  const out: string[] = [];
  let paragraph: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const inline = (text: string) =>
    text
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      closeList();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      closeList();
      const level = Math.min(heading[1].length + 1, 6); // h1 reserved for the title
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+\.\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushParagraph();
      const wanted = ul ? 'ul' : 'ol';
      if (listType !== wanted) {
        closeList();
        listType = wanted;
        out.push(`<${wanted}>`);
      }
      out.push(`<li>${inline((ul ? ul[1] : ol![1]))}</li>`);
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph();
  closeList();
  return out.join('\n');
}

// Normalize a banner into a crawler-safe social card image. Auto-generated banners
// are arbitrary sizes and frequently WebP, which X/Twitter renders unreliably (the
// preview comes back blank). For Supabase Storage banners, route through the image
// transform (render) endpoint to force a 1200x630 JPEG that every crawler accepts;
// non-Supabase URLs are returned unchanged.
function toSocialCardImage(imageUrl: string): string {
  const marker = '/storage/v1/object/public/';
  const idx = imageUrl.indexOf(marker);
  if (idx === -1) return imageUrl;
  const base = imageUrl.slice(0, idx);
  const path = imageUrl.slice(idx + marker.length).split('?')[0];
  return `${base}/storage/v1/render/image/public/${path}?width=1200&height=630&resize=cover&quality=80`;
}

function socialImageType(imageUrl: string): string {
  if (imageUrl.includes('/api/og?')) return 'image/png';
  const path = imageUrl.split('?')[0].toLowerCase();
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

// Mirrors the meta-title/description logic in src/pages/StoryArticle.tsx so the
// crawler preview matches what users see once the SPA hydrates.
// Copies of src/utils/storyMeta.ts; tests/story-meta.test.ts keeps them equal.
// Excerpts are one-line teasers, so the description falls back to the
// article's opening paragraphs rather than padding the teaser with filler.
function openingText(markdown: string | null | undefined): string {
  if (!markdown) return '';
  const paragraphs = markdown
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block && !/^(#|!\[|>|\||```|---)/.test(block))
    .map((block) =>
      block
        .replace(/<[^>]+>/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_`~]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
  let text = '';
  for (const paragraph of paragraphs) {
    text = text ? `${text} ${paragraph}` : paragraph;
    if (text.length >= 120) break;
  }
  return text;
}

function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.substring(0, max - 3);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max / 2 ? cut.substring(0, lastSpace) : cut).replace(/[\s,;:.]+$/, '')}...`;
}

const stripEmoji = (text: string) => text.replace(/\s*\p{Extended_Pictographic}️?/gu, '').trim();

function buildMeta(article: StoryRecord) {
  const optimizedMetaTitle = stripEmoji(article.meta_title || article.title);

  const excerpt = (article.excerpt || '').trim();
  const metaDescription = truncateAtWord(
    article.meta_description ||
      (excerpt.length >= 120 ? excerpt : '') ||
      openingText(article.body_content) ||
      excerpt ||
      article.title,
    160,
  );

  const banner = article.banner_image_url || '';
  const absoluteBanner = banner
    ? (banner.startsWith('http') ? banner : `${SITE_ORIGIN}${banner}`)
    : '';
  const ogImageUrl = absoluteBanner
    ? toSocialCardImage(absoluteBanner)
    : `${SITE_ORIGIN}/api/og?title=${encodeURIComponent(optimizedMetaTitle)}` +
      `&subtitle=${encodeURIComponent(metaDescription)}` +
      `&eyebrow=${encodeURIComponent('Newspaper')}`;

  return { optimizedMetaTitle, metaDescription, ogImageUrl };
}

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const slug = (url.searchParams.get('slug') ?? '').trim();
  const origin = url.origin;

  // Redirect malformed legacy slugs before fetching the shell or an upstream.
  const cleanSlug = slug.replace(/[`'"]/g, '');
  if (cleanSlug !== slug && cleanSlug) {
    return new Response(null, {
      status: 301,
      headers: { location: `${SITE_ORIGIN}/newspaper/${encodeURIComponent(cleanSlug)}` },
    });
  }

  // Always serve the SPA shell as the base document.
  const shellRes = await fetch(`${origin}/index.html`, {
    headers: { 'x-newspaper-og': '1' },
  });
  let html = await shellRes.text();

  // The shell at 200, for requests that are not article lookups (real routes) and
  // for upstream failures. A transient Supabase error must NOT answer 404: that
  // would deindex live articles for the length of the outage.
  const passthrough = (reason: string) =>
    new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=0, must-revalidate',
        'x-newspaper-og-status': `fallback-${reason}`,
      },
    });

  // A slug that resolved to nothing. Distinct from passthrough: the lookup
  // succeeded and the article genuinely is not there.
  const notFound = () => {
    let body = setTitle(html, 'Page not found | Creatives Takeover');
    body = setMeta(body, 'name', 'robots', 'noindex,follow');
    return new Response(body, {
      status: 404,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, s-maxage=60',
        'x-robots-tag': 'noindex,follow',
      },
    });
  };

  if (!slug || RESERVED_SLUGS.has(slug)) {
    return passthrough('reserved-route');
  }

  let article: StoryRecord | null = null;
  let lookupSucceeded = false;
  try {
    const metadataRes = await fetch(
      `${SUPABASE_URL}/functions/v1/public-story-metadata?slug=${encodeURIComponent(slug)}`,
      { headers: { Accept: 'application/json' } },
    );
    if (metadataRes.ok) {
      const payload = await metadataRes.json() as { article?: StoryRecord } | StoryRecord[];
      article = Array.isArray(payload) ? payload[0] ?? null : payload.article ?? null;
      lookupSucceeded = true;
    } else if (metadataRes.status === 404) {
      lookupSucceeded = true;
    }
  } catch {
    // Direct public REST below covers rollout and short function outages.
  }

  if (!lookupSucceeded && SUPABASE_KEY) try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/stories_articles` +
        `?slug=eq.${encodeURIComponent(slug)}` +
        `&status=eq.published` +
        `&select=slug,title,banner_image_url,excerpt,meta_title,meta_description,hashtags,published_at,updated_at,body_content,author_id` +
        `&limit=1`,
      { headers: { apikey: SUPABASE_KEY } },
    );
    if (!res.ok) {
      return passthrough('upstream');
    }

    const records = await res.json();
    if (!Array.isArray(records)) {
      return passthrough('invalid-response');
    }

    article = records[0] ?? null;
    lookupSucceeded = true;
  } catch {
    // Network/parse error — fall back to the generic shell rather than failing the page.
    return passthrough('upstream');
  }

  if (!lookupSucceeded) return passthrough('missing-key');

  if (!article) {
    // Unknown or unpublished slug. The SPA already renders its not-found view,
    // but the status line has to agree: answering 200 here is precisely what
    // Search Console files as a soft 404, and unpublishing a story is how an
    // already-indexed URL arrives in this branch. Mirrors api/public-entity.ts,
    // which answers missing entities the same way.
    return notFound();
  }

  // The deployed public-story-metadata may predate author_id. Ask the public
  // article table for it, so the byline is right either way; a failure here only
  // means the article is credited to the publication.
  if (article.author_id === undefined && SUPABASE_KEY) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/stories_articles?slug=eq.${encodeURIComponent(article.slug)}&status=eq.published&select=author_id&limit=1`,
        { headers: { apikey: SUPABASE_KEY } },
      );
      if (res.ok) {
        const rows = await res.json() as Array<{ author_id?: string | null }>;
        article.author_id = Array.isArray(rows) ? rows[0]?.author_id ?? null : null;
      }
    } catch {
      // Keep the publication byline.
    }
  }

  const { optimizedMetaTitle, metaDescription, ogImageUrl } = buildMeta(article);
  const articleUrl = `${SITE_ORIGIN}/newspaper/${article.slug}`;

  html = setTitle(html, `${optimizedMetaTitle} | Creatives Takeover`);
  html = setMeta(html, 'name', 'description', metaDescription);
  html = setCanonical(html, articleUrl);

  html = setMeta(html, 'property', 'og:type', 'article');
  html = setMeta(html, 'property', 'og:title', optimizedMetaTitle);
  html = setMeta(html, 'property', 'og:description', metaDescription);
  html = setMeta(html, 'property', 'og:image', ogImageUrl);
  html = setMeta(html, 'property', 'og:image:secure_url', ogImageUrl);
  html = setMeta(html, 'property', 'og:image:type', socialImageType(ogImageUrl));
  html = setMeta(html, 'property', 'og:image:width', '1200');
  html = setMeta(html, 'property', 'og:image:height', '630');
  html = setMeta(html, 'property', 'og:image:alt', optimizedMetaTitle);
  html = setMeta(html, 'property', 'og:url', articleUrl);
  html = setMeta(html, 'property', 'og:site_name', 'Creatives Takeover');

  html = setMeta(html, 'name', 'twitter:card', 'summary_large_image');
  html = setMeta(html, 'name', 'twitter:title', optimizedMetaTitle);
  html = setMeta(html, 'name', 'twitter:description', metaDescription);
  html = setMeta(html, 'name', 'twitter:image', ogImageUrl);
  html = setMeta(html, 'name', 'twitter:image:alt', optimizedMetaTitle);

  // Article structured data (E-E-A-T: author, dates, publisher, image).
  // Articles written from the founder's account carry his name and link to his
  // Founder ID; anything else is credited to the publication.
  const byFounder = isFounderArticle(article.author_id);
  const authorName = byFounder ? FOUNDER_AUTHOR.name : 'Creatives Takeover';
  const authorHref = byFounder ? FOUNDER_AUTHOR.profilePath : '/about';
  const authorRole = byFounder ? `, ${FOUNDER_AUTHOR.jobTitle}` : '';
  const publishedIso = article.published_at || article.updated_at || new Date().toISOString();
  const modifiedIso = article.updated_at || publishedIso;
  html = injectJsonLd(html, {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: optimizedMetaTitle,
    description: metaDescription,
    image: ogImageUrl,
    author: byFounder
      ? founderPersonSchema()
      : {
          '@type': 'Organization',
          '@id': `${SITE_ORIGIN}/#organization`,
          name: 'Creatives Takeover',
          url: SITE_ORIGIN,
        },
    publisher: {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'Creatives Takeover',
      logo: { '@type': 'ImageObject', url: `${SITE_ORIGIN}/favicon-192x192.png` },
    },
    datePublished: publishedIso,
    dateModified: modifiedIso,
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
    ...(article.hashtags && article.hashtags.length
      ? { keywords: article.hashtags.map((t) => t.replace(/^#/, '')).join(', ') }
      : {}),
  });

  // Server-render the article body into the crawler-visible fallback so the
  // ranking content (not just meta) is in the initial HTML. Humans still get the
  // full React app; the fallback is hidden once JS boots.
  if (article.body_content && article.body_content.trim()) {
    const publishedLabel = new Date(publishedIso).toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric',
    });
    const linkedBody = linkPediaTerms(article.body_content, SITE_ORIGIN);
    const reading = pediaReadingFor(article.slug, linkedBody);
    const readingHtml = reading.length
      ? `<aside><h2>Go deeper in Startup Pedia</h2><ul>${reading
        .map((entry) => `<li><a href="${SITE_ORIGIN}/startup-pedia/${entry.slug}">${escapeAttr(entry.title)}</a></li>`)
        .join('')}</ul></aside>`
      : '';
    const articleHtml = `
      <header>
        <p>Creatives Takeover — Newspaper</p>
      </header>
      <article>
        <h1>${escapeAttr(article.title)}</h1>
        <p>By <a href="${authorHref}" rel="author">${escapeAttr(authorName)}</a>${escapeAttr(authorRole)} · ${escapeAttr(publishedLabel)}</p>
        ${article.excerpt ? `<p>${escapeAttr(article.excerpt)}</p>` : ''}
        ${markdownToHtml(linkedBody)}
        ${readingHtml}
        <p><a href="/newspaper">Read more founder insights on Creatives Takeover</a></p>
      </article>`;
    html = html.replace(
      /<main id="seo-fallback">[\s\S]*?<\/main>/i,
      `<main id="seo-fallback">${articleHtml}</main>`,
    );
  }

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Cache per-slug at the edge; revalidate in the background so edits propagate.
      'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600',
      'x-newspaper-og-status': 'article',
    },
  });
}
