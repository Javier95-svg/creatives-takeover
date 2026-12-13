import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { AUDIENCE_PAGES, INSTITUTION_ORG_TYPES } from '../src/data/audiencePages.ts';
import * as enterprise from '../src/data/enterprisePage.ts';
import { INDEXABLE_ROUTES } from '../scripts/seo-route-config.mjs';

// B2B2C repositioning (2026-10-15): /enterprise for programs, plus founder and
// investor pages. Only Enterprise is in the navbar (2026-10-16).

const app = readFileSync('src/App.tsx', 'utf8');
const navbar = readFileSync('src/components/VisitorNavbar.tsx', 'utf8');
const form = readFileSync('src/components/audience/InstitutionContactForm.tsx', 'utf8');
const enterprisePage = readFileSync('src/pages/Enterprise.tsx', 'utf8');
const visuals = readFileSync('src/components/enterprise/EnterpriseVisuals.tsx', 'utf8');
const partnerPerks = readFileSync('src/components/enterprise/PartnerPerks.tsx', 'utf8');
const pages = [
  ...Object.values(AUDIENCE_PAGES).map((page) => ({ path: page.path, seo: page.seo, copy: JSON.stringify(page) })),
  { path: enterprise.ENTERPRISE_PATH, seo: enterprise.ENTERPRISE_SEO, copy: JSON.stringify(enterprise) },
];

test('each audience page has a route; only Enterprise is in the navbar', () => {
  for (const page of pages) {
    assert.match(app, new RegExp(`<Route path="${page.path}" element=`), `${page.path} route`);
  }
  // The navbar stays short (2026-10-16): its For founders entry (2026-10-17) is
  // a menu of founder tools, not the /for-founders page, and investors wait
  // for case studies.
  // Offer test (2026-12-12): Cohort Tracking moved under /enterprise, which is
  // now the overview, and Enterprise is a menu of the offers (tests/enterprise-offers.test.ts).
  assert.equal(enterprise.ENTERPRISE_PATH, '/enterprise/cohort-tracking');
  assert.match(navbar, /label: "Enterprise", links: enterpriseLinks/);
  assert.doesNotMatch(navbar, /href: "\/for-founders"|href: "\/for-investors"|for-programs/);
});

test('the audience pages are indexable with the same title and description the page renders', () => {
  // The prerendered shell and the React <SEO> must agree, or the page
  // advertises one title to crawlers and another once it hydrates.
  for (const page of pages) {
    const route = INDEXABLE_ROUTES.find((entry: { path: string }) => entry.path === page.path);
    assert.ok(route, `${page.path} must be in INDEXABLE_ROUTES`);
    assert.equal(route.title, page.seo.title, `${page.path} title`);
    assert.equal(route.description, page.seo.description, `${page.path} description`);
    // SEO.tsx truncates beyond these lengths.
    assert.ok(page.seo.title.length <= 60, `${page.path} title is ${page.seo.title.length} chars`);
    assert.ok(page.seo.description.length <= 160, `${page.path} description is ${page.seo.description.length} chars`);
  }
});

test('copy never promises investment or calls the platform an accelerator to founders', () => {
  const founders = JSON.stringify(AUDIENCE_PAGES.founders);
  assert.doesNotMatch(founders, /accelerator program|our accelerator|guaranteed|get funded/i);
  for (const page of pages) {
    assert.doesNotMatch(page.copy, /from idea to launch|step by step|No cohort/i, page.path);
  }
  assert.match(AUDIENCE_PAGES.founders.trust.body, /can’t promise investment/);
  assert.match(AUDIENCE_PAGES.investors.trust.body, /opt-in/);
});

test('cohort prices stay off the public pages', () => {
  // Javier, 2026-12-11: no program price is published. Programs differ, so each
  // pilot is a proposal scoped after a call. "$0 cost to founders" (2026-12-07)
  // is allowed: founders never pay. Any other amount is a price.
  for (const page of pages) assert.doesNotMatch(page.copy, /\$\s?(?!0\b)\d|USD\s?\d|\d\s?USD|€\s?\d|£\s?\d/, page.path);
  const sources = ['src/data/enterprisePage.ts', 'src/config/pilotOffer.ts', 'src/pages/Enterprise.tsx', 'src/data/pricingPage.ts', 'src/lib/publicPlatformFacts.ts', 'public/llms.txt'];
  for (const file of sources) assert.doesNotMatch(readFileSync(file, 'utf8'), /USD\s?\d|\b(750|1,?200)\b(?!\s*(px|ms))/, file);
  // The proposal card says what we fit to each program and leads to a call.
  assert.equal(enterprise.ENTERPRISE_SCOPE.callCta, 'Book a pilot call');
  assert.match(enterprise.ENTERPRISE_SCOPE.note, /written proposal with the scope and price/);
  assert.match(enterprise.ENTERPRISE_FAQS[0].answer, /written proposal/);
});

