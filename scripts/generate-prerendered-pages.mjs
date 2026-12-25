import fs from "node:fs/promises";
import path from "node:path";
import { BASE_URL, INDEXABLE_ROUTES, OG_IMAGE, SITE_NAME } from "./seo-route-config.mjs";
import { fetchHubChildren } from "./fetch-hub-children.mjs";
import { HOME_FAQS } from "../src/data/homeFaq.ts";

// What visitors read on the main public pages, captured from the real render
// by e2e/crawler-content.spec.ts (npm run seo:crawler-content). AI crawlers do
// not run JavaScript; without this they got a one-line summary of each page.
const CRAWLER_CONTENT = JSON.parse(
  await fs.readFile(new URL("./crawler-content.json", import.meta.url), "utf8").catch(() => "{}"),
);

const DIST_DIR = path.resolve(process.cwd(), "dist");
const TEMPLATE_PATH = path.join(DIST_DIR, "index.html");

// The routes we want Google to consider first for sitelinks, in order.
// Sitelinks are chosen algorithmically, so this is a signal rather than a
// setting: prominence in the sitewide nav plus SiteNavigationElement markup is
// the lever a site actually has. /demo was in the footer only, which is why the
// result showed /demo-studio/try in its place.
//
// These are the pages Javier wants under brand searches (2026-12-13): the two
// enterprise services, then the founder product. The public footer's Product
// column started from this list; it has its own since 2026-12-16 (see
// FOOTER_PRODUCT_LINKS). Search Console showed Google offering
// /about, /co-founder and /careers instead: the navbar's dropdowns only exist
// once opened, so these pages had no rendered sitewide link at all. /careers
// no longer exists (deleted 2026-12-13; it answers 404).
const SITELINK_NAV = [
  { href: "/enterprise/applicant-acquisition", label: "Applicant Acquisition Loop" },
  { href: "/enterprise/cohort-tracking", label: "Cohort Tracking System" },
  { href: "/demo", label: "Try Pulse" },
  { href: "/founder-id", label: "Founder ID" },
  { href: "/startup-pedia", label: "Startup Pedia" },
];

