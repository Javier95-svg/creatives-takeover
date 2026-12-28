import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/App.tsx');
const vercel = JSON.parse(read('vercel.json')) as { rewrites: Array<{ source: string; destination: string }> };
const entity = read('api/public-entity.ts');

// Every public link the product hands out. Two of these pointed nowhere for
// months because the page was removed while the button that made the link stayed.
const LINKS = [
  { builtIn: 'src/lib/bizmapSharing.ts', prefix: '/share/', route: '/share/:slug', type: 'shared' },
  { builtIn: 'src/lib/icpDraftSharing.ts', prefix: '/idea/', route: '/idea/:slug', type: 'score' },
  { builtIn: 'src/components/demo-studio/working/WorkingDemoShare.tsx', prefix: '/demo/', route: '/demo/:publicId', type: 'demo' },
];

for (const { builtIn, prefix, route, type } of LINKS) {
  test(`${prefix} links open a page and carry their own preview`, () => {
    assert.ok(read(builtIn).includes(prefix), `${builtIn} no longer builds ${prefix} links; update this list`);
    assert.ok(app.includes(`path="${route}"`), `no page at ${route}`);
    const rewrite = vercel.rewrites.find(({ source }) => source === `${prefix}:slug`);
    assert.equal(rewrite?.destination, `/api/public-entity?type=${type}&slug=:slug`);
    assert.match(entity, new RegExp(`if \\(type === '${type}'\\) return `));
  });
}

test('visitors read a shared result by its link, never from the table', () => {
  for (const file of ['middleware.ts', 'api/og-icp.tsx', 'api/public-entity.ts']) {
    assert.doesNotMatch(read(file), /rest\/v1\/bizmap_shared_outputs/, file);
    assert.match(read(file), /get_shared_output_v1/, file);
  }
  for (const file of ['src/lib/bizmapSharing.ts', 'src/lib/icpDraftSharing.ts']) {
    assert.doesNotMatch(read(file), /\.in\(["']visibility["']/, file);
  }
  const open = read('supabase/migrations/20261228100000_shared_outputs_by_link.sql');
  assert.match(open, /'icp', 'icp_score', 'pmf', 'gtm'/);
  assert.doesNotMatch(open.slice(open.indexOf('jsonb_build_object')), /user_id|source_id/);
  const close = read('supabase/migrations/20261228110000_shared_outputs_close_listing.sql');
  assert.match(close, /DROP POLICY IF EXISTS "Public can read shareable BizMap outputs"/);
  assert.doesNotMatch(close, /GRANT[^;]*anon/);
});

test('an idea gets a public link only when someone asks for one', () => {
  const modal = read('src/components/icp/IcpScoreShareModal.tsx');
  assert.doesNotMatch(modal, /useEffect\(\(\) => \{[^}]*ensureUrl/);
  assert.match(modal, /There is no public link until you copy it or post to LinkedIn or Facebook/);
});

test('shared pages stay out of search and preview images are not under /api/', () => {
  assert.match(entity, /const sharedPage[\s\S]{0,250}indexable: false/);
  assert.match(read('src/pages/SharedBizMapOutputPage.tsx'), /const robots = 'noindex,nofollow'/);
  assert.match(read('public/robots.txt'), /Disallow: \/api\//);
  for (const file of ['src/pages/IcpPublicScorePage.tsx', 'src/pages/IcpPublicDraftPage.tsx', 'middleware.ts', 'api/public-entity.ts']) {
    assert.doesNotMatch(read(file), /\/api\/og-icp\?/, file);
  }
});

test('each shared page leads to the tool that made it, and that page exists', () => {
  const referral = read('src/lib/artifactReferral.ts');
  const paths = [...referral.matchAll(/path: '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(paths)].sort(), ['/', '/demo-studio/try', '/go-to-market', '/pmf-lab']);
  for (const path of paths) assert.ok(app.includes(`path="${path}"`), path);
});
