import { useMemo, useRef } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ArrowRight, Check, LayoutDashboard, type LucideIcon, Megaphone } from "lucide-react";

import SEO, { createBreadcrumbSchema, createWebPageSchema } from "@/components/SEO";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import HomeWallpaper from "@/components/wallpapers/HomeWallpaper";
import { revealDelay, useScrollReveal, useVisualMotion } from "@/components/enterprise/pageMotion";
import { PILOT_CALL_URL } from "@/config/pilotCall";
import { PILOT_PAID_PARAM } from "@/config/pilotOffer";
import { ACTIVE_ENTERPRISE_OFFERS, ENTERPRISE_OFFERS, type EnterpriseOffer, type EnterpriseOfferKey } from "@/config/enterpriseOffers";
import { usePageAnalytics } from "@/hooks/usePageAnalytics";
import { trackEnterprise, trackEnterpriseCta, useEnterpriseScrollDepth, useEnterpriseView } from "@/lib/enterpriseExperiment";
import { OVERVIEW_AUDIENCE, OVERVIEW_HERO, OVERVIEW_PATH, OVERVIEW_SEO, OVERVIEW_UNDECIDED } from "@/data/enterpriseOverviewPage";
import "@/components/enterprise/enterprise.css";

const OFFER_ICONS: Record<EnterpriseOfferKey, LucideIcon> = { cohort_tracking: LayoutDashboard, applicant_acquisition: Megaphone };

/** Sections that lived on /enterprise before the offer test; links to them now open Cohort Tracking. */
const COHORT_TRACKING_ANCHORS = new Set(["talk", "report", "pilot", "how", "perks"]);

/** A random order for the cards on each page view, kept in memory only (no storage, works cookieless). */
const shuffle = <T,>(items: readonly T[]) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const OfferCard = ({ offer, position, cardOrder }: { offer: EnterpriseOffer; position: number; cardOrder: string }) => {
  const Icon = OFFER_ICONS[offer.key];
  const trackClick = (target: "title" | "button") =>
    trackEnterprise("enterprise_offer_card_clicked", offer.key, { position: position + 1, card_order: cardOrder, target });
  return (
    <li className={`ent-outcome ent-offer ent-offer--${offer.key}`} data-reveal="up" data-glow-follow style={revealDelay(position * 120)}>
      <div className="ent-offer__top">
        <span className="ent-icon ent-offer__icon" aria-hidden="true">
          <Icon />
        </span>
        <span className="ent-offer__status">{offer.card.status}</span>
      </div>
      <p className="ent-offer__name">{offer.card.name}</p>
      <p className="ent-offer__problem">{offer.card.problem}</p>
      {/* The title links too: crawlers that skip the button still reach the offer page (no sitemap orphans). */}
      <h2 className="ent-offer__title">
        <Link to={offer.path} className="ent-offer__title-link" onClick={() => trackClick("title")}>
          {offer.card.title}
        </Link>
      </h2>
      <p className="ent-offer__value">{offer.card.valueProp}</p>
      <ul className="ent-offer__points">
        {offer.card.points.map((point) => (
          <li key={point}>
            <Check aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
      <Link
        to={offer.path}
        className="ent-btn ent-btn--primary ent-offer__link"
        onClick={() => trackClick("button")}
      >
        {offer.card.link}
        <ArrowRight aria-hidden="true" />
      </Link>
    </li>
  );
};

/**
 * /enterprise: the overview of the enterprise offer test (src/config/enterpriseOffers.ts).
 * Both offers get an equal card, shuffled per page view so neither always
 * sits first; each card leads to its own page, where the form and the FAQ live.
 */
const EnterpriseOverview = () => {
  const location = useLocation();
  // The Payment Link return (?pilot=paid) and old section links (#talk, #report…)
  // belong to the Cohort Tracking pilot: forward them there, query and hash kept,
  // before anything is counted as an overview visit.
  const params = new URLSearchParams(location.search);
  if (params.has(PILOT_PAID_PARAM) || COHORT_TRACKING_ANCHORS.has(location.hash.slice(1))) {
    return <Navigate replace to={`${ENTERPRISE_OFFERS.cohort_tracking.path}${location.search}${location.hash}`} />;
  }
  return <OverviewPage />;
};

const OverviewPage = () => {
  const pageRef = useRef<HTMLDivElement>(null);
  useScrollReveal(pageRef);
  useVisualMotion(pageRef);

  const offers = useMemo(() => shuffle(ACTIVE_ENTERPRISE_OFFERS), []);
  const cardOrder = offers.map((offer) => offer.arm).join("");
  useEnterpriseView("overview", { card_order: cardOrder });
  useEnterpriseScrollDepth("overview");
  usePageAnalytics(OVERVIEW_PATH, "Enterprise - Creatives Takeover");

  const structuredData = [
    createWebPageSchema({ name: OVERVIEW_SEO.title, description: OVERVIEW_SEO.description, url: OVERVIEW_PATH }),
    createBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Enterprise", url: OVERVIEW_PATH },
    ]),
  ];

  return (
    <>
      <SEO
        title={OVERVIEW_SEO.title}
        description={OVERVIEW_SEO.description}
        keywords={OVERVIEW_SEO.keywords}
        url={OVERVIEW_PATH}
        image="/og-founders-compass-2026-09.png"
        structuredData={structuredData}
      />
      <div ref={pageRef} className="ent relative min-h-screen overflow-hidden">
        <HomeWallpaper variant="landing" />
        <div className="relative z-10">
          <Navigation />
          <main>
            <section className="ent-hero ent-overview" aria-labelledby="ent-overview-title">
              <div className="ent-hero__backdrop" aria-hidden="true" />
              <div className="ent-container">
                <header className="ent-overview__head" data-reveal="up">
                  <p className="ent-eyebrow">{OVERVIEW_HERO.eyebrow}</p>
                  <h1 id="ent-overview-title" className="ent-hero__title">
                    {OVERVIEW_HERO.titleLead} <span className="ent-hero__accent">{OVERVIEW_HERO.titleAccent}</span>
                  </h1>
                  <p className="ent-hero__lede ent-overview__copy">{OVERVIEW_HERO.copy}</p>
                </header>

                <ul className="ent-overview__offers" aria-label="Enterprise offers">
                  {offers.map((offer, index) => (
                    <OfferCard key={offer.key} offer={offer} position={index} cardOrder={cardOrder} />
                  ))}
                </ul>

                <div className="ent-overview__foot" data-reveal="up">
                  <ul className="ent-overview__audience" aria-label="Who it is for">
                    {OVERVIEW_AUDIENCE.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <p className="ent-overview__undecided">
                    {OVERVIEW_UNDECIDED.prompt}{" "}
                    <a
                      href={PILOT_CALL_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackEnterpriseCta("overview", OVERVIEW_UNDECIDED.link, "overview")}
                    >
                      {OVERVIEW_UNDECIDED.link}
                      <ArrowRight aria-hidden="true" />
                    </a>
                  </p>
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>
      <Footer />
    </>
  );
};

export default EnterpriseOverview;
