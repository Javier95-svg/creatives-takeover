import { pitchDeckSample } from "../src/data/pitchDeckSample.ts";
import { productExamples } from "../src/data/productExamples.ts";
// Node 22.18+ strips TypeScript types natively, so the build scripts can import
// the app's Startup Pedia content directly. Single source of truth: the same
// data renders the React pages (StartupPedia*.tsx) and the prerendered HTML.
import {
  PEDIA_BASE_PATH,
  PEDIA_ENTRIES,
  PEDIA_HUB_SEO,
  PEDIA_TOPICS,
  STARTUP_SHORTCUTS,
  AUDIENCE_LABELS,
  AUDIENCE_ORDER,
  pediaCtaHref,
  entryPath,
  getEntriesByTopic,
  getRelatedEntries,
  indexableTopics,
  isTopicIndexable,
  shortcutHref,
  topicPath,
} from "../src/data/startupPedia/index.ts";
import { markdownToHtml } from "../src/lib/markdownToHtml.ts";
import { FOUNDER_ID_FAQS } from "../src/data/founderIdPage.ts";
import {
  ACCELERATOR_TERMS,
  acceleratorProfilePath,
  acceleratorTermRows,
  acceleratorTermsTitle,
  formatCheckedAt,
  possessiveName,
  termsCheckedAt,
} from "../src/data/acceleratorTerms.ts";
import {
  ACCELERATOR_TERMS_CITATION,
  ACCELERATOR_TERMS_COPY,
  ACCELERATOR_TERMS_FAQS,
  ACCELERATOR_TERMS_PATH,
  ACCELERATOR_TERMS_SEO,
  NOT_STATED,
  TERMS_LAST_CHECKED,
  acceleratorTermsDatasetSchema,
} from "../src/data/acceleratorTermsPage.ts";

export const BASE_URL = "https://creatives-takeover.com";
export const SITE_NAME = "Creatives Takeover";
export const OG_IMAGE = `${BASE_URL}/og-founders-compass-2026-09.png`;

// Mirror the truncation rules in src/components/SEO.tsx so the prerendered
// <title>/<meta description> match what react-helmet renders after hydration.
const truncateTitle = (title) => (title.length > 60 ? `${title.substring(0, 57)}...` : title);
const truncateDescription = (description) =>
  description.length > 160 ? `${description.substring(0, 157)}...` : description;

// Turns a route's updatedLabel into a sitemap lastmod ("May 2026" -> "2026-05-01").
const MONTHS = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
};
export function updatedLabelToIso(label) {
  const match = /([a-zA-Z]+)\s+(\d{4})/.exec(label || "");
  if (match) {
    const month = MONTHS[match[1].toLowerCase()];
    if (month) return `${match[2]}-${month}-01`;
  }
  return null;
}

export const ROBOTS_DISALLOW = [
  "/admin/",
  "/auth/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/onboarding",
  // Robots rules match by prefix: a bare "/start" also blocked /startup-pedia
  // and /startup-guide. These three block only the onboarding page (/start),
  // its query-string links (/start?return=...) and the pages under it.
  "/start$",
  "/start?",
  "/start/",
  "/dashboard",
  "/account",
  "/messages",
  "/cohort-summary/",
  "/setup-quiz",
  "/focus-funnel",
  "/core-metrics",
  "/weekly-mission",
  "/tasks",
  "/subscription-success",
  "/mentorship/book/",
  "/mentorship/my-bookings",
  "/mentorship/admin/",
  "/co-founder/create",
  "/co-founder/edit/",
  "/investors/admin/",
  "/newspaper/admin/",
  "/stories/admin/",
  "/w/",
  "/api/",
  "/rag-test",
  "/test-phase1",
];

// Startup Pedia: the hub, every indexable topic and every entry, built from the
// same data as the React pages. Entries carry their full body as HTML so the
// crawler reads the whole article without running JavaScript.
const escapeHtml = (value) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const pediaEntryBodyHtml = (entry) => {
  const parts = [];
  if (entry.formulas?.length) {
    parts.push(`<h2 id="formula">${entry.formulas.length > 1 ? "Formulas" : "Formula"}</h2>`);
    parts.push(
      `<dl>${entry.formulas
        .map((formula) => `<dt>${escapeHtml(formula.label)}</dt><dd>${escapeHtml(formula.expression)}${formula.note ? ` (${escapeHtml(formula.note)})` : ""}</dd>`)
        .join("")}</dl>`,
    );
  }
  if (entry.steps?.length) {
    parts.push('<h2 id="steps">Step by step</h2>');
    parts.push(
      `<ol>${entry.steps.map((step) => `<li><h3>${escapeHtml(step.title)}</h3>${markdownToHtml(step.body)}</li>`).join("")}</ol>`,
    );
  }
  for (const section of entry.sections) {
    parts.push(`<h2 id="${section.id}">${escapeHtml(section.heading)}</h2>`);
    parts.push(markdownToHtml(section.body));
  }
  const roles = AUDIENCE_ORDER.filter((key) => entry.roleNotes?.[key]);
  if (roles.length) {
    parts.push('<h2 id="for-your-role">For your role</h2>');
    parts.push(`<dl>${roles.map((key) => `<dt>${AUDIENCE_LABELS[key]}</dt><dd>${escapeHtml(entry.roleNotes[key])}</dd>`).join("")}</dl>`);
  }
  return parts.join("\n");
};

const PEDIA_HUB_ROUTE = {
  // Written out (it equals PEDIA_BASE_PATH) because internal-linking-seo.test.ts
  // checks that every sitewide nav href appears as a literal indexable path.
  path: "/startup-pedia",
  title: PEDIA_HUB_SEO.title,
  description: PEDIA_HUB_SEO.description,
  changefreq: "weekly",
  priority: 0.85,
  heroHeading: PEDIA_HUB_SEO.heading,
  heroCopy: PEDIA_HUB_SEO.intro,
  schemaType: "collection",
  breadcrumb: [
    { name: "Home", url: "/" },
    { name: "Startup Pedia", url: PEDIA_BASE_PATH },
  ],
  bodyHtml: [
    "<h2>Startup Shortcuts: 30 terms every founder should know</h2>",
    `<ul>${STARTUP_SHORTCUTS.map((shortcut) => `<li><a href="${shortcutHref(shortcut)}"><abbr title="${escapeHtml(shortcut.expansion)}">${shortcut.acronym}</abbr> ${escapeHtml(shortcut.expansion)}</a></li>`).join("")}</ul>`,
    "<h2>Topics</h2>",
    `<ul>${indexableTopics().map((topic) => `<li><a href="${topicPath(topic.key)}">${escapeHtml(topic.label)}</a></li>`).join("")}</ul>`,
  ].join("\n"),
  // The hub's whole job is to point at its entries: without these, every entry
  // would depend on the sitemap alone for discovery.
  childLinksHeading: "Every Startup Pedia entry",
  childLinks: PEDIA_ENTRIES.map((entry) => ({ href: entryPath(entry.slug), label: entry.title })),
};

