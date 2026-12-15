import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('route loading is caught below the persistent workspace header and sidebar', () => {
  const layout = readFileSync('src/components/workspace/WorkspaceLayout.tsx', 'utf8');
  const boundary = layout.indexOf('<Suspense fallback=');
  assert.ok(boundary > layout.indexOf('</header>'));
  assert.ok(boundary > layout.indexOf('{!mobile && sidebar}'));
  assert.ok(layout.indexOf('{home ? children', boundary) > boundary);
  assert.match(layout, /Loading page/);
});

test('legacy viewport wallpapers are contained inside the route region', () => {
  const css = readFileSync('src/components/workspace-route-frame.css', 'utf8');
  assert.match(css, /\.workspace-route-frame\s*\{[^}]*position: relative;[^}]*isolation: isolate;[\s\S]*?contain: layout;[\s\S]*?clip-path: inset\(0\);/);
  assert.match(css, /\.workspace-shell > aside\s*\{ z-index: 30;/);
});

test('fixed wallpapers anchor to a frame that does not scroll, clear of the scrollbar', () => {
  // Anchored to the scroller itself, a fixed wallpaper covered only the first
  // screen and scrolled away, leaving the rest of the page bare.
  const layout = readFileSync('src/components/workspace/WorkspaceLayout.tsx', 'utf8');
  assert.match(layout, /className="workspace-route-frame min-h-0 flex-1"><div role="region" aria-label="Route content" className="workspace-route-content h-full overflow-auto">/);
  assert.match(layout, /--workspace-scrollbar/);
  const css = readFileSync('src/components/workspace-route-frame.css', 'utf8');
  const scroller = css.match(/\.workspace-route-content\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.doesNotMatch(scroller, /contain:|transform:|filter:/);
  assert.match(css, /border-right: var\(--workspace-scrollbar, 0px\) solid transparent;/);
  assert.match(scroller, /margin-right: calc\(-1 \* var\(--workspace-scrollbar, 0px\)\);/);
});
