// The prerendered HTML ships one set of SEO head tags (description, canonical,
// og:*, twitter:*) for crawlers that do not run JavaScript. Once React mounts,
// react-helmet-async adds its own copies marked data-rh="true" but leaves the
// static ones in place, so the rendered page carried two canonicals and two of
// every meta tag. This removes each static tag as soon as Helmet supplies a
// tag with the same key. Pages whose components set no Helmet tag keep the
// static ones. Pure DOM, no "@/" imports, so it can be unit-tested with fakes.

export interface HeadTagLike {
  tagName: string;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  remove(): void;
}

/** "meta:name:description", "meta:property:og:title", "link:canonical"; null for tags we leave alone. */
export function headTagKey(el: HeadTagLike): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === "meta") {
    const name = el.getAttribute("name");
    if (name) return `meta:name:${name.toLowerCase()}`;
    const property = el.getAttribute("property");
    if (property) return `meta:property:${property.toLowerCase()}`;
    return null;
  }
  if (tag === "link" && (el.getAttribute("rel") || "").toLowerCase() === "canonical") return "link:canonical";
  return null;
}

/** Removes static head tags that have a Helmet-managed (data-rh) twin. Returns how many were removed. */
export function dedupeStaticHeadTags(tags: Iterable<HeadTagLike>): number {
  const list = Array.from(tags);
  const managed = new Set<string>();
  for (const el of list) {
    if (!el.hasAttribute("data-rh")) continue;
    const key = headTagKey(el);
    if (key) managed.add(key);
  }
  let removed = 0;
  for (const el of list) {
    if (el.hasAttribute("data-rh")) continue;
    const key = headTagKey(el);
    if (key && managed.has(key)) {
      el.remove();
      removed += 1;
    }
  }
  return removed;
}

/** Keeps <head> free of static duplicates for the life of the page. */
export function watchHeadTags(head: HTMLHeadElement = document.head): () => void {
  const run = () => dedupeStaticHeadTags(head.querySelectorAll("meta, link[rel='canonical']"));
  run();
  if (typeof MutationObserver === "undefined") return () => undefined;
  const observer = new MutationObserver(run);
  observer.observe(head, { childList: true });
  return () => observer.disconnect();
}
