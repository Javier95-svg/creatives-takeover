import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

test('published sitemap distinguishes a failed source from an empty approved listing and paginates', async () => {
  const previousKey = process.env.VITE_SUPABASE_KEY;
  process.env.VITE_SUPABASE_KEY = 'test-public-key';
  const previousFetch = globalThis.fetch;
  try {
    const bundle = await build({ entryPoints: ['api/sitemap-published.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
    const { default: handler } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

    globalThis.fetch = async () => new Response('missing migration', { status: 404 });
    let response = await handler();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), '300');

    globalThis.fetch = async () => Response.json([]);
    response = await handler();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-sitemap-source'), 'available');
    assert.doesNotMatch(await response.text(), /<loc>/);

    let calls = 0;
    globalThis.fetch = async (url, options) => {
      assert.match(String(url), /rpc\/list_search_indexable_mvp_sites$/);
      const headers = options?.headers as Record<string, string>;
      assert.equal(headers.apikey, 'test-public-key');
      assert.equal(headers.Range, calls === 0 ? '0-499' : '500-999');
      const count = calls++ === 0 ? 500 : 1;
      return Response.json(Array.from({ length: count }, (_, index) => ({
        subdomain_slug: 'site-' + ((calls - 1) * 500 + index),
        updated_at: index === 0 ? 'invalid date' : '2026-12-23T00:00:00Z',
      })));
    };
    response = await handler();
    const xml = await response.text();
    assert.equal(response.status, 200);
    assert.equal(calls, 2);
    assert.equal((xml.match(/<loc>/g) ?? []).length, 501);
    assert.match(xml, /https:\/\/site-500.creatives-takeover.com\//);
    assert.doesNotMatch(xml, /Invalid Date/);

    let page = 0;
    globalThis.fetch = async () => page++ === 0
      ? Response.json(Array.from({ length: 500 }, () => ({ subdomain_slug: 'example', updated_at: null })))
      : new Response('failed next page', { status: 500 });
    response = await handler();
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /<loc>/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.VITE_SUPABASE_KEY;
    else process.env.VITE_SUPABASE_KEY = previousKey;
  }
});
