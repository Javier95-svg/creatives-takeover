import { useEffect, type CSSProperties, type RefObject } from "react";

/**
 * Shared by the /enterprise pages (overview, Cohort Tracking, Applicant
 * Acquisition): the section header and the scroll and glow motion.
 * enterprise.css holds the styles.
 */

/** Delay for an element's scroll reveal, used to stagger lists and pairs. */
export const revealDelay = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

/**
 * Scroll reveals for every `[data-reveal]` element on the page: each one
 * animates in once as it scrolls into view (enterprise.css holds the motion).
 * The page renders fully without it: elements are only hidden once this has
 * armed, and never when the visitor prefers reduced motion.
 */
export const useScrollReveal = (root: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const element = root.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    element.querySelectorAll("[data-reveal]").forEach((target) => observer.observe(target));
    element.classList.add("is-reveal-ready");
    return () => observer.disconnect();
  }, [root]);
};

/**
 * Graphics play their entry motion once, then glow (`is-glow-live`) only while
 * they are on screen, so off-screen loops cost nothing. Cards marked
 * `data-glow-follow` get a glow that follows the pointer.
 */
export const useVisualMotion = (root: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const element = root.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.classList.add("is-motion-visible", "is-glow-live");
        else entry.target.classList.remove("is-glow-live");
      }
    }, { threshold: 0.2 });
    element.querySelectorAll("[data-visual-motion]").forEach(target => observer.observe(target));

    const follow = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      // Cards can nest (a sample card inside an outcome card): update each one.
      let card = (event.target as Element | null)?.closest<HTMLElement>("[data-glow-follow]");
      while (card) {
        const box = card.getBoundingClientRect();
        card.style.setProperty("--glow-x", `${event.clientX - box.left}px`);
        card.style.setProperty("--glow-y", `${event.clientY - box.top}px`);
        card = card.parentElement?.closest<HTMLElement>("[data-glow-follow]");
      }
    };
    element.addEventListener("pointermove", follow, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("pointermove", follow);
    };
  }, [root]);
};

/**
 * Lands links like /enterprise/cohort-tracking#talk on their section. The
 * router doesn't scroll to hashes and the pages are lazy-loaded, so wait a
 * frame for the section to exist.
 */
export const useHashScroll = (hash: string) => {
  useEffect(() => {
    const id = hash.slice(1);
    if (!id) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hash]);
};

export const SectionHead = ({
  eyebrow,
  title,
  accent,
  copy,
  wide = false,
}: {
  /** Optional: some sections open straight on the title. */
  eyebrow?: string;
  title: string;
  /** The end of the title to set in the hero's accent gradient; must be how the title ends. */
  accent?: string;
  copy?: string;
  wide?: boolean;
}) => {
  const lead = accent && title.endsWith(accent) ? title.slice(0, -accent.length) : null;
  return (
    <header className={wide ? 'ent-head ent-head--wide' : 'ent-head'} data-reveal="up">
      {eyebrow ? <p className="ent-eyebrow">{eyebrow}</p> : null}
      <h2 className="ent-h2">
        {lead !== null ? (
          <>
            {lead}
            <span className="ent-h2__accent">{accent}</span>
          </>
        ) : (
          title
        )}
      </h2>
      {copy ? <p className="ent-head__copy">{copy}</p> : null}
    </header>
  );
};