test('the enterprise page lands the pilot offer in the hero', () => {
  // Programs should get the offer without scrolling (2026-10-16): the 30-day
  // pilot, its terms at a glance, a way to talk to us, and the pilot itself.
  assert.deepEqual(
    enterprise.ENTERPRISE_HERO.facts.map((fact) => fact.label),
    ['day pilot', 'startups', 'weekly summaries', 'cost to founders'],
  );
  const heroStart = enterprisePage.indexOf('className="ent-hero"');
  const hero = enterprisePage.slice(heroStart, enterprisePage.indexOf('</section>', heroStart));
  // The promises show as a list (2026-11-19; the partner perks joined 2026-12-02); lede is the same text as one sentence, for SEO.
  assert.deepEqual(enterprise.ENTERPRISE_HERO.promises.map((p) => p.text), ['Interviews and experiments tracked per startup', 'Weekly follow-up and summary from our team', 'A written report with a next step per startup']);
  for (const piece of ['ENTERPRISE_HERO.titleLead', 'ENTERPRISE_HERO.promises', 'ENTERPRISE_HERO.facts', 'ENTERPRISE_HERO.primaryCta', 'ENTERPRISE_HERO.trust', 'HERO_DASHBOARD']) {
    assert.ok(hero.includes(piece), `hero is missing ${piece}`);
  }
});

test('the pilot promises a process and evidence, and shows proof without inventing customers', () => {
  assert.equal(enterprise.ENTERPRISE_OUTCOMES.items.length, 3);
  assert.match(enterprise.ENTERPRISE_PILOT.honesty, /not a promise of customers or funding/);
  assert.match(enterprisePage, /ENTERPRISE_PILOT\.honesty/);
  // Partner perks (2026-12-02) as the flow (design A, 2026-12-03): three steps from event to
  // founders; shown with fictional examples, never an applicant promise. Since 2026-12-11 the
  // events are the only bonus: no Partner profile or Marketplace card on the page.
  assert.match(enterprisePage, /<PartnerPerks id=\{PERKS_ID\} \/>/);
  assert.deepEqual(enterprise.ENTERPRISE_PERKS.steps.map((step) => step.key), ['share', 'post', 'notify']);
  assert.equal('items' in enterprise.ENTERPRISE_PERKS, false);
  assert.doesNotMatch(JSON.stringify(enterprise), /Partner profile|Marketplace|Accelerator Hunt/);
  // Not an hours estimate (offer feedback, 2026-12-11).
  assert.doesNotMatch(JSON.stringify(enterprise), /hours a week/);
  assert.ok(enterprise.ENTERPRISE_DEAL.need.items.some((item) => item.title === 'The work your program already asks for'));
  // Real product screens on sample data, light and dark, never drawn mock-ups (Javier, 2026-12-03).
  for (const asset of ['partner-post', 'partner-notification']) {
    assert.match(partnerPerks, new RegExp(`@/assets/enterprise/${asset}\.webp`));
    assert.match(partnerPerks, new RegExp(`@/assets/enterprise/${asset}-light\.webp`));
  }
  // Javier, 2026-12-03: visibility is ours to guarantee while the partnership lasts; outcomes never are.
  assert.match(enterprise.ENTERPRISE_PERKS.honesty, /guaranteed as long as the partnership continues/);
  // Accelerator Hunt only (Javier, 2026-12-03): VC Search is not part of the partnership.
  assert.doesNotMatch(JSON.stringify(enterprise), /VC Search/);
  assert.match(partnerPerks, /ENTERPRISE_PERKS\.honesty/);
  assert.doesNotMatch(JSON.stringify(enterprise.ENTERPRISE_PERKS), /\d+\s*(founders|applicants|members|users)|ranks? (higher|first)|priority/i);
  assert.doesNotMatch(JSON.stringify(enterprise), /guaranteed (results|customers|funding|investment|applicants|outcomes)|get funded|achieve product-market fit|first (three|3) programs|free.pilot|ISO 27001/i);
  assert.equal(enterprise.ENTERPRISE_HERO.secondaryCta.href, '#report');
  // The proposal card (no price, no buy button, 2026-12-11) and the funnel step it records.
  assert.match(enterprisePage, /id=\{PILOT_ID\}/);
  assert.match(enterprisePage, /ENTERPRISE_SCOPE\.points/);
  assert.match(enterprisePage, /enterprise_pilot_viewed/);
  assert.doesNotMatch(enterprisePage, /PILOT_PAYMENT_URL|pilot_checkout_clicked/);
  // Founders keep their accounts (2026-12-11), and a named person runs onboarding.
  assert.ok(enterprise.ENTERPRISE_HERO.trust.some((item) => item.key === 'keep'));
  assert.ok(enterprise.ENTERPRISE_DAY30.items.some((item) => item.key === 'data'));
  assert.match(JSON.stringify(enterprise.ENTERPRISE_DEAL.get), /Javier Alonso runs your onboarding/);
  // Competitors' shutdowns are never named on the page.
  assert.doesNotMatch(JSON.stringify(enterprise), /Anything|Rocket\.new|Bolt/);
  assert.match(enterprisePage, /id={REPORT_ID}/);
  assert.ok(enterprisePage.indexOf('<OutcomeCards') < enterprisePage.indexOf('<SampleReport'));
  assert.match(visuals, /Real product · Sample data/);
  assert.match(visuals, /Illustrative report · Fictional data/);
  const route = INDEXABLE_ROUTES.find((entry: { path: string }) => entry.path === enterprise.ENTERPRISE_PATH);
  assert.equal(route.heroHeading, enterprise.ENTERPRISE_HERO.titleLead + ' ' + enterprise.ENTERPRISE_HERO.titleAccent);
  assert.equal(route.heroCopy, enterprise.ENTERPRISE_HERO.lede);
  assert.match(enterprisePage, /ENTERPRISE_REPORT\.points\.map/);
  assert.match(enterprisePage, /<SampleReport \/>/);
  assert.match(visuals, /export const SampleReport/);
  assert.match(visuals, /Example day-30 cohort report for/);
  assert.match(visuals, /const ExampleTag/);
});

