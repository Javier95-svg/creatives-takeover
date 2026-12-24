import { xmlEscape } from './_seo';

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://rcjlaybjnozqbsoxzboa.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const PAGE_SIZE = 500;

interface PublishedSite {
  subdomain_slug: string;
  updated_at: string | null;
}

export default async function handler(): Promise<Response> {
  const rows: PublishedSite[] = [];
  try {
    if (!SUPABASE_KEY) throw new Error('Missing public database credential');
    let page: PublishedSite[];
    do {
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/rpc/list_search_indexable_mvp_sites`,
        {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
            'Content-Type': 'application/json',
            'Range-Unit': 'items',
            Range: `${rows.length}-${rows.length + PAGE_SIZE - 1}`,
          },
          body: '{}',
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) throw new Error('Public project listing unavailable');
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Invalid public project listing');
      page = data;
      rows.push(...page);
    } while (page.length === PAGE_SIZE);
  } catch {
    // A temporary source failure must not replace indexed URLs with an empty list.
    return new Response('Published project sitemap temporarily unavailable', {
      status: 503,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'retry-after': '300',
        'x-sitemap-source': 'unavailable',
        'x-robots-tag': 'noindex',
      },
    });
  }

  const urls = rows.map((row) => {
    const lastmod = row.updated_at && Number.isFinite(Date.parse(row.updated_at))
      ? `\n    <lastmod>${xmlEscape(new Date(row.updated_at).toISOString())}</lastmod>`
      : '';
    return `  <url>\n    <loc>${xmlEscape(`https://${row.subdomain_slug}.creatives-takeover.com/`)}</loc>${lastmod}\n  </url>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600',
      'x-robots-tag': 'noindex',
      'x-sitemap-source': 'available',
    },
  });
}
