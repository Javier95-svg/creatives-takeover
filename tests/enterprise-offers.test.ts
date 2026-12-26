import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  ACTIVE_ENTERPRISE_OFFERS,
  ENTERPRISE_EXPERIMENT,
  ENTERPRISE_NAV_ORDER,
  ENTERPRISE_OFFERS,
  ENTERPRISE_OVERVIEW_PATH,
  enterpriseNavCta,
  offerForPath,
} from '../src/config/enterpriseOffers.ts';
import * as overview from '../src/data/enterpriseOverviewPage.ts';
import * as acquisition from '../src/data/enterpriseApplicantAcquisitionPage.ts';
import * as cohort from '../src/data/enterprisePage.ts';
import { INDEXABLE_ROUTES } from '../scripts/seo-route-config.mjs';

// The enterprise offer test (2026-12-12): /enterprise presents two offers, each
// with its own page and its own tracking. docs/enterprise/offer-test.md.

const read = (path: string) => readFileSync(path, 'utf8');
const app = read('src/App.tsx');
const navbar = read('src/components/VisitorNavbar.tsx');
const overviewPage = read('src/pages/EnterpriseOverview.tsx');
const cohortPage = read('src/pages/Enterprise.tsx');
const acquisitionPage = read('src/pages/EnterpriseApplicantAcquisition.tsx');
const form = read('src/components/audience/InstitutionContactForm.tsx');
const experiment = read('src/lib/enterpriseExperiment.ts');

test('each offer has a unique path with its own route, and the pages agree with the config', () => {
  const paths = Object.values(ENTERPRISE_OFFERS).map((offer) => offer.path);
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(paths, ['/enterprise/cohort-tracking', '/enterprise/applicant-acquisition']);
  assert.equal(ENTERPRISE_OFFERS.cohort_tracking.path, cohort.ENTERPRISE_PATH);
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.path, acquisition.ACQUISITION_PATH);
  assert.equal(overview.OVERVIEW_PATH, ENTERPRISE_OVERVIEW_PATH);
  for (const path of [ENTERPRISE_OVERVIEW_PATH, ...paths]) {
    assert.match(app, new RegExp(`<Route path="${path}" element=`), `${path} route`);
  }
  assert.equal(ACTIVE_ENTERPRISE_OFFERS.length, 2);
  assert.equal(offerForPath('/enterprise/applicant-acquisition/')?.key, 'applicant_acquisition');
  assert.equal(offerForPath('/enterprise'), undefined);
});

test('the /enterprise cards name the offers as Javier asked', () => {
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.card.name, 'Applicant Acquisition Loop');
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.name, 'Applicant Acquisition Loop');
  assert.equal(ENTERPRISE_OFFERS.cohort_tracking.card.name, 'Cohort Tracking System');
  assert.match(read('src/pages/EnterpriseOverview.tsx'), /\{offer\.card\.name\}/);
});

test('the navbar offers each page and a call link anywhere under /enterprise', () => {
  assert.match(navbar, /label: "Enterprise", links: enterpriseLinks/);
  // Overview first, then the offers in ENTERPRISE_NAV_ORDER, by their short menu label (Javier, 2026-12-13).
  assert.match(navbar, /"All enterprise solutions"[\s\S]*ENTERPRISE_NAV_ORDER\.map/);
  assert.match(navbar, /label: offer\.nav\.label/);
  assert.deepEqual([...ENTERPRISE_NAV_ORDER], ["applicant_acquisition", "cohort_tracking"]);
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.nav.label, "Applicant Acquisition");
  assert.match(navbar, /"All enterprise solutions", href: ENTERPRISE_OVERVIEW_PATH/);
  assert.equal(enterpriseNavCta('/enterprise')?.label, 'Book a call');
  assert.equal(enterpriseNavCta('/enterprise/cohort-tracking')?.label, 'Book a pilot call');
  assert.equal(enterpriseNavCta('/enterprise/applicant-acquisition')?.label, 'Contact Us');
  assert.equal(enterpriseNavCta('/pricing'), undefined);
  assert.equal(enterpriseNavCta('/enterprises'), undefined);
  // Cohort Tracking goes through the qualifying quiz, then the calendar (Javier, 2026-12-13);
  // Applicant Acquisition opens the calendar directly.
  assert.equal(ENTERPRISE_OFFERS.cohort_tracking.navCta.href, 'https://form.typeform.com/to/EPRRkJNV');
  assert.equal(ENTERPRISE_OFFERS.cohort_tracking.navCta.quiz, true);
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.navCta.href, 'https://cal.com/javier-creatives-takeover/30min');
  assert.notEqual(ENTERPRISE_OFFERS.applicant_acquisition.navCta.quiz, true);
});

