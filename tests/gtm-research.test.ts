import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  chargeForRun, creditsForFollowUp, creditsForRun, dedupeCandidates, emailStatusFromVerifier, extractContactRoutes, feedbackLessons, isExcludedDomain,
  languageForLocation, listFrom, normalizeDomain, parseBusinessProfile, parseCandidates, parseCompetitors, parseDomainSearchPeople, parseDraft, parseSegments, parseSignals,
  registrableDomain,
  cleanPhone, extractContactDetails, personalizeDraft, pickDecisionMaker, prospectsToCsv, quoteAppearsIn, rerunEligible, runPrice, sanitizeSegment, scoreFit, STEP_TITLES, variantStats,
  verifyVerdicts, type CriterionVerdict, type SegmentCriterion,
  cleanStoredContacts, isContactPageUrl, isNonSalesInbox, isUsableRoute, phoneForExport, whyItFitsText,
  isPartOfLargerInstitution, parseEmailFinder, parseSitePeople, pickSitePeople, teamPageLinks,
  defaultExcludedKinds, excludedByKind, locationParts, prospectScore, sameOrganisation,
  draftProblems, finishDraft, greetingFor, registerFor, signatureFor, parseContactedList,
  exportLeadFrom, readyToSendCsv, type ExportSource, leadQuality,
} from '../src/lib/gtmResearch.ts';
import { toE164 } from '../src/lib/phoneNumbers.ts';
import { extractLinks, parseRobots, parseRobotsDisallow, pickInternalPages, robotsAllows } from '../supabase/functions/_shared/site-crawler.ts';
import { driveResearchRun, ResearchDb } from './helpers/researchDatabase.ts';

// ---- Pure rules -----------------------------------------------------------------------------

test('charging: full price from ten matches, half a credit each below, nothing for none', () => {
  assert.equal(creditsForRun(0), 0);
  assert.equal(creditsForRun(1), 2);
  assert.equal(creditsForRun(3), 2);
  assert.equal(creditsForRun(5), 3);
  assert.equal(creditsForRun(9), 5);
  assert.equal(creditsForRun(10), 10);
  assert.equal(creditsForRun(20), 10);
  assert.equal(creditsForRun(-4), 0);
});

test('domains are normalised and platforms, directories and media are never prospects', () => {
  assert.equal(normalizeDomain('https://www.Acme.co.uk/about?x=1'), 'acme.co.uk');
  assert.equal(normalizeDomain('acme.io'), 'acme.io');
  assert.equal(normalizeDomain('localhost'), null);
  assert.equal(normalizeDomain('not a url'), null);
  assert.ok(isExcludedDomain('uk.linkedin.com'));
  assert.ok(isExcludedDomain('g2.com'));
  assert.ok(isExcludedDomain('rival.com', ['rival.com']));
  assert.equal(isExcludedDomain('smilesdental.co.uk'), false);
  const deduped = dedupeCandidates([
    { name: 'A', domain: 'https://a-clinic.com', foundVia: 'q' }, { name: 'A again', domain: 'www.a-clinic.com', foundVia: 'q' },
    { name: 'LinkedIn', domain: 'linkedin.com', foundVia: 'q' }, { name: 'Rival', domain: 'rival.com', foundVia: 'q' }, { name: 'B', domain: 'b-clinic.com', foundVia: 'q' },
  ], ['rival.com']);
  assert.deepEqual(deduped.map((candidate) => candidate.domain), ['a-clinic.com', 'b-clinic.com']);
});

const criteria: SegmentCriterion[] = [
  { id: 'c1', label: 'Independent dental clinic', mustHave: true },
  { id: 'c2', label: 'Based in the UK', mustHave: true },
  { id: 'c3', label: 'Offers online booking', mustHave: false },
];
const verdict = (criterionId: string, value: CriterionVerdict['verdict'], quote: string | null = null, sourceUrl: string | null = null): CriterionVerdict =>
  ({ criterionId, criterion: criterionId, verdict: value, quote, sourceUrl });

test('a "met" judgement survives only when its quote is on the cited page', () => {
  const pages = [{ url: 'https://smiles.co.uk/', text: 'Smiles is an independent dental clinic in Leeds, United Kingdom. Book online 24/7.' }];
  assert.ok(quoteAppearsIn('an  INDEPENDENT dental clinic in Leeds', pages[0].text));
  assert.equal(quoteAppearsIn('clinic', pages[0].text), false, 'too short to prove anything');
  const checked = verifyVerdicts([
    verdict('c1', 'met', 'independent dental clinic in Leeds', 'https://smiles.co.uk/'),
    verdict('c2', 'met', 'serving patients across Scotland since 1990', 'https://smiles.co.uk/'),
    verdict('c3', 'met', 'Book online 24/7', 'https://elsewhere.com/'),
  ], pages);
  assert.equal(checked[0].verdict, 'met');
  assert.equal(checked[1].verdict, 'unknown', 'invented quote is demoted');
  assert.equal(checked[1].quote, null);
  assert.equal(checked[2].verdict, 'met', 'quote found on another page we read');
  assert.equal(checked[2].sourceUrl, 'https://smiles.co.uk/');
});

test('fit tiers: all must-haves met is A, one unknown is B, more is C, any miss excludes', () => {
  assert.equal(scoreFit([verdict('c1', 'met'), verdict('c2', 'met'), verdict('c3', 'met')], criteria)?.tier, 'A');
  assert.equal(scoreFit([verdict('c1', 'met'), verdict('c2', 'met'), verdict('c3', 'met')], criteria)?.score, 100);
  assert.equal(scoreFit([verdict('c1', 'met'), verdict('c2', 'unknown')], criteria)?.tier, 'B');
  assert.equal(scoreFit([verdict('c1', 'met'), verdict('c2', 'not_met')], criteria), null);
  assert.equal(scoreFit([verdict('c1', 'unknown'), verdict('c2', 'unknown'), verdict('c3', 'met')], criteria), null, 'no must-have proven');
  const three: SegmentCriterion[] = [...criteria.slice(0, 2), { id: 'c4', label: 'Two or more dentists', mustHave: true }];
  assert.equal(scoreFit([verdict('c1', 'met'), verdict('c2', 'unknown'), verdict('c4', 'unknown')], three)?.tier, 'C');
});

test('model output is validated: unknown sources dropped, segments need a must-have, drafts need substance', () => {
  const allowed = new Set(['https://brightsmile.app/']);
  const profile = parseBusinessProfile({
    name: 'BrightSmile', offering: { text: 'Online booking for dental clinics', sourceUrl: 'https://brightsmile.app/' },
    audience: { text: 'Independent dental clinics', sourceUrl: 'https://evil.example/' }, valueProposition: { text: 'Fewer no-shows', sourceUrl: null },
    industry: 'Health tech', proof: [{ text: '200 clinics', sourceUrl: 'https://brightsmile.app/' }, 'junk'],
  }, allowed);
  assert.equal(profile?.offering.sourceUrl, 'https://brightsmile.app/');
  assert.equal(profile?.audience.sourceUrl, null, 'a page we never read cannot be a source');
  assert.equal(profile?.proof.length, 1);
  assert.equal(parseBusinessProfile({ name: 'x' }, allowed), null);

  const segments = parseSegments({ segments: [
    { name: 'Independent UK clinics', criteria: [{ label: 'Independent dental clinic', mustHave: true }, 'Offers online booking'], roles: ['Practice manager'] },
    { name: 'No must-haves', criteria: [{ label: 'Anything', mustHave: false }] },
  ] });
  assert.equal(segments.length, 1);
  assert.deepEqual(segments[0].criteria.map((criterion) => criterion.id), ['c1', 'c2']);
  assert.equal(sanitizeSegment({ name: '', criteria: ['x'] }), null);

  assert.deepEqual(parseCompetitors({ competitors: [{ name: 'Rival', domain: 'https://www.rival.com' }, { domain: 'brightsmile.app' }, { domain: 'g2.com' }] }, 'brightsmile.app').map((item) => item.domain), ['rival.com']);
  assert.equal(parseDraft({ subject: 'Hi', body: 'too short' }), null);
  assert.ok(parseDraft({ subject: 'Fewer no-shows at Smiles', body: 'Hi {{first_name}}, I saw Smiles takes bookings online. We help clinics cut no-shows. Open to a 15-minute call?' }));
});

test('contact pages, published inboxes and phone numbers: company-level, named people left out', async () => {
  const page = {
    url: 'https://smiles.co.uk/',
    text: 'Write to hello@smiles.co.uk or jane.doe@smiles.co.uk. Partners: ventas@other.com. Call +44 (0)113 496 0000. Postcode LS1 4AP, ref 2024001234.',
    links: ['https://smiles.co.uk/contact', 'https://smiles.co.uk/careers/', 'https://other.com/contact'],
    mailto: ['info@smiles.co.uk', 'jane@smiles.co.uk'], tel: ['01134960000'],
  };
  const routes = extractContactRoutes([page], 'smiles.co.uk');
  assert.deepEqual(routes.map((route) => [route.kind, route.value]), [['contact_page', 'https://smiles.co.uk/contact']], 'the contact page only: careers pages reach HR, addresses are plan-gated');
  const details = extractContactDetails([page], 'smiles.co.uk', 'GB');
  assert.deepEqual(details.emails.map((item) => item.value), ['info@smiles.co.uk', 'hello@smiles.co.uk'], 'mailto first, shared inboxes only, own domain only');
  assert.deepEqual(details.phones.map((item) => item.value), ['+441134960000'], 'the local tel link and the written international number are the same phone; postcodes and references ignored');
  assert.deepEqual(extractContactDetails([page], 'smiles.co.uk').phones.map((item) => item.value), ['+441134960000'], 'with no known country a local number is dropped, not guessed');
  assert.equal(extractContactDetails([{ url: 'https://innovate.umd.edu/', text: 'Contact: info@umd.edu' }], 'innovate.umd.edu').emails.length, 1, 'the main domain counts');
  assert.equal(cleanPhone('+1 (555) 010-0100'), '+15550100100');
  assert.equal(cleanPhone('12-34'), null);

  const { extractContactLinks } = await import('../supabase/functions/_shared/site-crawler.ts');
  assert.deepEqual(extractContactLinks('<a href="mailto:Info@Acme.com?subject=Hi">Email us</a> <a href=\'tel:+34 911 222 333\'>Call</a> <a href="tel:12">x</a>'),
    { mailto: ['info@acme.com'], tel: ['+34911222333'] });
});

