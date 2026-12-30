export const config = { runtime: 'edge' };

/**
 * The visitor's two-letter country, as Vercel sees it. Nothing is stored. The
 * site passes it to our AI functions, because Supabase does not tell them, and
 * Google's free plan may not serve some countries (visitor-region.ts).
 */
export default function handler(request: Request): Response {
  return Response.json(
    { country: request.headers.get('x-vercel-ip-country') ?? null },
    { headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } },
  );
}
