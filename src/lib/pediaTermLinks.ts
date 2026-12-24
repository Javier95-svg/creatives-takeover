// Links the first mention of a Startup Pedia term in a Newspaper article to its
// entry, at render time, so the stored article text never changes.
// api/newspaper-og.ts carries a copy (serverless functions do not import from
// src/); tests/pedia-term-links.test.ts keeps the copy identical and checks
// that every slug is a real entry.

interface PediaTermLink {
  /** Regular expression source, matched on word boundaries. */
  pattern: string;
  /** Acronyms match case-sensitively; phrases ignore case. */
  caseSensitive?: boolean;
  slug: string;
}

// Specific phrases first, then acronyms. Short acronyms that are also ordinary
// words or initials (IP, PE, SAM, SOM) are left out to avoid wrong links.
export const PEDIA_TERM_LINKS: PediaTermLink[] = [
  { pattern: "product[- ]market fit", slug: "product-market-fit" },
  { pattern: "minimum viable products?", slug: "minimum-viable-product" },
  { pattern: "customer acquisition costs?", slug: "customer-acquisition-cost" },
  { pattern: "(?:customer )?lifetime value", slug: "customer-lifetime-value" },
  { pattern: "go[- ]to[- ]market(?: strategy)?", slug: "go-to-market-strategy" },
  { pattern: "ideal customer profiles?", slug: "ideal-customer-profile" },
  { pattern: "unique selling (?:proposition|point)", slug: "unique-selling-proposition" },
  { pattern: "total addressable market", slug: "tam-sam-som" },
  { pattern: "monthly recurring revenue", slug: "mrr-and-arr" },
  { pattern: "annual recurring revenue", slug: "mrr-and-arr" },
  { pattern: "average order value", slug: "average-order-value" },
  { pattern: "return on ad spend", slug: "roi-and-roas" },
  { pattern: "net promoter score", slug: "net-promoter-score" },
  { pattern: "venture capital(?:ists?)?", slug: "venture-capital-vs-private-equity" },
  { pattern: "private equity", slug: "venture-capital-vs-private-equity" },
  { pattern: "pre-seed", slug: "pre-seed-vs-seed-funding" },
  { pattern: "series a", slug: "startup-funding-stages" },
  { pattern: "initial public offering", slug: "startup-funding-stages" },
  { pattern: "pitch decks?", slug: "pitch-deck-outline" },
  { pattern: "employee stock options?", slug: "employee-stock-option-plan" },
  { pattern: "non-disclosure agreements?", slug: "nda-and-intellectual-property" },
  { pattern: "intellectual property", slug: "nda-and-intellectual-property" },
  { pattern: "customer interviews?", slug: "customer-interview-questions" },
  { pattern: "customer discovery", slug: "measuring-customer-discovery-progress" },
  { pattern: "(?:startup |business )?incubators?", slug: "accelerator-vs-incubator" },
  { pattern: "cold emails?", slug: "cold-email-for-startups" },
  { pattern: "co-?founder agreements?", slug: "cofounder-agreement" },
  { pattern: "(?:founder )?vesting (?:schedules?|cliffs?)", slug: "founder-vesting" },
  { pattern: "(?:co-?founder )?equity splits?", slug: "cofounder-equity-split" },
  { pattern: "technical co-?founders?", slug: "how-to-evaluate-a-technical-cofounder" },
  { pattern: "letters? of intent", slug: "pre-sales-and-letters-of-intent" },
  { pattern: "angel investors?", slug: "how-to-raise-from-angels" },
  { pattern: "founder-led sales", slug: "sales-for-technical-founders" },
  { pattern: "uncapped safes?", slug: "accelerator-terms-explained" },
  { pattern: "waitlists?", slug: "waitlist-before-mvp" },
  { pattern: "tech stacks?", slug: "how-to-choose-a-startup-tech-stack" },
  { pattern: "software as a service", slug: "saas" },
  { pattern: "MVPs?", caseSensitive: true, slug: "minimum-viable-product" },
  { pattern: "PMF", caseSensitive: true, slug: "product-market-fit" },
  { pattern: "CAC", caseSensitive: true, slug: "customer-acquisition-cost" },
  { pattern: "LTV", caseSensitive: true, slug: "customer-lifetime-value" },
  { pattern: "GTM", caseSensitive: true, slug: "go-to-market-strategy" },
  { pattern: "ICPs?", caseSensitive: true, slug: "ideal-customer-profile" },
  { pattern: "TAM", caseSensitive: true, slug: "tam-sam-som" },
  { pattern: "MRR", caseSensitive: true, slug: "mrr-and-arr" },
  { pattern: "ARR", caseSensitive: true, slug: "mrr-and-arr" },
  { pattern: "AOV", caseSensitive: true, slug: "average-order-value" },
  { pattern: "ROAS", caseSensitive: true, slug: "roi-and-roas" },
  { pattern: "NPS", caseSensitive: true, slug: "net-promoter-score" },
  { pattern: "KPIs?", caseSensitive: true, slug: "kpis-and-okrs" },
  { pattern: "OKRs?", caseSensitive: true, slug: "kpis-and-okrs" },
  { pattern: "DAU|MAU", caseSensitive: true, slug: "dau-and-mau" },
  { pattern: "B2B|B2C|D2C|DTC", caseSensitive: true, slug: "b2b-b2c-d2c" },
  { pattern: "SaaS", caseSensitive: true, slug: "saas" },
  { pattern: "ESOPs?", caseSensitive: true, slug: "employee-stock-option-plan" },
  { pattern: "NDAs?", caseSensitive: true, slug: "nda-and-intellectual-property" },
  { pattern: "IPOs?", caseSensitive: true, slug: "startup-funding-stages" },
];

