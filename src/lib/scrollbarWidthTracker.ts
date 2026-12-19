// WorkspaceLayout measures the route scroller's scrollbar and writes the width
// to --workspace-scrollbar, which sets a border on the frame around the
// scroller. That is a feedback loop: the border is snapped to device pixels at
// display scaling such as 125%, the scroller's box moves by a fraction of a
// pixel, the next measurement rounds the other way, and the value flipped a few
// times a second. Every flip moved the whole page by a pixel (Newspaper banners
// visibly shook, 2026-12-19) and raised "ResizeObserver loop" errors. This keeps
// the value steady: changes of 1px or less are ignored, and a value that keeps
// changing is frozen at the larger width for a while. Pure, for node tests.

export function createScrollbarWidthTracker(burstWindowMs = 2000, maxChangesPerBurst = 3) {
  let current: number | null = null;
  let changes: number[] = [];
  let frozenUntil = 0;
  /** The width to apply, or null to leave the current value alone. */
  return function next(measured: number, now = Date.now()): number | null {
    const width = Math.max(0, Math.round(measured));
    if (current === null) {
      current = width;
      return width;
    }
    if (Math.abs(width - current) <= 1) return null;
    if (now < frozenUntil) {
      // Frozen: only ever widen, so the scrollbar is never painted over.
      if (width <= current) return null;
      current = width;
      return width;
    }
    changes = changes.filter((t) => now - t < burstWindowMs);
    changes.push(now);
    if (changes.length > maxChangesPerBurst) {
      frozenUntil = now + burstWindowMs;
      changes = [];
      if (width <= current) return null;
    }
    current = width;
    return width;
  };
}