// The sitewide link budget: these appear on all 61 shells, so a slot spent here
// is the strongest internal signal the site can give a page. Every entry must be
// an indexable route that is actually prerendered - /build and /podcast used to
// sit here while being neither, so the most-linked URLs on the site resolved to
// the SPA catch-all and self-canonicalised to the homepage.
//
// SITELINK_NAV leads, because order here is the clearest statement of which
// pages matter most.
const PRIMARY_NAV = [
  { href: "/", label: "Home" },
  ...SITELINK_NAV,
  { href: "/enterprise", label: "Enterprise" },
  { href: "/marketplace", label: "Marketplace" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/build", label: "Build" },
  { href: "/mentorship", label: "Collab" },
  { href: "/bizmap-ai", label: "Startup Cycle" },
  { href: "/newspaper", label: "Newspaper" },
  { href: "/podcast", label: "Podcast" },
  { href: "/resources", label: "Resources" },
];

// Footer.tsx is a React component, so the prerendered HTML carried no footer at
// all. That left the legal pages with zero inbound links, and the hubs that no
// other page naturally links to — /marketplace, /co-founder, /investors,
// /directories, /prompt-library, /insighta, /startup-guide, /demo — orphaned
// with the sitemap as their only discovery path.
//
// A grouped footer is the conventional fix: it costs a little link equity per
// page and buys every route at least one real inbound link.
// Mirrors the Product column of the public footer (Footer.tsx). Javier changed
// it on 2026-12-16 (Pulse Workspace, Mentor Network); the sitelink list above
// was left as it was.
const FOOTER_PRODUCT_LINKS = [
  { href: "/enterprise/applicant-acquisition", label: "Applicant Acquisition Loop" },
  { href: "/enterprise/cohort-tracking", label: "Cohort Tracking System" },
  { href: "/demo", label: "Pulse Workspace" },
  { href: "/founder-id", label: "Founder ID" },
  { href: "/mentorship", label: "Mentor Network" },
];

const FOOTER_GROUPS = [
  {
    heading: "Product",
    links: FOOTER_PRODUCT_LINKS,
  },
  {
    heading: "Who it's for",
    links: [
      { href: "/for-founders", label: "For founders" },
      { href: "/enterprise", label: "Enterprise" },
      { href: "/for-investors", label: "For investors" },
    ],
  },
  {
    heading: "Explore",
    links: [
      { href: "/bizmap-ai", label: "Startup Development Cycle" },
      { href: "/build", label: "Build" },
      { href: "/startup-pedia", label: "Startup Pedia" },
      { href: "/startup-guide", label: "Startup Guide" },
      { href: "/resources", label: "Resources" },
    ],
  },
  {
    heading: "Community",
    links: [
      { href: "/mentorship", label: "Mentors" },
      { href: "/marketplace", label: "Service Marketplace" },
      { href: "/co-founder", label: "Co-Founder Matching" },
      { href: "/investors", label: "Investors" },
    ],
  },
  {
    heading: "Tools",
    links: [
      { href: "/insighta", label: "Insighta" },
      { href: "/vc-search", label: "VC Search" },
      { href: "/accelerator-hunt", label: "Accelerator Hunt" },
      { href: "/accelerator-terms", label: "Accelerator Terms Compared" },
      { href: "/pitch-deck-analyzer", label: "Pitch Deck Analyzer" },
      { href: "/email-templates", label: "Investor Email Templates" },
      { href: "/insighta-test", label: "Insighta Test" },
      { href: "/directories", label: "Launch Directories" },
      { href: "/prompt-library", label: "Prompt Library" },
    ],
  },
  {
    heading: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/pricing", label: "Pricing" },
      { href: "/faq", label: "FAQ" },
      { href: "/demo", label: "Product Tour" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { href: "/privacy-policy", label: "Privacy Policy" },
      { href: "/data-privacy", label: "Data Privacy" },
      { href: "/terms", label: "Terms" },
      // /cookie-settings is a noindex control page, so the crawler footer links
      // to the policy's cookies section, which links on to it.
      { href: "/privacy-policy#cookies", label: "Cookie settings" },
    ],
  },
];

const PRICING_SUMMARY = [
  { name: "Rookie", price: "$0/month", outcome: "Clarify", credits: "50 monthly credits", description: "Create the first customer decision and understand the connected journey." },
  { name: "Starter", price: "$9/month", outcome: "Validate", credits: "100 monthly credits", description: "Publish proof, collect evidence, and make the first PMF decision." },
  { name: "Rising", price: "$29/month", outcome: "Build and Launch", credits: "250 monthly credits", description: "Build the evidence backed MVP, launch assets, and begin measuring traction." },
  { name: "Pro", price: "$65/month", outcome: "Accelerate and Fundraise", credits: "600 monthly credits", description: "Add expert accountability within 48 hours, deeper research, and fundraising workflows." },
];

function escapeText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildFallbackHtml(routeConfig, hubChildren = {}) {
  const nav = PRIMARY_NAV.filter((item) => item.href !== routeConfig.path)
    .map((item) => `<a href="${item.href}">${item.label}</a>`)
    .join(" | ");
  const heroContent = routeConfig.path === "/"
    ? `<p>Creatives Takeover &middot; Founders Compass</p>
          <p>The workspace for anyone building something new.</p>
          <p>Identify what’s worth building, validate demand with reliable evidence, and turn insights into products and go-to-market strategies.</p>
          <p><strong>Free to start. No equity.</strong></p>
          <form action="/icp-builder" method="get">
            <label for="seo-hero-seed">What is your idea?</label>
            <textarea id="seo-hero-seed" name="seed" minlength="3" required></textarea>
            <button type="submit">Assess viability</button>
          </form>
          <p>I have a product: <a href="/#get-started">Build my demo</a>. One sentence to start; see your result before signup.</p>`
    : `<p>${routeConfig.heroCopy || routeConfig.description}</p>`;
  const authorByline = routeConfig.pediaEntry
    ? `<p>By <a href="/profile/javier">Javier Alonso, Founder and CEO</a>. Updated <time datetime="${routeConfig.modifiedAt}">${routeConfig.modifiedAt}</time>.</p>`
    : "";
  // Startup Pedia ships its full article body as HTML (built from the same data
  // as the React page), so crawlers read the whole entry without JavaScript.
  const body = routeConfig.bodyHtml ? `        <section>\n${routeConfig.bodyHtml}\n        </section>` : "";
  const quickAnswer = routeConfig.quickAnswer
    ? `        <section>
          <h2>Quick answer: ${routeConfig.quickAnswer.title}</h2>
          <dl>
${routeConfig.quickAnswer.items
  .map(
    (item) => `            <dt>${item.label}: ${item.title}</dt>
            <dd>${item.description}</dd>`
  )
  .join("\n")}
          </dl>
        </section>`
    : "";
  const sections = (routeConfig.sections || [])
    .map(
      (section) => `        <section${section.id ? ` id="${section.id}"` : ""}>
          <h2>${section.heading}</h2>
          <p>${section.copy}</p>
        </section>`
    )
    .join("\n");
  const checklist = (routeConfig.checklist || []).length
    ? `        <section>
          <h2>Founder checklist</h2>
          <ul>
${routeConfig.checklist.map((item) => `            <li>${item}</li>`).join("\n")}
          </ul>
        </section>`
    : "";
  const sources = (routeConfig.sources || []).length
    ? `        <section>
          <h2>Primary sources</h2>
          <ul>
${routeConfig.sources
  .map((source) => `            <li><a href="${source.url}">${source.title}</a> — ${source.publisher}</li>`)
  .join("\n")}
          </ul>
        </section>`
    : "";
  const faqs = (routeConfig.faqs || [])
    .map(
      (faq) => `          <dt>${faq.question}</dt>
          <dd>${faq.answer}</dd>`
    )
    .join("\n");
  const cta = routeConfig.cta
    ? `        <section>
          <h2>Put it into practice</h2>
          <p>${routeConfig.cta.description}</p>
          <p><a href="${routeConfig.cta.href.replace(/&/g, "&amp;")}">${routeConfig.cta.label}</a></p>
        </section>`
    : "";
  const pricingSummary = routeConfig.path === "/pricing"
    ? `        <section aria-labelledby="plan-outcomes-heading">
          <h2 id="plan-outcomes-heading">Monthly plans and principal outcomes</h2>
${PRICING_SUMMARY.map((plan) => `          <article>
            <h3>${plan.name}: ${plan.price}</h3>
            <p><strong>${plan.outcome}</strong></p>
            <p>${plan.description} Includes ${plan.credits}.</p>
          </article>`).join("\n")}
        </section>`
    : "";

  // A hub's children: static ones come from the route config, live ones
  // (articles, mentors) are keyed in by the build-time fetch. This is the whole
  // point of the exercise — a hub that links to nothing leaves its children
  // discoverable only via the sitemap, which Google treats as a weak signal.
  const childLinks = routeConfig.childLinks
    || (routeConfig.childLinksKey ? hubChildren[routeConfig.childLinksKey] : null)
    || [];
  const childLinksSection = childLinks.length
    ? `        <section>
          <h2>${escapeText(routeConfig.childLinksHeading || "In this section")}</h2>
          <ul>
${childLinks
  .map((item) => `            <li><a href="${item.href}">${escapeText(item.label)}</a></li>`)
  .join("\n")}
          </ul>
        </section>`
    : "";

  // Answer pages interlink within their topic cluster; other pages fall back to
  // the generic cross-links.
  const exploreLinks = (routeConfig.relatedLinks && routeConfig.relatedLinks.length
    ? routeConfig.relatedLinks
    : [
        { href: "/pricing", label: "See pricing" },
        { href: "/newspaper", label: "Read founder insights" },
        { href: "/mentorship", label: "Explore community" },
      ]
  )
    .filter((item) => item.href !== routeConfig.path)
    .map((item) => `<li><a href="${item.href}">${item.label}</a></li>`)
    .join("");

  // /faq and /terms render their title outside <main>, so the capture starts
  // below it; the route's heading stands in.
  const captured = CRAWLER_CONTENT[routeConfig.path];
  const capturedLines = captured
    ? [...(/<h1>/.test(captured) ? [] : [`<h1>${routeConfig.heroHeading || routeConfig.title}</h1>`]), ...captured.split("\n")]
    : [];
  const pageContent = captured
    ? `        <section>
${capturedLines.map((line) => `          ${line}`).join("\n")}
        </section>`
    : `        <section>
          <h1>${routeConfig.heroHeading || routeConfig.title}</h1>
          ${heroContent}
          ${authorByline}
          ${routeConfig.updatedLabel ? `<p>Last updated ${routeConfig.updatedLabel}</p>` : ""}
        </section>
${quickAnswer}
${pricingSummary}
${body}
${sections}
${sources}
${checklist}
        ${faqs ? `        <section>
          <h2>Common questions</h2>
          <dl>
${faqs}
          </dl>
        </section>` : ""}
${cta}`;

  return `
      <header>
        <p>${SITE_NAME}</p>
        <nav aria-label="Primary pages">
          ${nav}
        </nav>
      </header>
      <article>
${pageContent}
${childLinksSection}
        <section>
          <h2>${routeConfig.relatedLinks ? "Keep learning" : "Explore more"}</h2>
          <ul>
            ${exploreLinks}
          </ul>
        </section>
      </article>
      <footer>
        <nav aria-label="Site directory">
${FOOTER_GROUPS.map((group) => {
  const links = group.links
    .filter((item) => item.href !== routeConfig.path)
    .map((item) => `            <li><a href="${item.href}">${item.label}</a></li>`)
    .join("\n");
  return `          <h2>${group.heading}</h2>
          <ul>
${links}
          </ul>`;
}).join("\n")}
        </nav>
      </footer>`;
}

function toOutputPath(route) {
  if (route.path === "/") {
    return "index.html";
  }
  return `${route.path.replace(/^\//, "")}/index.html`;
}

function replaceTag(html, pattern, replacement) {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

function replaceMetaByName(html, name, content) {
  const pattern = new RegExp(`<meta\\s+name="${name}"\\s+content="[^"]*"\\s*/?>`, "i");
  const replacement = `<meta name="${name}" content="${content}" />`;
  if (pattern.test(html)) {
    return html.replace(pattern, replacement);
  }
  return html.replace("</head>", `    ${replacement}\n  </head>`);
}

function replaceMetaByProperty(html, property, content) {
  const pattern = new RegExp(`<meta\\s+property="${property}"\\s+content="[^"]*"\\s*/?>`, "i");
  const replacement = `<meta property="${property}" content="${content}" />`;
  if (pattern.test(html)) {
    return html.replace(pattern, replacement);
  }
  return html.replace("</head>", `    ${replacement}\n  </head>`);
}

// Mirrors FOUNDER_SAME_AS in src/components/SEO.tsx.
const FOUNDER_SAME_AS = [
  "https://www.linkedin.com/in/javier-digital-marketing/",
  "https://x.com/JavierForge",
];

// Keep the Organization entity stable across public pages. WebSite identity
// markup intentionally stays on the domain homepage, per Google's site-name
// guidance, so inner routes do not compete with the homepage as the site root.
const ORGANIZATION_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${BASE_URL}/#organization`,
  name: SITE_NAME,
  url: BASE_URL,
  logo: { "@type": "ImageObject", url: `${BASE_URL}/favicon-192x192.png`, width: 192, height: 192 },
  description: "Creatives Takeover is a startup development platform for first-time founders, connecting customer clarity, validation, MVP building, go-to-market execution, traction, and fundraising preparation.",
  founder: {
    "@type": "Person",
    "@id": `${BASE_URL}/about#founder`,
    name: "Javier Alonso",
    jobTitle: "Founder and CEO",
    url: `${BASE_URL}/about#founder`,
    sameAs: FOUNDER_SAME_AS,
  },
  sameAs: [
    "https://x.com/Creatives_Rule",
    "https://www.linkedin.com/company/creatives-takeover",
    "https://www.instagram.com/creativestakeover.official/",
    "https://www.youtube.com/@CreativesTakeover",
    "https://www.tiktok.com/@creatives_rule",
  ],
};

// Names the pages we want treated as the site's main sections, in order.
// Google picks sitelinks itself, so this is a hint, not a control; it is the
// documented way to express the intent and it costs one small block per shell.
const SITE_NAVIGATION_SCHEMA = SITELINK_NAV.map((item, index) => ({
  "@context": "https://schema.org",
  "@type": "SiteNavigationElement",
  position: index + 1,
  name: item.label,
  url: BASE_URL + item.href,
}));

// Built from the same data HomeFAQ.tsx renders. A hand-written copy in index.html
// had drifted to questions the page no longer showed, which Google treats as
// markup that doesn't match visible content.
const HOME_FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: HOME_FAQS.map((faq) => ({
    "@type": "Question",
    name: faq.question,
    acceptedAnswer: { "@type": "Answer", text: faq.answer.split("\n\n").map((part) => part.trim()).join(" ") },
  })),
};