const PEDIA_TOPIC_ROUTES = PEDIA_TOPICS.filter((topic) => isTopicIndexable(topic.key)).map((topic) => ({
  path: topicPath(topic.key),
  title: topic.metaTitle,
  description: topic.metaDescription,
  changefreq: "weekly",
  priority: 0.75,
  heroHeading: topic.heading,
  heroCopy: topic.intro,
  schemaType: "collection",
  breadcrumb: [
    { name: "Home", url: "/" },
    { name: "Startup Pedia", url: PEDIA_BASE_PATH },
    { name: topic.label, url: topicPath(topic.key) },
  ],
  childLinksHeading: `${topic.label}: terms and guides`,
  childLinks: getEntriesByTopic(topic.key).map((entry) => ({ href: entryPath(entry.slug), label: entry.title })),
  relatedLinks: [
    ...topic.tools.map((tool) => ({ href: tool.href, label: tool.label })),
    { href: PEDIA_BASE_PATH, label: "Startup Pedia" },
  ],
}));

const PEDIA_ENTRY_ROUTES = PEDIA_ENTRIES.map((entry) => {
  const topic = PEDIA_TOPICS.find((item) => item.key === entry.topic);
  const topicCrumb = topic && isTopicIndexable(topic.key) ? [{ name: topic.label, url: topicPath(topic.key) }] : [];
  return {
    path: entryPath(entry.slug),
    title: truncateTitle(entry.metaTitle),
    description: truncateDescription(entry.metaDescription),
    changefreq: "monthly",
    priority: 0.7,
    lastmod: entry.modifiedAt,
    publishedAt: entry.publishedAt,
    modifiedAt: entry.modifiedAt,
    heroHeading: entry.title,
    heroCopy: entry.answer,
    pediaEntry: {
      kind: entry.kind,
      acronyms: entry.acronyms || [],
      aliases: entry.aliases || [],
      answer: entry.answer,
      topicLabel: topic?.label,
    },
    bodyHtml: pediaEntryBodyHtml(entry),
    sources: entry.sources,
    faqs: entry.faqs,
    ...(entry.cta
      ? { cta: { label: entry.cta.label, href: pediaCtaHref(entry.cta.href, entry.slug), description: entry.cta.description } }
      : {}),
    relatedLinks: [
      ...getRelatedEntries(entry).map((related) => ({ href: entryPath(related.slug), label: related.title })),
      ...(topicCrumb.length ? [{ href: topicCrumb[0].url, label: topicCrumb[0].name }] : []),
      { href: PEDIA_BASE_PATH, label: "Startup Pedia" },
    ],
    breadcrumb: [
      { name: "Home", url: "/" },
      { name: "Startup Pedia", url: PEDIA_BASE_PATH },
      ...topicCrumb,
      { name: entry.title, url: entryPath(entry.slug) },
    ],
  };
});

export const STARTUP_PEDIA_ROUTES = [PEDIA_HUB_ROUTE, ...PEDIA_TOPIC_ROUTES, ...PEDIA_ENTRY_ROUTES];

// Accelerator profiles with terms checked on each program's own site
// (src/data/acceleratorTerms.ts). The React page shows the same summary to
// signed-out visitors; the full profile stays behind sign-in.
const acceleratorBodyHtml = (terms) =>
  [
    `<h2>${escapeHtml(terms.name)} terms</h2>`,
    `<dl>${acceleratorTermRows(terms).map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>`,
    terms.note ? `<p>${escapeHtml(terms.note)}</p>` : "",
    `<p>Checked against ${escapeHtml(possessiveName(terms.name))} own website on ${formatCheckedAt(termsCheckedAt(terms))}. Terms change between cohorts, so confirm them on the official site before you apply.</p>`,
    `<p>Before signing, read <a href="/startup-pedia/accelerator-terms-explained">how to read accelerator terms</a> and <a href="/startup-pedia/equity-vs-no-equity-accelerator">equity vs no-equity accelerators</a>.</p>`,
  ].filter(Boolean).join("\n");

export const ACCELERATOR_ROUTES = ACCELERATOR_TERMS.map((terms) => ({
  path: acceleratorProfilePath(terms.slug),
  title: acceleratorTermsTitle(terms),
  description: truncateDescription(terms.summary),
  changefreq: "monthly",
  priority: 0.6,
  lastmod: termsCheckedAt(terms),
  heroHeading: `${terms.name}: investment, equity and fees`,
  heroCopy: terms.summary,
  bodyHtml: acceleratorBodyHtml(terms),
  sources: terms.sources.map((url) => ({ title: `${terms.name} official site`, publisher: terms.name, url })),
  extraSchema: [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: terms.name,
      url: terms.sources[0],
      description: terms.summary,
    },
  ],
  breadcrumb: [
    { name: "Home", url: "/" },
    { name: "Accelerator Hunt", url: "/accelerator-hunt" },
    { name: terms.name, url: acceleratorProfilePath(terms.slug) },
  ],
  relatedLinks: [
    { href: ACCELERATOR_TERMS_PATH, label: "Accelerator terms compared" },
    { href: "/accelerator-hunt", label: "Compare accelerators" },
    { href: "/startup-pedia/accelerator-terms-explained", label: "How to read accelerator terms" },
    { href: "/startup-pedia/equity-vs-no-equity-accelerator", label: "Equity vs no-equity accelerators" },
    { href: "/startup-pedia/startup-accelerator-alternatives", label: "Accelerator alternatives" },
  ],
}));

// The comparison of all of them, as a real table for crawlers. The React page
// (src/pages/AcceleratorTermsPage.tsx) shows the same rows as cards.
const termsCell = (value) => `<td>${escapeHtml(value ?? NOT_STATED)}</td>`;
const acceleratorComparisonHtml = [
  `<p>${escapeHtml(ACCELERATOR_TERMS_COPY.chartNote)}</p>`,
  `<h2>${escapeHtml(ACCELERATOR_TERMS_COPY.tableHeading)}</h2>`,
  "<table><thead><tr><th>Program</th><th>Type</th><th>Equity</th><th>Investment</th><th>Fee</th><th>Length</th><th>Location</th><th>Checked</th><th>Official source</th></tr></thead><tbody>",
  ...ACCELERATOR_TERMS.map(
    (terms) =>
      `<tr><th scope="row"><a href="${acceleratorProfilePath(terms.slug)}">${escapeHtml(terms.name)}</a></th>${[terms.model, terms.equity, terms.investment, terms.fee, terms.duration, terms.location, formatCheckedAt(termsCheckedAt(terms))].map(termsCell).join("")}<td><a href="${escapeHtml(terms.sources[0])}">${escapeHtml(terms.name)}</a></td></tr>`,
  ),
  "</tbody></table>",
  `<h2>${escapeHtml(ACCELERATOR_TERMS_COPY.methodHeading)}</h2>`,
  `<p>${escapeHtml(ACCELERATOR_TERMS_COPY.method)}</p>`,
  `<p>Cite as: ${escapeHtml(ACCELERATOR_TERMS_CITATION)}</p>`,
].join("\n");