test('contact data by plan: its own column, readable only through the access function (Pro all, Rising the best half)', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261116180000_gtm_research_contact_access.sql', import.meta.url), 'utf8');
  assert.match(sql, /REVOKE SELECT ON public\.gtm_prospect_companies FROM authenticated;/);
  const granted = /GRANT SELECT \(([^)]+)\) ON public\.gtm_prospect_companies TO authenticated/.exec(sql)?.[1] ?? '';
  assert.ok(granted.includes('contact_routes') && !granted.includes('contact_details'), 'every column but contact_details');
  assert.match(sql, /v_plan = 'pro' OR \(v_plan = 'rising' AND ranked\.rank_in_search <= ceil\(ranked\.total \/ 2\.0\)\)/);
  assert.match(sql, /CASE WHEN access\.ok THEN ranked\.details ELSE NULL END/, 'locked rows never return the data');
  assert.match(sql, /public\.get_user_normalized_subscription_tier\(v_user\)/, 'the same plan as everywhere else, cohort plans included');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.gtm_prospect_contact_access_v1\(UUID\[\]\) FROM PUBLIC, anon;/);
  const hook = readFileSync(new URL('../src/hooks/useGtmResearch.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(hook, /from\('gtm_prospect_companies'\)\s*\.select\('\*/, 'the app lists its columns: a select * would fail on the protected one');
});

