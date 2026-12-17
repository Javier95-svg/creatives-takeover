import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The legal pages were audited and rewritten on 2026-12-16. These checks keep
// them dated, consistent with each other and with what the product does.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const privacy = read('../src/pages/PrivacyPolicy.tsx');
const dataPrivacy = read('../src/pages/DataPrivacy.tsx');
const terms = read('../src/pages/Terms.tsx');
const cookieSettings = read('../src/pages/CookieSettings.tsx');
const legalData = read('../src/data/legal.ts');
const layout = read('../src/components/legal/LegalLayout.tsx');

test('every legal page shows when it was last updated', () => {
  for (const source of [privacy, dataPrivacy, terms, cookieSettings]) {
    assert.match(source, /lastUpdated="[A-Z][a-z]+ \d{1,2}, 20\d\d"/);
  }
  assert.match(layout, /Last updated<\/dt>/);
});

test('the four legal pages share one sober layout', () => {
  for (const source of [privacy, dataPrivacy, terms, cookieSettings]) {
    assert.match(source, /from "@\/components\/legal\/LegalLayout"/);
    assert.doesNotMatch(source, /HomeWallpaper|gradient-text|glass-card|creatives-font/);
  }
  for (const path of ['/privacy-policy', '/data-privacy', '/terms', '/cookie-settings']) {
    assert.ok(layout.includes(`path: "${path}"`), `${path} missing from the legal page links`);
  }
  // The title must clear the fixed visitor navbar.
  assert.match(layout, /usePageTopOffset\(\)/);
  assert.ok(read('../src/hooks/usePageTopOffset.ts').includes('pt-[calc(var(--banner-height,0px)+7.5rem)]'));
  // Pages linked from the legal pages get the same room under the navbar.
  for (const page of ['ResearchOptOut', 'Contact']) {
    assert.match(read(`../src/pages/${page}.tsx`), /usePageTopOffset\(\)/, page);
  }
  // Every contents entry points at a section that exists.
  for (const source of [privacy, dataPrivacy, terms, cookieSettings]) {
    for (const [, id] of source.matchAll(/\{ id: "([a-z-]+)", label:/g)) {
      assert.ok(source.includes(`<LegalSection id="${id}"`), `missing section #${id}`);
    }
  }
});

test('the privacy policy discloses what the product actually does', () => {
  assert.match(privacy, /id="programs"/);
  assert.match(privacy, /your weekly check-ins/);
  assert.match(privacy, /Not shared:<\/strong> your files and saved work/);
  assert.match(privacy, /Show my Founder ID in search engines/);
  assert.match(privacy, /unsubscribe link/);
  assert.match(privacy, /id="service-providers"/);
  assert.match(privacy, /SERVICE_PROVIDERS\.map/);
  assert.match(privacy, /BROWSER_STORAGE\.map/);
  assert.match(legalData, /ct_cookie_consent_v1/);
  assert.match(cookieSettings, /BROWSER_STORAGE\.map/);
  assert.match(privacy, /to="\/settings\/delete-account"/);
  assert.doesNotMatch(privacy, /deepseek/i);
  // Marketing is unsubscribe-based for account holders, never described as opt-in only.
  assert.doesNotMatch(privacy, /where you opt in to marketing/);
});

test('data privacy is a summary with controls, and every summary line links to the policy', () => {
  assert.match(dataPrivacy, /to="\/cookie-settings"/);
  assert.match(dataPrivacy, /to="\/settings\/delete-account"/);
  assert.match(dataPrivacy, /to="\/research-opt-out"/);
  assert.match(dataPrivacy, /subject=Privacy%20request/);
  assert.match(dataPrivacy, /\$\{POLICY\}#\$\{item\.anchor\}/);
  const anchors = [...dataPrivacy.matchAll(/anchor: "([a-z-]+)"/g)].map((match) => match[1]);
  assert.ok(anchors.length >= 6);
  for (const anchor of [...anchors, 'ai-and-workspace', 'emails']) {
    assert.match(privacy, new RegExp(`id="${anchor}"`), `missing #${anchor} in the Privacy Policy`);
  }
  // The drifted wording of the old page must not come back.
  assert.doesNotMatch(dataPrivacy, /Data privacy request/);
  assert.doesNotMatch(dataPrivacy, /when you have not opted out/);
  assert.doesNotMatch(dataPrivacy, /BizMap|Insighta/);
});

test('both privacy pages ask for the same request subject', () => {
  assert.match(privacy, /&ldquo;Privacy request&rdquo;/);
  assert.match(dataPrivacy, /Privacy request/);
});

test('the terms cover cancellation, the 14-day right, programs and mentors, with no price', () => {
  assert.match(terms, /Your 14-day right to cancel/);
  assert.match(terms, /You can cancel at any time from Settings, under Plan &amp; billing \(Manage subscription\), or by emailing admin@creatives-takeover\.com/);
  assert.match(terms, /2\.3\.<\/span> Programs\./);
  assert.match(terms, /Mentor sessions are booked on the platform with credits/);
  assert.match(terms, /at least 30 days&apos; notice of material changes/);
  assert.match(terms, /Refunds are only provided where required by law/);
  assert.doesNotMatch(terms, /[£$€]\s?\d/);
  assert.doesNotMatch(terms, /Insighta features|BizMap AI<\/strong>/);
});

test('search engines index the legal documents and Contact, not the utility pages', async () => {
  const { INDEXABLE_ROUTES } = await import('../scripts/seo-route-config.mjs');
  const indexable = new Set(INDEXABLE_ROUTES.map((route: { path: string }) => route.path));
  for (const path of ['/privacy-policy', '/terms', '/data-privacy', '/contact']) {
    assert.ok(indexable.has(path), `${path} should be indexable`);
  }
  const robots = read('../src/components/RouteRobots.tsx');
  for (const path of ['/cookie-settings', '/research-opt-out', '/unsubscribe']) {
    assert.ok(!indexable.has(path), `${path} should not be in the sitemap`);
    assert.ok(robots.includes(`"${path}",`), `${path} should be noindex`);
  }
  // The IP policy was an empty placeholder: it redirects to the Terms.
  const vercel = JSON.parse(read('../vercel.json'));
  assert.ok(vercel.redirects.some((rule: { source: string; destination: string; permanent: boolean }) =>
    rule.source === '/ip-policy' && rule.destination === '/terms' && rule.permanent));
  assert.doesNotMatch(read('../src/App.tsx'), /ip-policy/);
  // Served as a header too, so the noindex holds before any JavaScript runs.
  const noindexHeader = vercel.headers.find((rule: { source: string }) =>
    rule.source === '/(cookie-settings|research-opt-out|unsubscribe)');
  assert.deepEqual(noindexHeader?.headers, [{ key: 'X-Robots-Tag', value: 'noindex' }]);
});

test('no code path can send data to DeepSeek', () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name) && /api\.deepseek\.com|DEEPSEEK_API_KEY/.test(readFileSync(path, 'utf8'))) offenders.push(path);
    }
  };
  walk(new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  walk(new URL('../supabase/functions', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  assert.deepEqual(offenders, []);
});
