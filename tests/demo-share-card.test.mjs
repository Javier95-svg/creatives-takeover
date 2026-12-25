import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
process.env.VITE_SUPABASE_KEY = 'test-key';

async function bundle(path, format = 'cjs') {
  const result = await build({ entryPoints: [path], bundle: true, platform: 'node', format, packages: 'external', write: false, jsx: 'automatic' });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
  return mod.exports;
}
const { exampleDemos } = await bundle('src/data/exampleDemos.ts');
const { demo: prototype } = exampleDemos[0];
const published = { public_id: 'demo1234', status: 'published', title: 'Saved title', updated_at: '2026-12-25T10:00:00Z', prototype, demo_studio_demo_steps: [] };

async function withFetch(rows, run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith('/index.html')) return new Response('<html><head></head><body><main id="seo-fallback"></main></body></html>');
    if (url.includes('/demo_studio_demos?')) { assert.match(url, /status=eq\.published/); return Response.json(rows); }
    if (url.includes('/rpc/demo_show_watermark_v1')) return Response.json(true);
    if (url.endsWith('/brand/ct-mark-112.png')) return new Response(readFileSync('public/brand/ct-mark-112.png'), { headers: { 'content-type': 'image/png' } });
    return real(input, init);
  };
  try { return await run(); } finally { globalThis.fetch = real; }
}

test('a shared demo has its own title and card, and stays out of search', async () => {
  const { default: handler } = await bundle('api/public-entity.ts');
  const response = await withFetch([published], () => handler(new Request('https://creatives-takeover.com/demo/demo1234?type=demo&slug=demo1234')));
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.ok(html.includes(`og:image" content="https://creatives-takeover.com/og/demo/demo1234?v=${Date.parse(published.updated_at)}"`));
  assert.ok(html.includes(prototype.productName));
  assert.match(html + (response.headers.get('x-robots-tag') ?? ''), /noindex/);
});

test('an unpublished or unknown demo gives nothing away', async () => {
  const { default: handler } = await bundle('api/public-entity.ts');
  const response = await withFetch([], () => handler(new Request('https://creatives-takeover.com/demo/demo1234?type=demo&slug=demo1234')));
  assert.equal(response.status, 404);
});

test('the preview card is a real 1200 by 630 picture', async () => {
  const { default: handler } = await bundle('api/og-demo.tsx');
  const bytes = await withFetch([published], async () => Buffer.from(await (await handler(new Request('https://creatives-takeover.com/api/og-demo?id=demo1234'))).arrayBuffer()));
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);
  if (process.env.CARD_OUT) writeFileSync(process.env.CARD_OUT, bytes);
});