test('every lead and event is counted against one offer', () => {
  assert.equal(ENTERPRISE_EXPERIMENT, 'enterprise_offer_test_2026_12');
  assert.match(experiment, /experiment: ENTERPRISE_EXPERIMENT, offer/);
  assert.match(cohortPage, /offer=\{ENTERPRISE_OFFERS\[OFFER\]\}/);
  assert.match(cohortPage, /const OFFER = "cohort_tracking"/);
  assert.match(acquisitionPage, /offer=\{ENTERPRISE_OFFERS\[OFFER\]\}/);
  assert.match(acquisitionPage, /const OFFER = "applicant_acquisition"/);
  for (const page of [cohortPage, acquisitionPage]) {
    assert.match(page, /useEnterpriseView\(OFFER\)/);
    assert.match(page, /useEnterpriseScrollDepth\(OFFER\)/);
    assert.match(page, /trackEnterpriseCta\(OFFER/);
  }
  assert.match(form, /`Offer: \$\{fields\.offerName\}`/);
  assert.match(form, /b2b_lead_submitted", \{ audience, org_type: orgType, size: size \|\| "not_given", \.\.\.offerProps \}/);
  // The overview shuffles the cards and records the order and the click.
  assert.match(overviewPage, /shuffle\(ACTIVE_ENTERPRISE_OFFERS\)/);
  assert.match(overviewPage, /enterprise_offer_card_clicked/);
  assert.match(overviewPage, /useEnterpriseView\("overview", \{ card_order: cardOrder \}\)/);
});

test('old /enterprise links still reach the pilot', () => {
  assert.match(overviewPage, /PILOT_PAID_PARAM/);
  assert.match(overviewPage, /new Set\(\["talk", "report", "pilot", "how", "perks"\]\)/);
  assert.match(overviewPage, /<Navigate replace to=\{`\$\{ENTERPRISE_OFFERS\.cohort_tracking\.path\}\$\{location\.search\}\$\{location\.hash\}`\}/);
});

test('Applicant Acquisition reads as early access, never as a live product or a promise', () => {
  const copy = JSON.stringify(acquisition) + JSON.stringify(ENTERPRISE_OFFERS.applicant_acquisition);
  assert.equal(acquisition.ACQUISITION_HERO.valueProp, 'We find founders who match your criteria and invite them to apply to your next intake.');
  assert.match(acquisition.ACQUISITION_HERO.eyebrow, /Early access/);
  assert.equal(ENTERPRISE_OFFERS.applicant_acquisition.card.status, 'Early access');
  assert.match(acquisition.ACQUISITION_HOW.honesty, /by hand for the first programs/);
  assert.match(acquisition.ACQUISITION_HOW.honesty, /don’t promise a number of applicants/);
  assert.match(acquisition.ACQUISITION_FAQS[0].answer, /^Not today\./);
  assert.match(acquisition.ACQUISITION_CONCEPT.label, /Fictional data/);
  assert.doesNotMatch(copy, /guarantee|\d+x more|\d+% more|double your|—/i);
  // Public price since 2026-12-26 (Javier): the page and the applicants emails state the same one.
  const price = acquisition.ACQUISITION_ACCESS.copy + acquisition.ACQUISITION_FAQS.at(-1)?.answer;
  for (const amount of ['$1,500', '$100', '$3,000']) assert.ok(price.includes(amount), amount);
  assert.deepEqual([...new Set(copy.match(/\$[\d,]*\d/g))].sort(), ['$1,500', '$100', '$3,000']);
  // Channel tracking is no longer the offer.
  assert.doesNotMatch(copy, /tracked link|which channels|channel map|Every channel/i);
  assert.match(acquisition.ACQUISITION_ACCESS.note, /written proposal with the criteria, the dates and the price/);
  // Concept visuals are skipped by crawler capture and carry the label.
  const visuals = read('src/components/enterprise/AcquisitionVisuals.tsx');
  assert.match(visuals, /className="acq-funnel" data-crawler-skip/);
  assert.match(visuals, /className="acq-table" data-crawler-skip/);
  assert.match(visuals, /ACQUISITION_CONCEPT\.label/);
});

test('the overview and offer pages are indexable with the titles they render', () => {
  const pages = [
    { path: overview.OVERVIEW_PATH, seo: overview.OVERVIEW_SEO, heading: `${overview.OVERVIEW_HERO.titleLead} ${overview.OVERVIEW_HERO.titleAccent}`, copy: overview.OVERVIEW_HERO.copy },
    { path: acquisition.ACQUISITION_PATH, seo: acquisition.ACQUISITION_SEO, heading: `${acquisition.ACQUISITION_HERO.titleLead} ${acquisition.ACQUISITION_HERO.titleAccent}`, copy: acquisition.ACQUISITION_HERO.lede },
    { path: cohort.ENTERPRISE_PATH, seo: cohort.ENTERPRISE_SEO, heading: `${cohort.ENTERPRISE_HERO.titleLead} ${cohort.ENTERPRISE_HERO.titleAccent}`, copy: cohort.ENTERPRISE_HERO.lede },
  ];
  for (const page of pages) {
    const route = INDEXABLE_ROUTES.find((entry: { path: string }) => entry.path === page.path);
    assert.ok(route, `${page.path} must be in INDEXABLE_ROUTES`);
    assert.equal(route.title, page.seo.title);
    assert.equal(route.description, page.seo.description);
    assert.equal(route.heroHeading, page.heading);
    assert.equal(route.heroCopy, page.copy);
  }
});
