import { useRef } from "react";
import { useLocation } from "react-router-dom";
import { ArrowDown, ArrowRight, Mail } from "lucide-react";

import SEO, { createBreadcrumbSchema, createFAQSchema, createWebPageSchema } from "@/components/SEO";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import InstitutionContactForm from "@/components/audience/InstitutionContactForm";
import { ChannelTable, FunnelBoard } from "@/components/enterprise/AcquisitionVisuals";
import AcquisitionWallpaper from "@/components/enterprise/AcquisitionWallpaper";
import { revealDelay, useHashScroll, useScrollReveal } from "@/components/enterprise/pageMotion";
import javierPhoto from "@/assets/team-javier-pena-profile.jpg";
import { CAL_BOOKING_URL, PILOT_CALL_URL } from "@/config/pilotCall";
import { ENTERPRISE_OFFERS, ENTERPRISE_OVERVIEW_PATH } from "@/config/enterpriseOffers";
import { usePageAnalytics } from "@/hooks/usePageAnalytics";
import { trackEnterpriseCta, useEnterpriseScrollDepth, useEnterpriseSeen, useEnterpriseView } from "@/lib/enterpriseExperiment";
import {
  ACQUISITION_ACCESS,
  ACQUISITION_CONTACT,
  ACQUISITION_FAQS,
  ACQUISITION_HERO,
  ACQUISITION_HOW,
  ACQUISITION_PATH,
  ACQUISITION_PROBLEM,
  ACQUISITION_SEO,
  ACQUISITION_TRACK,
} from "@/data/enterpriseApplicantAcquisitionPage";
import "@/components/enterprise/acquisition.css";

const OFFER = "applicant_acquisition" as const;
const CONTACT_ID = "talk";
const HOW_ID = "how";
const ACCESS_ID = "access";
const MAIL_SUBJECT = "Early%20access%3A%20Applicant%20Acquisition";

/** The lead title, one line per sentence. */
const titleLines = ACQUISITION_HERO.titleLead.split(/(?<=\.)\s+/);

/**
 * /enterprise/applicant-acquisition: offer B of the enterprise offer test
 * (src/config/enterpriseOffers.ts), in early access. Its own look, "Pipeline"
 * (Javier's pick, 2026-12-13): Swiss black, white and orange in
 * acquisition.css, nothing shared with the Cohort Tracking page's styles. The
 * form, the calendar and the events are the same as Cohort Tracking's, so the
 * two offers still compete on the problem they solve.
 */
