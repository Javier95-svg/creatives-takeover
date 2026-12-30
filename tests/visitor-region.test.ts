import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import test from 'node:test';
import { AI_FUNCTIONS } from '../src/lib/visitorCountry.ts';
import { googleAllowed, visitorRegionHeaders, withUnknownRegion, withVisitorRegion } from '../supabase/functions/_shared/visitor-region.ts';

(globalThis as any).Deno ??= { env: { get: () => undefined } };
const from = (headers: Record<string, string>) => new Request('https://x.test', { headers });
const allowedFor = (headers: Record<string, string>) => withVisitorRegion(async () => { await new Promise((r) => setTimeout(r, 1)); return googleAllowed(); })(from(headers));

test('Google answers only visitors outside the EEA, the UK and Switzerland', async () => {
  for (const country of ['GB', 'DE', 'ES', 'NO', 'CH', 'RE', 'XX', 'T1', '']) assert.equal(await allowedFor(country ? { 'cf-ipcountry': country } : {}), false, country);
  for (const country of ['US', 'PE', 'IN', 'BR']) assert.equal(await allowedFor({ 'cf-ipcountry': country }), true, country);
});

test('a call between functions keeps the visitor\'s country, not the data centre\'s', async () => {
  const forwarded = await withVisitorRegion(async () => visitorRegionHeaders())(from({ 'cf-ipcountry': 'US' }));
  assert.equal(await allowedFor({ ...forwarded, 'cf-ipcountry': 'IE' }), true);
  assert.equal(await allowedFor({ 'x-visitor-country': 'GB', 'cf-ipcountry': 'US' }), false);
});

test('the site sends the country in the URL', async () => {
  const ask = (country: string) => withVisitorRegion(async () => googleAllowed())(new Request(`https://x.test/functions/v1/web-search?visitor_country=${country}`));
  assert.equal(await ask('US'), true);
  assert.equal(await ask('GB'), false);
});

test('requests handled at the same time do not mix countries; background member work avoids Google', async () => {
  assert.deepEqual(await Promise.all(['US', 'GB', 'US', 'FR'].map((c) => allowedFor({ 'cf-ipcountry': c }))), [true, false, true, false]);
  assert.equal(withUnknownRegion(() => googleAllowed())(), false);
  assert.equal(googleAllowed(), true, 'no visitor at all, e.g. the health check');
});

test('every function that can reach Google knows the visitor\'s country', () => {
  const root = 'supabase/functions';
  const read = (file: string) => readFileSync(file, 'utf8');
  const closure = (file: string, seen = new Set<string>()): Set<string> => {
    file = normalize(file);
    if (seen.has(file) || !existsSync(file)) return seen;
    seen.add(file);
    for (const match of read(file).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) closure(join(dirname(file), match[1]), seen);
    return seen;
  };
  let checked = 0;
  const needCountry: string[] = [];
  for (const name of readdirSync(root)) {
    const entry = join(root, name, 'index.ts');
    if (name === 'ai-provider-health' || !existsSync(entry)) continue; // The health check serves no visitor.
    const code = read(entry);
    if (code.includes('serve(withVisitorRegion(')) needCountry.push(name);
    if (![...closure(entry)].some((file) => /generativelanguage\.googleapis/.test(read(file)))) {
      assert.ok(!/functions\/v1\/(web-search|ai-model-router|rag-chat)|invoke\(['"](web-search|ai-model-router|rag-chat)/.test(code) || /visitorRegionHeaders\(\)/.test(code), `${name} must forward the visitor's country`);
      continue;
    }
    checked++;
    assert.match(code, /serve\(with(VisitorRegion|UnknownRegion)\(/, `${name} must wrap its handler in withVisitorRegion`);
  }
  assert.ok(checked > 20, `only ${checked} functions checked`);
  assert.deepEqual([...AI_FUNCTIONS].sort(), needCountry.sort(), 'src/lib/visitorCountry.ts lists the same functions');
});