// The dist/index.html template ships the homepage's JSON-LD (WebSite, Organization,
// SoftwareApplication). On inner pages that block is wrong — replace
// it with route-specific schema mirroring what react-helmet renders after hydration.
function buildStructuredData(routeConfig) {
  // The homepage keeps its own template block, but it is the result that shows
  // sitelinks, so it is the one page that most needs this markup. Signalled by
  // a sentinel the replacer understands rather than by discarding the template.
  if (routeConfig.path === "/") return "append-site-navigation";

  const canonical = `${BASE_URL}${routeConfig.path}`;
  const data = [ORGANIZATION_SCHEMA, ...SITE_NAVIGATION_SCHEMA];

  if (routeConfig.breadcrumb && routeConfig.breadcrumb.length) {
    data.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: routeConfig.breadcrumb.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: `${BASE_URL}${item.url}`,
      })),
    });
  }

  // Route-specific schema written out in the route config (accelerator
  // profiles describe the program as an Organization).
  if (routeConfig.extraSchema && routeConfig.extraSchema.length) {
    data.push(...routeConfig.extraSchema);
  }

  if (routeConfig.faqs && routeConfig.faqs.length) {
    data.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: routeConfig.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    });
  }

  if (routeConfig.schemaType === "collection") {
    data.push({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "@id": `${canonical}#collection`,
      name: routeConfig.heroHeading || routeConfig.title,
      description: routeConfig.description,
      url: canonical,
      isPartOf: { "@id": `${BASE_URL}/#website` },
      mainEntity: {
        "@type": "ItemList",
        "@id": `${canonical}#items`,
        name: routeConfig.heroHeading || routeConfig.title,
      },
    });
  }

  // Startup Pedia entries mirror StartupPediaEntry.tsx: Article, plus a
  // DefinedTerm for term entries. (The old answer pages also emitted HowTo,
  // which Google no longer shows as a rich result.)
  if (routeConfig.pediaEntry) {
    const updatedIso = routeConfig.lastmod || new Date().toISOString().split("T")[0];
    if (routeConfig.pediaEntry.kind === "term") {
      data.push({
        "@context": "https://schema.org",
        "@type": "DefinedTerm",
        name: routeConfig.pediaEntry.acronyms.length ? routeConfig.pediaEntry.acronyms.join(", ") : routeConfig.heroHeading,
        ...(routeConfig.pediaEntry.aliases.length ? { alternateName: routeConfig.pediaEntry.aliases } : {}),
        description: routeConfig.pediaEntry.answer,
        url: canonical,
        inDefinedTermSet: `${BASE_URL}/startup-pedia#terms`,
      });
    }
    data.push({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: routeConfig.heroHeading,
      description: routeConfig.description,
      datePublished: routeConfig.publishedAt || updatedIso,
      dateModified: routeConfig.modifiedAt || updatedIso,
      ...(routeConfig.pediaEntry.topicLabel ? { articleSection: routeConfig.pediaEntry.topicLabel } : {}),
      author: {
        "@type": "Person",
        "@id": `${BASE_URL}/about#founder`,
        name: "Javier Alonso",
        jobTitle: "Founder and CEO",
        // Mirrors StartupPediaEntry.tsx: the byline links to the Founder ID profile.
        url: `${BASE_URL}/profile/javier`,
        sameAs: FOUNDER_SAME_AS,
      },
      publisher: {
        "@type": "Organization",
        name: SITE_NAME,
        logo: { "@type": "ImageObject", url: `${BASE_URL}/favicon-192x192.png` },
      },
      mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
      ...(routeConfig.sources?.length
        ? { citation: routeConfig.sources.map((source) => source.url) }
        : {}),
      ...(routeConfig.keyword ? { keywords: `${routeConfig.keyword}, startup founder guide, ${SITE_NAME}` } : {}),
    });
  }

  return data;
}