const ACCELERATOR_COMPARISON_ROUTE = {
  // Written out (it equals ACCELERATOR_TERMS_PATH): internal-linking-seo.test.ts
  // looks for every footer link as a literal path.
  path: "/accelerator-terms",
  title: ACCELERATOR_TERMS_SEO.title,
  description: ACCELERATOR_TERMS_SEO.description,
  changefreq: "monthly",
  priority: 0.8,
  lastmod: TERMS_LAST_CHECKED,
  heroHeading: ACCELERATOR_TERMS_COPY.heading,
  heroCopy: ACCELERATOR_TERMS_COPY.lead,
  bodyHtml: acceleratorComparisonHtml,
  faqs: ACCELERATOR_TERMS_FAQS,
  extraSchema: [acceleratorTermsDatasetSchema()],
  breadcrumb: [
    { name: "Home", url: "/" },
    { name: "Accelerator Hunt", url: "/accelerator-hunt" },
    { name: "Accelerator terms compared", url: ACCELERATOR_TERMS_PATH },
  ],
  relatedLinks: [
    { href: "/startup-pedia/accelerator-terms-explained", label: "How to read accelerator terms" },
    { href: "/startup-pedia/equity-vs-no-equity-accelerator", label: "Equity vs no-equity accelerators" },
    { href: "/accelerator-hunt", label: "Search accelerators by stage and location" },
  ],
};

