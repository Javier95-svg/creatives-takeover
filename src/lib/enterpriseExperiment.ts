/**
 * Events for the enterprise offer test (src/config/enterpriseOffers.ts).
 * Every event carries `experiment` and `offer`, so PostHog can split visits,
 * CTA clicks, leads and engagement per offer. Nothing is stored on the device
 * beyond the sessionStorage "seen" markers already used on /enterprise, and
 * those are skipped when storage is blocked. Event dictionary:
 * docs/enterprise/offer-test.md.
 */
import { useEffect, type RefObject } from "react";

import { ENTERPRISE_EXPERIMENT, type EnterpriseOfferScope } from "@/config/enterpriseOffers";
import { captureEvent } from "@/lib/analytics";

type EnterpriseEventProps = Record<string, string | number | boolean | null | undefined>;

export const trackEnterprise = (event: string, offer: EnterpriseOfferScope, props: EnterpriseEventProps = {}) =>
  captureEvent(event, { ...props, experiment: ENTERPRISE_EXPERIMENT, offer });

/** The CTA event both offer pages and the overview share. */
export const trackEnterpriseCta = (offer: EnterpriseOfferScope, cta: string, placement: string) =>
  trackEnterprise("enterprise_cta_clicked", offer, { cta, placement });

/** Once per session per key; falls back to once per page view when storage is blocked. */
const firstTimeThisSession = (key: string) => {
  try {
    if (window.sessionStorage.getItem(key)) return false;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Storage blocked: the caller's own effect still limits it to this page view.
  }
  return true;
};

/** `enterprise_offer_viewed` (or `enterprise_overview_viewed`) once per page view. */
export const useEnterpriseView = (offer: EnterpriseOfferScope, props?: EnterpriseEventProps) => {
  const serialized = JSON.stringify(props ?? {});
  useEffect(() => {
    const extra = JSON.parse(serialized) as EnterpriseEventProps;
    trackEnterprise(offer === "overview" ? "enterprise_overview_viewed" : "enterprise_offer_viewed", offer, extra);
  }, [offer, serialized]);
};

/** `enterprise_offer_scrolled` at 50% and 90% of the page, once each per page view. */
export const useEnterpriseScrollDepth = (offer: EnterpriseOfferScope) => {
  useEffect(() => {
    const reached = new Set<number>();
    let frame = 0;
    const check = () => {
      frame = 0;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) return;
      const depth = (window.scrollY / scrollable) * 100;
      for (const mark of [50, 90]) {
        if (depth >= mark && !reached.has(mark)) {
          reached.add(mark);
          trackEnterprise("enterprise_offer_scrolled", offer, { depth: mark });
        }
      }
      if (reached.size === 2) window.removeEventListener("scroll", onScroll);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [offer]);
};

/**
 * Record once per session that a visitor reached a key block (the pilot card
 * on A, the early-access card on B), so each funnel reads visits, block seen,
 * then CTA clicked.
 */
export const useEnterpriseSeen = (
  target: RefObject<HTMLElement | null>,
  event: string,
  offer: EnterpriseOfferScope,
  sessionKey: string,
) => {
  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    try {
      if (window.sessionStorage.getItem(sessionKey)) return;
    } catch {
      // Storage blocked: record at most once per page view.
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      if (firstTimeThisSession(sessionKey)) trackEnterprise(event, offer);
    }, { threshold: 0.4 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [target, event, offer, sessionKey]);
};
