import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { CAL_BOOKING_URL, PILOT_CALL_URL, PILOT_QUIZ_URL } from "@/config/pilotCall";
import { PILOT_PAID_PARAM, PILOT_PAID_VALUE } from "@/config/pilotOffer";
import { useLocation } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  Building2,
  CalendarCheck,
  Check,
  Download,
  FileText,
  Handshake,
  LayoutDashboard,
  type LucideIcon,
  Mail,
  Rocket,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";

import SEO, { createBreadcrumbSchema, createFAQSchema, createWebPageSchema } from "@/components/SEO";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import HomeWallpaper from "@/components/wallpapers/HomeWallpaper";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import InstitutionContactForm from "@/components/audience/InstitutionContactForm";
import {
  EvidenceCard,
  PilotSetupMock,
  OutcomeCards,
  ProductShot,
  SampleReport,
} from "@/components/enterprise/EnterpriseVisuals";
import javierPhoto from "@/assets/team-javier-pena-profile.jpg";
import cohortProgramShot from "@/assets/enterprise/cohort-program.webp";
import cohortProgramLightShot from "@/assets/enterprise/cohort-program-light.webp";
import { usePageAnalytics } from "@/hooks/usePageAnalytics";
import { captureEvent } from "@/lib/analytics";
import {
  ENTERPRISE_CONTACT,
  ENTERPRISE_DAY30,
  ENTERPRISE_DEAL,
  ENTERPRISE_FAQS,
  ENTERPRISE_OUTCOMES,
  ENTERPRISE_HERO,
  ENTERPRISE_PAID,
  ENTERPRISE_PATH,
  ENTERPRISE_PILOT,
  ENTERPRISE_SCOPE,
  ENTERPRISE_REPORT,
  ENTERPRISE_SEO,
} from "@/data/enterprisePage";
import PartnerPerks from "@/components/enterprise/PartnerPerks";
import "@/components/enterprise/enterprise.css";

const CONTACT_ID = "talk";
const HOW_ID = "how";
const REPORT_ID = "report";
const PERKS_ID = "perks";
const PILOT_ID = "pilot";

// Real dashboard with two points of interest.
const HERO_DASHBOARD = (
  <ProductShot
    src={cohortProgramShot}
    lightSrc={cohortProgramLightShot}
    width={1176}
    height={955}
    title="Program dashboard"
    fade={false}
    hotspots={[
      { left: 83, top: 37.6, label: "Needs attention", side: "left" },
      { left: 40.5, top: 45.1, label: "Recorded activity / total", side: "below" },
    ]}
    alt="The program dashboard for five startups: customer profiles ready, median interviews, experiments run, check-ins this week and startups that need attention, then one row per startup with stage, tasks, interviews, evidence, experiments, last activity, check-in and attention flags such as a reported blocker or no interviews logged."
  />
);

// Icons for the hero's trust line and for what the program gets.
const TRUST_ICONS: Record<string, LucideIcon> = { verified: ShieldCheck, export: Download, keep: UserCheck };
const PROMISE_ICONS: Record<string, LucideIcon> = { dashboard: LayoutDashboard, "follow-up": CalendarCheck, reports: FileText };
const GET_ICONS: Record<string, LucideIcon> = { dashboard: LayoutDashboard, summary: CalendarCheck, report: FileText, kickoff: Rocket, perks: Handshake };
const REPORT_ICONS: Record<string, LucideIcon> = { cohort: LayoutDashboard, next: ArrowRight, confirmed: ShieldCheck };
const DAY30_ICONS: Record<string, LucideIcon> = { status: LayoutDashboard, summaries: CalendarCheck, report: FileText, decision: ArrowRight, data: Download };

/** Delay for an element's scroll reveal, used to stagger lists and pairs. */
const revealDelay = (ms: number) => ({ "--reveal-delay": `${ms}ms` }) as CSSProperties;

/**
 * Scroll reveals for every `[data-reveal]` element on the page: each one
 * animates in once as it scrolls into view (enterprise.css holds the motion).
 * The page renders fully without it: elements are only hidden once this has
 * armed, and never when the visitor prefers reduced motion.
 */
