import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('founder journey media stays outside the homepage critical loading path', () => {
  const media = read('../src/components/FounderJourneyVideo.tsx');
  const journey = read('../src/components/EntrepreneurProblems.tsx');

  assert.match(media, /new IntersectionObserver/);
  assert.match(media, /loading="lazy"/);
  assert.match(media, /fetchPriority="low"/);
  assert.match(media, /width=\{1152\}/);
  assert.match(media, /height=\{648\}/);
  assert.match(journey, /\{isMobile \? \(/);
  assert.doesNotMatch(journey, /hidden md:block/);
  assert.doesNotMatch(journey, /md:hidden/);
});

test('optional analytics cannot load replay or Amplitude during anonymous LCP', () => {
  const analytics = read('../src/lib/analytics.ts');
  const main = read('../src/main.tsx');
  const vite = read('../vite.config.ts');
  const featureFlags = read('../src/hooks/usePosthogFeatureFlag.ts');

  assert.match(analytics, /import\('@amplitude\/analytics-browser'\)/);
  assert.match(analytics, /import\('posthog-js'\)/);
  assert.match(analytics, /disable_session_recording: true/);
  assert.match(analytics, /disable_surveys: true/);
  // Web vitals only (a small extension loaded after the idle bootstrap); network
  // timing stays off, and $web_vitals is dropped without consent.
  assert.match(analytics, /capture_performance: \{ web_vitals: true, network_timing: false \}/);
  assert.match(analytics, /CONSENT_ONLY_EVENTS = new Set\(\[[^\]]*'\$web_vitals'/);
  assert.match(analytics, /scheduleAuthenticatedSessionRecording/);
  assert.match(analytics, /requestIdleCallback/);
  assert.doesNotMatch(main, /from ['"]posthog-js/);
  assert.doesNotMatch(main, /PostHogProvider/);
  assert.match(vite, /packageName === "posthog-js"[\s\S]*return undefined/);
  assert.match(featureFlags, /onPosthogReady/);
  assert.doesNotMatch(featureFlags, /posthog-js\/react/);
});

test('quick top ups warm checkout and reuse the authenticated Stripe customer', () => {
  const display = read('../src/components/CreditDisplay.tsx');
  const menu = read('../src/components/CreditNavigationMenu.tsx');
  const client = read('../src/services/checkoutService.ts');
  const edge = read('../supabase/functions/create-checkout/index.ts');

  assert.match(display, /warmCheckout=\{warmCheckoutPath\}/);
  assert.match(menu, /onOpenChange=\{\(open\)/);
  assert.match(menu, /Loader2[\s\S]*animate-spin/);
  assert.match(client, /method: 'OPTIONS'/);
  assert.match(client, /checkout\.stripe\.com/);
  assert.match(edge, /select\("stripe_customer_id"\)/);
  assert.match(edge, /stripe:customer_cache_hit/);
  assert.match(edge, /isMissingStripeCustomerError/);
  assert.match(edge, /findOrCreateCustomer\([\s\S]*purchaseType === "credit_pack"/);
  assert.match(edge, /stripe_checkout_sessions/);
});

test('legacy GTM links redirect to the canonical live route', () => {
  const app = read('../src/App.tsx');
  const vercel = read('../vercel.json');

  assert.match(app, /path="\/gtm-strategist"[\s\S]*to="\/go-to-market"/);
  assert.match(vercel, /"source": "\/gtm-strategist"[\s\S]*"destination": "\/go-to-market"/);
});

test('known dead guide URLs do not return to the source tree', () => {
  const guides = read('../src/components/GuidesSection.tsx');

  assert.doesNotMatch(guides, /Brand-Guidelines\.pdf/);
  assert.doesNotMatch(guides, /how-to-start-a-creative-business/);
  assert.doesNotMatch(guides, /productivity-frontier-vF\.pdf/);
});

test('podcast keeps YouTube work off the page load path and outside cross-origin isolation', () => {
  const podcastPage = read('../src/pages/Podcast.tsx');
  const podcastHelpers = read('../src/lib/podcast.ts');
  const podcastPlayer = read('../src/components/podcast/PodcastPlayerModal.tsx');
  const podcastWallpaper = read('../src/components/wallpapers/PodcastWallpaper.tsx');
  const vercel = read('../vercel.json');

  assert.doesNotMatch(podcastPage, /setTimeout\(\(\) => warmYouTubeEmbed/);
  assert.doesNotMatch(podcastHelpers, /youtubeEmbedUrl\(videoId, false\)/);
  assert.doesNotMatch(podcastPlayer, /credentialless/);
  assert.doesNotMatch(podcastPlayer, /backdrop-blur/);
  assert.match(podcastHelpers, /loadYouTubeIframeApi/);
  assert.match(podcastPlayer, /YouTube blocked embedded playback/);
  assert.match(podcastPlayer, /event\.data === 101 \|\| event\.data === 150/);
  assert.match(podcastPlayer, /React-owned wrapper/);
  assert.doesNotMatch(podcastPlayer, /ref=\{playerHostRef\}[\s\S]{0,160}playerStatus === "ready"/);
  // The wallpaper is drawn still; its 36 endless loops held the page at 12fps.
  assert.doesNotMatch(podcastWallpaper, /infinite|animation:|animate-/);

  const config = JSON.parse(vercel) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };
  const catchAll = config.headers.find((entry) => entry.source === '/(.*)');
  const mvpBuilder = config.headers.find((entry) => entry.source === '/mvp-builder');
  assert.ok(catchAll);
  assert.ok(mvpBuilder);
  assert.equal(catchAll.headers.some((header) => header.key === 'Cross-Origin-Embedder-Policy'), false);
  assert.equal(mvpBuilder.headers.some((header) => header.key === 'Cross-Origin-Embedder-Policy'), true);
});

// Endless animations inside or behind the frosted navbar make the browser redo
// its backdrop blur every frame. Measured with a 4x slower CPU (2026-10-30):
// the breathing logo alone kept /pricing busy 2.4s of every 5s idle (0.4s
// still), and the Find Your Angel wallpaper held /investors at 25fps idle and
// 19fps scrolling (60 and about 49 still).
// The logo always breathes (Javier, 2026-12-17), but only on the compositor:
// the keyframes may move transform and opacity, never filter or shadows, which
// would make the frosted navbar repaint its backdrop blur on every frame.
test('the navbar logo breathes on the compositor only; the busiest wallpapers stay still', () => {
  const css = read('../src/index.css');
  const logoRule = css.match(/\.animate-logo-breathing \{[^}]*\}/)?.[0] ?? '';
  assert.ok(logoRule, 'logo rule exists');
  assert.match(logoRule, /animation: brand-logo-breathe 5s/);
  assert.doesNotMatch(logoRule, /filter:/);
  for (const name of ['brand-logo-breathe']) {
    const frames = css.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? '';
    assert.ok(frames, `${name} keyframes exist`);
    assert.doesNotMatch(frames, /filter|shadow|width|height|top|left|margin/);
  }
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.animate-logo-breathing \{ animation: none; \}/);
  // No glow or circle behind the logo (Javier, 2026-12-17).
  assert.doesNotMatch(css, /\.brand-mark::before/);
  assert.doesNotMatch(read('../src/components/workspace/workspace-sidebar.css'), /\.ws-logo::before/);
  assert.match(read('../src/components/VisitorNavbar.tsx'), /<span className="brand-mark shrink-0">/);

  const angels = read('../src/components/wallpapers/CommunityAngelsWallpaper.tsx');
  assert.doesNotMatch(angels, /infinite|animate-(spin|ping|pulse)|animation:/);
  assert.doesNotMatch(read('../src/pages/community/FindYourAngel.tsx'), /animate-text-flicker/);
});

// Every wallpaper sits under the frosted navbar, so an endless loop in any of
// them costs every frame. Demo Studio keeps its sketch-to-product loop on
// purpose (picked 2026-12-26); it is off on phones and paused once a demo opens.
test('wallpapers run no endless animations', () => {
  const dir = new URL('../src/components/wallpapers/', import.meta.url);
  const allowed = new Set(['demo-studio-wallpaper.css']);
  const offenders = readdirSync(dir)
    .filter((file) => /\.(tsx|css)$/.test(file) && !allowed.has(file))
    .filter((file) => {
      const code = readFileSync(new URL(file, dir), 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))
        .join('\n');
      return /infinite|animate-(spin|ping|pulse|bounce)\b/.test(code);
    });
  assert.deepEqual(offenders, []);
});

// Round 3 (2026-10-31): what signed-in pages ask Supabase for. Measured with a
// mocked Supabase: every workspace page made 30 actor lookups for the
// notification bell and two subscription checks; the dashboard loaded the
// onboarding context four times.
test('the notification bell looks each sender up once, not once per notification', () => {
  const hook = read('../src/hooks/useCommunityNotifications.ts');
  assert.match(hook, /queryKey: \['notification-actor', actorId\]/);
  assert.match(hook, /new Set\(rows\.map\(\(row\) => row\.actor_id\)/);
  assert.doesNotMatch(hook, /\.map\(async \(notification\)/);
  assert.doesNotMatch(hook, /select\('\*'\)/);
});

test('every useSubscription caller shares one subscription cache entry', () => {
  const subscription = read('../src/hooks/useSubscription.ts');
  assert.match(subscription, /queryKey: \['subscription-status', user\?\.id\]/);
  assert.doesNotMatch(subscription, /workspace-subscription-status/);
});

test('onboarding context and stage intelligence load once per page', () => {
  assert.match(read('../src/hooks/useOnboardingContext.ts'), /queryKey: \['onboarding-context', userId\]/);
  const stage = read('../src/hooks/useStageIntelligence.ts');
  assert.match(stage, /'founder-stage-intelligence'/);
  assert.match(stage, /cancelRefetch: false/);
});

test('the investor list leaves out contact details, which only Pro gets', () => {
  const angels = read('../src/hooks/useAngels.ts');
  assert.doesNotMatch(angels, /select\('\*'\)|\.select\(\)/);
  assert.match(angels, /const ANGEL_CARD_COLUMNS = '[^']*'/);
  assert.doesNotMatch(angels.match(/const ANGEL_CARD_COLUMNS = '[^']*'/)![0], /email|linkedin|twitter/);
  assert.match(angels, /rpc\('get_angel_contacts_v1'/);
  assert.match(read('../src/pages/community/FindYourAngel.tsx'), /useAngelContacts\(isPro\)/);
  const migration = read('../supabase/migrations/20261031100000_angel_investors_admin_writes_and_contacts.sql');
  assert.match(migration, /REVOKE SELECT ON public\.angel_investors FROM anon, authenticated/);
  assert.match(migration, /has_role\(\(SELECT auth\.uid\(\)\), 'admin'::public\.app_role\)/);
  // A NULL pilot plan made the Pro check NULL, and IF NOT NULL let everyone through.
  const fix = read('../supabase/migrations/20261031110000_fix_angel_contacts_pro_check.sql');
  assert.match(fix, /coalesce\(public\.cohort_pilot_plan_v1\(v_user\), ''\) = 'pro'/);
  assert.match(fix, /IF NOT coalesce\(v_pro, false\) THEN/);
});

// Polling under a minute only on admin pages; the profile page polled four
// queries every 30s and re-signed its images each time.
test('no member-facing query polls faster than once a minute', () => {
  const root = new URL('../src/', import.meta.url);
  const adminOnly = new Set(['hooks/usePageAnalyticsData.ts', 'hooks/useProgressTracker.ts']);
  const offenders: string[] = [];
  const walk = (dir: URL, prefix = '') => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = `${prefix}${entry.name}`;
      if (entry.isDirectory()) walk(new URL(`${entry.name}/`, dir), `${rel}/`);
      else if (/\.(ts|tsx)$/.test(entry.name) && !adminOnly.has(rel) && !/admin/i.test(rel)) {
        const code = readFileSync(new URL(entry.name, dir), 'utf8');
        for (const match of code.matchAll(/refetchInterval:\s*([\d_]+)/g)) {
          if (Number(match[1].replace(/_/g, '')) < 60_000) offenders.push(`${rel}: ${match[0]}`);
        }
      }
    }
  };
  walk(root);
  assert.deepEqual(offenders, []);
  assert.match(read('../src/components/profile/ProfilePosts.tsx'), /signedUrls\.get\(path\)/);
});

test('the Pulse widget loads its markdown parser only with a reply', () => {
  const bubble = read('../src/components/pulse/PulseMessageBubble.tsx');
  assert.doesNotMatch(bubble, /from 'react-markdown'|from 'remark-/);
  assert.match(bubble, /lazy\(\(\) => import\('\.\/PulseMarkdown'\)\)/);
});

// Round 4 (2026-11-01): weight every page loads, the signed-in shell's wait,
// slow APIs, the /build scroll, and real-user speed data.
test('every page skips the server renderer, zod and the Startup Pedia articles', () => {
  const vite = read('../vite.config.ts');
  assert.match(vite, /id\.includes\("react-dom\/cjs\/react-dom-server"\)/);
  assert.doesNotMatch(read('../src/integrations/supabase/envSchema.ts'), /from 'zod'/);
  const pulseHome = read('../src/lib/pulseHome.ts');
  assert.doesNotMatch(pulseHome, /startupPedia\/index/);
  assert.match(pulseHome, /PEDIA_SLUGS\.has/);
});

test('the Pulse slug list matches every Startup Pedia entry', async () => {
  const { PEDIA_ENTRIES } = await import('../src/data/startupPedia/index.ts');
  const { PEDIA_SLUGS } = await import('../src/data/startupPedia/slugs.ts');
  assert.deepEqual(
    [...PEDIA_SLUGS].sort(),
    PEDIA_ENTRIES.map((entry: { slug: string }) => entry.slug).sort(),
    'Add the new entry slug to src/data/startupPedia/slugs.ts',
  );
});

test('the workspace shell renders from the last known account details', () => {
  const account = read('../src/hooks/useAccountContext.ts');
  assert.match(account, /initialData: \(\) => \(userId \? readRemembered\(userId\) : undefined\)/);
  assert.match(account, /initialDataUpdatedAt: 0/);
  assert.match(read('../src/lib/accountScopedStorage.ts'), /'ct_account_context_v1'/);
});

test('fonts are served from this site, not a render-blocking Google stylesheet', () => {
  const html = read('../index.html');
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(html, /<link rel="preload" href="\/fonts\/inter-latin\.woff2"/);
  assert.match(html, /@font-face \{ font-family: 'Inter'/);
});

test('subscription status answers from stored state and explicit refreshes ask Stripe', () => {
  const fn = read('../supabase/functions/check-subscription/index.ts');
  assert.match(fn, /STORED_MAX_AGE_MS/);
  assert.match(fn, /afterResponse\(syncSubscription\(/);
  assert.match(fn, /"Access-Control-Max-Age": "7200"/);
  const hook = read('../src/hooks/useSubscription.ts');
  assert.match(hook, /refreshFromStripeRef\.current = true;/);
  assert.match(hook, /body: \{ refresh: true \}/);
});

test('the /build decorations settle instead of looping', () => {
  const build = read('../src/pages/BuildPage.tsx');
  assert.doesNotMatch(build, /ct-floaty \$\{p\.duration\} ease-in-out \$\{p\.delay\} infinite/);
  assert.doesNotMatch(build, /animate-pulse/);
});

test('field speed data includes layout shift and interaction delay', () => {
  const telemetry = read('../src/components/performance/RoutePerformanceTelemetry.tsx');
  assert.match(telemetry, /cls: Math\.round\(cls \* 1000\) \/ 1000/);
  assert.match(telemetry, /inp_ms:/);
  assert.match(read('../src/pages/PrivacyPolicy.tsx'), /how quickly each page loads and responds/);
});
