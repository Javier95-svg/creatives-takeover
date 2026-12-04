// Guards the single signed-in navigation (2026-12-03): the workspace frame
// (sidebar + top bar) is the only navigation a signed-in person sees. The old
// signed-in top navbar was deleted; these tests stop it, or a copy of it, from
// coming back and stop a route from silently falling outside the frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { isWorkspaceRoute, WORKSPACE_EXCLUDED_ROUTES } from '../src/lib/workspacePolicy.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const app = read('src/App.tsx');

/** Route path -> the file of the page it renders (the innermost lazy/imported component). */
function routeFiles() {
  const imports: Record<string, string> = {};
  for (const m of app.matchAll(/const (\w+) = lazy\(\(\) => import\(["'](\.[^"']+)["']\)/g)) imports[m[1]] = m[2].replace(/^\.\//, 'src/');
  for (const m of app.matchAll(/^import (\w+) from ["']@\/([^"']+)["']/gm)) imports[m[1]] = `src/${m[2]}`;
  const resolve = (base: string) => ['.tsx', '.ts', '/index.tsx'].map((ext) => base + ext).find((file) => existsSync(file));
  const routes: Array<{ path: string; file?: string }> = [];
  for (const [, path, element] of app.matchAll(/<Route path="([^"]+)" element=\{([^\n]*?)\} \/>/g)) {
    if (element.startsWith('<Navigate')) continue;
    const names = [...element.matchAll(/<(\w+)/g)].map((m) => m[1]).filter((name) => imports[name]);
    const page = names[names.length - 1];
    routes.push({ path, file: page ? resolve(imports[page]) : undefined });
  }
  return routes;
}

test('the old signed-in navbar is gone and Navigation only serves visitors', () => {
  for (const file of ['src/components/navigation/MemberNavigation.tsx', 'src/components/navigation/TabletNavigation.tsx', 'src/components/CreativesTakeoverHeader.tsx', 'src/pages/CreativesTakeover.tsx', 'src/components/CommunityNavigation.tsx']) {
    assert.equal(existsSync(file), false, `${file} must stay deleted`);
  }
  const nav = read('src/components/Navigation.tsx');
  assert.match(nav, /if \(inWorkspace \|\| loading \|\| user\) return null;/);
  assert.deepEqual([...nav.matchAll(/^import .* from ["']([^"']+)["']/gm)].map((m) => m[1]).sort(),
    ['@/components/VisitorNavbar', '@/contexts/AuthContext', '@/contexts/WorkspaceFrameContext']);
});

test('every route renders inside the single workspace frame', () => {
  // One frame wraps the whole route table, so a new route cannot skip it.
  const frameOpen = app.indexOf('<WorkspaceRouteFrame>');
  const frameClose = app.indexOf('</WorkspaceRouteFrame>');
  assert.ok(frameOpen > 0 && frameClose > frameOpen);
  assert.equal(app.indexOf('<Routes>'), app.indexOf('<Routes>', frameOpen), 'the route table opens inside the frame');
  assert.ok(app.lastIndexOf('</Routes>') < frameClose, 'the route table closes inside the frame');
  assert.equal(app.match(/<Routes>/g)?.length, 1, 'one route table');
  // No kill switch brings the old layout back.
  assert.doesNotMatch(read('src/contexts/WorkspaceRolloutContext.tsx'), /VITE_GUIDED_JOURNEY_ENABLED/);
});

test('a page that renders the site navbar is never excluded from the frame', () => {
  // Excluding such a page would leave signed-in people with no navigation.
  for (const { path, file } of routeFiles()) {
    if (!file || isWorkspaceRoute(path.startsWith('/') ? path : `/dashboard/${path}`)) continue;
    assert.doesNotMatch(read(file), /<Navigation\b/, `${path} (${file}) renders the site navbar, so it must open inside the workspace frame`);
  }
});

test('every listed exception is a real route', () => {
  const paths = new Set(routeFiles().map(({ path }) => path));
  for (const path of WORKSPACE_EXCLUDED_ROUTES) {
    assert.ok(paths.has(path) || app.includes(`path="${path}"`), `${path} is excluded but no longer routed; remove it from workspacePolicy.ts`);
  }
});

test('Cohort Analytica opens inside the frame, admin-only, and fits under the workspace top bar', () => {
  for (const path of ['/cohort-analytica', '/cohort-analytica/demo', '/cohort-analytica/lumen-bay']) assert.ok(isWorkspaceRoute(path), path);
  assert.match(app, /path="\/cohort-analytica" element=\{<AdminRoute>/);
  assert.match(app, /path="\/cohort-analytica\/demo" element=\{<AdminRoute>/);
  assert.doesNotMatch(read('src/features/cohort-analytica/pages/CohortAnalyticaHome.tsx'), /<Navigation\b|<Footer\b/);
  assert.match(read('src/features/cohort-analytica/ui/cohort-analytica.css'), /\.workspace-route-content \.ca-sidebar \{ height: calc\(100dvh - 4rem\); \}/);
});