function replaceJsonLd(html, routeConfig) {
  const data = buildStructuredData(routeConfig);
  if (!data) return html;

  // The homepage template already carries WebSite, Organization and the rest,
  // and that block is correct. Append the navigation entries after it rather
  // than replacing it, because the homepage result is the one that shows
  // sitelinks and it must not lose its site-name markup to gain them.
  if (data === "append-site-navigation") {
    const navJson = JSON.stringify([...SITE_NAVIGATION_SCHEMA, HOME_FAQ_SCHEMA], null, 2).replace(/</g, "\\u003c");
    return html.replace(
      /(<script type="application\/ld\+json">[\s\S]*?<\/script>)/i,
      (block) => block + "\n    <script type=\"application/ld+json\">\n" + navJson + "\n    </script>"
    );
  }

  const json = JSON.stringify(data, null, 2).replace(/</g, "\\u003c");
  return html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
    () => "<script type=\"application/ld+json\">\n" + json + "\n    </script>"
  );
}

// Per-route dynamic OG image so each page gets a distinct, on-brand social card.
function buildOgImage(routeConfig) {
  if (routeConfig.ogImage) return routeConfig.ogImage;
  if (routeConfig.path === "/") return OG_IMAGE; // homepage keeps the brand hero image
  const title = (routeConfig.heroHeading || routeConfig.title || "").replace(/\s*\|\s*Creatives Takeover.*$/i, "").trim();
  const subtitle = (routeConfig.heroCopy || routeConfig.description || "").trim();
  const params = new URLSearchParams({ title, subtitle, eyebrow: "Creatives Takeover" });
  // Escape & for safe injection into HTML attribute values.
  return `${BASE_URL}/api/og?${params.toString()}`.replace(/&/g, "&amp;");
}

