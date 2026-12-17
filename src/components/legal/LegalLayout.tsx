import { useEffect, useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { useWorkspaceFrame } from "@/contexts/WorkspaceFrameContext";
import { cn } from "@/lib/utils";
import "./legal.css";

/**
 * The shared "Ledger" layout of the four legal pages (picked 2026-12-17):
 * a header with the page links and key facts, then a contents list that stays
 * in view beside the text. Sober on purpose: no wallpaper, no gradient text.
 */

export const LEGAL_PAGES = [
  { path: "/privacy-policy", label: "Privacy Policy" },
  { path: "/data-privacy", label: "Data Privacy" },
  { path: "/terms", label: "Terms of Service" },
  { path: "/cookie-settings", label: "Cookie settings" },
] as const;

export type LegalPath = (typeof LEGAL_PAGES)[number]["path"];

export interface LegalContentsItem {
  id: string;
  label: string;
}

interface LegalLayoutProps {
  path: LegalPath;
  title: string;
  /** Written as "December 16, 2026". */
  lastUpdated: string;
  metaDescription: string;
  lede?: ReactNode;
  contents: LegalContentsItem[];
  children: ReactNode;
}

const useActiveSection = (ids: string[]) => {
  const [active, setActive] = useState(ids[0] ?? "");
  const key = ids.join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
        const first = ids.find((id) => visible.get(id));
        if (first) setActive(first);
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return active;
};

const LegalLayout = ({ path, title, lastUpdated, metaDescription, lede, contents, children }: LegalLayoutProps) => {
  const inWorkspace = useWorkspaceFrame();
  const active = useActiveSection(contents.map((item) => item.id));

  const contentsList = (
    <ol className="space-y-0.5 text-sm">
      {contents.map((item, index) => {
        const isActive = item.id === active;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={isActive ? "location" : undefined}
              className={cn(
                "flex gap-3 border-l-2 py-1.5 pl-3 pr-2 leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary font-semibold text-foreground"
                  : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
              )}
            >
              <span className={cn("w-5 shrink-0 tabular-nums", isActive ? "text-primary" : "text-muted-foreground")}>{index + 1}</span>
              {item.label}
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <>
      <Helmet>
        <title>{`${title} | Creatives Takeover`}</title>
        <meta name="description" content={metaDescription} />
        <link rel="canonical" href={path} />
      </Helmet>
      <div className="min-h-screen bg-background">
        <Navigation />
        <main
          className={cn(
            "mx-auto w-full max-w-[1120px] px-5 pb-24 sm:px-8",
            inWorkspace ? "pt-10 md:pt-14" : "pt-[calc(var(--banner-height,0px)+7.5rem)] md:pt-[calc(var(--banner-height,0px)+8.5rem)]",
          )}
        >
          <nav aria-label="Legal pages" className="-mx-1 mb-9 flex flex-wrap gap-1.5 text-sm">
            {LEGAL_PAGES.map((page) => {
              const current = page.path === path;
              return (
                <Link
                  key={page.path}
                  to={page.path}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-[40px] shrink-0 items-center rounded-full px-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    current ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {page.label}
                </Link>
              );
            })}
          </nav>
          <header className="border-b border-border pb-10">
            <h1 className="font-space-grotesk text-4xl font-semibold leading-[1.1] tracking-tight text-foreground md:text-5xl">{title}</h1>
            {lede ? <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground md:text-lg">{lede}</p> : null}
            <dl className="mt-7 grid gap-5 text-sm sm:grid-cols-3 sm:gap-6 md:max-w-[840px]">
              <div>
                <dt className="text-muted-foreground">Last updated</dt>
                <dd className="mt-1 font-semibold text-foreground">{lastUpdated}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Who is responsible</dt>
                <dd className="mt-1 font-semibold text-foreground">Creatives Takeover Ltd</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Questions</dt>
                <dd className="mt-1 font-semibold">
                  <a href="mailto:admin@creatives-takeover.com" className="break-all text-primary underline underline-offset-4">admin@creatives-takeover.com</a>
                </dd>
              </div>
            </dl>
          </header>

          <div className="pt-8 lg:flex lg:gap-16 lg:pt-12">
            <nav aria-label="Contents" className="hidden lg:block lg:w-60 lg:shrink-0">
              <div className="sticky top-[calc(var(--banner-height,0px)+7rem)]">
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Contents</p>
                {contentsList}
              </div>
            </nav>

            <details data-crawler-skip className="group mb-10 rounded-xl border border-border lg:hidden">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
                Contents
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="border-t border-border px-2 py-3">{contentsList}</div>
            </details>

            <article className="min-w-0 flex-1 lg:max-w-[720px]">{children}</article>
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
};

interface LegalSectionProps {
  id: string;
  number: number;
  title: string;
  children: ReactNode;
}

export const LegalSection = ({ id, number, title, children }: LegalSectionProps) => (
  <section id={id} className="legal-section" aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`} className="mb-5 flex gap-3.5 font-space-grotesk text-2xl font-semibold leading-tight text-foreground md:text-[1.65rem]">
      <span className="font-medium text-muted-foreground">{number}</span>
      <span>{title}</span>
    </h2>
    <div className="legal-prose">{children}</div>
  </section>
);

export default LegalLayout;