export const INDEXABLE_ROUTES = [
  {
    path: "/",
    title: "Creatives Takeover | Start and Test Your Startup Idea",
    description:
      "Creatives Takeover is where founders start a project and test if people want it: define your customer, show a demo to real people and decide what to build.",
    changefreq: "daily",
    priority: 1.0,
    heroHeading: "The Founders' Compass",
    heroCopy:
      "Identify what’s worth building, validate demand with reliable evidence, and turn insights into products and go-to-market strategies.",
    sections: [
      {
        heading: "Reach value before signup",
        copy: "Launch a personalized live demo or draft an evidence backed customer decision before creating an account.",
      },
      {
        heading: "Complete six connected outcomes",
        copy: "Move from ICP Builder through Demo Studio, PMF Lab, MVP Builder, GTM Strategist, and Traction Engine without losing the evidence behind each decision.",
      },
    ],
  },
  {
    path: "/about",
    title: "About Creatives Takeover | Our Mission and Team",
    description:
      "Meet the team behind Creatives Takeover and learn how our mission, principles, and founder-first approach shape the platform we are building.",
    changefreq: "monthly",
    priority: 0.7,
    heroHeading: "About Creatives Takeover",
    heroCopy:
      "We are building a founder-focused platform for startup validation, MVP planning, fundraising prep, and execution support.",
  },
  {
    path: "/pricing",
    // Mirrors src/data/pricingPage.ts (PRICING_SEO); tests/pricing-audiences.test.ts
    // keeps them equal.
    title: "Pricing for Founders and Programs | Creatives Takeover",
    description:
      "Four plans for founders and builders, from free to Pro, and custom pricing for accelerators, incubators and university programs. Talk with sales.",
    changefreq: "weekly",
    priority: 0.9,
    heroHeading: "Pricing",
    heroCopy:
      "Plans for founders and builders. Custom pricing for programs.",
    sections: [
      {
        heading: "Founders and builders: four plans",
        copy: "Rookie is free. Starter, Rising and Pro add monthly credits and capacity, billed monthly or yearly. See the credit cost before every metered action.",
      },
      {
        heading: "Institutions: custom pricing",
        copy: "Accelerators, incubators, university programs and other institutions don’t pay a single fee. Pricing depends on the number of startups and the program’s length, starting with a 30-day pilot. Talk with sales.",
      },
    ],
  },
  // Audience pages (B2B2C repositioning, 2026-10-15). Title and description
  // mirror src/data/audiencePages.ts and src/data/enterprisePage.ts;
  // tests/audience-pages.test.ts keeps them equal.
  {
    path: "/for-founders",
    title: "For Founders and Builders | Creatives Takeover",
    description:
      "Start and test your project in one workspace: a tool for every stage, plus mentors, service providers, investors and other founders. Free to start, no equity.",
    changefreq: "monthly",
    priority: 0.9,
    heroHeading: "Start and test your project here",
    heroCopy:
      "Define who you are building for, put your idea in front of real buyers and build what they ask for, with mentors, service providers, investors and other founders in the same place.",
    sections: [
      {
        heading: "A tool for every stage",
        copy: "ICP Builder, Demo Studio, PMF Lab, MVP Builder, GTM Strategist and Traction Engine, each ending in something you can show.",
      },
      {
        heading: "Free to start. No equity.",
        copy: "Create an account without applying. We can’t promise investment: you choose whether investors can see your progress, and they decide whom to contact.",
      },
    ],
  },
  // Enterprise offer test (2026-12-12): /enterprise is the overview, each offer
  // has its own page. Mirrors src/data/enterpriseOverviewPage.ts and
  // src/data/enterpriseApplicantAcquisitionPage.ts (tests/enterprise-offers.test.ts).
  {
    path: "/enterprise",
    title: "Enterprise: Solutions for Accelerators and Incubators | Creatives Takeover",
    description:
      "Two ways we help accelerators, incubators and university programs: track every startup in your cohort, or find and measure the channels that bring you applicants.",
    changefreq: "monthly",
    priority: 0.9,
    heroHeading: "Two ways we help cohort-based programs.",
    heroCopy:
      "For accelerators, incubators, universities and every program that runs founders in cohorts. Pick the problem you want solved first.",
    sections: [
      {
        heading: "Cohort Tracking System",
        copy: "Know who’s moving. Help who’s stuck. Each startup’s interviews and experiments tracked as founders work, with weekly follow-up from our team and a report for your funders. Starts with a 30-day pilot.",
      },
      {
        heading: "Applicant Acquisition Loop (early access)",
        copy: "More qualified applicants, from channels you can measure. An effective way to track, measure, and optimize applicant acquisition performance: communities where your future applicants already talk, posts and outreach tracked to the applications they bring, and a weekly read on which channels to keep.",
      },
    ],
  },
  {
    path: "/enterprise/applicant-acquisition",
    title: "Applicant Acquisition Loop for Accelerators | Creatives Takeover",
    description:
      "Find the communities where your future applicants talk, track which channels bring applications, and keep the ones that work. Early access for cohort-based programs.",
    changefreq: "monthly",
    priority: 0.8,
    heroHeading: "Every channel. Every applicant. Counted.",
    heroCopy:
      "Communities where your future applicants already talk. Posts and outreach tracked to the applications they bring. A weekly read on which channels to keep.",
    sections: [
      {
        heading: "Applications come from the same few places every intake.",
        copy: "Most programs promote each intake through their newsletter, partner list and social accounts, then wait. Few can say which post brought which applicant, so next intake starts from the same guesswork.",
      },
      {
        heading: "Find the channels. Track them. Keep what works.",
        copy: "We map where your applicants talk (Reddit, forums, Slack and Discord groups, university boards, newsletters and directories), agree with you where and what to post within each community’s rules, you publish with tracked links to your application page, and every week we report visits, applications started and submitted per channel with a keep, test or drop recommendation. Our team does the research and the weekly report by hand for the first programs while the tool is built. We don’t promise a number of applicants.",
      },
      {
        heading: "Join the first programs.",
        copy: "Early access is scoped to your next intake: a channel map, a weekly report per channel until applications close, and a say in what the tool does first. After the call we send a written proposal with the scope and price.",
      },
    ],
  },
  {
    path: "/enterprise/cohort-tracking",
    title: "Cohort Tracking System for Accelerators | Creatives Takeover",
    description:
      "Cohort tracking, founder follow-up and funder reports for accelerators, incubators and universities, starting with a 30-day pilot.",
    changefreq: "monthly",
    priority: 0.9,
    heroHeading: "Know who’s moving. Help who’s stuck.",
    heroCopy:
      "Interviews and experiments tracked per startup. Weekly follow-up and summary from our team. A written report with a next step per startup.",
    sections: [
      {
        heading: "What your program gets",
        copy: "Keep the tools you use for applications, mentors and courses; we show whether each startup is talking to customers and testing its idea. Identify support needs, reduce manual follow-up and document cohort progress. Our team follows up with founders and prepares weekly summaries.",
      },
      {
        heading: "Progress you can measure.",
        copy: "Review stages, interviews, experiments and next steps in a team-prepared cohort report, written for funders, boards and ministries and following your template where the platform records the data. Platform-recorded activity is distinguished from founder-reported totals; neither independently verifies business results. Product screens use sample data and the illustrative report uses fictional data.",
      },
      {
        heading: "Your events on our platform.",
        copy: "When you open a new cohort, host a webinar or have news to share, we post it in Rooms and notify founders on the platform, for as long as you are a client. Visibility on the platform guaranteed as long as the partnership continues.",
      },
      {
        heading: "Your program. Our follow-through.",
        copy: "Align on scope, onboard the cohort with founder consent, review progress weekly, and report on day 30. The workflow supports your curriculum, your mentors and the program software you already use.",
      },
      {
        heading: "A 30-day pilot, shaped around your goals.",
        copy: "Every program has its own goals and answers to its own funders, so each pilot is scoped around them: before day 1 we agree what it needs to show, the dates, the weekly check-in day and the report format. Includes dashboard and founder access with no seat counting, onboarding, a midpoint check-in and the exit review run by Javier Alonso, weekly follow-up and summaries, a final cohort report, and your events posted on the platform. After the call we send a written proposal with the scope and price; founders never pay. You bring the work your program already asks for: customer conversations and a short weekly update, recorded in one place. Founders keep their accounts and work after the program, and you can export the cohort CSV at any time.",
      },
    ],
  },
  {
    path: "/for-investors",
    title: "For VCs and Family Offices | Creatives Takeover",
    description:
      "Sponsor a founder cohort in your thesis area, or get matched with early founders who chose to share their progress with investors.",
    changefreq: "monthly",
    priority: 0.9,
    heroHeading: "Meet founders while they’re still building",
    heroCopy:
      "For VCs and family offices. Sponsor a cohort in your thesis area, or create an investor account and get matched with teams whose progress you can read.",
    sections: [
      {
        heading: "Sponsored cohort",
        copy: "Fund a cohort under your brand, by thesis area, region or university. Founders use the platform free, and you follow the teams that choose to share their progress with you.",
      },
      {
        heading: "Investor account",
        copy: "Set the sectors and stages you invest in and get matched with founders who opted in to be visible to investors.",
      },
      {
        heading: "Founders decide what you see",
        copy: "Visibility is opt-in, founder by founder. Sponsoring a cohort doesn’t commit you, or the founders, to an investment.",
      },
    ],
  },
  {
    path: "/resources",
    title: "Resources | Creatives Takeover",
    description:
      "Explore founder resources, startup guides, templates, and practical learning materials from Creatives Takeover.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Founder resources and guides",
    heroCopy:
      "Browse practical tutorials, downloads, and startup learning resources designed to help founders move faster with less guesswork.",
  },
  ...STARTUP_PEDIA_ROUTES,
  ACCELERATOR_COMPARISON_ROUTE,
  ...ACCELERATOR_ROUTES,
  {
    path: "/startup-guide",
    title: "How to Build a Startup: First-Time Founder Guide",
    description:
      "A step-by-step guide for first-time founders: define your ICP, validate your idea, scope your MVP, plan go-to-market, and prepare for fundraising.",
    changefreq: "monthly",
    priority: 0.85,
    heroHeading: "How to Build a Startup: The Complete First-Time Founder Guide",
    heroCopy:
      "The full startup journey in one place — from customer clarity and idea validation through MVP scoping, launch, and fundraising preparation.",
    sections: [
      {
        heading: "Define who you're building for",
        copy: "Start with ideal customer profile (ICP) clarity. Narrow your first market, name the pain worth solving, and make your positioning specific enough to test.",
      },
      {
        heading: "Prove the problem before you build",
        copy: "Validate demand with customer interviews, waitlists, and real signals before writing code. Most startups fail by building first and asking later.",
      },
      {
        heading: "Scope and ship your MVP in 6–8 weeks",
        copy: "Cut scope to the riskiest assumption, choose a stack that matches your stage, and ship a first version designed to learn, not to impress.",
      },
      {
        heading: "Get your first 100 customers",
        copy: "Pick one or two acquisition channels, craft messaging from customer language, and run a focused go-to-market plan for your first 90 days.",
      },
      {
        heading: "Prepare for investors when you're ready",
        copy: "Build a defensible traction story, tighten your pitch deck, and research the right VCs and accelerators before you start outreach.",
      },
    ],
    breadcrumb: [
      { name: "Home", url: "/" },
      { name: "Startup Guide", url: "/startup-guide" },
    ],
  },
  {
    path: "/faq",
    title: "FAQ | Creatives Takeover",
    description:
      "Answers to common questions about Creatives Takeover's AI startup tools, pricing, credits, BizMap AI, PMF Lab, Insighta, and community features.",
    changefreq: "monthly",
    priority: 0.6,
    heroHeading: "Frequently Asked Questions",
    heroCopy:
      "Everything founders ask about Creatives Takeover: what the platform does, how pricing and credits work, and what you get on the free plan.",
    faqs: [
      {
        question: "What is Creatives Takeover?",
        answer:
          "Creatives Takeover is a founder support platform built to help people build startups from scratch. BizMap AI guides users through the Startup Development Cycle, while tools like PMF Lab, ICP Builder, Tech Stack Builder, VC Search, and the mentor and co-founder community help turn ideas into real execution.",
      },
      {
        question: "How much does it cost?",
        answer:
          "We offer four plans: Rookie is free with 50 credits/month, Starter is $9/month or $79/year with 100 credits, Rising is $29/month or $239/year with 250 credits, and Pro is $65/month or $589/year with 600 credits. Extra credit packs remain available on every plan.",
      },
      {
        question: "Can I try it for free?",
        answer:
          "Yes. Rookie is free forever with 50 credits per month and no credit card required. You get free ICP Builder access, Insighta Test, Newspaper, early-stage browsing or preview access, and community browsing features.",
      },
      {
        question: "What makes Creatives Takeover different?",
        answer:
          "We help founders, indie hackers, and builders move from scratch to launch through a practical Startup Development Cycle supported by AI, founder tools, mentors, co-founders, and fundraising resources.",
      },
    ],
    breadcrumb: [
      { name: "Home", url: "/" },
      { name: "FAQ", url: "/faq" },
    ],
  },
  {
    path: "/mentorship",
    title: "Mentor Marketplace | Creatives Takeover",
    description:
      "Find startup mentors, book working sessions, and connect with experienced founders who can help you move from idea to execution.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "Connect. Learn. Grow.",
    heroCopy:
      "Browse startup mentors, review expertise, and book practical sessions focused on execution, fundraising, product, and growth.",
    // Filled at build time from the live mentor roster — see fetch-hub-children.mjs.
    childLinksHeading: "Browse mentors",
    childLinksKey: "/mentorship",
  },
  {
    childLinksHeading: "Services on the marketplace",
    childLinksKey: "/marketplace",
    path: "/marketplace",
    title: "Founder Service Marketplace | Creatives Takeover",
    description:
      "Browse founder-ready services for sales, marketing, operations, automation, and technical support from specialists who understand early-stage companies.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "Founder services that move the business forward",
    heroCopy:
      "Compare curated startup services, review provider expertise, and contact specialists for practical execution support.",
    schemaType: "collection",
    breadcrumb: [
      { name: "Home", url: "/" },
      { name: "Founder Service Marketplace", url: "/marketplace" },
    ],
    sections: [
      {
        heading: "Curated for early-stage execution",
        copy: "Browse practical sales, marketing, operations, automation, and technical services designed for founders and small teams.",
      },
      {
        heading: "Review before you contact",
        copy: "Each active service has a dedicated profile with a clear description, named provider, category, and supporting materials when available.",
      },
    ],
  },
  {
    path: "/co-founder",
    title: "Find a Co-Founder | Creatives Takeover",
    description:
      "Say what you are building or what you want to join, see transparent compatibility signals, and send interest to founders who fit. No credits used.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Find the right co-founder",
    heroCopy:
      "Explore active founder profiles and startup ideas to find a collaborator who complements your skills and ambition.",
  },
  {
    path: "/investors",
    title: "Find Your Angel | Creatives Takeover",
    description:
      "Browse angel investors, review fit signals, and build a tighter investor shortlist for your startup fundraising process.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Build a better investor shortlist",
    heroCopy:
      "Review angel investor profiles and focus areas so you can spend less time on random outreach and more time on targeted conversations.",
  },
  {
    // /build and /podcast carry an inbound link from every prerendered shell,
    // making them the most-linked URLs on the site — yet neither was prerendered
    // nor in the sitemap, so both fell through the SPA catch-all in vercel.json
    // and shipped the homepage title and canonical. They are real pages; treat
    // them as such.
    path: "/build",
    title: "Evidence-Backed MVP Builder for Founders | Creatives Takeover",
    description:
      "Turn saved ICP and PMF evidence into a focused, deployable MVP. Build around one customer, one job, and the smallest testable feature set.",
    changefreq: "weekly",
    priority: 0.9,
    heroHeading: "Build the MVP your evidence points to",
    heroCopy:
      "Turn saved ICP and PMF evidence into a focused, deployable MVP built around one customer, one job, and the smallest testable feature set.",
    relatedLinks: [
      { href: "/mvp-scope", label: "Decide what to build first" },
      { href: "/mvp-builder", label: "MVP Builder" },
      { href: "/bizmap-ai", label: "The full startup development cycle" },
    ],
  },
  {
    path: "/founder-id",
    // Mirrors src/data/founderIdPage.ts (FOUNDER_ID_SEO); tests/founder-id-page.test.ts
    // keeps them equal. A static share card, because robots.txt blocks /api/og
    // for the LinkedIn and Facebook scrapers.
    title: "Founder ID: Your Project in One Link | Creatives Takeover",
    description:
      "Founder ID is a free public page for founders and builders: your project, your links, a way to support you and your updates, all at one short link.",
    changefreq: "monthly",
    priority: 0.8,
    heroHeading: "Everything you’re building, in one link.",
    heroCopy:
      "Founder ID is your public page on Creatives Takeover. Your project, your links, a way for people to support you and your latest progress, at one short address you can share anywhere.",
    ogImage: `${BASE_URL}/og-founder-id.png`,
    faqs: FOUNDER_ID_FAQS,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    sections: [
      {
        heading: "Profile: who you are and what you’re building",
        copy: "Your name, location and one-line pitch beside your project, your role, stage and industry, project links (website, demo, Loom video, pitch deck, waitlist) and your LinkedIn, X, GitHub, Instagram or YouTube.",
      },
      {
        heading: "Support: let people back your project",
        copy: "Add your Patreon, PayPal or Buy Me a Coffee page, or Ko-fi, Stripe, GitHub Sponsors and Open Collective. Visitors tap Donate and pay on your provider’s page, not through Creatives Takeover.",
      },
      {
        heading: "Project Updates: show your progress",
        copy: "Post milestones, ideas and requests for feedback, with photos or a YouTube video. Schedule posts, pin one, and let people like, comment, repost and share them.",
      },
    ],
    relatedLinks: [
      { href: "/pricing", label: "See pricing" },
      { href: "/build", label: "Build your product" },
      { href: "/mentorship", label: "Find mentors" },
    ],
  },
  {
    path: "/podcast",
    title: "Founders Unleashed — Podcast | Creatives Takeover",
    description:
      "Conversations with founders building real products, told as stories, not pitches. Unusual paths, contrarian bets, and the hard moments behind the company.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Founders Unleashed",
    heroCopy:
      "Conversations with founders building real products, told as stories, not pitches — the unusual paths, the contrarian bets, and the hard moments behind the company.",
    relatedLinks: [
      { href: "/newspaper", label: "Read founder stories" },
      { href: "/mentorship", label: "Meet the mentors" },
    ],
  },
  {
    path: "/newspaper",
    title: "Newspaper | Creatives Takeover",
    description:
      "Read founder stories, startup lessons, fundraising insights, and practical articles for early-stage entrepreneurs.",
    changefreq: "daily",
    priority: 0.8,
    heroHeading: "Founder stories and startup insights",
    heroCopy:
      "Read articles, case studies, and lessons for founders building products, raising capital, and growing from zero.",
    // Filled at build time from the newest published articles — the React hub
    // paginates client-side, so these are the only article links a crawler sees.
    childLinksHeading: "Latest articles",
    childLinksKey: "/newspaper",
  },
  {
    path: "/prompt-library",
    title: "Prompt Library | Creatives Takeover",
    description:
      "Browse startup prompt libraries, business idea workflows, and structured founder prompts for research, validation, and strategy.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Prompt libraries for founders",
    heroCopy:
      "Use curated prompts and structured startup workflows to generate ideas, sharpen positioning, and accelerate execution.",
  },
  {
    path: "/privacy-policy",
    title: "Privacy Policy | Creatives Takeover",
    description:
      "How Creatives Takeover Ltd collects, uses, shares, stores and protects personal data, which providers help us, which cookies we use and how to exercise your rights.",
    changefreq: "yearly",
    priority: 0.3,
    heroHeading: "Privacy Policy",
    heroCopy: "How we handle personal data, which providers help us, and your rights.",
  },
  {
    path: "/data-privacy",
    title: "Data Privacy | Creatives Takeover",
    description:
      "Your data at a glance: what Creatives Takeover collects and why, and the controls you have to change cookies, hide your Founder ID, unsubscribe, delete your account or make a privacy request.",
    changefreq: "yearly",
    priority: 0.3,
    heroHeading: "Data Privacy",
    heroCopy:
      "Your data at a glance, and the controls you have over it.",
  },
  {
    path: "/terms",
    title: "Terms of Service | Creatives Takeover",
    description:
      "The Terms of Service for Creatives Takeover: Pulse Workspace and its AI tools, Founder ID, community, mentors, subscriptions and credits, cancellation, and program use.",
    changefreq: "yearly",
    priority: 0.3,
    heroHeading: "Terms of Service",
    heroCopy: "Read the rules and terms that govern use of the platform.",
  },
  {
    path: "/contact",
    title: "Contact | Creatives Takeover",
    description:
      "Contact Creatives Takeover for product questions, support, and program or investor partnerships. We reply within 1-2 business days.",
    changefreq: "yearly",
    priority: 0.4,
    heroHeading: "Contact",
    heroCopy: "Reach out for product questions, partnerships, or support. We'll get back within 1–2 business days.",
  },
  {
    path: "/bizmap-ai",
    title: "AI Startup Builder & Validation Tools | Creatives Takeover",
    description:
      "Use BizMap AI to validate a startup idea, define your ideal customer, plan your MVP, and move into launch with a clearer founder workflow.",
    changefreq: "weekly",
    priority: 0.9,
    heroHeading: "Startup Development Cycle For Founders",
    heroCopy:
      "Move from idea validation to MVP planning and launch with a structured founder workflow covering customer research, PMF, product scope, and go-to-market.",
    updatedLabel: "March 2026",
    // The React hub links these well (BizMapJourneyHubPage.tsx), but the
    // prerendered shell did not, leaving each tool page dependent on a
    // UTM-tagged answer-page CTA for its only inbound link.
    childLinksHeading: "Tools in the cycle",
    childLinks: [
      { href: "/icp-builder", label: "ICP Builder — define your ideal customer" },
      { href: "/validate", label: "Validate — test demand before you build" },
      { href: "/pmf-lab", label: "PMF Lab — find product–market fit evidence" },
      { href: "/mvp-scope", label: "MVP Scope — decide what to build first" },
      { href: "/mvp-builder", label: "MVP Builder — build the evidence-backed MVP" },
      { href: "/tech-stack", label: "Tech Stack — choose your build tooling" },
      { href: "/demo-studio", label: "Demo Studio — turn the product into a live demo" },
      { href: "/go-to-market", label: "Go-To-Market — plan the launch" },
      { href: "/traction-engine", label: "Traction Engine — measure and grow" },
      { href: "/decision-sprint", label: "Decision Sprint — resolve a blocking call" },
    ],
    sections: [
      {
        heading: "What BizMap AI is",
        copy: "BizMap AI is a founder workflow that connects startup validation, ideal customer definition, MVP scoping, waitlist testing, and go-to-market planning in one guided cycle.",
      },
      {
        heading: "Who should use it",
        copy: "It is built for early-stage founders who need structure, not just prompts, and want to move from vague ideas to concrete execution steps.",
      },
      {
        heading: "What you get from it",
        copy: "You leave with clearer customer priorities, a tighter MVP, stronger launch preparation, and linked tools that carry your context forward stage by stage.",
      },
    ],
  },
  {
    path: "/pmf-lab",
    title: "Product-Market Fit Score Tool | PMF Lab | Creatives Takeover",
    description:
      "Score product-market fit readiness with customer evidence, validation signals, and practical recommendations before building your startup.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "Product-Market Fit Score Tool",
    heroCopy:
      "Review your waitlist, interviews, and demand signals, then get a clearer product-market fit score before you commit to building.",
    updatedLabel: "March 2026",
    sections: [
      {
        heading: "What PMF Lab measures",
        copy: "PMF Lab scores the strength of your demand evidence, not just your confidence. It looks at customer signals, urgency, traction, and how clearly the pain shows up in the market.",
      },
      {
        heading: "When to use it",
        copy: "Use it before building a new MVP, before raising money on a weak story, or when you need to know whether current traction is strong enough to justify product development.",
      },
      {
        heading: "What the output gives you",
        copy: "You get a readiness score, practical recommendations, and a clearer decision on whether to build now or keep iterating on validation.",
      },
    ],
  },
  {
    path: "/tech-stack",
    title: "Startup Tech Stack Builder | Creatives Takeover",
    description:
      "Compare startup frameworks, tools, and platforms to choose a tech stack that fits your product, speed, and budget.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Startup Tech Stack Builder",
    heroCopy:
      "Compare frameworks, tools, and infrastructure choices so you can build with a stack that matches your product and stage.",
  },
  {
    path: "/icp-builder",
    title: "ICP Builder: Free Ideal Customer Profile Generator",
    description:
      "Build your ideal customer profile (ICP) in one guided flow: segment, pain points, positioning and a niche score, with cited competitor research. Free draft.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "ICP Builder: ideal customer profile generator",
    heroCopy:
      "Define the customer segment you should target first, the pain worth solving, and the positioning that makes your startup easier to explain.",
    updatedLabel: "November 2026",
    faqs: [
      {
        question: "What is an ICP builder?",
        answer: "A tool that turns your startup idea into an ideal customer profile: who to target first, their main pain points and how to position your product for them.",
      },
      {
        question: "Is the ICP Builder free?",
        answer: "Yes. You can generate a draft without an account. A free account, with no credit card, saves it and shows you how to test it.",
      },
      {
        question: "What does the ICP include?",
        answer: "The target segment, pain points, positioning and a niche score, plus existing products in your space found on the web and cited. If none are found, the draft says so.",
      },
    ],
    sections: [
      {
        heading: "What ICP Builder does",
        copy: "ICP Builder helps founders define the first customer segment they should target, the pain point that matters most, and the positioning that makes the product easier to sell.",
      },
      {
        heading: "Why founders use it",
        copy: "Most early-stage startups fail by targeting too many audiences at once. This tool narrows the market so your messaging, interviews, and MVP priorities become more specific.",
      },
      {
        heading: "What you get back",
        copy: "You get a clearer ideal customer profile, sharper positioning, and practical next steps for validation before you spend more time on the wrong audience.",
      },
    ],
  },
  {
    path: "/demo-studio",
    title: "Demo Studio for Startup Founders | Creatives Takeover",
    description:
      "Build an interactive product demo, record a founder VSL, and publish one proof page with signup capture.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Create an interactive product demo",
    heroCopy:
      "Turn a rough product idea into something people can actually see: a click-through demo, a founder pitch video, and a public launch page.",
    updatedLabel: "June 2026",
    sections: [
      {
        heading: "What Demo Studio is for",
        copy: "Demo Studio helps founders create the assets they need to show the product before the product is fully mature: an interactive demo and a VSL.",
      },
      {
        heading: "Why a demo matters",
        copy: "A demo gives people something concrete to react to. It is easier to validate interest when prospects can click through the experience and hear the founder explain the value.",
      },
      {
        heading: "What founders learn from it",
        copy: "You learn whether the walkthrough, pitch angle, and CTA are strong enough to earn attention and signups.",
      },
    ],
  },
  {
    path: "/decision-sprint",
    title: "Decision Sprint | Creatives Takeover",
    description:
      "Score startup ideas side by side, compare opportunity quality, and decide which concept deserves your next sprint.",
    changefreq: "weekly",
    priority: 0.65,
    heroHeading: "Pick the strongest idea",
    heroCopy:
      "Compare startup concepts against consistent criteria so you can focus on the idea with the best odds of traction.",
  },
  {
    path: "/validate",
    title: "Validate In 7 Days | Creatives Takeover",
    description:
      "Follow a structured founder validation journey to test demand, gather evidence, and move from assumptions to learning.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Validate in 7 days",
    heroCopy:
      "Follow a guided startup validation plan that helps you talk to users, collect signals, and make better founder decisions.",
  },
  {
    path: "/mvp-builder",
    title: "AI MVP Builder | Creatives Takeover",
    description:
      "Describe your product and publish a landing page or simple prototype on its own live URL, then iterate with live preview and see how many people visit.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "Publish a first version people can try",
    heroCopy:
      "Turn a product idea into a landing page or simple prototype on a live URL. Edit it with prompts, preview each change, and see how many people visit.",
  },
  {
    path: "/mvp-scope",
    title: "MVP Scope | Creatives Takeover",
    description:
      "Define MVP boundaries, cut unnecessary features, and leave with a clearer build scope for your first product version.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Scope the right first version",
    heroCopy:
      "Reduce complexity, identify must-have features, and leave with a tighter, more buildable MVP plan.",
  },
  {
    path: "/go-to-market",
    title: "Go-To-Market Strategy Generator | Creatives Takeover",
    description:
      "Generate a go-to-market plan: channels ranked for your time and budget, positioning, messaging, a stop rule per channel and a six-week plan of weekly tasks.",
    changefreq: "weekly",
    priority: 0.8,
    heroHeading: "Plan how you will get customers",
    heroCopy:
      "Get channels ranked for the time and budget you have, positioning and messaging, and a six-week plan with weekly tasks you can work through and review.",
    updatedLabel: "March 2026",
    sections: [
      {
        heading: "What GTM Strategist does",
        copy: "GTM Strategist helps founders turn a product idea into a go-to-market plan with messaging, channels, launch tasks, and practical acquisition priorities.",
      },
      {
        heading: "When to use it",
        copy: "Use it when your offer is defined enough to launch but you still need a practical plan for who to reach, what to say, and which channels to prioritize first.",
      },
      {
        heading: "What the output includes",
        copy: "The output includes positioning, messaging, recommended channels, a 30-day action plan, and a launch checklist you can execute immediately.",
      },
    ],
  },
  {
    path: "/directories",
    title: "Startup Launch Directories | Creatives Takeover",
    description:
      "Find the best platforms to submit and promote your startup or product launch. Filterable directory of 30+ communities, aggregators, review sites, and more.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Startup Launch Directories",
    heroCopy:
      "Discover communities, launch platforms, and listing sites where founders can submit and promote new products.",
  },
  {
    path: "/traction-engine",
    title: "Traction Engine | Weekly Distribution & Retention Tracker | Creatives Takeover",
    description:
      "Log weekly distribution experiments, score retention by product category, and track Phase 7 fundraising readiness with a deterministic Traction Score.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Traction Engine",
    heroCopy:
      "Run focused weekly distribution sprints, measure retention, and see whether your channel is producing repeatable traction.",
    updatedLabel: "April 2026",
    sections: [
      {
        heading: "What Traction Engine measures",
        copy: "Traction Engine combines consistency, channel efficiency, experiment quality, and retention health into a single weekly Traction Score so founders know whether this week created repeatable traction.",
      },
      {
        heading: "Who should use it",
        copy: "It is built for early-stage founders running one or two distribution channels who want a structured weekly log instead of guessing whether their growth efforts are working.",
      },
      {
        heading: "What it unlocks",
        copy: "Three consecutive weeks at 75 or above flag Phase 7 readiness, which gives founders a defensible traction story before walking into investor conversations.",
      },
    ],
  },
  {
    path: "/insighta",
    sections: [productExamples.insighta],
    title: "Fundraising Tools For Startups | Insighta | Creatives Takeover",
    description:
      "Explore fundraising tools for startups, including investor search, accelerator research, outreach templates, pitch deck analysis, and readiness assessment.",
    changefreq: "weekly",
    priority: 0.85,
    heroHeading: "Fundraising tools for founders",
    heroCopy:
      "Use Insighta to discover investors, research accelerators, prepare outreach, and tighten fundraising execution.",
  },
  {
    path: "/vc-search",
    title: "Venture Capital Database & VC Search | Creatives Takeover",
    description:
      "Search a venture capital database by stage, geography, sector, and check size to build a tighter startup investor list.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Venture Capital Search",
    heroCopy:
      "Search a venture capital database by stage, geography, sector, and check size so your investor list is tighter and more relevant.",
    updatedLabel: "March 2026",
    sections: [
      {
        heading: "What VC Search helps with",
        copy: "VC Search helps founders build a more relevant investor target list by filtering venture firms based on stage, geography, sector, and check size.",
      },
      {
        heading: "Why this matters for fundraising",
        copy: "A tighter investor list improves outreach quality. Instead of sending broad cold emails, founders can focus on firms that are more likely to match the startup's actual profile.",
      },
      {
        heading: "What founders get from it",
        copy: "You get a more focused venture capital shortlist, faster research, and better preparation for outreach, pitch refinement, and follow-up.",
      },
    ],
  },
  {
    path: "/email-templates",
    title: "Fundraising Email Templates | Creatives Takeover",
    description:
      "Use fundraising email templates for investor outreach, warm intros, follow-ups, and startup updates without starting from scratch.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Fundraising Email Templates",
    heroCopy:
      "Copy, customize, and send fundraising emails for intros, outreach, follow-ups, and investor updates.",
  },
  {
    path: "/accelerator-hunt",
    title: "Startup Accelerator Database | Creatives Takeover",
    description:
      "Search a startup accelerator database by location, focus area, and funding profile to shortlist the right programs faster.",
    changefreq: "weekly",
    priority: 0.7,
    heroHeading: "Startup Accelerator Search",
    heroCopy:
      "Search accelerator programs by location, focus area, funding, and fit to build a stronger application list.",
    // Each public profile carries terms checked on the program's own site.
    childLinksHeading: "Accelerator terms: investment, equity and fees",
    childLinks: ACCELERATOR_TERMS.map((terms) => ({ href: acceleratorProfilePath(terms.slug), label: terms.summary })),
  },
  {
    path: "/pitch-deck-analyzer",
    title: "Pitch Deck Analyzer: Free Pitch Deck Score and Review",
    description:
      "Upload your pitch deck as a PDF and get a score across six areas, slide-by-slide findings and a prioritized fix list. Your first analysis is free, no signup.",
    changefreq: "weekly",
    priority: 0.75,
    heroHeading: "Pitch Deck Analyzer",
    heroCopy:
      "Upload your deck and get an investor-style score in minutes: six scored areas, findings for each slide and a prioritized plan of what to fix first.",
    updatedLabel: "November 2026",
    sections: [
      { id: "sample-report", heading: pitchDeckSample.title, copy: pitchDeckSample.intro },
      ...pitchDeckSample.sections,
      {
        heading: "What the pitch deck analyzer scores",
        copy: "It scores your deck across six areas investors look at: the story, the market, traction, the business model, the team and overall fundraising readiness.",
      },
      {
        heading: "How it reads your deck",
        copy: "It reads the slides themselves, including charts and layout, not only the text, and ties each finding to the slide it comes from.",
      },
      {
        heading: "What you get back",
        copy: "A score for each area, findings for each slide with the evidence behind them, and a prioritized action plan, so you know what to fix before investors see the deck.",
      },
      {
        heading: "Who it is for",
        copy: "Founders preparing for angel, pre-seed or seed conversations who want an outside read on what is weak before sending the deck.",
      },
    ],
    faqs: [
      {
        question: "What is a pitch deck analyzer?",
        answer: "A tool that reviews a startup's pitch deck and scores it against what investors look for, then lists what to improve slide by slide.",
      },
      {
        question: "Is the pitch deck analyzer free?",
        answer: "Your first analysis is free and needs no signup. After that, analyses use credits from your Creatives Takeover plan, including the free plan's monthly credits.",
      },
      {
        question: "What file format can I upload?",
        answer: "Upload your pitch deck as a PDF.",
      },
      {
        question: "How is a pitch deck scored?",
        answer: "Across six areas: story, market, traction, business model, team and fundraising readiness. Each finding points to the slide it comes from and the change that would improve it.",
      },
    ],
  },
  {
    path: "/insighta-test",
    title: "Fundraising Readiness Assessment | Creatives Takeover",
    description:
      "Assess fundraising readiness, identify gaps, and see what your startup needs to improve before approaching investors.",
    changefreq: "weekly",
    priority: 0.65,
    heroHeading: "Fundraising Readiness Assessment",
    heroCopy:
      "Evaluate investor readiness and identify the gaps you need to fix before fundraising.",
    updatedLabel: "March 2026",
    sections: [
      {
        heading: "What the readiness assessment measures",
        copy: "The assessment helps founders evaluate how prepared they are for fundraising by reviewing evidence, narrative quality, traction, and investor expectations.",
      },
      {
        heading: "Why founders use it before outreach",
        copy: "It is easier to fix gaps before meetings begin than after investors start saying no. This assessment is meant to surface those gaps early.",
      },
      {
        heading: "What happens after the assessment",
        copy: "You get clearer priorities on what to improve next, which can include narrative work, traction proof, deck improvements, or better investor targeting.",
      },
    ],
  },
  {
    // The guided tour of the workspace. The route keeps the /demo path it has
    // always had, but the page is the Platform Tour and is named that way
    // everywhere in code so it is never read as Demo Studio, the separate
    // founder tool for building product demos.
    path: "/demo",
    title: "Try Pulse: Platform Tour | Creatives Takeover",
    description:
      "Walk through the founder workspace with a sample project. See the seven stage cycle, the tools and the artifact each one produces. No signup, nothing saved.",
    ogImage: `${BASE_URL}/demo-page-metadata.png`,
    ogImageWidth: 3051,
    ogImageHeight: 1265,
    changefreq: "monthly",
    priority: 0.7,
    heroHeading: "Walk the founder workspace",
    heroCopy:
      "A guided tour of Creatives Takeover using a sample founder and a sample project. You can open every stage, read the artifacts the tools produce and see what the platform holds a founder to. Nothing is saved, and no account is created.",
    sections: [
      {
        heading: "What the tour shows",
        copy:
          "The tour opens on Pulse, the assistant that reasons about one project at a time, then steps through the Startup Development Cycle stage by stage. Each tool states what it produces and what has to be true before that output counts as finished. The ICP panel renders a complete worked example rather than a screenshot.",
      },
      {
        heading: "For universities and business schools",
        copy:
          "Every student has a stage, an artifact and a decision that can be read without collecting slide decks. The seven stage cycle maps onto a semester, and each tool produces a gradeable output with a written definition of done rather than a status update.",
      },
      {
        heading: "For accelerators and incubators",
        copy:
          "One stage model across a whole batch. You screen on artifacts instead of on pitch polish, and you can see which teams are stuck at which stage before demo day rather than after it.",
      },
      {
        heading: "For investors",
        copy:
          "What already exists before the first meeting: a committed buyer with an urgent pain and a named disqualifier, a published demand capture page with a measured response, and a build, narrow, pivot or stop decision backed by independent buyer signals and a documented objection.",
      },
    ],
    faqs: [
      {
        question: "Do I need an account to use the tour?",
        answer:
          "No. The tour is open to anyone with the link. It runs on a sample founder and a sample project, so there is nothing to sign in to and nothing you do there is saved.",
      },
      {
        question: "Can I build something during the tour?",
        answer:
          "No, and that is deliberate. You can see what every tool produces and what finishing it requires, but running a tool writes a saved result against a real project, so that needs a free account.",
      },
      {
        question: "How is this different from Demo Studio?",
        answer:
          "Demo Studio is a tool inside the platform that founders use to build and publish interactive demos of their own product. The Platform Tour is a walkthrough of Creatives Takeover itself for people evaluating it.",
      },
    ],
    breadcrumb: [
      { name: "Home", url: "/" },
      { name: "Platform Tour", url: "/demo" },
    ],
    relatedLinks: [
      { href: "/pricing", label: "Pricing" },
      { href: "/bizmap-ai", label: "Startup Development Cycle" },
      { href: "/about", label: "About Creatives Takeover" },
    ],
  },
];