const useScrollReveal = (root: RefObject<HTMLElement | null>) => {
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
const useVisualMotion = (root: RefObject<HTMLElement | null>) => {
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
 * Record once per session that a visitor reached the pilot proposal card, so
 * the funnel reads sessions → pilot seen → "Book a pilot call" (2026-12-11).
 */
const usePilotSeen = (target: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const key = "ct_enterprise_pilot_viewed";
    try {
      if (window.sessionStorage.getItem(key)) return;
    } catch {
      // Storage blocked: fall through and record at most once per page view.
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      try {
        window.sessionStorage.setItem(key, "1");
      } catch {
        // Ignore: the event still fires once for this page view.
      }
      captureEvent("enterprise_pilot_viewed");
    }, { threshold: 0.4 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);
};

const SectionHead = ({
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

const Enterprise = () => {
  const location = useLocation();
  const pageRef = useRef<HTMLDivElement>(null);
  const pilotRef = useRef<HTMLDivElement>(null);
  useScrollReveal(pageRef);
  useVisualMotion(pageRef);
  usePilotSeen(pilotRef);
  // A pilot Payment Link, sent after the proposal, brings buyers back to /enterprise?pilot=paid.
  const paidReturn = new URLSearchParams(location.search).get(PILOT_PAID_PARAM) === PILOT_PAID_VALUE;
  const [paidBannerOpen, setPaidBannerOpen] = useState(paidReturn);

  // An analytics hint only, once per session; Stripe is the source of truth for payments.
  useEffect(() => {
    if (!paidReturn) return;
    const key = "ct_pilot_checkout_completed";
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: record it for this page view.
    }
    captureEvent("pilot_checkout_completed", { source: "payment_link_return" });
  }, [paidReturn]);
  usePageAnalytics(ENTERPRISE_PATH, "Enterprise - Creatives Takeover");

  // Links like /enterprise#talk (pricing band, tour panel) land on the form.
  // The router doesn't scroll to hashes and the page is lazy-loaded, so wait a
  // frame for the section to exist.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (!id) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash]);

  const track = (cta: string, placement: string) => captureEvent("enterprise_cta_clicked", { cta, placement });

  const structuredData = [
    createWebPageSchema({ name: ENTERPRISE_SEO.title, description: ENTERPRISE_SEO.description, url: ENTERPRISE_PATH }),
    createBreadcrumbSchema([
      { name: "Home", url: "/" },
      { name: "Enterprise", url: ENTERPRISE_PATH },
    ]),
    createFAQSchema(ENTERPRISE_FAQS),
  ];

  return (
    <>
      <SEO
        title={ENTERPRISE_SEO.title}
        description={ENTERPRISE_SEO.description}
        keywords={ENTERPRISE_SEO.keywords}
        url={ENTERPRISE_PATH}
        image="/og-founders-compass-2026-09.png"
        structuredData={structuredData}
      />
      <div ref={pageRef} className="ent relative min-h-screen overflow-hidden">
        <HomeWallpaper variant="landing" />
        <div className="relative z-10">
          <Navigation />
          <main>
            {paidBannerOpen ? (
              <div className="ent-container">
                <div className="ent-paid" role="status">
                  <CalendarCheck aria-hidden="true" />
                  <div>
                    <p className="ent-paid__title">{ENTERPRISE_PAID.title}</p>
                    <p className="ent-paid__body">{ENTERPRISE_PAID.body}</p>
                  </div>
                  <button type="button" className="ent-paid__close" onClick={() => setPaidBannerOpen(false)} aria-label="Dismiss">
                    <X aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
            {/* Hero: the pilot offer, its terms at a glance and three trust facts,
                beside the real program dashboard (version B). */}
            <section className="ent-hero" aria-labelledby="ent-title">
              <div className="ent-hero__backdrop" aria-hidden="true" />
              <div className="ent-container ent-hero__grid">
                <div className="ent-hero__copy" data-reveal="up">
                  <p className="ent-eyebrow ent-eyebrow--live">
                    <span className="ent-eyebrow__dot" aria-hidden="true" />
                    {ENTERPRISE_HERO.eyebrow}
                  </p>
                  <h1 id="ent-title" className="ent-hero__title">
                    {ENTERPRISE_HERO.titleLead} <span className="ent-hero__accent">{ENTERPRISE_HERO.titleAccent}</span>
                  </h1>
                  <ul className="ent-hero__promises">
                    {ENTERPRISE_HERO.promises.map((promise) => {
                      const Icon = PROMISE_ICONS[promise.key] ?? Check;
                      return (
                        <li key={promise.key} className={`is-${promise.key}`}>
                          <span className="ent-hero__promise-icon" aria-hidden="true">
                            <Icon />
                          </span>
                          {promise.text}
                        </li>
                      );
                    })}
                  </ul>

                  <ul className="ent-hero__facts">
                    {ENTERPRISE_HERO.facts.map((fact) => (
                      <li key={fact.label}>
                        <strong>{fact.value}</strong>
                        <span>{fact.label}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="ent-hero__ctas">
                    {/* Straight to Javier's Cal page; new tab (src/config/pilotCall.ts). */}
                    <a href={PILOT_CALL_URL} target="_blank" rel="noopener noreferrer" className="ent-btn ent-btn--primary" onClick={() => track(ENTERPRISE_HERO.primaryCta, "hero")}>
                      {ENTERPRISE_HERO.primaryCta}
                      <ArrowRight aria-hidden="true" />
                    </a>
                    <a href={ENTERPRISE_HERO.secondaryCta.href} className="ent-btn ent-btn--ghost" onClick={() => track(ENTERPRISE_HERO.secondaryCta.label, "hero")}>
                      {ENTERPRISE_HERO.secondaryCta.label}
                      <ArrowDown aria-hidden="true" />
                    </a>
                  </div>

                  <ul className="ent-hero__trust">
                    {ENTERPRISE_HERO.trust.map((item) => {
                      const Icon = TRUST_ICONS[item.key] ?? ShieldCheck;
                      return (
                        <li key={item.key}>
                          <Icon aria-hidden="true" />
                          {item.label}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Product evidence before the engagement details. */}
                <div className="ent-hero__visual" data-reveal="zoom" style={revealDelay(150)}>
                  {HERO_DASHBOARD}
                  <Dialog>
                    <DialogTrigger asChild>
                      <button type="button" className="ent-btn ent-btn--ghost ent-dashboard-expand">Enlarge dashboard</button>
                    </DialogTrigger>
                    <DialogContent className="ent-dashboard-dialog">
                      <DialogTitle>Program dashboard</DialogTitle>
                      <DialogDescription>Real product · Sample data. Counts show what founders did on the platform and what they reported. Use them to decide where to support; they are not proof of business results.</DialogDescription>
                      <div className="ent-dashboard-detail">
                        <img className="block dark:hidden" src={cohortProgramLightShot} width={1176} height={955} alt="Sample program dashboard showing cohort activity and support flags for five startups." />
                        <img className="hidden dark:block" src={cohortProgramShot} width={1176} height={955} alt="Sample program dashboard showing cohort activity and support flags for five startups." />
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </section>

            {/* Outcomes: what the program gets from partnering with us, in the order it happens. */}
            <section className="ent-section">
              <div className="ent-container">
                <SectionHead
                  eyebrow={ENTERPRISE_OUTCOMES.eyebrow}
                  title={ENTERPRISE_OUTCOMES.title}
                  copy={ENTERPRISE_OUTCOMES.copy}
                  wide
                />
                <OutcomeCards items={ENTERPRISE_OUTCOMES.items} />
              </div>
            </section>

            {/* Sample deliverable, clearly distinguished from customer results. */}
            <section id={REPORT_ID} className="ent-section scroll-mt-24">
              <div className="ent-container ent-adapt">
                <div>
                  <SectionHead title={ENTERPRISE_REPORT.title} />
                  <ul className="ent-adapt__list">
                    {ENTERPRISE_REPORT.points.map((point, index) => {
                      const Icon = REPORT_ICONS[point.key] ?? FileText;
                      return (
                        <li key={point.key} data-reveal="left" style={revealDelay(index * 100)}>
                          <span className="ent-icon" aria-hidden="true">
                            <Icon />
                          </span>
                          <div>
                            <h3>{point.title}</h3>
                            <p>{point.body}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="ent-adapt__visual" data-reveal="zoom" style={revealDelay(150)}>
                  <SampleReport />
                </div>
              </div>
            </section>

            {/* Partner perks beside the dashboard (2026-12-02), laid out as the flow (design A, 2026-12-03). */}
            <PartnerPerks id={PERKS_ID} />

            {/* Compact delivery sequence, with responsibilities made explicit. */}
            <section id={HOW_ID} className="ent-section ent-section--tint scroll-mt-24">
              <div className="ent-container">
                <SectionHead
                  eyebrow={ENTERPRISE_PILOT.eyebrow}
                  title={ENTERPRISE_PILOT.title}
                  copy={ENTERPRISE_PILOT.copy}
                  wide
                />
                <ol className="ent-process">
                  {ENTERPRISE_PILOT.steps.map((step, index) => (
                    <li key={step.key}>
                      <span className="ent-process__number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                      <p className="ent-step__meta">{step.when} · {step.owner}</p>
                      <h3 className="ent-step__title">{step.title}</h3>
                      <p className="ent-step__copy">{step.body}</p>
                      <EvidenceCard kind={step.key} />
                    </li>
                  ))}
                </ol>
                <p className="ent-honesty" data-reveal="up">{ENTERPRISE_PILOT.honesty}</p>
              </div>
            </section>

            {/* The proposal card (no public price, 2026-12-11), what the program holds at day 30, then what each side provides. */}
            <section id={PILOT_ID} className="ent-section scroll-mt-24">
              <div className="ent-container">
                <SectionHead eyebrow={ENTERPRISE_DEAL.eyebrow} title={ENTERPRISE_DEAL.title} copy={ENTERPRISE_DEAL.copy} wide />
                <div ref={pilotRef} className="ent-price" data-reveal="up" data-glow-follow>
                  <div className="ent-price__amount">
                    <p className="ent-price__label">{ENTERPRISE_SCOPE.label}</p>
                    <p className="ent-price__value ent-price__value--text">
                      <strong>{ENTERPRISE_SCOPE.title}</strong>
                    </p>
                  </div>
                  <ul className="ent-price__points">
                    {ENTERPRISE_SCOPE.points.map((point) => (
                      <li key={point.key}>
                        <Check aria-hidden="true" />
                        {point.text}
                      </li>
                    ))}
                  </ul>
                  <div className="ent-price__ctas">
                    <a
                      href={PILOT_CALL_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ent-btn ent-btn--primary"
                      onClick={() => track(ENTERPRISE_SCOPE.callCta, "pilot")}
                    >
                      {ENTERPRISE_SCOPE.callCta}
                      <ArrowRight aria-hidden="true" />
                    </a>
                  </div>
                  <p className="ent-price__note">{ENTERPRISE_SCOPE.note}</p>
                </div>
                {/* What the program holds at the end, before what each side provides. */}
                <div className="ent-day30" data-reveal="up">
                  <h3 className="ent-conditions__title">{ENTERPRISE_DAY30.title}</h3>
                  <ul className="ent-adapt__list ent-day30__list">
                    {ENTERPRISE_DAY30.items.map((item) => {
                      const Icon = DAY30_ICONS[item.key] ?? Check;
                      return (
                        <li key={item.key}>
                          <span className="ent-icon" aria-hidden="true">
                            <Icon />
                          </span>
                          <div>
                            <h4>{item.title}</h4>
                            <p>{item.body}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="ent-deal">
                  <div className="ent-scope__card is-in ent-deal__card" data-reveal="left">
                    <p className="ent-scope__head ent-conditions__head">
                      <span className="ent-icon" aria-hidden="true">
                        <Check />
                      </span>
                      {ENTERPRISE_DEAL.get.title}
                    </p>
                    {/* The weekly summary: the deliverable the program pays for (the invitation card is already in step 2). */}
                    <EvidenceCard kind="time" />
                    <ul>
                      {ENTERPRISE_DEAL.get.items.map((item) => {
                        const Icon = GET_ICONS[item.key] ?? Check;
                        return (
                          <li key={item.key}>
                            <Icon aria-hidden="true" />
                            <div>
                              <strong>{item.title}</strong>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div className="ent-pilot-package" data-reveal="right" style={revealDelay(120)}>
                    <PilotSetupMock />
                    <p className="ent-scope__head ent-conditions__head">
                      <span className="ent-icon" aria-hidden="true">
                        <Building2 />
                      </span>
                      {ENTERPRISE_DEAL.need.title}
                    </p>
                    <ol>
                      {ENTERPRISE_DEAL.need.items.map((item, index) => (
                        <li key={item.title}>
                          <span className="ent-conditions__num" aria-hidden="true">{index + 1}</span>
                          <div>
                            <strong>{item.title}</strong>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            </section>

            {/* Contact: what happens on the call and who replies, with the form beside it. */}
            <section id={CONTACT_ID} className="ent-section ent-contact scroll-mt-24">
              <div className="ent-container">
                <div className="ent-contact__card" data-reveal="zoom">
                  <div className="ent-contact__panel">
                    <div className="ent-contact__glow" aria-hidden="true" />
                    <p className="ent-eyebrow ent-contact__eyebrow">{ENTERPRISE_CONTACT.eyebrow}</p>
                    <h2 className="ent-contact__title">{ENTERPRISE_CONTACT.title}</h2>
                    <p className="ent-contact__copy">{ENTERPRISE_CONTACT.copy}</p>
                    {/* The Typeform as a quiet alternative: the form beside it is the main action here. */}
                    <p className="ent-contact__alt">
                      {ENTERPRISE_CONTACT.quizPrompt}{" "}
                      <a href={PILOT_QUIZ_URL} target="_blank" rel="noopener noreferrer" onClick={() => track(ENTERPRISE_CONTACT.quizLink, "contact")}>
                        {ENTERPRISE_CONTACT.quizLink}
                        <ArrowRight aria-hidden="true" />
                      </a>
                    </p>

                    {/* What happens after "Send details": the form opens the Cal page (src/config/pilotCall.ts). */}
                    <p className="ent-contact__label">{ENTERPRISE_CONTACT.stepsLabel}</p>
                    <ol className="ent-contact__includes ent-contact__steps">
                      {ENTERPRISE_CONTACT.steps.map((step, index) => (
                        <li key={step.title}>
                          <span className="ent-contact__stepnum" aria-hidden="true">{index + 1}</span>
                          <span>
                            <strong className="ent-contact__step-title">{step.title}</strong>
                            <span className="ent-contact__step-body">{step.body}</span>
                          </span>
                        </li>
                      ))}
                    </ol>

                    <div className="ent-contact__person">
                      <img src={javierPhoto} alt="" width={56} height={56} loading="lazy" decoding="async" />
                      <div>
                        <p className="ent-contact__name">
                          {ENTERPRISE_CONTACT.person.name}
                          <span>{ENTERPRISE_CONTACT.person.role}</span>
                        </p>
                        <p className="ent-contact__line">{ENTERPRISE_CONTACT.person.line}</p>
                        <a
                          className="ent-contact__mail"
                          href={`mailto:${ENTERPRISE_CONTACT.person.email}?subject=Pilot%20for%20our%20program`}
                          onClick={() => track("email", "contact")}
                        >
                          <Mail aria-hidden="true" />
                          {ENTERPRISE_CONTACT.person.email}
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="ent-contact__form">
                    <p className="ent-contact__form-title">Tell us about your program</p>
                    <p className="ent-contact__form-copy">Two minutes. No commitment.</p>
                    <InstitutionContactForm
                      audience="enterprise"
                      defaultOrgType="accelerator"
                      // Not "Book a pilot call": that label only ever links straight to
                      // Javier's calendar (src/config/pilotCall.ts).
                      submitLabel="Send details"
                      variant="plain"
                      // Every field first; the answers are emailed to Javier
                      // (contact-form-submission), then his Cal page opens.
                      requireAll
                      bookingUrl={CAL_BOOKING_URL}
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="ent-section">
              <div className="ent-container ent-faq">
                <div className="ent-faq__intro" data-reveal="left">
                  <p className="ent-eyebrow">Questions</p>
                  <h2 className="ent-h2">What program managers ask us</h2>
                  <p className="ent-head__copy">
                    Something else on your mind?{" "}
                    <a href="mailto:javier@creatives-takeover.com?subject=Programs%20and%20partnerships" onClick={() => track("email", "faq")}>Email us</a>.
                  </p>
                </div>
                <Accordion type="single" collapsible className="ent-faq__list">
                  {ENTERPRISE_FAQS.map((faq, index) => (
                    <AccordionItem
                      key={faq.question}
                      value={`faq-${index}`}
                      className="ent-faq__item"
                      data-reveal="up"
                      style={revealDelay(index * 60)}
                    >
                      <AccordionTrigger className="ent-faq__q">{faq.question}</AccordionTrigger>
                      <AccordionContent className="ent-faq__a">{faq.answer}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            </section>
          </main>
        </div>
      </div>
      <Footer />
    </>
  );
};

export default Enterprise;