test('the institution form reuses the contact function with known roles', () => {
  assert.match(form, /functions\.invoke\("contact-form-submission"/);
  assert.match(form, /reason = "partnership"/);
  for (const option of INSTITUTION_ORG_TYPES) assert.match(option.role, /^[a-z_]+$/);
  // Enterprise and investors get the form; founders get a sign-up CTA instead.
  assert.match(enterprisePage, /<InstitutionContactForm\s+audience="enterprise"/);
  assert.ok(AUDIENCE_PAGES.investors.contact);
  assert.equal(AUDIENCE_PAGES.founders.contact, undefined);
});

test('the pilot is explained in four steps, with who does the work and what each side brings', () => {
  // A program manager follows the pilot from setup to day 30 (four steps since
  // the 2026-11-18 audit), each step owned by someone so their team's time is
  // clear, and each beside a visual.
  assert.deepEqual(
    enterprise.ENTERPRISE_PILOT.steps.map((step) => step.key),
    ['setup', 'join', 'track', 'report'],
  );
  for (const step of enterprise.ENTERPRISE_PILOT.steps) {
    assert.ok(['Our team', 'Your team', 'Your founders', 'Our team and your founders', 'Both teams'].includes(step.owner), step.key);
  }
  // Each product screen is the real product, captured light and dark.
  for (const asset of ['cohort-program']) {
    assert.match(enterprisePage, new RegExp(`@/assets/enterprise/${asset}\.webp`));
    assert.match(enterprisePage, new RegExp(`@/assets/enterprise/${asset}-light\.webp`));
  }
  // Plain words for program directors (2026-10-24): no internal plan or feature names.
  assert.doesNotMatch(JSON.stringify(enterprise), /Rising plan|First Customer Proof|Startup Development Cycle/);
  // What stays private and the founders' consent are said plainly.
  const faqs = JSON.stringify(enterprise.ENTERPRISE_FAQS);
  assert.match(faqs, /files, ideas, messages and the companies they research are never shown/);
  assert.match(faqs, /agrees to share progress before joining and can leave at any time/);
  assert.match(JSON.stringify(enterprise.ENTERPRISE_PILOT), /agrees to share progress/);
  // What each side brings (2026-10-24 conditions, kept short).
  assert.equal(enterprise.ENTERPRISE_DEAL.get.items.length, 5);
  assert.equal(enterprise.ENTERPRISE_DEAL.need.items.length, 4);
  assert.ok(enterprise.ENTERPRISE_DEAL.need.items.some((item) => /kickoff/.test(item.title)));
  assert.match(enterprisePage, /ENTERPRISE_DEAL\.get\.items\.map/);
  assert.match(enterprisePage, /ENTERPRISE_DEAL\.need\.items\.map/);
});