// Route-specific crawler content remains in #seo-fallback. The browser does
// not render a second visual shell before React because that causes a visible
// hydration flash when its simplified markup is replaced by the real app.

export function renderRoute(template, routeConfig, hubChildren = {}) {
  const canonical = `${BASE_URL}${routeConfig.path}`;
  const robots = "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1";
  const ogImage = buildOgImage(routeConfig);
  let html = template;
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${routeConfig.title}</title>`);
  html = replaceMetaByName(html, "description", routeConfig.description);
  html = replaceMetaByName(html, "robots", robots);
  html = replaceMetaByName(html, "googlebot", robots);
  html = replaceMetaByProperty(html, "og:title", routeConfig.title);
  html = replaceMetaByProperty(html, "og:description", routeConfig.description);
  html = replaceMetaByProperty(html, "og:url", canonical);
  html = replaceMetaByProperty(html, "og:image", ogImage);
  html = replaceMetaByProperty(html, "og:image:secure_url", ogImage);
  if (routeConfig.ogImageWidth) html = replaceMetaByProperty(html, "og:image:width", String(routeConfig.ogImageWidth));
  if (routeConfig.ogImageHeight) html = replaceMetaByProperty(html, "og:image:height", String(routeConfig.ogImageHeight));
  html = replaceMetaByProperty(html, "og:image:alt", routeConfig.title);
  html = replaceMetaByName(html, "twitter:title", routeConfig.title);
  html = replaceMetaByName(html, "twitter:description", routeConfig.description);
  html = replaceMetaByName(html, "twitter:image", ogImage);
  html = replaceMetaByName(html, "twitter:image:alt", routeConfig.title);
  html = replaceTag(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${canonical}" />`
  );
  html = replaceJsonLd(html, routeConfig);
  html = replaceTag(
    html,
    /<main id="seo-fallback">[\s\S]*?<\/main>/i,
    `<main id="seo-fallback">\n${buildFallbackHtml(routeConfig, hubChildren)}\n    </main>`
  );
  return html;
}