const EnterpriseApplicantAcquisition = () => {
  const location = useLocation();
  const pageRef = useRef<HTMLDivElement>(null);
  const accessRef = useRef<HTMLDivElement>(null);
  useScrollReveal(pageRef);
  useHashScroll(location.hash);
  useEnterpriseView(OFFER);
  useEnterpriseScrollDepth(OFFER);
  useEnterpriseSeen(accessRef, "enterprise_access_viewed", OFFER, "ct_enterprise_access_viewed");
  usePageAnalytics(ACQUISITION_PATH, "Applicant Acquisition - Creatives Takeover");

  const track = (cta: string, placement: string) => trackEnterpriseCta(OFFER, cta, placement);

  const structuredData = [
    createWebPageSchema({ name: ACQUISITION_SEO.title, description: ACQUISITION_SEO.description, url: ACQUISITION_PATH }),
    createBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Enterprise", url: ENTERPRISE_OVERVIEW_PATH },
      { name: ENTERPRISE_OFFERS[OFFER].name, url: ACQUISITION_PATH },
    ]),
    createFAQSchema(ACQUISITION_FAQS),
  ];

  // Straight to the calendar, like "Book a pilot call" on Cohort Tracking, so both funnels match.
  const accessLink = (placement: string, className: string) => (
    <a href={PILOT_CALL_URL} target="_blank" rel="noopener noreferrer" className={className} onClick={() => track(ACQUISITION_HERO.primaryCta, placement)}>
      {ACQUISITION_HERO.primaryCta}
      <ArrowRight aria-hidden="true" />
    </a>
  );

  return (
    <>
      <SEO
        title={ACQUISITION_SEO.title}
        description={ACQUISITION_SEO.description}
        keywords={ACQUISITION_SEO.keywords}
        url={ACQUISITION_PATH}
        image="/og-founders-compass-2026-09.png"
        structuredData={structuredData}
      />
      <div ref={pageRef} className="acq">
        <AcquisitionWallpaper />
        <Navigation />
        <main>
          {/* Hero: the rule, the big headline, the value line, and the contact-to-qualified board. */}
          <section className="acq-hero" aria-labelledby="acq-title">
            <div className="acq-wrap">
              <ul className="acq-hero__meta" aria-label={ACQUISITION_HERO.eyebrow}>
                {ACQUISITION_HERO.meta.map((item, index) => (
                  <li key={item} className={index === 1 ? "is-accent" : undefined}>{item}</li>
                ))}
              </ul>
              <h1 id="acq-title" className="acq-hero__title" data-reveal="up">
                {titleLines.map((line) => (
                  <span key={line}>{line} </span>
                ))}
                <span className="acq-hero__accent">{ACQUISITION_HERO.titleAccent}</span>
              </h1>
              <div className="acq-hero__row">
                <div>
                  <p className="acq-hero__value">{ACQUISITION_HERO.valueProp}</p>
                  <ol className="acq-hero__promises">
                    {ACQUISITION_HERO.promises.map((promise, index) => (
                      <li key={promise.key}>
                        <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                        {promise.text}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="acq-hero__ctas">
                  {accessLink("hero", "acq-btn acq-btn--accent")}
                  <a href={ACQUISITION_HERO.secondaryCta.href} className="acq-btn acq-btn--line" onClick={() => track(ACQUISITION_HERO.secondaryCta.label, "hero")}>
                    {ACQUISITION_HERO.secondaryCta.label}
                    <ArrowDown aria-hidden="true" />
                  </a>
                </div>
              </div>
              <div className="acq-hero__board" data-reveal="up" style={revealDelay(120)}>
                <FunnelBoard />
              </div>
            </div>
          </section>

          {/* The problem, inverted: the black band. */}
          <section className="acq-band" aria-labelledby="acq-problem">
            <div className="acq-wrap acq-band__grid">
              <div>
                <p className="acq-label">{ACQUISITION_PROBLEM.eyebrow}</p>
                <h2 id="acq-problem" className="acq-h2">{ACQUISITION_PROBLEM.title}</h2>
                <p className="acq-band__copy">{ACQUISITION_PROBLEM.copy}</p>
              </div>
              <ul className="acq-band__points">
                {ACQUISITION_PROBLEM.points.map((point, index) => (
                  <li key={point.key} data-reveal="up" style={revealDelay(index * 90)}>
                    <span className="acq-band__mark" aria-hidden="true">{point.mark}</span>
                    <h3>{point.title}</h3>
                    <p>{point.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* How early access works: four columns on one rule, with who does what. */}
          <section id={HOW_ID} className="acq-section scroll-mt-24" aria-labelledby="acq-how">
            <div className="acq-wrap">
              <p className="acq-label">{ACQUISITION_HOW.eyebrow}</p>
              <h2 id="acq-how" className="acq-h2 acq-h2--big">{ACQUISITION_HOW.title}</h2>
              <ol className="acq-steps">
                {ACQUISITION_HOW.steps.map((step, index) => (
                  <li key={step.key} data-reveal="up" style={revealDelay(index * 80)}>
                    <p className="acq-steps__meta">
                      {String(index + 1).padStart(2, "0")} / {step.owner}
                    </p>
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                    <p className="acq-steps__when">{step.when}</p>
                  </li>
                ))}
              </ol>
              <p className="acq-note">{ACQUISITION_HOW.honesty}</p>
            </div>
          </section>

          {/* What the program sees and controls, above one week's update. */}
          <section className="acq-section acq-section--top" aria-labelledby="acq-track">
            <div className="acq-wrap">
              <div className="acq-track__head">
                <h2 id="acq-track" className="acq-h2 acq-h2--big">{ACQUISITION_TRACK.title}</h2>
                <ul className="acq-track__points">
                  {ACQUISITION_TRACK.points.map((point, index) => (
                    <li key={point.key} data-reveal="up" style={revealDelay(index * 80)}>
                      <h3>{point.title}</h3>
                      <p>{point.body}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <div data-reveal="up" style={revealDelay(100)}>
                <ChannelTable />
              </div>
            </div>
          </section>

          {/* Early access: the orange block. Public price since 2026-12-26; the call leads to a written proposal. */}
          <section id={ACCESS_ID} className="acq-section scroll-mt-24" aria-labelledby="acq-access">
            <div className="acq-wrap">
              <div ref={accessRef} className="acq-access" data-reveal="up">
                <div>
                  <p className="acq-label">{ACQUISITION_ACCESS.eyebrow} · {ACQUISITION_ACCESS.cardTitle}</p>
                  <h2 id="acq-access" className="acq-h2 acq-h2--big">{ACQUISITION_ACCESS.title}</h2>
                  <p className="acq-access__copy">{ACQUISITION_ACCESS.copy}</p>
                </div>
                <div className="acq-access__side">
                  <ul className="acq-access__points">
                    {ACQUISITION_ACCESS.points.map((point) => (
                      <li key={point.key}>{point.text}</li>
                    ))}
                  </ul>
                  {accessLink("access", "acq-btn acq-btn--ink")}
                  <p className="acq-access__note">{ACQUISITION_ACCESS.note}</p>
                </div>
              </div>
            </div>
          </section>

          {/* Contact: the same form as Cohort Tracking, tagged with this offer, in a two-cell frame. */}
          <section id={CONTACT_ID} className="acq-section scroll-mt-24" aria-labelledby="acq-talk">
            <div className="acq-wrap">
              <div className="acq-contact" data-reveal="up">
                <div className="acq-contact__panel">
                  <p className="acq-label">{ACQUISITION_CONTACT.eyebrow}</p>
                  <h2 id="acq-talk" className="acq-h2">{ACQUISITION_CONTACT.title}</h2>
                  <p className="acq-contact__copy">{ACQUISITION_CONTACT.copy}</p>
                  <p className="acq-label acq-contact__steps-label">{ACQUISITION_CONTACT.stepsLabel}</p>
                  <ol className="acq-contact__steps">
                    {ACQUISITION_CONTACT.steps.map((step, index) => (
                      <li key={step.title}>
                        <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                        <div>
                          <strong>{step.title}</strong>
                          <p>{step.body}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <div className="acq-contact__person">
                    <img src={javierPhoto} alt="" width={56} height={56} loading="lazy" decoding="async" />
                    <div>
                      <p className="acq-contact__name">
                        {ACQUISITION_CONTACT.person.name} <span>{ACQUISITION_CONTACT.person.role}</span>
                      </p>
                      <p className="acq-contact__line">{ACQUISITION_CONTACT.person.line}</p>
                      <a
                        className="acq-contact__mail"
                        href={`mailto:${ACQUISITION_CONTACT.person.email}?subject=${MAIL_SUBJECT}`}
                        onClick={() => track("email", "contact")}
                      >
                        <Mail aria-hidden="true" />
                        {ACQUISITION_CONTACT.person.email}
                      </a>
                    </div>
                  </div>
                </div>
                <div className="acq-contact__form">
                  <p className="acq-contact__form-title">{ACQUISITION_CONTACT.formTitle}</p>
                  <p className="acq-contact__form-copy">{ACQUISITION_CONTACT.formCopy}</p>
                  <InstitutionContactForm
                    audience="enterprise"
                    offer={ENTERPRISE_OFFERS[OFFER]}
                    defaultOrgType="accelerator"
                    submitLabel={ACQUISITION_CONTACT.submitLabel}
                    reason={ACQUISITION_CONTACT.reason}
                    variant="plain"
                    requireAll
                    bookingUrl={CAL_BOOKING_URL}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="acq-section acq-section--last" aria-labelledby="acq-faq">
            <div className="acq-wrap acq-faq">
              <div>
                <p className="acq-label">Questions</p>
                <h2 id="acq-faq" className="acq-h2">What programs ask us</h2>
                <p className="acq-faq__copy">
                  Something else on your mind?{" "}
                  <a href={`mailto:${ACQUISITION_CONTACT.person.email}?subject=${MAIL_SUBJECT}`} onClick={() => track("email", "faq")}>Email us</a>.
                </p>
              </div>
              <Accordion type="single" collapsible className="acq-faq__list">
                {ACQUISITION_FAQS.map((faq, index) => (
                  <AccordionItem key={faq.question} value={`faq-${index}`} className="acq-faq__item">
                    <AccordionTrigger className="acq-faq__q">{faq.question}</AccordionTrigger>
                    <AccordionContent className="acq-faq__a">{faq.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </section>
        </main>
      </div>
      <Footer />
    </>
  );
};

export default EnterpriseApplicantAcquisition;
