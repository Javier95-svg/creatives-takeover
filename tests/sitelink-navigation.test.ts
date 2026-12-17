import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { INDEXABLE_ROUTES } from '../scripts/seo-route-config.mjs';

const script = readFileSync('scripts/generate-prerendered-pages.mjs', 'utf8');

/**
 * The pages Javier wants offered to Google under brand searches (2026-12-13):
 * the two enterprise services, then the founder product. They mirror the public
 * footer's Product column.
 */
const WANTED = [
  ['/enterprise/applicant-acquisition', 'Applicant Acquisition Loop'],
  ['/enterprise/cohort-tracking', 'Cohort Tracking System'],
  ['/demo', 'Try Pulse'],
  ['/founder-id', 'Founder ID'],
  ['/startup-pedia', 'Startup Pedia'],
] as const;

test('the sitelink routes are declared in order', () => {
  const table = script.slice(script.indexOf('const SITELINK_NAV = ['), script.indexOf('];', script.indexOf('const SITELINK_NAV = [')));
  const entries = [...table.matchAll(/\{ href: "([^"]+)", label: "([^"]+)" \}/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(entries, WANTED.map(([href, label]) => [href, label]));
});

test('every sitelink route is indexable and prerendered', () => {
  // A nav slot pointing at a route that is not prerendered resolves to the SPA
  // catch-all and self-canonicalises to the homepage, which is worse than not
  // linking it at all.
  const indexable = new Set(INDEXABLE_ROUTES.map((route: { path: string }) => route.path));
  for (const [href] of WANTED) {
    assert.ok(indexable.has(href), `${href} must be in INDEXABLE_ROUTES`);
  }
});

test('the sitewide nav leads with them, because order is the signal', () => {
  const table = script.slice(script.indexOf('const PRIMARY_NAV = ['), script.indexOf('];', script.indexOf('const PRIMARY_NAV = [')));
  assert.match(table, /\{ href: "\/", label: "Home" \},\s*\n\s*\.\.\.SITELINK_NAV,/);
  // The pages that left the sitelink list keep a sitewide link.
  for (const href of ['/enterprise', '/marketplace', '/pricing']) {
    assert.match(table, new RegExp(`href: "${href}"`), `${href} stays in the sitewide nav`);
  }
});

test('the navigation markup is emitted, and the homepage keeps its own block', () => {
  // Sitelinks are chosen by Google, so this markup is a hint rather than a
  // setting. Losing the homepage's WebSite block to gain it would be a bad
  // trade: that block is what carries the site name in the result.
  assert.match(script, /"@type": "SiteNavigationElement"/);
  assert.match(script, /const data = \[ORGANIZATION_SCHEMA, \.\.\.SITE_NAVIGATION_SCHEMA\];/);
  assert.match(script, /if \(routeConfig\.path === "\/"\) return "append-site-navigation";/);
  assert.match(script, /if \(data === "append-site-navigation"\)/);
});

test('the built homepage carries both blocks with the sitelink entries in order', { skip: !existsSync('dist/index.html') }, () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(blocks.length, 2, 'the template block plus the navigation block');
  const parsed = blocks.flatMap((block) => JSON.parse(block));
  const nav = parsed.filter((entry: { '@type'?: string }) => entry['@type'] === 'SiteNavigationElement');
  assert.deepEqual(
    nav.map((entry: { position: number; name: string; url: string }) => [entry.position, entry.name, entry.url]),
    WANTED.map(([href, label], index) => [index + 1, label, `https://creatives-takeover.com${href}`]),
  );
  // The site-name markup must survive, or the result loses its title treatment.
  assert.match(html, /"@type": "WebSite"/);
});

test('the visible footer still links the sitelink pages it carries', () => {
  // Real, rendered sitewide links are the strongest signal; the crawler-only
  // markup above only names them. On 2026-12-16 Javier swapped the footer's
  // Startup Pedia slot for Mentor Network and renamed Try Pulse; Startup Pedia
  // keeps its sitewide link through the prerendered navigation.
  const footer = readFileSync('src/components/Footer.tsx', 'utf8');
  const table = footer.slice(footer.indexOf('const PRODUCT_LINKS = ['), footer.indexOf('] as const;'));
  const hrefs = [...table.matchAll(/\{ href: "([^"]+)"/g)].map((m) => m[1]);
  for (const [href] of WANTED) {
    if (href === '/startup-pedia') continue;
    assert.ok(hrefs.includes(href), `${href} stays in the visible footer`);
  }
  assert.match(footer, /PRODUCT_LINKS\.map/);
});

test('/careers no longer exists', () => {
  // Deleted 2026-12-13 (Javier: the route is outdated). It still took a sitelink
  // slot under brand searches; with no page and no SPA rewrite it answers a real
  // 404, so Google drops it on the next crawl.
  const indexable = new Set(INDEXABLE_ROUTES.map((route: { path: string }) => route.path));
  assert.equal(indexable.has('/careers'), false);
  assert.equal(existsSync('src/pages/Careers.tsx'), false);
  assert.doesNotMatch(readFileSync('src/App.tsx', 'utf8'), /path="\/careers"/);
  assert.doesNotMatch(readFileSync('vercel.json', 'utf8'), /\|careers\|/, 'no SPA rewrite, so the server answers 404');
  assert.doesNotMatch(script, /href: "\/careers"/);
});

test('the prerendered footer mirrors the public footer Product column', () => {
  // Since 2026-12-16 the footer has its own Product list (Pulse Workspace,
  // Mentor Network); the sitelink list above stayed as Javier chose it.
  const rows = (source: string) => [...source.matchAll(/\{ href: "([^"]+)", label: "([^"]+)" \}/g)].map((m) => [m[1], m[2]]);
  const footer = readFileSync('src/components/Footer.tsx', 'utf8');
  const visible = rows(footer.slice(footer.indexOf('const PRODUCT_LINKS = ['), footer.indexOf('] as const;')));
  const start = script.indexOf('const FOOTER_PRODUCT_LINKS = [');
  const crawled = rows(script.slice(start, script.indexOf('];', start)));
  assert.deepEqual(crawled, visible);
  assert.deepEqual(visible.find(([href]) => href === '/demo'), ['/demo', 'Pulse Workspace']);
  assert.deepEqual(visible.find(([href]) => href === '/mentorship'), ['/mentorship', 'Mentor Network']);
  assert.match(script, /heading: "Product",\s*\n\s*links: FOOTER_PRODUCT_LINKS,/);
});