test('drafts are written in the prospect\'s language and exports cannot run spreadsheet formulas', () => {
  assert.equal(languageForLocation('Madrid, Spain'), 'es');
  assert.equal(languageForLocation('Lima, Perú'), 'es');
  assert.equal(languageForLocation('Lyon, France'), 'fr');
  assert.equal(languageForLocation('Leeds, United Kingdom'), 'en');
  assert.equal(languageForLocation(null), 'en');
  const source = (extra: Partial<ExportSource> = {}): ExportSource => ({
    name: '=HYPERLINK("x")', domain: 'a.com', fit_tier: 'A', fit_score: 90, criteria: [], location: 'Leeds, United Kingdom',
    contact: null, contact_details: { emails: [{ value: 'info@a.com', sourceUrl: 's' }], phones: [{ value: '+442079115000', sourceUrl: 's' }] },
    contact_routes: [{ kind: 'contact_page', value: 'https://a.com/contact', sourceUrl: 's' }],
    draft: { subject: 'Hi', body: 'Hi {{first_name}},\nLine one\nline two', variant_b_subject: null, variant_b_body: null, chosen_variant: 'a', language: 'en' }, ...extra,
  });
  const csv = prospectsToCsv([exportLeadFrom(source(), 'New')]);
  assert.match(csv, /^Company,Website,Parent domain,Kind,City,Region,Country,Fit tier/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"Hi there,\nLine one\nline two"/, 'no merge tag reaches the export');
  assert.match(csv, /,\+442079115000,/, 'a phone number is written without the spreadsheet escape');
  assert.doesNotMatch(csv, /'\+44/);
  assert.match(csv, /,Leeds,,GB,/, 'city and country in their own columns');
  assert.match(csv, /,Needs contact,/);
});

// ---- Phase 5: exports -------------------------------------------------------------------------

test('ready to send: only named people with a deliverable email, in Instantly and Clay columns', () => {
  const base: ExportSource = { name: 'UtrechtInc', domain: 'utrechtinc.nl', fit_tier: 'A', fit_score: 88, criteria: [verdict('c1', 'met', 'incubator for startups')],
    location: 'Utrecht, Netherlands', program_url: null, contact: null, contact_details: { emails: [{ value: 'info@utrechtinc.nl', sourceUrl: 's' }], phones: [] }, contact_routes: [],
    draft: { subject: 'Cohort reports', body: 'Beste {{first_name}},\n\nKort bericht.', variant_b_subject: null, variant_b_body: null, chosen_variant: 'a', language: 'nl' } };
  const withEmail = exportLeadFrom({ ...base, contact: { full_name: 'Anna de Vries', first_name: 'Anna', last_name: 'de Vries', role: 'Program Manager', email: 'anna@utrechtinc.nl', email_status: 'valid', source: 'team_page', linkedin_url: null } }, 'New');
  const namedOnly = exportLeadFrom({ ...base, domain: 'b.nl', people: [{ firstName: 'Piet', lastName: 'Jansen', title: 'Director', quote: '', sourceUrl: '' }] }, 'New');
  const nobody = exportLeadFrom({ ...base, domain: 'c.nl' }, 'New');
  assert.deepEqual([withEmail.contactStatus, namedOnly.contactStatus, nobody.contactStatus], ['ready', 'needs_email', 'needs_contact']);
  const ready = readyToSendCsv([withEmail, namedOnly, nobody]).split('\n');
  assert.equal(ready[0], 'Email,First Name,Last Name,Job Title,Company Name,Program Name,Website,Parent Domain,LinkedIn,City,Country,Fit Tier,Fit Score,Why It Fits,Email Status,Source,Status,Subject,Email Body');
  assert.equal(ready.filter((line) => /@/.test(line.split(',')[0])).length, 1, 'one row: the named person with an address; never the shared inbox');
  assert.match(ready[1], /^anna@utrechtinc\.nl,Anna,de Vries,Program Manager,UtrechtInc,,https:\/\/utrechtinc\.nl,utrechtinc\.nl,,Utrecht,NL,A,88,/);
  assert.match(readyToSendCsv([withEmail]), /"Beste Anna,\n\nKort bericht\."/);
  assert.equal(namedOnly.person?.firstName, 'Piet', 'a person named on their site is exported with the company, flagged as needing an email');
  assert.equal(exportLeadFrom({ ...base, program_url: 'https://www.uu.nl/incubator/' }, 'New').website, 'https://www.uu.nl/incubator/', 'the program page, not the university homepage');
});

// ---- 2026-11-30 lead list audit (Phase 0) ------------------------------------------------------

test('audit: careers, HR, legal and house-rules pages are never contact routes', () => {
  const links = [
    'https://www.fu-berlin.de/kontakt/hausordnung', 'https://www.fu-berlin.de/kontakt/', 'https://www.bentley.edu/offices/human-resources/careers',
    'https://www.htw.de/impressum', 'https://www.htw.de/barrierefreiheit/kontakt', 'https://www.kcl.ac.uk/jobs', 'https://www.uni.edu/about/campus-hours',
    'https://www.fu-berlin.de/kontakt/?lang=en',
  ];
  const routes = extractContactRoutes([{ url: 'https://www.fu-berlin.de/', text: '', links }], 'fu-berlin.de');
  assert.deepEqual(routes.map((route) => route.value), ['https://www.fu-berlin.de/kontakt/'], 'the contact page itself, once');
  assert.equal(isContactPageUrl('https://x.de/kontakt/hausordnung'), false);
  assert.equal(isContactPageUrl('https://x.edu/innovation/contact-us'), true);
  assert.equal(isUsableRoute({ kind: 'careers', value: 'https://x.edu/careers', sourceUrl: 'https://x.edu/' }), false, 'older rows: careers routes are hidden');
});

test('audit: recruiting, admissions and housekeeping inboxes are left out', () => {
  for (const email of ['careers@bbk.ac.uk', 'jobs@uni.edu', 'hr@acme.com', 'admissions@uni.edu', 'no-reply@acme.com', 'recruitment.office@uni.ac.uk']) assert.ok(isNonSalesInbox(email), email);
  for (const email of ['info@utrechtinc.nl', 'engine@hpi.de', 'hello@acme.com', 'info.sric@utoronto.ca']) assert.equal(isNonSalesInbox(email), false, email);
  const details = extractContactDetails([{ url: 'https://bbk.ac.uk/', text: 'Write to careers@bbk.ac.uk or info@bbk.ac.uk' }], 'bbk.ac.uk');
  assert.deepEqual(details.emails.map((item) => item.value), ['info@bbk.ac.uk']);
});

test('audit: phones are international, completed only from a confirmed country', () => {
  assert.equal(toE164('6175738000', 'US'), '+16175738000');
  assert.equal(toE164('1-617-573-8000', 'US'), '+16175738000');
  assert.equal(toE164('020 7911 5000', 'GB'), '+442079115000');
  assert.equal(toE164('+44 (0)20 7911 5000'), '+442079115000');
  assert.equal(toE164('0044 20 7911 5000'), '+442079115000');
  assert.equal(toE164('030 838 5000', 'DE'), '+49308385000');
  assert.equal(toE164('06 1234 5678', 'IT'), '+390612345678', 'Italian numbers keep their 0');
  assert.equal(toE164('6175738000'), null, 'no country, no guess');
  assert.equal(toE164('617', 'US'), null);
  assert.equal(phoneForExport('6175738000', 'Boston, United States'), '+16175738000', 'older rows: completed from the stored location');
  assert.equal(phoneForExport('020 7911 5000', null, 'westminster.ac.uk'), '+442079115000', 'or from a country web ending');
});

test('audit: older stored contacts are held to the same rules', () => {
  const cleaned = cleanStoredContacts(
    { domain: 'uvic.ca', location: 'Victoria, Canada', contact_routes: [
      { kind: 'careers', value: 'https://www.uvic.ca/faculty-staff/careers', sourceUrl: 'https://www.uvic.ca/' },
      { kind: 'contact_page', value: 'https://www.uvic.ca/innovation/contact', sourceUrl: 'https://www.uvic.ca/' },
    ] },
    { emails: [{ value: 'careers@uvic.ca', sourceUrl: 's' }, { value: 'innovate@uvic.ca', sourceUrl: 's' }], phones: [{ value: '2507216000', sourceUrl: 's' }, { value: '+12507216000', sourceUrl: 's' }] },
  );
  assert.deepEqual(cleaned.routes.map((route) => route.value), ['https://www.uvic.ca/innovation/contact']);
  assert.deepEqual(cleaned.details?.emails.map((item) => item.value), ['innovate@uvic.ca']);
  assert.deepEqual(cleaned.details?.phones.map((item) => item.value), ['+12507216000']);
});

// ---- Phase 1: named decision makers -----------------------------------------------------------

test('people come only from the organisation\'s own pages, with their name and title in a quote on the page', () => {
  const pages = [{ url: 'https://www.uvic.ca/innovation/team', text: 'Our team. Tom West, Director, Innovation Centre, leads the venture program. Mentors include Sara Lee of Acme.' }];
  const people = parseSitePeople({ people: [
    { firstName: 'Tom', lastName: 'West', title: 'Director, Innovation Centre', quote: 'Tom West, Director, Innovation Centre, leads the venture program', sourceUrl: 'https://www.uvic.ca/innovation/team' },
    { firstName: 'Tom', lastName: 'West', title: 'Director, Innovation Centre', quote: 'Tom West, Director, Innovation Centre, leads the venture program' },
    { firstName: 'Ann', lastName: 'Made-Up', title: 'Program Manager', quote: 'Ann Made-Up, Program Manager of the incubator', sourceUrl: 'https://www.uvic.ca/innovation/team' },
    { firstName: 'Tom', lastName: 'West', title: 'Chief Executive Officer', quote: 'Tom West, Director, Innovation Centre, leads the venture program' },
    { firstName: 'info', lastName: 'uvic', title: 'Inbox', quote: 'x' },
  ] }, pages);
  assert.deepEqual(people.map((person) => `${person.firstName} ${person.lastName} · ${person.title}`), ['Tom West · Director, Innovation Centre'],
    'deduplicated; invented names, and a title the quote does not show, are dropped');
  assert.equal(people[0].sourceUrl, 'https://www.uvic.ca/innovation/team');
});

test('team pages are looked for inside the program\'s own section of a larger site', () => {
  const pages = [{ url: 'https://www.uvic.ca/innovation/', links: ['https://www.uvic.ca/about', 'https://www.uvic.ca/innovation/our-team', 'https://www.uvic.ca/innovation/about',
    'https://www.uvic.ca/faculty-staff/careers', 'https://other.org/team', 'https://www.uvic.ca/innovation/kontakt/impressum'] }];
  assert.deepEqual(teamPageLinks(pages, 'uvic.ca', 'https://www.uvic.ca/innovation/'), ['https://www.uvic.ca/innovation/our-team', 'https://www.uvic.ca/innovation/about']);
  assert.deepEqual(teamPageLinks([{ url: 'https://acme.io/', links: ['https://acme.io/about', 'https://acme.io/team'] }], 'acme.io', null), ['https://acme.io/team', 'https://acme.io/about']);
});

test('the right person by title: a university\'s whole staff needs a title that names the program\'s area', () => {
  const staff = [
    { firstName: 'Bob', lastName: 'Grey', position: 'Director of Facilities', email: 'bgrey@bu.edu', confidence: 99, sources: [] },
    { firstName: 'Ana', lastName: 'Ruiz', position: 'Executive Director, Innovate@BU', email: 'aruiz@bu.edu', confidence: 70, sources: [] },
  ];
  const roles = ['Director of Entrepreneurship', 'Incubator Manager', 'Program Director'];
  assert.equal(pickDecisionMaker(staff, roles, { strict: true, organisationName: 'Innovate@BU' })?.email, 'aruiz@bu.edu', 'the program\'s own name counts');
  assert.equal(pickDecisionMaker(staff.slice(0, 1), roles, { strict: true, organisationName: 'Innovate@BU' }), null, '"Director" alone is not enough at a university');
  assert.equal(pickDecisionMaker(staff.slice(0, 1), roles)?.email, 'bgrey@bu.edu', 'small organisations keep the looser rule');
  assert.ok(isPartOfLargerInstitution('bu.edu'));
  assert.ok(isPartOfLargerInstitution('engine.hpi.de'));
  assert.ok(isPartOfLargerInstitution('fu-berlin.de', 'https://www.fu-berlin.de/sites/profund/'));
  assert.equal(isPartOfLargerInstitution('utrechtinc.nl', 'https://utrechtinc.nl/'), false);
  const site = pickSitePeople([
    { firstName: 'Lea', lastName: 'Ng', title: 'Communications Assistant', quote: '', sourceUrl: '' },
    { firstName: 'Tom', lastName: 'West', title: 'Director, Innovation Centre', quote: '', sourceUrl: '' },
  ], roles, 'University of Victoria Innovation Centre');
  assert.deepEqual(site.map((person) => person.lastName), ['West']);
});

test('the email finder answer is used only at the organisation\'s own domain', () => {
  assert.deepEqual(parseEmailFinder({ data: { email: 'TWest21@uvic.ca', linkedin_url: 'https://www.linkedin.com/in/tomwest', sources: [{ uri: 'https://uvic.ca/team' }] } }, 'innovation.uvic.ca'),
    { email: 'twest21@uvic.ca', linkedinUrl: 'https://www.linkedin.com/in/tomwest', sources: ['https://uvic.ca/team'] });
  assert.equal(parseEmailFinder({ data: { email: 'tom@gmail.com' } }, 'uvic.ca'), null);
  assert.equal(parseEmailFinder({ data: { email: null } }, 'uvic.ca'), null);
  assert.equal(parseEmailFinder({ data: { email: 'a@uvic.ca', linkedin_url: 'javascript:alert(1)' } }, 'uvic.ca')?.linkedinUrl, null);
});

// ---- Phase 2: stricter qualification ----------------------------------------------------------

const programSegment = { name: 'University entrepreneurship centres', criteria: [{ id: 'c1', label: 'Runs a startup incubator or accelerator program', mustHave: true }] };

test('the wrong kind of organisation is left out when its own pages show it', () => {
  assert.deepEqual(defaultExcludedKinds(programSegment), ['whole_institution', 'tech_transfer', 'research_facility', 'careers_service', 'admissions']);
  assert.deepEqual(defaultExcludedKinds({ name: 'Independent dental clinics', criteria: [{ id: 'c1', label: 'Independent clinic', mustHave: true }] }), [], 'other segments keep every kind');
  assert.equal(excludedByKind('tech_transfer', true, programSegment, { domain: 'uic.edu', programUrl: 'https://otm.uic.edu/' }), true, 'UIC licensing office');
  assert.equal(excludedByKind('tech_transfer', false, programSegment, { domain: 'uic.edu' }), false, 'a judgement without a quote on the page proves nothing');
  assert.equal(excludedByKind('whole_institution', false, programSegment, { domain: 'ucl.ac.uk', programUrl: null }), true, 'a university reached only through its homepage');
  assert.equal(excludedByKind('whole_institution', false, programSegment, { domain: 'ucl.ac.uk', programUrl: 'https://www.ucl.ac.uk/enterprise/' }), false, 'a program page inside it is evidence of a program');
  assert.equal(excludedByKind('program', true, programSegment, { domain: 'bu.edu' }), false);
  assert.equal(excludedByKind('tech_transfer', true, { ...programSegment, excludedKinds: ['admissions'] }, { domain: 'uic.edu' }), false, 'the segment\'s own list wins');
  assert.deepEqual(parseSegments({ segments: [{ name: 'Programs', criteria: ['Runs a program'], excludedKinds: ['tech_transfer', 'nonsense'] }] })[0].excludedKinds, ['tech_transfer']);
});

test('scores spread: verified fit, a specific page, a contact route, news and a named person all count', () => {
  const criteria2: SegmentCriterion[] = [{ id: 'c1', label: 'a', mustHave: true }, { id: 'c2', label: 'b', mustHave: true }, { id: 'c3', label: 'c', mustHave: false }];
  const all = [verdict('c1', 'met'), verdict('c2', 'met'), verdict('c3', 'met')];
  const base = { verdicts: all, criteria: criteria2, partOfLarger: false, specificPage: false, hasContactRoute: false };
  const scores = [
    prospectScore({ ...base, verdicts: [verdict('c1', 'met'), verdict('c2', 'unknown')] }),
    prospectScore({ ...base, partOfLarger: true }),
    prospectScore(base),
    prospectScore({ ...base, hasContactRoute: true }),
    prospectScore({ ...base, hasContactRoute: true, signals: 1, people: 1 }),
  ];
  assert.deepEqual(scores, [...scores].sort((a, b) => a - b), `scores rise with each signal: ${scores.join(', ')}`);
  assert.equal(new Set(scores).size, scores.length, 'no ties between these');
  assert.ok(prospectScore({ ...base, partOfLarger: true }) < prospectScore({ ...base, partOfLarger: true, specificPage: true }), 'a program page beats an institution homepage');
});

test('the same organisation under two addresses is one lead; two programs of one university stay two', () => {
  assert.ok(sameOrganisation({ name: 'Imperial Enterprise Lab', domain: 'enterpriselab.imperial.ac.uk' }, { name: 'Imperial Enterprise', domain: 'imperial.ac.uk' }));
  assert.ok(sameOrganisation({ name: 'Imperial Enterprise Lab', domain: 'imperialenterpriselab.com' }, { name: 'Imperial Enterprise', domain: 'imperial.ac.uk' }), 'the audited pair, on unrelated addresses');
  assert.equal(sameOrganisation({ name: 'Startup Hub', domain: 'startuphub.de' }, { name: 'Startup Hub Berlin', domain: 'shb.berlin' }), false, 'a short, generic name on another address is not enough');
  assert.ok(sameOrganisation({ name: 'HTW Berlin Startup', domain: 'startup.htw-berlin.de' }, { name: 'Startup HTW Berlin', domain: 'htw-berlin.de' }));
  assert.equal(sameOrganisation({ name: 'University of Toronto Entrepreneurship', domain: 'entrepreneurs.utoronto.ca' }, { name: 'SICIEEIL (U of T Scarborough)', domain: 'utsc.utoronto.ca' }), false);
  assert.equal(sameOrganisation({ name: 'DE:HIVE Game Hub', domain: 'dehive.htw-berlin.de' }, { name: 'HTW Berlin Startup', domain: 'startup.htw-berlin.de' }), false);
  assert.equal(sameOrganisation({ name: 'Acme', domain: 'acme.com' }, { name: 'Acme', domain: 'acme.io' }), false, 'different main domains are different organisations');
});

test('location in parts: city, region and the country as a code', () => {
  assert.deepEqual(locationParts('Boston, United States', null), { city: 'Boston', region: null, countryCode: 'US' });
  assert.deepEqual(locationParts('Seattle, Washington, USA', 'US'), { city: 'Seattle', region: 'Washington', countryCode: 'US' });
  assert.deepEqual(locationParts('Chicago, IL', 'US'), { city: 'Chicago', region: 'IL', countryCode: 'US' });
  assert.deepEqual(locationParts(null, 'DE'), { city: null, region: null, countryCode: 'DE' });
});

// ---- Phase 3: outreach drafts -----------------------------------------------------------------

test('drafts greet the person or use a greeting that needs no name, and a person signs them', () => {
  const signature = signatureFor({ fullName: 'Javier Alonso', founderRole: 'founder' }, 'Creatives Takeover');
  assert.equal(signature, 'Javier Alonso, Founder\nCreatives Takeover');
  assert.equal(signatureFor({}, 'Creatives Takeover'), 'Creatives Takeover', 'no name on the profile: the business only');
  assert.equal(finishDraft('Hi {{first_name}}, short note.\n\nWould a call help?', { firstName: 'Tom', language: 'en', signature }),
    'Hi Tom, short note.\n\nWould a call help?\n\nJavier Alonso, Founder\nCreatives Takeover');
  assert.equal(finishDraft('Hi First Name,\n\nShort note.', { language: 'en', signature }), 'Hi there,\n\nShort note.\n\nJavier Alonso, Founder\nCreatives Takeover', 'the audit\'s "Hi First Name,"');
  assert.equal(finishDraft('Hallo {{first_name}},\n\nKurz.', { language: 'de' }), 'Guten Tag,\n\nKurz.', 'German with no name: Guten Tag');
  assert.equal(finishDraft('Hi Tom,\n\nNote.\n\nJavier Alonso, Founder\nCreatives Takeover', { firstName: 'Tom', signature }), 'Hi Tom,\n\nNote.\n\nJavier Alonso, Founder\nCreatives Takeover', 'the signature is not added twice');
  assert.equal(greetingFor('nl', 'Anna'), 'Beste Anna,');
  assert.match(registerFor('de'), /Sie/);
});

test('a draft that cannot be sent as written is rejected', () => {
  assert.deepEqual(draftProblems({ subject: 'Hi', body: 'Hi {{first_name}}, hello' }), ['placeholder']);
  assert.deepEqual(draftProblems({ subject: 'Hi', body: 'Hi [Name], hello' }), ['placeholder']);
  assert.deepEqual(draftProblems({ subject: 'Hi', body: 'Hi there, see https://a.com and https://b.com' }), ['more than one link']);
  assert.deepEqual(draftProblems({ subject: 'Hi', body: Array.from({ length: 140 }, () => 'word').join(' ') }), ['too long']);
  assert.deepEqual(draftProblems({ subject: 'Fewer no-shows', body: 'Hi Amy, short and clear. Worth a 15-minute call?' }), []);
});

// ---- Phase 4: the founder's already-contacted list ----------------------------------------------

test('an Instantly or CRM export becomes domains and addresses research never proposes again', () => {
  const csv = [
    'Email,First Name,Company,Website,LinkedIn',
    'davekwok@yorku.ca,Dave,YSpace,https://yspace.yorku.ca,https://www.linkedin.com/in/dave',
    'someone@gmail.com,Sam,Freelance,,',
    '"ana@uic.edu","Ana","UIC","www.uic.edu/innovation",""',
    'DAVEKWOK@yorku.ca,Dave,YSpace,yorku.ca,',
  ].join('\n');
  const entries = parseContactedList(csv);
  const domains = entries.filter((entry) => entry.kind === 'domain').map((entry) => entry.value).sort();
  const emails = entries.filter((entry) => entry.kind === 'email').map((entry) => entry.value).sort();
  assert.deepEqual(emails, ['ana@uic.edu', 'davekwok@yorku.ca', 'someone@gmail.com']);
  assert.deepEqual(domains, ['uic.edu', 'yorku.ca'], 'main domains only; webmail and LinkedIn are never organisations');
  assert.ok(isExcludedDomain('yspace.yorku.ca', domains), 'every program at an institution already contacted is left out');
  assert.ok(isExcludedDomain('otm.uic.edu', domains));
  assert.equal(isExcludedDomain('utrechtinc.nl', domains), false);
  assert.deepEqual(parseContactedList('no emails or websites here, just 3.14 and e.g. notes'), []);
});

test('the already-contacted list is private to each founder and capped', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261201020000_gtm_contacted_list.sql', import.meta.url), 'utf8');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /FOR SELECT TO authenticated USING \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /FOR INSERT TO authenticated WITH CHECK \(user_id = auth\.uid\(\)\)/);
  assert.match(sql, /REVOKE ALL ON public\.gtm_contacted FROM anon, authenticated;/);
  assert.match(sql, /REFERENCES auth\.users\(id\) ON DELETE CASCADE/, 'removed with the account');
  assert.match(sql, />= 20000/);
});