// The SPA fallback for every URL without its own shell: app screens, old
// links, typos. It used to be dist/index.html, which after prerendering IS the
// homepage, so each of those URLs answered 200 with the homepage's title, h1,
// WebSite markup and canonical="/". Google saw dozens of homepage duplicates
// with different rendered content, stopped trusting the homepage as the brand
// result and showed /about instead. Patching routes one by one (VC profiles,
// /build, /podcast) kept missing new ones, so the fallback itself now claims to
// be no page in particular: the route's own <SEO> sets title and canonical
// after render, and NotFound adds noindex.
export function renderAppShell(template) {
  let html = template;
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${SITE_NAME}</title>`);
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/gi, "");
  html = html.replace(/\s*<meta\s+name="(description|twitter:title|twitter:description)"[^>]*>/gi, "");
  html = html.replace(/\s*<meta\s+property="og:(url|title|description)"[^>]*>/gi, "");
  html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, "");
  html = replaceTag(html, /<main id="seo-fallback">[\s\S]*?<\/main>/i, '<main id="seo-fallback"></main>');
  return html;
}

// The homepage is a lazy route, so its hero (the LCP element) could only start
// downloading after the entry chunk had downloaded and run. Preloading the
// route's chunk and its static imports from the HTML fetches them alongside the
// entry. Only on /, the page most visitors land on; marked so the initial
// bundle budget can count them separately.
export function homeRoutePreloads(manifest) {
  return routePreloads(manifest, ["src/pages/Index.tsx"]);
}

// A lazy chunk's static imports are only discovered once the chunk itself has
// run, so preloading the route chunk alone still left a second round of ~50
// small requests (Navigation, Footer, icons) before /build could paint its H1.
// This returns every chunk in the static import graph of the given sources.
export function routePreloads(manifest, sources) {
  // Keyed by source path when the chunk is the module alone, or by chunk name
  // (_Index.<hash>.js) when Rollup merged shared code into it.
  const keyFor = (source) => {
    if (manifest[source]) return source;
    const name = source.split("/").pop().replace(/\.[jt]sx?$/, "");
    return Object.keys(manifest).find((key) => manifest[key].name === name && manifest[key].isDynamicEntry);
  };
  const files = new Set();
  const visit = (key) => {
    const chunk = manifest[key];
    if (!chunk || files.has(chunk.file)) return;
    files.add(chunk.file);
    for (const dependency of chunk.imports ?? []) visit(dependency);
  };
  for (const source of sources) {
    const key = keyFor(source);
    if (key) visit(key);
  }
  const shell = new Set([manifest["index.html"]?.file, ...(manifest["index.html"]?.imports ?? []).map((key) => manifest[key]?.file)]);
  return [...files].filter((file) => file.endsWith(".js") && !shell.has(file));
}

function addRoutePreloads(html, files, label) {
  if (!files.length) return html;
  const links = files.map((file) => `    <link rel="modulepreload" crossorigin href="/${file}" data-route-preload="${label}">`).join("\n");
  return html.replace("</head>", `${links}\n  </head>`);
}

// Served by Vercel with status 404 for any URL outside the vercel.json SPA
// allowlist. It boots the same app, so a visitor still gets the NotFound screen
// and navigation; crawlers get a real 404 instead of an error page posing as
// content (a soft 404).
export function renderNotFoundPage(template) {
  let html = renderAppShell(template);
  html = replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>Page not found | ${SITE_NAME}</title>`);
  return replaceMetaByName(html, "robots", "noindex");
}

