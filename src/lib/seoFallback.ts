// The prerendered HTML carries a crawler copy of each public page in
// <main id="seo-fallback">. main.tsx removes it after the first paint (it gave
// the rendered page a second H1), but keeps its markup here first. If the app
// then crashes on that same page, the error screens show this copy instead of
// only an error card. Crawlers render pages hours after fetching them, often
// after a deploy has replaced the page files they ask for; without this, Google
// indexed our error card as the homepage description.

let captured: { path: string; html: string } | null = null;

const normalizePath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path) || "/";

/**
 * Keeps the crawler copy's markup, but only when the HTML's own canonical is
 * this page: the plain app shell served for other routes must never show
 * another page's text. Call before React renders, so even a crash in the very
 * first render can use it.
 */
export function captureSeoFallback(doc: Document = document): void {
  const el = doc.getElementById("seo-fallback");
  const canonical = doc.querySelector<HTMLLinkElement>("link[rel='canonical']:not([data-rh])")?.href;
  if (!el || !canonical) return;
  const html = el.innerHTML.trim();
  const path = normalizePath(doc.location.pathname);
  try {
    if (html && normalizePath(new URL(canonical).pathname) === path) captured = { path, html };
  } catch {
    // A malformed canonical: keep nothing.
  }
}

/** Takes the crawler copy out of the DOM once the app has painted. */
export function removeSeoFallback(doc: Document = document): void {
  doc.getElementById("seo-fallback")?.remove();
}

/** The crawler copy for this page, or null (other page after client-side navigation, or none kept). */
export function seoFallbackHtmlFor(path: string): string | null {
  if (!captured || captured.path !== normalizePath(path)) return null;
  return captured.html;
}
