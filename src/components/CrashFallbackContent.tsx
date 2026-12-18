import { seoFallbackHtmlFor } from '@/lib/seoFallback';

interface Props {
  onReload: () => void;
}

/**
 * Shown by the error boundaries when the page crashed on first load: the page's
 * own prerendered text, with a reload notice. The notice is data-nosnippet so a
 * search engine that renders a crashed page never uses it as the description.
 * Returns null when no copy exists for this page; the caller then shows its card.
 */
export function CrashFallbackContent({ onReload }: Props) {
  const html = typeof window === 'undefined' ? null : seoFallbackHtmlFor(window.location.pathname);
  if (!html) return null;
  return (
    <div className="min-h-screen bg-background">
      <div
        data-nosnippet
        role="alert"
        className="flex flex-wrap items-center justify-center gap-3 border-b bg-muted px-4 py-3 text-sm text-muted-foreground"
      >
        <span>This page didn't load fully.</span>
        <button type="button" onClick={onReload} className="font-medium text-foreground underline underline-offset-4">
          Reload page
        </button>
      </div>
      {/* Our own prerendered markup, read from this page's HTML at boot. */}
      <div
        className="seo-fallback-restored mx-auto max-w-3xl space-y-4 px-6 py-10 text-foreground [&_a]:underline [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_nav]:text-sm"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
