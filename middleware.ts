// Vercel Edge Middleware. Runs BEFORE the static filesystem / vercel.json rewrites,
// which is exactly why it's needed for two cases that must intercept early:
//
//   1. Published MVP sites at {slug}.creatives-takeover.com. The ROOT path must be
//      handled here: Vercel serves the static index.html (the SPA) from the
//      filesystem before `rewrites` run, so the vercel.json host rewrite never fires
//      for "/". Non-root published paths (assets, sub-pages) are still handled by the
//      vercel.json host rewrite -> /api/published-site. Here we proxy the root request
//      to that same serving function so there is one source of serving logic.
//
//   2. Social-crawler OG meta tags for /icp/:slug/public (original behavior).

import { RESERVED_SUBDOMAIN_LABELS as RESERVED_LABELS } from './src/lib/reservedSubdomains';

export const config = {
  matcher: ['/', '/index.html', '/robots.txt', '/sitemap.xml', '/icp/:slug*/public'],
};

const BOT_UA =
  /linkedinbot|twitterbot|facebookexternalhit|slackbot|discordbot|whatsapp|telegrambot|applebot|iframely|redditbot|pinterest/i;

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://rcjlaybjnozqbsoxzboa.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

const PUBLISH_BASE = 'creatives-takeover.com';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Returns the published slug if the host is {slug}.creatives-takeover.com (and not
// the apex or a reserved label), otherwise null.
function publishedSlugFromHost(rawHost: string): string | null {
  const host = rawHost.toLowerCase().split(':')[0];
  if (host === PUBLISH_BASE || !host.endsWith(`.${PUBLISH_BASE}`)) return null;
  const label = host.slice(0, host.length - PUBLISH_BASE.length - 1).split('.').pop() ?? '';
  if (!label || RESERVED_LABELS.has(label) || !/^[a-z0-9-]+$/.test(label)) return null;
  return label;
}

export default async function middleware(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);

  // 1) Published MVP site root -> proxy to the serving function (which resolves the
  //    project files for this slug). Must run here, before the static index.html.
  const slug = publishedSlugFromHost(request.headers.get('host') ?? '');
  if (slug) {
    const fnUrl = new URL('/api/published-site', url.origin);
    fnUrl.searchParams.set('p', url.pathname.replace(/^\/+/, ''));
    try {
      const res = await fetch(fnUrl.toString());
      const headers = new Headers();
      const contentType = res.headers.get('content-type');
      const cacheControl = res.headers.get('cache-control');
      const xRobotsTag = res.headers.get('x-robots-tag');
      if (contentType) headers.set('content-type', contentType);
      headers.set('cache-control', cacheControl ?? 'public, max-age=60, stale-while-revalidate=300');
      headers.set('x-robots-tag', xRobotsTag ?? 'noindex,follow');
      return new Response(res.body, { status: res.status, headers });
    } catch {
      return undefined; // fail open to the SPA rather than hard-error
    }
  }

  // 2) ICP social-card OG tags for crawlers; humans pass through to the SPA.
  const ua = request.headers.get('user-agent') ?? '';
  if (!BOT_UA.test(ua)) return undefined;

  const match = url.pathname.match(/^\/icp\/([^/]+)\/public$/);
  const icpSlug = match?.[1];
  if (!icpSlug) return undefined;

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_shared_output_v1`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_slug: icpSlug }),
      },
    );

    if (!res.ok) return undefined;
    const record = (await res.json()) as { source_type: string; title: string; summary: string } | null;
    if (record?.source_type !== 'icp') return undefined;

    const title = esc(`${record.title} — ICP Draft`);
    const description = esc(record.summary);
    const ogImage = `${url.origin}/og/icp/${encodeURIComponent(icpSlug)}`;
    const cardUrl = esc(url.href);
    const siteName = 'Creatives Takeover';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title} | ${siteName}</title>
<meta name="description" content="${description}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="${siteName}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:image" content="${esc(ogImage)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:url" content="${cardUrl}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<meta name="twitter:image" content="${esc(ogImage)}" />
</head>
<body></body>
</html>`;

    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
      },
    });
  } catch {
    return undefined; // pass through on any error
  }
}