async function writeRoute(template, routeConfig, hubChildren, preloads = {}) {
  let html = renderRoute(template, routeConfig, hubChildren);
  const hints = preloads[routeConfig.path];
  if (hints) html = addRoutePreloads(html, hints, routeConfig.path.slice(1) || "home");
  const outputFile = path.join(DIST_DIR, toOutputPath(routeConfig));
  await fs.mkdir(path.dirname(outputFile), { recursive: true });
  await fs.writeFile(outputFile, html, "utf8");
}

async function main() {
  try {
    await fs.access(TEMPLATE_PATH);
  } catch {
    console.error(`dist/index.html not found at ${TEMPLATE_PATH} — run \`npm run build\` first.`);
    process.exitCode = 1;
    return;
  }

  const template = await fs.readFile(TEMPLATE_PATH, "utf8");
  // Never fatal: a hub without live children still builds, it just falls back to
  // the behaviour this change replaced.
  const hubChildren = await fetchHubChildren();
  const hubSummary = Object.entries(hubChildren)
    .map(([hub, links]) => `${hub} (${links.length})`)
    .join(", ");
  if (!hubSummary) {
    console.warn(
      "No live hub children fetched — set VITE_SUPABASE_KEY so /newspaper and /mentorship link to their pages.",
    );
  }

  await fs.mkdir(DIST_DIR, { recursive: true });
  // Written from the untouched template, before the homepage overwrites index.html.
  await fs.writeFile(path.join(DIST_DIR, "app-shell.html"), renderAppShell(template), "utf8");
  await fs.writeFile(path.join(DIST_DIR, "404.html"), renderNotFoundPage(template), "utf8");

  const manifestPath = path.join(DIST_DIR, ".vite", "manifest.json");
  const preloads = {};
  try {
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    preloads["/"] = homeRoutePreloads(manifest);
    // These routes paint a text hero after the application loads its lazy page.
    // Every route renders inside the lazy WorkspaceRouteFrame, which has to load
    // before the page's own import() even starts, so its graph is preloaded too.
    for (const [route, source] of Object.entries({
      "/build": "src/pages/BuildPage.tsx",
      "/demo-studio": "src/pages/demo-studio/WorkingDemoTryPage.tsx",
    })) {
      if (manifest[source]) preloads[route] = routePreloads(manifest, [source, "src/components/WorkspaceRouteFrame.tsx"]);
    }
    await fs.rm(path.join(DIST_DIR, ".vite"), { recursive: true, force: true });
  } catch {
    console.warn("No Vite manifest; the homepage ships without route preloads.");
  }

  await Promise.all(
    INDEXABLE_ROUTES.map((routeConfig) => writeRoute(template, routeConfig, hubChildren, preloads)),
  );
  console.log(
    `Prerendered ${INDEXABLE_ROUTES.length} public route shells with route-specific metadata.`
      + (hubSummary ? ` Hub child links: ${hubSummary}.` : ""),
  );
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((error) => {
  console.error("Failed to generate prerendered public pages.", error);
  process.exitCode = 1;
});