// ---- Phase 6: measuring list quality -----------------------------------------------------------

test('list quality is measured the way the audit did, and the cleaning rules move every number the right way', () => {
  // Rows shaped like the audited export: shared inboxes, careers pages, local phones, a duplicate, a placeholder draft.
  const draft = { subject: 'Hi', body: 'Hi {{first_name}},\nNote.', variant_b_subject: null, variant_b_body: null, chosen_variant: 'a' as const, language: 'en' };
  const rows: ExportSource[] = [
    { name: 'Imperial Enterprise Lab', domain: 'enterpriselab.imperial.ac.uk', fit_tier: 'B', fit_score: 83, criteria: [], location: 'London, United Kingdom', contact: null,
      contact_details: { emails: [], phones: [{ value: '02075895111', sourceUrl: 's' }] }, contact_routes: [{ kind: 'careers', value: 'https://www.imperial.ac.uk/jobs', sourceUrl: 's' }], draft },
    { name: 'Imperial Enterprise', domain: 'imperial.ac.uk', fit_tier: 'B', fit_score: 68, criteria: [], location: 'London, United Kingdom', contact: null,
      contact_details: { emails: [{ value: 'careers@imperial.ac.uk', sourceUrl: 's' }], phones: [] }, contact_routes: [], draft: null },
    { name: 'University of Victoria Innovation Centre', domain: 'uvic.ca', fit_tier: 'A', fit_score: 85, criteria: [], location: 'Victoria, Canada', contact: null,
      people: [{ firstName: 'Tom', lastName: 'West', title: 'Director', quote: '', sourceUrl: '' }],
      contact_details: { emails: [{ value: 'innovate@uvic.ca', sourceUrl: 's' }], phones: [{ value: '2507216000', sourceUrl: 's' }] }, contact_routes: [], draft },
  ];
  const before = leadQuality(rows.map((row) => exportLeadFrom(row, 'New')));
  assert.equal(before.badRoutes, 1);
  assert.equal(before.localPhones, 2);
  assert.equal(before.duplicates, 1);
  assert.equal(before.named, 1);
  // The app loads rows through cleanStoredContacts and personalises drafts before export.
  const after = leadQuality(rows.map((row) => {
    const cleaned = cleanStoredContacts(row as never, row.contact_details);
    return exportLeadFrom({ ...row, contact_routes: cleaned.routes, contact_details: cleaned.details }, 'New');
  }));
  assert.equal(after.badRoutes, 0, 'careers pages gone');
  assert.equal(after.localPhones, 0, 'phones international');
  assert.equal(after.placeholderDrafts, 0, 'no placeholder reaches the export');
  assert.equal(after.sharedInboxOnly, 0, 'careers@ is not a contact route');
  assert.equal(after.duplicates, 1, 'stored duplicates are still counted, so the report stays honest; new searches merge them');
});

test('audit: "Why it fits" exports every confirmed reason with its proof, not "+2 more"', () => {
  const text = whyItFitsText([
    verdict('c1', 'met', 'Offers student startup incubation', 'https://x.nl/'), verdict('c2', 'unknown'), verdict('c3', 'met', 'cohorts of 12 teams', 'https://x.nl/'),
  ]);
  assert.equal(text, 'c1: “Offers student startup incubation”; c3: “cohorts of 12 teams”');
  assert.doesNotMatch(text, /more/);
});

test('the crawler picks useful internal pages and honours robots.txt', () => {
  const links = extractLinks('<a href="/about">About</a><a href="/pricing#plans">Pricing</a><a href="https://other.com/about">x</a><a href="/blog/2026/01/post">post</a><a href="/logo.png">x</a><a href="mailto:a@b.com">mail</a>', 'https://www.smiles.co.uk/');
  assert.deepEqual(links, ['https://www.smiles.co.uk/about', 'https://www.smiles.co.uk/pricing', 'https://other.com/about', 'https://www.smiles.co.uk/blog/2026/01/post', 'https://www.smiles.co.uk/logo.png']);
  assert.deepEqual(pickInternalPages(links, 'https://www.smiles.co.uk/', 4), ['https://www.smiles.co.uk/about', 'https://www.smiles.co.uk/pricing']);
  // A group naming our agent replaces the `*` group (RFC 9309).
  assert.deepEqual(parseRobotsDisallow('User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nDisallow: /private\nDisallow:\n# x\nUser-agent: CreativesTakeoverResearch\nDisallow: /'), ['/']);
  assert.deepEqual(parseRobotsDisallow('User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nDisallow: /private\nDisallow:'), ['/private']);
});

