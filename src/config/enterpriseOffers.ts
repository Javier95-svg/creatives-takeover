/**
 * The enterprise offer test (2026-12-12): two offers for cohort-based programs,
 * each on its own page, compared on demand (visits, CTA clicks, leads).
 *
 * A: Cohort Tracking System, the live pilot (/enterprise/cohort-tracking).
 * B: Applicant Acquisition Loop (named CRM until 2026-12-13), in early access: our team does the community
 *    research by hand for the first programs while the tool is built
 *    (/enterprise/applicant-acquisition).
 *
 * The nav submenu, the /enterprise overview cards, the navbar button and every
 * experiment event read from here, so an offer can be reworded or switched off
 * without touching the pages. Plan and decision rule: docs/enterprise/offer-test.md.
 */
// Relative with the extension so node tests can import this file (tests/enterprise-offers.test.ts).
import { PILOT_CALL_URL, PILOT_QUIZ_URL } from "./pilotCall.ts";

/** Sent with every event of the test, so the comparison can be filtered to it. */
export const ENTERPRISE_EXPERIMENT = "enterprise_offer_test_2026_12";

export const ENTERPRISE_OVERVIEW_PATH = "/enterprise";

export type EnterpriseOfferKey = "cohort_tracking" | "applicant_acquisition";
/** Where an event happened when it belongs to no single offer (the overview). */
export type EnterpriseOfferScope = EnterpriseOfferKey | "overview";

export type EnterpriseNavCta = {
  label: string;
  href: string;
  /** Opens in a new tab (the calendar); in-page anchors stay in the tab. */
  external: boolean;
  /** Opens the qualifying quiz over the page, then the calendar (src/lib/pilotQuiz.ts). */
  quiz?: boolean;
};

export type EnterpriseOffer = {
  key: EnterpriseOfferKey;
  /** Short letter used in the docs and dashboards. */
  arm: "A" | "B";
  enabled: boolean;
  path: string;
  /** The name used in the nav, on the overview and in lead emails. */
  name: string;
  /** The Enterprise menu entry. label is shorter than name where Javier asked (no "CRM" in the menu). */
  nav: { label: string; description: string; tone: "blue" | "amber" };
  /** The card on /enterprise. Equal weight for both offers. */
  card: {
    /** The name on the /enterprise card. */
    name: string;
    status: string;
    problem: string;
    title: string;
    valueProp: string;
    points: readonly string[];
    link: string;
  };
  /** The navbar's main button while the visitor is on this offer's page. */
  navCta: EnterpriseNavCta;
};

export const ENTERPRISE_OFFERS: Record<EnterpriseOfferKey, EnterpriseOffer> = {
  cohort_tracking: {
    key: "cohort_tracking",
    arm: "A",
    enabled: true,
    path: "/enterprise/cohort-tracking",
    name: "Cohort Tracking System",
    nav: { label: "Cohort Tracking System", description: "Know who’s moving and who’s stuck in your cohort", tone: "blue" },
    // Copy from the live offer (src/data/enterprisePage.ts), not new claims.
    card: {
      name: "Cohort Tracking System",
      status: "30-day pilot",
      problem: "You find out who was stuck at demo day.",
      title: "Know who’s moving. Help who’s stuck.",
      valueProp: "Each startup’s interviews and experiments tracked as founders work, with weekly follow-up from our team and a report for your funders.",
      points: [
        "Interviews and experiments tracked per startup",
        "Weekly follow-up and summary from our team",
        "A written report with a next step per startup",
      ],
      link: "See Cohort Tracking",
    },
    // Through the qualifying quiz first, then the calendar (Javier, 2026-12-13).
    navCta: { label: "Book a pilot call", href: PILOT_QUIZ_URL, external: true, quiz: true },
  },
  applicant_acquisition: {
    key: "applicant_acquisition",
    arm: "B",
    enabled: true,
    path: "/enterprise/applicant-acquisition",
    name: "Applicant Acquisition Loop",
    nav: { label: "Applicant Acquisition", description: "Find and measure the channels that bring you applicants", tone: "amber" },
    // Early access: nothing here may read as a live product or promise a number of applicants.
    card: {
      name: "Applicant Acquisition Loop",
      status: "Early access",
      problem: "Every intake leans on the same newsletter and partner list.",
      title: "More qualified applicants, from channels you can measure.",
      valueProp: "An effective way to track, measure, and optimize applicant acquisition performance.",
      points: [
        "Communities where your future applicants already talk",
        "Posts and outreach tracked to the applications they bring",
        "A weekly read on which channels to keep",
      ],
      link: "See Applicant Acquisition",
    },
    // Short, to leave room in the navbar (Javier, 2026-12-13); the page's own buttons say "Request early access".
    navCta: { label: "Contact Us", href: PILOT_CALL_URL, external: true },
  },
};

/** The Enterprise menu, after "All enterprise solutions" (Javier, 2026-12-13). */
export const ENTERPRISE_NAV_ORDER: readonly EnterpriseOfferKey[] = ["applicant_acquisition", "cohort_tracking"];

/** The offers that are switched on, in their default order. */
export const ACTIVE_ENTERPRISE_OFFERS = Object.values(ENTERPRISE_OFFERS).filter((offer) => offer.enabled);

/** The navbar button on the overview: one calendar link for both offers. */
export const ENTERPRISE_OVERVIEW_NAV_CTA: EnterpriseNavCta = { label: "Book a call", href: PILOT_CALL_URL, external: true };

/** The offer whose page is at `pathname`, if any. */
export const offerForPath = (pathname: string): EnterpriseOffer | undefined => {
  const path = pathname.replace(/\/+$/, "");
  return ACTIVE_ENTERPRISE_OFFERS.find((offer) => offer.path === path);
};

/** The navbar's main button anywhere under /enterprise, or undefined elsewhere. */
export const enterpriseNavCta = (pathname: string): EnterpriseNavCta | undefined => {
  const path = pathname.replace(/\/+$/, "");
  if (path === ENTERPRISE_OVERVIEW_PATH) return ENTERPRISE_OVERVIEW_NAV_CTA;
  if (!path.startsWith(`${ENTERPRISE_OVERVIEW_PATH}/`)) return undefined;
  return offerForPath(path)?.navCta ?? ENTERPRISE_OVERVIEW_NAV_CTA;
};
