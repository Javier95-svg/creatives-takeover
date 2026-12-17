import { Link, useLocation } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import { captureEvent } from "@/lib/analytics";
import type { PediaReading } from "@/lib/pediaTermLinks";

/**
 * "Go deeper in Startup Pedia": hand-picked entries for Newspaper stories that
 * AI answers cite but whose text names no Pedia term (see STORY_PEDIA_READING).
 * Renders nothing for every other story.
 */
export function StoryPediaReading({ reading }: { reading: PediaReading[] }) {
  const location = useLocation();
  if (!reading.length) return null;

  return (
    <aside aria-labelledby="story-pedia-reading" className="mt-12 rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h2 id="story-pedia-reading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
        Go deeper in Startup Pedia
      </h2>
      <ul className="mt-4 space-y-2">
        {reading.map((entry) => (
          <li key={entry.slug}>
            <Link
              to={`/startup-pedia/${entry.slug}`}
              onClick={() => captureEvent("story_pedia_reading_clicked", { entry: entry.slug, page: location.pathname })}
              className="group inline-flex items-start gap-2 text-primary hover:underline underline-offset-4"
            >
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
              <span>{entry.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