test('robots.txt wildcards are honoured as patterns, not as "block everything" (2026-11-16: Oxford, TU Delft read as blocked)', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /*?\nDisallow: /*.pdf$\nDisallow: /admin/\nAllow: /admin/public\n\nUser-agent: AhrefsBot\nUser-agent: SemrushBot\nDisallow: /');
  assert.equal(robotsAllows('/', rules), true, 'the homepage is readable');
  assert.equal(robotsAllows('/entrepreneurship/programs', rules), true);
  assert.equal(robotsAllows('/search?q=x', rules), false, 'query strings are disallowed');
  assert.equal(robotsAllows('/files/brochure.pdf', rules), false);
  assert.equal(robotsAllows('/files/brochure.pdf.html', rules), true, '$ anchors the end');
  assert.equal(robotsAllows('/admin/settings', rules), false);
  assert.equal(robotsAllows('/admin/public/page', rules), true, 'the longer Allow wins');
  assert.equal(robotsAllows('/anything', parseRobots('User-agent: *\nDisallow: /')), false);
  assert.equal(robotsAllows('/anything', parseRobots('')), true);
});

test('a start page deep inside a large site keeps the reading within that section', () => {
  const links = ['https://www.uni.edu/about', 'https://www.uni.edu/entrepreneurship/about', 'https://www.uni.edu/entrepreneurship/programs', 'https://www.uni.edu/admissions', 'https://www.uni.edu/entrepreneurship/contact'];
  const picked = pickInternalPages(links, 'https://www.uni.edu/entrepreneurship/', 3);
  assert.deepEqual(picked.sort(), ['https://www.uni.edu/entrepreneurship/about', 'https://www.uni.edu/entrepreneurship/contact', 'https://www.uni.edu/entrepreneurship/programs']);
});

test('main domains for contact lookups, and model lists in any shape', () => {
  assert.equal(registrableDomain('innovate.umd.edu'), 'umd.edu');
  assert.equal(registrableDomain('cs.ox.ac.uk'), 'ox.ac.uk');
  assert.equal(registrableDomain('www.smiles.co.uk'), 'smiles.co.uk');
  assert.equal(registrableDomain('acme.com'), 'acme.com');
  assert.deepEqual(listFrom([1, 2], 'companies'), [1, 2]);
  assert.deepEqual(listFrom({ organisations: [1] }, 'companies', 'organisations'), [1]);
  assert.deepEqual(listFrom({ other: 1 }, 'companies'), []);
  const candidates = parseCandidates([{ name: 'Startup Centre', domain: 'uni.edu', url: 'https://www.uni.edu/startups', evidence: 'the startup centre of the university' }], '');
  assert.equal(candidates[0].url, 'https://www.uni.edu/startups');
  assert.deepEqual(dedupeCandidates([{ ...candidates[0] }, { name: 'Other', domain: 'other-co.com', foundVia: '', url: 'https://elsewhere.com/x' }], []).map((candidate) => candidate.url), ['https://www.uni.edu/startups', undefined], 'a page on another site is not kept');
  const people = parseDomainSearchPeople({ data: { emails: [{ value: 'ana@umd.edu', type: 'personal', first_name: 'Ana', position: 'Director' }] } }, 'innovate.umd.edu');
  assert.equal(people.length, 1, 'staff of a subdomain write from the main domain');
});

// ---- A whole run through the real step handlers (network mocked) ------------------------------

type Row = Record<string, any>;

const html = (title: string, body: string, links: string[] = []) =>
  `<html><head><title>${title}</title></head><body><p>${body}</p>${links.map((link) => `<a href="${link}">x</a>`).join('')}</body></html>`;

const SITES: Record<string, string> = {
  'https://brightsmile.app/': html('BrightSmile', 'BrightSmile is online booking software for independent dental clinics. It cuts no-shows with reminders.', ['/pricing']),
  'https://brightsmile.app/pricing': html('Pricing', 'Plans from £49 a month per clinic.'),
  'https://toplist.example/': html('Top dental clinics in Leeds', 'The best independent clinics in Leeds.', ['https://smilesleeds.co.uk/', 'https://gentledental.co.uk/', 'https://megadental.com/']),
  'https://smilesleeds.co.uk/': html('Smiles Leeds', 'Smiles is an independent dental clinic in Leeds, United Kingdom. Book your appointment online any time. Contact hello@smilesleeds.co.uk', ['/contact', '/our-team']),
  'https://smilesleeds.co.uk/our-team': html('Our team', 'Meet the team. Amy Hart, Practice Manager, runs bookings and the front desk. Tom Reed, Dental Nurse, has been with us since 2019.'),
  'https://gentledental.co.uk/': html('Gentle Dental', 'Gentle Dental is an independent dental clinic run by Dr Shah. Family dentistry in a calm setting.'),
  'https://fakeclaims.co.uk/': html('Fake Claims Dental', 'A dental practice. Opening hours Monday to Friday.'),
  'https://megadental.com/': html('MegaDental Group', 'MegaDental is a corporate group operating 400 practices across Europe.'),
};

function mockNetwork(prompts: string[] = []) {
  const original = { fetch: globalThis.fetch, Deno: (globalThis as any).Deno };
  (globalThis as any).Deno = { env: { get: (name: string) => ({ GEMINI_API_KEY: 'test', TAVILY_API_KEY: 'test' } as Row)[name] }, resolveDns: async () => ['93.184.216.34'] };
  const llm = (body: string) => {
    if (body.includes('describe a startup')) return { name: 'BrightSmile', offering: { text: 'Online booking software for dental clinics', sourceUrl: 'https://brightsmile.app/' }, audience: { text: 'Independent dental clinics', sourceUrl: 'https://brightsmile.app/' }, valueProposition: { text: 'Fewer no-shows', sourceUrl: 'https://brightsmile.app/' }, industry: 'Dental software', geography: 'United Kingdom', languages: ['en'], proof: [], contextNotes: [] };
    if (body.includes('similar product to the same buyers')) return { competitors: [{ name: 'Rival', domain: 'rivalbook.com', why: 'Same buyers' }, { name: 'Invented', domain: 'invented-rival.com' }, { name: 'LinkedIn', domain: 'linkedin.com' }] };
    if (body.includes('who a startup should contact first')) return { segments: [{ name: 'Independent UK dental clinics', pain: 'Lost revenue from no-shows', criteria: [{ label: 'Independent dental clinic', mustHave: true }, { label: 'Based in the UK', mustHave: true }, { label: 'Treats patients in person', mustHave: true }, { label: 'Offers online booking', mustHave: false }], geography: 'United Kingdom', roles: ['Practice manager'], examples: ['Single-site family practices'] }] };
    if (body.includes('Write web search queries')) return { queries: ['independent dental clinic Leeds', 'dental practice Leeds online booking', 'top dental clinics Leeds', 'family dentist Leeds', 'q5', 'q6'] };
    if (body.includes('found too few matching organisations')) return { queries: ['independent dentist Bradford', 'dental practice association Yorkshire members'] };
    if (body.includes('extract organisations that are themselves')) {
      const evidence = 'The best independent clinics in Leeds';
      return { companies: [{ name: 'Smiles Leeds', domain: 'smilesleeds.co.uk', evidence }, { name: 'Gentle Dental', domain: 'gentledental.co.uk', evidence },
        { name: 'Fake Claims', domain: 'fakeclaims.co.uk', evidence }, { name: 'MegaDental', domain: 'megadental.com', evidence }, { name: 'Rival', domain: 'rivalbook.com', evidence },
        { name: 'Guessed', domain: 'guessed-clinic.co.uk', evidence }, { name: 'Blocked Clinic', domain: 'blockedclinic.co.uk', evidence },
        { name: 'Bank Mentioned In Article', domain: 'toplist.example', evidence: 'a bank that sponsors this list of clinics' }] };
    }
    if (body.includes('check companies against a founder')) return { companies: [
      { domain: 'smilesleeds.co.uk', name: 'Smiles Leeds', description: 'Independent clinic', location: 'Leeds, United Kingdom', verdicts: [
        { criterionId: 'c1', verdict: 'met', quote: 'Smiles is an independent dental clinic in Leeds', sourceUrl: 'https://smilesleeds.co.uk/' },
        { criterionId: 'c2', verdict: 'met', quote: 'dental clinic in Leeds, United Kingdom', sourceUrl: 'https://smilesleeds.co.uk/' },
        { criterionId: 'c3', verdict: 'met', quote: 'Book your appointment online any time', sourceUrl: 'https://smilesleeds.co.uk/' }] },
      { domain: 'gentledental.co.uk', name: 'Gentle Dental', location: '', verdicts: [
        { criterionId: 'c1', verdict: 'met', quote: 'Gentle Dental is an independent dental clinic', sourceUrl: 'https://gentledental.co.uk/' },
        { criterionId: 'c2', verdict: 'unknown' }] },
      { domain: 'fakeclaims.co.uk', name: 'Fake Claims', verdicts: [
        { criterionId: 'c1', verdict: 'met', quote: 'proudly independent since 1985 and family owned', sourceUrl: 'https://fakeclaims.co.uk/' },
        { criterionId: 'c2', verdict: 'met', quote: 'located in central Manchester, England', sourceUrl: 'https://fakeclaims.co.uk/' }] },
      { domain: 'megadental.com', name: 'MegaDental', verdicts: [{ criterionId: 'c1', verdict: 'not_met', quote: 'a corporate group operating 400 practices', sourceUrl: 'https://megadental.com/' }] },
    ] };
    if (body.includes('first email from a founder')) {
      const ids = [...body.matchAll(/id: (id-\d+)/g)].map((match) => match[1]);
      return { drafts: ids.map((id) => ({ prospectId: id,
        a: { subject: 'Fewer no-shows', body: 'Hi {{first_name}}, I saw you take bookings online. BrightSmile helps independent clinics cut no-shows with reminders. Open to a 15-minute call next week?' },
        b: { subject: 'Empty chairs?', body: 'Hi {{first_name}}, most independent clinics lose a few slots a week to no-shows. BrightSmile fills them with reminders. Worth a 15-minute call?' } })) };
    }
    if (body.includes('list the people who work there')) {
      const ids = [...body.matchAll(/### id: (id-\d+) — [^(]+\((smilesleeds\.co\.uk)\)/g)].map((match) => match[1]);
      return { companies: ids.map((id) => ({ id, people: [
        { firstName: 'Amy', lastName: 'Hart', title: 'Practice Manager', quote: 'Amy Hart, Practice Manager, runs bookings and the front desk', sourceUrl: 'https://smilesleeds.co.uk/our-team' },
        { firstName: 'Jane', lastName: 'Invented', title: 'Owner', quote: 'Jane Invented, Owner of the clinic', sourceUrl: 'https://smilesleeds.co.uk/our-team' },
      ] })) };
    }
    if (body.includes('recent events about that exact company')) {
      const ids = [...body.matchAll(/### id: (id-\d+)/g)].map((match) => match[1]);
      return { companies: ids.map((id) => ({ id, signals: [
        { kind: 'hiring', text: 'Hiring a receptionist to manage bookings', date: new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10), sourceUrl: 'https://news.example/hiring' },
        { kind: 'funding', text: 'Raised money in 2023', date: '2023-03-01', sourceUrl: 'https://news.example/hiring' },
        { kind: 'launch', text: 'An invented launch', date: '2026-09-01', sourceUrl: 'https://made-up.example/' },
      ] })) };
    }
    throw new Error(`Unexpected model call: ${body.slice(0, 120)}`);
  };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('generativelanguage.googleapis.com')) {
      prompts.push(String(init?.body ?? ''));
      const text = JSON.stringify(llm(String(init?.body ?? '')));
      return Response.json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 } });
    }
    if (url.includes('api.tavily.com')) {
      const query = JSON.parse(String(init?.body)).query as string;
      if (query.includes('hiring OR funding')) return Response.json({ results: [{ url: 'https://news.example/hiring', title: 'Clinic hiring', content: 'October 2026' }] });
      const results = query.includes('alternatives') || query.includes('companies for')
        ? [{ url: 'https://rivalbook.com/', title: 'RivalBook', content: 'Dental booking' }, { url: 'https://www.linkedin.com/company/x', title: 'x' }]
        : [{ url: 'https://toplist.example/', title: 'Top dental clinics in Leeds', content: 'list' }, { url: 'https://smilesleeds.co.uk/', title: 'Smiles Leeds' },
          { url: 'https://fakeclaims.co.uk/', title: 'Fake Claims Dental' }, { url: 'https://blockedclinic.co.uk/', title: 'Blocked Clinic' }, { url: 'https://rivalbook.com/', title: 'RivalBook' }];
      return Response.json({ results });
    }
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    if (url.startsWith('https://blockedclinic.co.uk')) return new Response('Forbidden', { status: 403 });
    const page = SITES[url];
    return page ? new Response(page, { headers: { 'content-type': 'text/html' } }) : new Response('Not found', { status: 404 });
  }) as typeof fetch;
  return () => { globalThis.fetch = original.fetch; (globalThis as any).Deno = original.Deno; };
}

const drive = (db: ResearchDb, run: Row, first: string, logs: string[]) => driveResearchRun(db, run, first, logs, (current) => {
  // The founder confirms the first proposed segment.
  assert.equal(current.segments.length, 1);
  return current.segments[0];
});

const baseRun = (extra: Row = {}): Row => ({ id: 'run-1', user_id: 'founder', project_id: 'project-1', status: 'analyzing', input: { websiteUrl: 'brightsmile.app' },
  business_profile: null, competitors: [], segments: [], selected_segment: null, target_count: 20, counts: {}, reservation_id: 'hold-1', gifted: false,
  kind: 'initial', parent_run_id: null, seed_domains: [], cohort_id: null, auto_refresh: false, ...extra });

test('a full research run: evidence-backed prospects, honest tiers, drafts, and a charge for what was delivered', async () => {
  const prompts: string[] = [];
  const restore = mockNetwork(prompts);
  try {
    const db = new ResearchDb();
    const run = baseRun();
    db.tables.gtm_research_runs.push(run);
    const logs: string[] = [];
    await drive(db, run, 'read_site', logs);

    assert.equal(run.business_profile.name, 'BrightSmile');
    assert.deepEqual(run.competitors.map((competitor: Row) => competitor.domain), ['rivalbook.com'], 'invented and platform competitors dropped');

    const prospects = db.tables.gtm_prospect_companies;
    const byDomain = Object.fromEntries(prospects.map((prospect) => [prospect.domain, prospect]));
    assert.ok(!byDomain['rivalbook.com'], 'a competitor is never a prospect');
    assert.ok(!byDomain['guessed-clinic.co.uk'], 'a domain not seen in results or links is never used');
    assert.ok(!byDomain['megadental.com'], 'a company that contradicts a must-have is excluded');
    assert.equal(byDomain['smilesleeds.co.uk'].fit_tier, 'A');
    // "Based in the UK" became the Where filter: GB, confirmed by the .co.uk address.
    assert.deepEqual(run.selected_segment.countries, ['GB']);
    assert.ok(!run.selected_segment.criteria.some((criterion: Row) => /based in/i.test(criterion.label)), 'location is not a criterion');
    const where = byDomain['smilesleeds.co.uk'].criteria.find((item: Row) => item.criterionId === 'where');
    assert.equal(where?.verdict, 'met');
    assert.deepEqual(byDomain['smilesleeds.co.uk'].contact_routes.map((route: Row) => route.value), ['https://smilesleeds.co.uk/contact']);
    assert.deepEqual(byDomain['smilesleeds.co.uk'].contact_details.emails.map((item: Row) => item.value), ['hello@smilesleeds.co.uk'], 'the published inbox is kept apart, for plans that include it');
    assert.equal(byDomain['gentledental.co.uk'].fit_tier, 'B');
    assert.ok(!byDomain['fakeclaims.co.uk'], 'quotes that are not on the page prove nothing, so it does not qualify');

    // Discovery: every organisation found is checked (none skipped between
    // batches), picks without a phrase from the results are dropped, and one
    // wider round runs when the first plan finds too few, within the cap.
    const steps = db.tables.gtm_research_steps.filter((step) => step.run_id === run.id);
    const discovered = steps.filter((step) => step.key === 'discover_companies').flatMap((step) => (step.detail.candidates ?? []).map((candidate: Row) => candidate.domain));
    const checked = steps.filter((step) => step.key === 'qualify_companies').flatMap((step) => step.detail.checked ?? []);
    assert.deepEqual([...checked].sort(), [...discovered].sort(), 'each candidate is checked exactly once');
    assert.ok(!discovered.includes('toplist.example'), 'a pick whose evidence is not in the results is dropped');
    assert.ok(steps.some((step) => step.detail.replanned === true), 'a wider round was tried');
    assert.ok(run.counts.searches <= 16, `searches stay within the cap (${run.counts.searches})`);
    assert.equal(byDomain['blockedclinic.co.uk'].fit_tier, 'C');
    assert.equal(byDomain['blockedclinic.co.uk'].blocked, true);

    const drafted = db.tables.gtm_outreach_drafts.map((draft) => prospects.find((prospect) => prospect.id === draft.prospect_id)?.domain).sort();
    assert.deepEqual(drafted, ['gentledental.co.uk', 'smilesleeds.co.uk'], 'drafts only for strong and good fits');
    assert.ok(db.tables.gtm_outreach_drafts.every((draft) => draft.variant_b_body && draft.variant_b_subject === 'Empty chairs?'), 'each draft has a second version');

    // Recent news: only the dated, in-year item whose link was in the search results.
    assert.deepEqual(byDomain['smilesleeds.co.uk'].signals.map((signal: Row) => signal.kind), ['hiring']);
    assert.equal(byDomain['blockedclinic.co.uk'].signals, undefined, 'possible fits are not looked up');
    const draftPrompt = prompts.find((prompt) => prompt.includes('first email from a founder')) ?? '';
    assert.match(draftPrompt, /recent news: \d{4}-\d{2}-\d{2}: Hiring a receptionist/, 'drafts can use the news');

    // The people to contact come from the organisation's own team page, proven by the quote.
    assert.deepEqual(byDomain['smilesleeds.co.uk'].people.map((person: Row) => `${person.firstName} ${person.lastName} · ${person.title}`), ['Amy Hart · Practice Manager'],
      'a name that is not on the page is dropped');
    assert.equal(byDomain['smilesleeds.co.uk'].people[0].sourceUrl, 'https://smilesleeds.co.uk/our-team');
    assert.ok(logs.some((line) => line.startsWith('find_people: Found the people to contact at 1 of 2')), logs.join('\n'));

    // Drafts greet the named person, use a greeting that needs no name otherwise, and are signed.
    const draftFor = (domain: string) => db.tables.gtm_outreach_drafts.find((draft) => draft.prospect_id === byDomain[domain].id);
    assert.match(draftFor('smilesleeds.co.uk').body, /^Hi Amy, I saw you take bookings online/);
    assert.match(draftFor('gentledental.co.uk').body, /^Hi there, I saw you take bookings online/);
    assert.ok(db.tables.gtm_outreach_drafts.every((draft) => !/\{\{|first name/i.test(`${draft.body}${draft.variant_b_body}`)), 'no placeholder is ever saved');
    assert.ok(db.tables.gtm_outreach_drafts.every((draft) => draft.body.endsWith('BrightSmile')), 'signed');
    assert.match(draftPrompt, /reader: Amy Hart, Practice Manager/, 'the draft is written to the person on their team page');

    const capture = db.rpcCalls.find((call) => call.name === 'finalize_credit_reservation_v1');
    assert.equal(capture?.args.p_charge, 2, 'two qualified companies cost 2 of the 10 held credits');
    assert.equal(run.status, 'partial');
    assert.equal(run.credits_charged, 2);
    assert.ok(db.tables.provider_spend_ledger.length > 5, 'every search and model call is in the spend ledger');
    assert.ok(logs.some((line) => /Checked \d+ websites · 2 match your criteria/.test(line)), logs.join('\n'));
    assert.ok(logs.some((line) => line.startsWith('find_signals: Found recent news for 2 of 2')), logs.join('\n'));

    // ---- A follow-up on the same search learns from the founder's rejections ----
    const gentle = byDomain['gentledental.co.uk'];
    Object.assign(gentle, { status: 'dismissed', feedback: { reason: 'Too big', at: new Date().toISOString() } });
    const more = baseRun({ id: 'run-2', kind: 'more', parent_run_id: 'run-1', status: 'queued', target_count: 10, reservation_id: 'hold-2',
      business_profile: run.business_profile, competitors: run.competitors, segments: run.segments, selected_segment: run.selected_segment, counts: { ownDomain: 'brightsmile.app' } });
    db.tables.gtm_research_runs.push(more);
    prompts.length = 0;
    const moreLogs: string[] = [];
    await drive(db, more, 'discover_companies', moreLogs);
    const planPrompt = prompts.find((prompt) => prompt.includes('Write web search queries')) ?? '';
    assert.match(planPrompt, /Gentle Dental \(gentledental\.co\.uk\): Too big/, 'rejections with a reason reach the next search');
    assert.equal(db.tables.gtm_prospect_companies.filter((prospect) => prospect.run_id === 'run-2').length, 0, 'companies already in the list are not found again');
    const followUpCharge = db.rpcCalls.filter((call) => call.name === 'finalize_credit_reservation_v1').at(-1);
    assert.equal(followUpCharge?.args.p_reservation_id, 'hold-2');
    assert.equal(followUpCharge?.args.p_charge, 0, 'nothing new found, nothing charged');
    assert.equal(more.status, 'failed');
    assert.equal(more.error_code, 'NO_MATCHES');

    // A weekly check that finds nothing new is a normal week, not a failure, and sends no notification.
    const { finalizeRun, notifyRunFinished } = await import('../supabase/functions/_shared/gtm-research-pipeline.ts');
    const refresh = baseRun({ id: 'run-3', kind: 'refresh', parent_run_id: 'run-1', status: 'running', reservation_id: null, selected_segment: run.selected_segment });
    const quiet = await finalizeRun(db as never, refresh as never);
    assert.equal(quiet.runPatch?.status, 'completed');
    assert.equal(quiet.runPatch?.error_code, undefined);
    await notifyRunFinished(db as never, refresh as never, quiet.runPatch ?? {});
    assert.equal(db.tables.community_notifications.length, 0);
    await notifyRunFinished(db as never, run as never, { counts: { qualified: 2 } });
    assert.equal(db.tables.community_notifications[0].notification_type, 'customer_research_ready');
    assert.match(db.tables.community_notifications[0].metadata.message, /^2 companies are ready to contact for Independent UK dental clinics$/);
  } finally { restore(); }
});

test('the migration keeps credits and research safe: holds are service-only and founders edit only their own decisions', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261115120000_gtm_research_agent.sql', import.meta.url), 'utf8');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.reserve_credits_v1[^;]+FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.finalize_credit_reservation_v1[^;]+FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /IF COALESCE\(v_balance, 0\) \+ COALESCE\(v_quota, 0\) < p_amount THEN/, 'a hold needs the full price');
  assert.match(sql, /v_charge := LEAST\(GREATEST\(COALESCE\(p_charge, 0\), 0\), v_reservation\.held_amount\)/, 'never charges more than held');
  assert.match(sql, /GRANT UPDATE \(status, feedback, pipeline_entry_id, updated_at\) ON public\.gtm_prospect_companies TO authenticated/);
  assert.match(sql, /GRANT UPDATE \(subject, body, status, edited, updated_at\) ON public\.gtm_outreach_drafts TO authenticated/);
  assert.match(sql, /REVOKE ALL ON public\.gtm_domain_cache, public\.gtm_suppressions, public\.provider_spend_ledger FROM authenticated/);
  assert.match(sql, /user_id UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/, 'account deletion removes research');
  assert.match(sql, /cron\.schedule\('gtm-research-sweeper'/);
});

// ---- Phases B and C: follow-up runs, feedback, news, contacts, A/B ----------------------------

test('follow-up runs: +10 companies costs half a credit each up to 5, the re-run is free, nothing found costs nothing', () => {
  assert.deepEqual([0, 1, 3, 9, 10, 25].map(creditsForFollowUp), [0, 1, 2, 5, 5, 5]);
  assert.deepEqual(runPrice('initial'), { feature: 'GTM_RESEARCH_RUN', credits: 10 });
  assert.deepEqual(runPrice('more'), { feature: 'GTM_RESEARCH_MORE', credits: 5 });
  assert.deepEqual(runPrice('refresh'), { feature: 'GTM_RESEARCH_MORE', credits: 5 });
  assert.deepEqual(runPrice('rerun'), { feature: null, credits: 0 });
  assert.equal(chargeForRun('initial', 12), 10);
  assert.equal(chargeForRun('similar', 4), 2);
  assert.equal(chargeForRun('rerun', 20), 0);
});

test('the free re-run needs half of the good matches rejected with a reason, once', () => {
  const fit = (status: string, reason?: string) => ({ fit_tier: 'A' as const, status, feedback: reason ? { reason } : null });
  assert.equal(rerunEligible([fit('dismissed', 'Too big'), fit('new')], false), true);
  assert.equal(rerunEligible([fit('dismissed', 'Too big'), fit('new')], true), false, 'only once per search');
  assert.equal(rerunEligible([fit('dismissed'), fit('new')], false), false, 'a dismissal without a reason is not feedback');
  assert.equal(rerunEligible([fit('dismissed', 'Too big'), fit('new'), fit('new')], false), false);
  assert.equal(rerunEligible([fit('dismissed', 'Too big')], false), false, 'one company is too few to judge a search');
  assert.equal(rerunEligible([{ fit_tier: 'C', status: 'dismissed', feedback: { reason: 'Other' } }, fit('dismissed', 'Too big'), fit('new')], false), true, 'possible fits do not count');
});

test('feedback lessons are newest first, named, and capped', () => {
  const lines = feedbackLessons([
    { domain: 'a.com', name: 'A', feedback: { reason: 'Too big', at: '2026-11-01' } },
    { domain: 'b.com', name: null, feedback: { reason: 'A competitor', at: '2026-11-10' } },
    { domain: 'c.com', name: 'C', feedback: null },
  ], 5);
  assert.deepEqual(lines, ['b.com (b.com): A competitor', 'A (a.com): Too big']);
});

test('news needs a date within twelve months and a link from the results', () => {
  const now = new Date('2026-11-15T00:00:00Z');
  const allowed = new Set(['https://news.example/a']);
  const signals = parseSignals({ signals: [
    { kind: 'funding', text: 'Raised a seed round', date: '2026-06', sourceUrl: 'https://news.example/a' },
    { kind: 'hiring', text: 'Old news', date: '2025-01-02', sourceUrl: 'https://news.example/a' },
    { kind: 'launch', text: 'Invented link', date: '2026-10-01', sourceUrl: 'https://elsewhere.example/' },
    { kind: 'rumour', text: 'Undated', sourceUrl: 'https://news.example/a' },
    { kind: 'whatever', text: 'Opened a new office', date: '2026-11-01', sourceUrl: 'https://news.example/a' },
    { kind: 'news', text: 'From the future', date: '2027-01-01', sourceUrl: 'https://news.example/a' },
  ] }, allowed, now);
  assert.deepEqual(signals.map((signal) => [signal.kind, signal.date]), [['news', '2026-11-01'], ['funding', '2026-06-01']]);
});

test('a named contact: real people at that domain, the closest title wins, only deliverable emails count', () => {
  const people = parseDomainSearchPeople({ data: { emails: [
    { value: 'info@clinic.co.uk', type: 'generic', confidence: 99 },
    { value: 'amy@clinic.co.uk', type: 'personal', first_name: 'Amy', last_name: 'Hart', position: 'Practice Manager', confidence: 80, sources: [{ uri: 'https://clinic.co.uk/team' }] },
    { value: 'raj@clinic.co.uk', type: 'personal', first_name: 'Raj', last_name: 'Patel', position: 'Dental Nurse', confidence: 95 },
    { value: 'ceo@other.com', type: 'personal', first_name: 'Elsewhere', position: 'CEO', confidence: 99 },
    { value: 'nameless@clinic.co.uk', type: 'personal', position: 'Owner', confidence: 99 },
  ] } }, 'clinic.co.uk');
  assert.deepEqual(people.map((person) => person.email), ['amy@clinic.co.uk', 'raj@clinic.co.uk']);
  assert.equal(pickDecisionMaker(people, ['Practice manager', 'Principal dentist'])?.email, 'amy@clinic.co.uk');
  assert.equal(pickDecisionMaker(people.slice(1), ['Marketing lead']), null, 'no title match and not senior: nobody');
  assert.equal(emailStatusFromVerifier({ data: { status: 'valid' } }), 'valid');
  assert.equal(emailStatusFromVerifier({ data: { status: 'accept_all' } }), 'catch_all');
  assert.equal(emailStatusFromVerifier({ data: { status: 'invalid' } }), null);
  assert.equal(emailStatusFromVerifier({ data: { status: 'unknown' } }), null);
  assert.equal(personalizeDraft('Hi {{first_name}}, and {{ FIRST_NAME }}', 'Amy'), 'Hi Amy, and Amy');
  assert.equal(personalizeDraft('Hi {{first_name}},\n\nBody.', null), 'Hi there,\n\nBody.', 'no name: a greeting that needs none, never the merge tag');
});

test('A/B counts come from the founder\'s own sent and reply marks', () => {
  const stats = variantStats([
    { status: 'sent_manually', chosen_variant: 'a' }, { status: 'replied', chosen_variant: 'a' },
    { status: 'replied', chosen_variant: 'b' }, { status: 'draft', chosen_variant: 'b' }, { status: 'approved', chosen_variant: 'a' },
  ]);
  assert.deepEqual(stats, { a: { sent: 2, replied: 1 }, b: { sent: 1, replied: 1 } });
});

test('the completion migration: every step the app knows is allowed, staff see counts only, allowances are admin-set', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261116120000_gtm_research_complete.sql', import.meta.url), 'utf8');
  // The latest step key constraint (2026-12-01 added find_people) matches the app.
  const latest = readFileSync(new URL('../supabase/migrations/20261201004019_gtm_research_people.sql', import.meta.url), 'utf8');
  const keys = /gtm_research_steps_key_check CHECK \(key IN \(([^)]+)\)\)/.exec(latest)?.[1].match(/'([a-z_]+)'/g)?.map((key) => key.slice(1, -1)).sort();
  assert.deepEqual(keys, Object.keys(STEP_TITLES).sort(), 'the step key constraint matches the app');
  assert.match(latest, /GRANT SELECT \(program_url, people\) ON public\.gtm_prospect_companies TO authenticated;/, 'new columns are readable column by column, like the rest');
  assert.match(sql, /CHECK \(kind IN \('initial', 'more', 'similar', 'rerun', 'refresh'\)\)/);
  assert.match(sql, /CHECK \(status IN \('draft', 'approved', 'sent_manually', 'replied'\)\)/);
  assert.match(sql, /REVOKE INSERT, UPDATE ON public\.gtm_prospect_contacts FROM authenticated/, 'only the server writes named contacts');
  assert.match(sql, /REVOKE ALL ON public\.provider_spend_alerts FROM anon, authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.cohort_research_allowance_v1\(UUID\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /IF NOT public\.has_role\(auth\.uid\(\), 'admin'::app_role\) THEN/, 'only admins set a program allowance');
  assert.match(sql, /'outreachSent', count\(\*\) FILTER \(WHERE e\.event_type = 'outreach_sent'\)/);
  assert.match(sql, /'companiesQualified', \(SELECT count\(\*\) FROM public\.gtm_prospect_companies g/);
  assert.match(sql, /'staffCode', CASE WHEN v_is_admin THEN v_cohort\.staff_code ELSE NULL END/, 'staff invites stay admin-only');
  assert.doesNotMatch(sql, /'(domain|name)', g\./, 'the dashboard never returns companies');
  assert.match(sql, /cron\.schedule\('gtm-research-weekly-refresh', '0 8 \* \* 1'/);
});


test('model answers are read when wrapped in fences or text, and segment lists under other keys are accepted', async () => {
  const { parseModelJson } = await import('../supabase/functions/_shared/gtm-research-pipeline.ts');
  assert.deepEqual(parseModelJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseModelJson('Here you go: {"a":{"b":2}} hope it helps'), { a: { b: 2 } });
  assert.equal(parseModelJson('{"segments":[{"name":"cut off'), undefined, 'an answer cut off by the output limit is not guessed at');
  const segment = { title: 'University entrepreneurship programs', criteria: [{ label: 'Runs a startup program', mustHave: true }] };
  assert.equal(parseSegments([segment])[0]?.name, 'University entrepreneurship programs', 'a bare array works');
  assert.equal(parseSegments({ groups: [segment] }).length, 1, 'another top-level key works');
});

test('with a company index: organisations come from it, are checked on the page where they were found, and list-shaped answers still count', async () => {
  const original = { fetch: globalThis.fetch, Deno: (globalThis as any).Deno };
  const calls: string[] = [];
  (globalThis as any).Deno = { env: { get: (name: string) => ({ GEMINI_API_KEY: 'test', EXA_API_KEY: 'test' } as Row)[name] }, resolveDns: async () => ['93.184.216.34'] };
  const page = '<html><head><title>Leeds Startup Centre</title></head><body><p>The University of Leeds startup centre runs a free incubator for student founders.</p><a href="/startups/contact">Contact</a><a href="/admissions">Admissions</a></body></html>';
  const answer = (body: string): unknown => {
    if (body.includes('Write web search queries')) return { queries: ['A university startup centre in Leeds that runs a student incubator'] };
    if (body.includes('found too few matching organisations')) return { queries: [] };
    if (body.includes('extract organisations that are themselves')) return [{ name: 'Leeds Startup Centre', domain: 'uni.example', url: 'https://uni.example/startups', evidence: 'The startup centre of the University of Leeds' }];
    if (body.includes('check companies against a founder')) return [{ domain: 'uni.example', name: 'Leeds Startup Centre', location: 'Leeds, United Kingdom',
      verdicts: [{ criterionId: 'c1', verdict: 'met', quote: 'runs a free incubator for student founders', sourceUrl: 'https://uni.example/startups' }] }];
    if (body.includes('recent events about that exact company')) return { companies: [] };
    if (body.includes('first email from a founder')) return [{ a: { subject: 'Your incubator', body: 'Hi {{first_name}}, I saw your centre runs a free incubator for student founders. We help founders test ideas. Open to a short call?' } }];
    throw new Error(`Unexpected model call: ${body.slice(0, 80)}`);
  };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url.includes('generativelanguage.googleapis.com')) return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer(String(init?.body ?? ''))) }] }, finishReason: 'STOP' }] });
    if (url.includes('api.exa.ai')) return Response.json({ results: [{ url: 'https://uni.example/startups', title: 'Leeds Startup Centre', text: 'The startup centre of the University of Leeds runs a free incubator.' }], costDollars: { total: 0.007 } });
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /*?', { status: 200, headers: { 'content-type': 'text/plain' } });
    if (url.startsWith('https://uni.example/startups')) return new Response(page, { headers: { 'content-type': 'text/html' } });
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;
  try {
    const db = new ResearchDb();
    const segment = { id: 's', name: 'University startup centres', pain: '', criteria: [{ id: 'c1', label: 'Runs an incubator for student founders', mustHave: true }], geography: 'United Kingdom', sizeBand: '', roles: ['Director'], examples: [] };
    const run = baseRun({ id: 'run-exa', status: 'running', selected_segment: segment, segments: [segment],
      business_profile: { name: 'Creatives Takeover', offering: { text: 'A workspace for founders', sourceUrl: null }, audience: { text: 'Founders', sourceUrl: null }, valueProposition: { text: 'Test ideas fast', sourceUrl: null } } });
    db.tables.gtm_research_runs.push(run);
    await drive(db, run, 'discover_companies', []);
    const prospect = db.tables.gtm_prospect_companies.find((row) => row.domain === 'uni.example');
    assert.equal(prospect?.fit_tier, 'A', 'a bare-array check still counts');
    assert.equal(prospect?.criteria[0].sourceUrl, 'https://uni.example/startups', 'checked on the program page, not the homepage');
    assert.ok(!calls.some((url) => url === 'https://uni.example/' || url === 'https://uni.example'), 'the homepage was not needed');
    assert.ok(!calls.some((url) => url.includes('api.tavily.com')), 'the company index replaced web search');
    assert.ok(db.tables.provider_spend_ledger.some((row) => row.provider === 'search:exa' && row.est_cost_usd === 0.007), 'the index reports its own cost');
    assert.equal(db.tables.gtm_outreach_drafts.length, 1, 'a draft without an id still lands on the only company');
    assert.equal(run.status, 'partial');
  } finally { globalThis.fetch = original.fetch; (globalThis as any).Deno = original.Deno; }
});

test('Where: countries come from the place text, the founder pick wins, and location is confirmed by page or country domain', async () => {
  const { checkLocation, sanitizeSegment: sanitize } = await import('../src/lib/gtmResearch.ts');
  const { countriesInText, countryFromDomain, describeCountries } = await import('../src/lib/researchCountries.ts');
  assert.deepEqual(countriesInText('Spain and Perú').sort(), ['ES', 'PE'], 'accents are read');
  assert.deepEqual(countriesInText('Leeds, UK').sort(), ['GB']);
  assert.deepEqual(countriesInText('Nigeria'), ['NG'], 'Niger is not inside Nigeria');
  assert.equal(countryFromDomain('clinic.es'), 'ES');
  assert.equal(countryFromDomain('smiles.co.uk'), 'GB');
  assert.equal(countryFromDomain('startup.io'), null, 'generic country endings say nothing');
  assert.equal(countryFromDomain('acme.com'), null);
  assert.equal(describeCountries([]), 'Any country');
  assert.equal(describeCountries(['ES', 'PE']), 'Spain and Peru');

  const segment = { name: 'Programs', criteria: [{ label: 'Runs an incubator', mustHave: true }], geography: 'Spain', countries: ['ES'] };
  assert.deepEqual(sanitize({ ...segment, countries: [] })?.countries, [], 'clearing the countries means any country, not the old text');
  assert.deepEqual(sanitize({ ...segment, countries: ['ES', 'PE', 'XX'] })?.countries, ['ES', 'PE'], 'unknown codes are dropped');

  const pages = [{ url: 'https://acme.com/contact', text: 'Visit us at Calle Mayor 5, Madrid, Spain.' }];
  const inSpain = checkLocation({ country: 'ES', quote: 'Calle Mayor 5, Madrid, Spain', sourceUrl: 'https://acme.com/contact' }, 'acme.com', pages, ['ES', 'PE']);
  assert.equal(inSpain.inScope, true);
  assert.equal(inSpain.verdict?.verdict, 'met');
  assert.equal(inSpain.verdict?.sourceUrl, 'https://acme.com/contact');
  const invented = checkLocation({ country: 'ES', quote: 'Gran Via 1, Madrid', sourceUrl: '' }, 'acme.com', pages, ['ES']);
  assert.equal(invented.inScope, false, 'a quote not on the page proves nothing');
  assert.equal(invented.verdict?.verdict, 'unknown');
  assert.equal(checkLocation({}, 'clinica.pe', [], ['PE']).inScope, true, 'a country domain confirms');
  const elsewhere = checkLocation({ country: 'US', quote: 'Austin, Texas, United States', sourceUrl: '' }, 'acme.com', [{ url: 'https://acme.com/', text: 'Based in Austin, Texas, United States' }], ['ES']);
  assert.equal(elsewhere.inScope, false);
  assert.equal(elsewhere.verdict?.verdict, 'not_met');
  assert.equal(checkLocation({}, 'acme.com', [], []).inScope, true, 'no countries chosen: anywhere');
  assert.equal(checkLocation({}, 'acme.com', [], []).verdict, null);
});

test('the review starts research by itself after 30 seconds unless the founder interacts', () => {
  const source = readFileSync(new URL('../src/components/gtm/research/FindCustomers.tsx', import.meta.url), 'utf8');
  assert.match(source, /const AUTO_START_SECONDS = 30;/);
  assert.match(source, /onPointerDownCapture=\{pause\} onKeyDownCapture=\{pause\}/, 'any click or key press pauses it');
  assert.match(source, /Starting research in \$\{secondsLeft\}s/, 'the countdown is visible');
  assert.match(source, /charged only for matches/, 'the cost is shown before it starts');
});