/** A few links per article: enough to help readers and search engines, not enough to clutter the story. */
export const MAX_PEDIA_LINKS_PER_ARTICLE = 4;

// Spans that must never gain a link: images and links, inline code, bare URLs.
const PROTECTED = /(!?\[[^\]]*\]\([^)]*\)|`[^`]*`|https?:\/\/\S+)/;

/**
 * Returns the markdown with the first mention of up to MAX_PEDIA_LINKS_PER_ARTICLE
 * different entries linked. `base` is "" for in-app links and the site origin
 * where only absolute links are allowed (the server-rendered article body).
 */
export function linkPediaTerms(markdown: string | null | undefined, base = ""): string {
  if (!markdown) return "";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const linkedSlugs = new Set<string>();
  let inFence = false;

  for (const term of PEDIA_TERM_LINKS) {
    if (linkedSlugs.size >= MAX_PEDIA_LINKS_PER_ARTICLE) break;
    if (linkedSlugs.has(term.slug)) continue;
    const matcher = new RegExp(`(^|[^\\w-])(${term.pattern})(?![\\w-])`, term.caseSensitive ? "" : "i");

    inFence = false;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      // Headings, fenced code and block quotes keep their text untouched.
      if (inFence || /^\s*(#|>)/.test(line)) continue;

      const parts = line.split(PROTECTED);
      let replaced = false;
      for (let part = 0; part < parts.length && !replaced; part += 2) {
        const match = matcher.exec(parts[part]);
        if (!match) continue;
        const start = match.index + match[1].length;
        const text = match[2];
        parts[part] = `${parts[part].slice(0, start)}[${text}](${base}/startup-pedia/${term.slug})${parts[part].slice(start + text.length)}`;
        replaced = true;
      }
      if (replaced) {
        lines[index] = parts.join("");
        linkedSlugs.add(term.slug);
        break;
      }
    }
  }

  return lines.join("\n");
}

export interface PediaReading {
  slug: string;
  /** The entry's title, kept equal to it by tests/pedia-term-links.test.ts. */
  title: string;
}

/**
 * Hand-picked Startup Pedia entries for Newspaper case studies that AI answers
 * cite (Bing AI Performance, Sep–Dec 2026) but whose text names no Pedia term,
 * so the term linker gives readers who click through nowhere to go next. Only
 * entries that genuinely fit the story's lesson; stories without one are left out.
 */
export const STORY_PEDIA_READING: Record<string, PediaReading[]> = {
  "whats-gone-wrong-at-starbucks": [
    { slug: "kpis-and-okrs", title: "KPIs vs OKRs: What They Are and Which Ones a Startup Needs" },
    { slug: "net-promoter-score", title: "Net Promoter Score (NPS): Formula, Survey and Examples" },
  ],
  "why-red-bull-hired-students-instead-of-marketers": [
    { slug: "how-to-get-your-first-100-users", title: "How to Get Your First 100 Users" },
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "fewer-customers-sometimes-means-higher-revenue": [
    { slug: "ideal-customer-profile", title: "Ideal Customer Profile (ICP): What It Is and How to Define One" },
    { slug: "customer-lifetime-value", title: "Customer Lifetime Value (LTV): Formula and the LTV:CAC Ratio" },
  ],
  "why-myspace-couldnt-adapt-the-story-of-the-internets-first-giant": [
    { slug: "product-market-fit", title: "Product-Market Fit (PMF): What It Means and How to Measure It" },
    { slug: "kpis-and-okrs", title: "KPIs vs OKRs: What They Are and Which Ones a Startup Needs" },
  ],
  "nokia-had-50-of-the-global-market-then-it-had-nothing": [
    { slug: "startup-positioning-examples", title: "Startup Positioning: A Simple Formula and Examples" },
  ],
  "chinese-ai-model-beats-claude-at-coding": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
  "12-startups-12-months-one-survived": [
    { slug: "how-to-validate-a-startup-idea", title: "How to Validate a Startup Idea Before You Build" },
    { slug: "minimum-viable-product", title: "What Is an MVP? Minimum Viable Product Meaning and Examples" },
  ],
  "he-built-a-1-8-billion-telehealth-company-with-two-employees": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
  "why-ai-browsers-could-not-dethrone-chrome": [
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "raising-money-too-early-is-not-a-milestone-it-is-a-trap": [
    { slug: "what-vcs-look-for", title: "What Do VCs Look For in a Startup?" },
    { slug: "startup-funding-stages", title: "Startup Funding Stages: Pre-Seed, Seed, Series A to IPO" },
  ],
  "base44-sold-before-100m-revenue-heres-why-it-mattered": [
    { slug: "sales-for-technical-founders", title: "Sales for Technical Founders: How to Sell When You'd Rather Build" },
  ],
  "how-a-young-swiss-brand-out-marketed-nike-and-adidas-on-a-fraction-of-the-budget": [
    { slug: "startup-positioning-examples", title: "Startup Positioning: A Simple Formula and Examples" },
    { slug: "go-to-market-strategy", title: "Go-to-Market (GTM) Strategy: What It Is and How to Build One" },
  ],
  "how-to-find-willingness-to-pay-before-you-build-anything": [
    { slug: "customer-interview-questions", title: "Customer Interview Questions That Reveal Real Demand" },
    { slug: "pre-sales-and-letters-of-intent", title: "Pre-Sales and Letters of Intent: Validation That Pays" },
  ],
  "cold-email-2026-startup-client-acquisition": [
    { slug: "how-to-get-your-first-100-users", title: "How to Get Your First 100 Users" },
  ],
  "what-whatsapp-did-5-engineers-meta-could-do-thousands": [
    { slug: "how-to-choose-a-startup-tech-stack", title: "How to Choose a Tech Stack for Your Startup" },
  ],
};

/** Reading for a story, minus entries its body already links to. */
export function pediaReadingFor(storySlug: string | null | undefined, linkedMarkdown = ""): PediaReading[] {
  if (!storySlug) return [];
  return (STORY_PEDIA_READING[storySlug] ?? []).filter((entry) => !linkedMarkdown.includes(`/startup-pedia/${entry.slug})`));
}
