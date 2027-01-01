import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { findersFor, guessKind, isSensitive, planFinders, searchPlaces, type CustomerKind } from '../supabase/functions/_shared/discovery/kinds.ts';
import { choosePeople, likelihoodOf, MAX_PICKED_FOR_PAIN, personKeyOf, scorePerson, type FoundPerson, type Signals } from '../supabase/functions/_shared/discovery/score.ts';
import { decideVerdict, type Finding, type Person } from '../supabase/functions/_shared/pmf-verdict.ts';

(globalThis as any).Deno ??= { env: { get: () => undefined } };
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the kind of customer decides where to look', () => {
  const cases: Array<[string, CustomerKind]> = [
    ['Restaurant owners', 'local_owner'], ['Independent delicatessen owners', 'local_owner'], ['Heads of compliance', 'job_role'], ['Property managers', 'job_role'],
    ['University students', 'consumer'], ['Cat owners', 'consumer'], ['Independent game developers', 'software'], ['Engineering managers', 'job_role'],
    ['First-time founders', 'founder_creator'], ['Freelance designers', 'founder_creator'], ['Solo travellers', 'consumer'], ['Pharma quality leads', 'job_role'],
  ];
  for (const [customer, kind] of cases) assert.equal(guessKind(customer), kind, customer);
  assert.deepEqual(planFinders('local_owner').map((item) => item.key), ['businesses', 'companies']);
  assert.deepEqual(planFinders('consumer'), [], 'private people are never looked up by name');
  assert.equal(planFinders('software')[0].key, 'hackernews');
  assert.ok(planFinders('job_role').every((item) => item.why.length > 10), 'every choice has a reason');
  assert.deepEqual(planFinders('software', { chosen: ['companies'] }).map((item) => item.key), ['companies'], 'the founder can change the choice');
  assert.deepEqual(planFinders('software', { resting: ['hackernews'] }).map((item) => item.key), ['businesses', 'companies']);
  assert.ok(findersFor('software').includes('companies'));
  for (const kind of ['job_role', 'local_owner', 'software', 'founder_creator', 'consumer'] as const) {
    const places = searchPlaces(kind, 'deli owners', 'stock');
    assert.equal(places.length, 3); assert.ok(places.every((place) => place.url.startsWith('https://')));
  }
});

test('real reply rates only count after twenty invitations', () => {
  const rates = (invited: number) => [{ customer_kind: 'software', source: 'company', invited, replied: invited / 2 }, { customer_kind: 'software', source: 'hackernews', invited, replied: 1 }];
  assert.equal(planFinders('software', { rates: rates(18) })[0].key, 'hackernews');
  assert.equal(planFinders('software', { rates: rates(20) })[0].key, 'businesses');
  assert.match(planFinders('software', { rates: rates(20) })[0].why, /50% of people found there replied/);
});

test('sensitive groups and minors never get a search by name', () => {
  for (const text of ['Adults with ADHD', 'People living with chronic pain', 'Teenagers who play chess', 'High school pupils', 'People in debt', 'Cancer patients']) assert.equal(isSensitive(text), true, text);
  for (const text of ['Dental clinic owners', 'School teachers of children', 'Parents of teenagers', 'Compliance managers', 'Deli owners']) assert.equal(isSensitive(text), false, text);
  assert.deepEqual(planFinders('job_role', { sensitive: true }), []);
});

const signals = (extra: Partial<Signals> = {}): Signals => ({ role: true, organisation: true, place: 'confirmed', problem: null, workaround: false, ageDays: null, checked: true, ...extra });
test('the score adds up checked facts and nothing else', () => {
  assert.deepEqual(scorePerson(signals()), { total: 50, parts: { customer: 40, problem: 0, unhappy: 0, recent: 0, source: 10 }, suggested: true });
  assert.equal(scorePerson(signals({ problem: 'example', workaround: true, ageDays: 30 })).total, 100);
  assert.equal(scorePerson(signals({ problem: 'general', ageDays: 200 })).total, 70);
  const noRole = scorePerson(signals({ role: false, problem: 'example', workaround: true, ageDays: 1 }));
  assert.equal(noRole.total, 40); assert.equal(noRole.suggested, false);
  assert.ok(scorePerson(signals({ workaround: true, ageDays: 1 })).total <= 60, 'no sign of the problem: never above 60');
  assert.equal(scorePerson(signals({ place: 'elsewhere', problem: 'example', ageDays: 1 })).suggested, false);
  assert.equal(scorePerson(signals({ checked: false })).suggested, false);
  assert.doesNotMatch(read('supabase/functions/_shared/discovery/score.ts'), /upvotes|points:|num_comments|followers/);
  assert.equal(likelihoodOf({ warm: true }), 'warm'); assert.equal(likelihoodOf({ ageDays: 10 }), 'possible'); assert.equal(likelihoodOf({ ageDays: 200 }), 'cold');
});

const person = (name: string, extra: Partial<FoundPerson> = {}): FoundPerson => ({ source: 'company', name, role: 'Owner', company: 'Deli', domain: 'deli.example', place: null, profileUrl: null, permalink: 'https://deli.example', contactRoute: null, problemQuote: null, evidence: [], signals: signals(), ...extra });
test('a search never fills up with people who complained', () => {
  const loud = Array.from({ length: 24 }, (_, index) => person(`dev${index}`, { source: 'hackernews', signals: signals({ problem: 'example', ageDays: 5 }) }));
  const quiet = Array.from({ length: 16 }, (_, index) => person(`Quiet ${index}`));
  const chosen = choosePeople([...loud, ...quiet], { total: 0, forPain: 0 });
  assert.equal(chosen.length, 20); assert.equal(chosen.filter((item) => item.pickedForPain).length, MAX_PICKED_FOR_PAIN);
  assert.equal(choosePeople(quiet, { total: 18, forPain: 0 }).length, 2);
  assert.equal(choosePeople([person('José García'), person('Jose  Garcia')], { total: 0, forPain: 0 }).length, 1);
  assert.notEqual(personKeyOf(person('Tom Bell')), personKeyOf(person('Tom Bell', { domain: 'other.example' })));
});

test('people on company sites need a name, a job and a place written there', async () => {
  const { peopleOf, titleFits, isCompanySite } = await import('../supabase/functions/_shared/discovery/sources/companies.ts');
  const pages = [{ url: 'https://reyes.co.uk/about', title: 'About', description: '', links: ['https://reyes.co.uk/contact'],
    text: 'Reyes Fine Foods is an independent delicatessen. Marta Reyes, owner, opened the shop in 2012. Find us at 12 Kirkgate, Leeds, United Kingdom. Tom Hill, accountant at Hill & Co, loves our cheese.' }];
  const entry = { id: 'reyes.co.uk', name: 'Reyes Fine Foods', matches: true, matchQuote: 'Reyes Fine Foods is an independent delicatessen', country: 'GB', place: 'Leeds', placeQuote: '12 Kirkgate, Leeds, United Kingdom',
    people: [{ firstName: 'Marta', lastName: 'Reyes', title: 'Owner', quote: 'Marta Reyes, owner, opened the shop in 2012', sourceUrl: pages[0].url },
      { firstName: 'Ana', lastName: 'Invented', title: 'Owner', quote: 'Ana Invented, owner of the shop', sourceUrl: pages[0].url },
      { firstName: 'Tom', lastName: 'Hill', title: 'Accountant', quote: 'Tom Hill, accountant at Hill & Co', sourceUrl: pages[0].url }] };
  const brief = { roles: ['shop owner'], kind: 'local_owner' as const, countries: ['GB'] };
  const found = peopleOf('reyes.co.uk', pages, entry, brief);
  assert.deepEqual(found.map((item) => item.name), ['Marta Reyes']);
  assert.equal(found[0].place, 'Leeds'); assert.equal(scorePerson(found[0].signals).total, 50); assert.equal(found[0].problemQuote, null);
  assert.deepEqual(found[0].evidence.map((item) => item.kind), ['role', 'organisation', 'place']);
  assert.equal(peopleOf('reyes.co.uk', pages, entry, { ...brief, countries: ['FR'] })[0].signals.place, 'elsewhere');
  assert.deepEqual(peopleOf('reyes.co.uk', pages, { ...entry, matches: false }, brief), []);
  assert.ok(titleFits('Head of Compliance', ['compliance manager', 'compliance head'], 'job_role')); assert.ok(!titleFits('Chief Executive', ['compliance manager'], 'job_role')); assert.ok(!titleFits('Former owner', ['owner'], 'local_owner'));
  assert.ok(!isCompanySite('uk.linkedin.com')); assert.ok(!isCompanySite('leeds.gov.uk')); assert.ok(isCompanySite('reyes.co.uk'));
});

test('Hacker News writers count only by their own words', async () => {
  const { peopleOf, soundsUnder18, toComments } = await import('../supabase/functions/_shared/discovery/sources/hackernews.ts');
  const now = Date.parse('2026-12-30T00:00:00Z'), at = now / 1000 - 10 * 86_400;
  const comments = toComments([
    { objectID: '1', author: 'ana', created_at_i: at, comment_text: '<p>I run a two person game studio. Last month we lost three days to a broken build &amp; nobody noticed.' },
    { objectID: '2', author: 'ANA', created_at_i: at, comment_text: 'The same person writing again about something else, long enough to be read.' },
    { objectID: '3', author: 'kid', created_at_i: at, comment_text: "I'm 17 years old and I make games after school with a small group of friends online." },
    { objectID: '4', author: 'seller', created_at_i: at, comment_text: 'We built a tool that fixes broken builds for studios, try it for free on our website today.' }]);
  assert.equal(comments.length, 3, 'one comment per writer');
  const row = (id: string, extra = {}) => ({ id, isCustomer: true, role: 'Studio owner', roleQuote: 'I run a two person game studio', problem: 'example', problemQuote: 'we lost three days to a broken build', sells: false, under18: false, ...extra });
  const [ana, ...rest] = peopleOf(comments, { people: [row('1'), row('3'), row('4', { sells: true }), row('99')] }, now);
  assert.equal(rest.length, 0); assert.equal(ana.name, 'ana'); assert.equal(ana.signals.ageDays, 10);
  assert.equal(scorePerson(ana.signals).total, 70);
  const invented = peopleOf(comments, { people: [row('1', { roleQuote: 'I am a compliance officer at a bank' })] }, now)[0];
  assert.equal(scorePerson(invented.signals).suggested, false, 'a quote that is not there gives nothing');
  assert.ok(soundsUnder18('I am 15 and learning to code')); assert.ok(!soundsUnder18("I'm 45 years old")); assert.ok(!soundsUnder18('I am 10x faster now'));
});

test('places come from the results, never from imagination', async () => {
  const { checkPlaces } = await import('../supabase/functions/_shared/discovery/sources/places.ts');
  const results = [{ url: 'https://gff.co.uk/', title: 'Guild of Fine Food', snippet: 'Association for independent retailers' }, { url: 'https://x.example/', title: 'Best shops', snippet: '' }];
  const answer = { places: [{ name: 'Guild of Fine Food', url: 'https://gff.co.uk/', type: 'association', why: 'Independent food shops' }, { name: 'National Deli Circle', url: 'https://x.example/', type: 'group' }, { name: 'Guild of Fine Food', url: 'https://made-up.example/', type: 'association' }] };
  assert.deepEqual(checkPlaces(answer, results).map((place) => place.url), ['https://gff.co.uk/']);
});

test('the plan still works when no AI answers, and a failing source rests', async () => {
  const { isResting, toBrief } = await import('../supabase/functions/_shared/discovery/brief.ts');
  const setup = { customer: 'deli owners', problem: 'Stock goes off before it sells.', topic: 'wasted stock', groups: ['deli owners'] };
  const { brief, sensitive } = toBrief(null, setup, null, ['GB']);
  assert.equal(brief.kind, 'local_owner'); assert.equal(sensitive, false); assert.equal(brief.companyQueries.length, 2); assert.equal(brief.placeQueries.length, 3);
  assert.ok(brief.hnQueries.every((query) => query.split(' ').length <= 3));
  assert.equal(toBrief({ kind: 'spy', sensitive: true }, setup, null, []).sensitive, true);
  const failed = { status: 'failed', finished_at: new Date().toISOString() };
  assert.equal(isResting([failed, failed, failed]), true); assert.equal(isResting([failed, failed]), false); assert.equal(isResting([failed, { ...failed, status: 'done' }, failed]), false);
  assert.equal(isResting([failed, failed, failed], Date.now() + 3_700_000), false);
});

test('a yes from people picked for complaining is not firm', () => {
  const people = (picked: number): Person[] => Array.from({ length: 12 }, (_, order) => ({ id: `p${order}`, group: 'delis', target: 'yes', source: ['network', 'research', 'community'][order % 3], order, pickedForPain: order < picked }));
  const findings: Finding[] = people(0).flatMap((item) => (['problem', 'priority', 'gap', 'commitment', 'fit'] as const).map((claim) => ({ id: `${item.id}-${claim}`, personId: item.id, claim, supports: true, strength: 'active' as const, quoted: true })));
  assert.equal(decideVerdict(people(6), findings).firm, true);
  const skewed = decideVerdict(people(8), findings);
  assert.equal(skewed.verdict, 'build'); assert.equal(skewed.firm, false); assert.match(skewed.missing.join(' '), /complained about it\. Talk to 4 more people/);
});

test('nothing goes to Google, Reddit or a people database, and credits follow results', () => {
  const files = ['kinds', 'brief', 'score', 'tools', 'run', 'kick', 'sources/companies', 'sources/hackernews', 'sources/places'].map((name) => read(`supabase/functions/_shared/discovery/${name}.ts`)).join('\n');
  assert.match(files, /fallbacksOnly: true/); assert.doesNotMatch(files, /createRedditClient|exa\.ai|company-search|searchWeb\(/);
  const start = read('supabase/functions/pmf-customer-discovery/index.ts');
  assert.doesNotMatch(start, /reddit/i); assert.match(start, /\.eq\("user_id", user\.id\)/); assert.match(start, /reserve_credits_v1/);
  assert.match(read('supabase/functions/_shared/discovery/run.ts'), /run\.suggested_count >= ENOUGH_TO_CHARGE \? CREDIT_COSTS\.PMF_DISCOVERY : 0/);
  assert.match(read('supabase/functions/pmf-discovery-worker/index.ts'), /if \(!isServiceRoleToken\(token/);
});

test('invitations to people found say where, and how to opt out', async () => {
  const { buildInvitation, fitReasons, foundAt, isWarm, OPT_OUT_LINE } = await import('../src/lib/pmfPeople.ts');
  const lead = { id: '1', status: 'new' as const, source: 'company', username: 'Marta Reyes', role: 'Owner', company: 'Reyes Fine Foods', place: 'Leeds', relationship: 'stranger', rank_score: 50, last_seen_at: '' };
  assert.deepEqual(fitReasons(lead, []), ['Reyes Fine Foods’s website names them as Owner, in Leeds', 'We do not know if they have this problem: ask']);
  assert.equal(isWarm(lead), false); assert.equal(foundAt({ source: 'referral', company: null }), null);
  const base = { name: 'Marta Reyes', topic: 'wasted stock', customer: 'deli owners', foundAt: foundAt(lead) };
  assert.equal(buildInvitation({ ...base, detail: 'Hi' }), null, 'still needs a personal detail');
  const message = buildInvitation({ ...base, detail: 'You make your own cheese' })!;
  assert.match(message, /I found you on the Reyes Fine Foods website\. You make your own cheese\./); assert.ok(message.endsWith(OPT_OUT_LINE));
  assert.doesNotMatch(buildInvitation({ ...base, foundAt: null, detail: 'You make your own cheese' })!, /opt-out/);
});

test('asking a place: drafts never pitch, and the numbers are estimates until measured', async () => {
  const { canIntroduce, draftAsk, invitationsNeeded } = await import('../src/lib/pmfPlaces.ts');
  const ask = { place: 'Guild of Fine Food', customer: 'deli owners', topic: 'wasted stock' };
  assert.match(draftAsk({ ...ask, askedFor: 'introduction' }), /introduce me to one person/);
  for (const askedFor of ['introduction', 'question'] as const) assert.match(draftAsk({ ...ask, askedFor }), /nothing to sell/);
  assert.equal(canIntroduce('search'), false); assert.equal(canIntroduce('association'), true);
  assert.deepEqual(invitationsNeeded(3), { warm: 10, cold: 30, measured: false });
  assert.deepEqual(invitationsNeeded(3, { warm: null, cold: 5 }), { warm: 10, cold: 60, measured: false });
  assert.deepEqual(invitationsNeeded(3, { warm: 50, cold: 5 }), { warm: 6, cold: 60, measured: true });
});

test('one opt-out covers people and companies, without hiding a whole company for one person', () => {
  assert.match(read('supabase/functions/_shared/gtm-research-pipeline.ts'), /from\("gtm_suppressions"\)\.select\("domain"\)\.is\("email", null\)\.is\("profile_url", null\)/);
  const optOut = read('supabase/functions/gtm-research-optout/index.ts');
  assert.match(optOut, /rpc\("purge_pmf_research_v1"/);
  assert.match(optOut, /if \(cleanupError\)[\s\S]*?503/);
  assert.match(read('src/pages/PrivacyPolicy.tsx'), /1\.7 Finding people to interview \(PMF Lab\)/);
});

test('real sites: story pages are read, long team pages keep the owner, first names count only with proof', async () => {
  const { aroundJobs, firstNameOwners, storyLinks } = await import('../supabase/functions/_shared/discovery/sources/companies.ts');
  const links = ['https://deli.co.uk/our-story/', 'https://deli.co.uk/product/about-cheese/', 'https://deli.co.uk/shop', 'https://other.co.uk/our-story/'];
  assert.deepEqual(storyLinks([{ url: 'https://deli.co.uk/', links }], 'deli.co.uk'), ['https://deli.co.uk/our-story/']);
  const long = `${'We love cheese. '.repeat(400)}Kelly Lowick Director & Practice Manager. ${'More words. '.repeat(400)}`;
  const short = aroundJobs(long, ['Practice manager']);
  assert.ok(short.length < 2_400); assert.match(short, /Kelly Lowick Director & Practice Manager/);
  const menu = 'Home\nOwners\nOwner Portal\nProperty Management\n'.repeat(80);
  for (const person of ['Amy Clough &raquo; President', 'Sam Allen\nOwner', 'Sven – Property Manager']) {
    assert.ok(aroundJobs(`${menu}Meet us\n${person}\n${menu}`, ['Property manager', 'Owner'], 1_500).includes(person), `${person} survives a long menu`);
  }
  const pages = [{ url: 'https://deli.co.uk/', title: '', description: '', text: 'Run by Giorgio and Vicky, we are a small family run business.', links: [] }] as never;
  const row = { firstName: 'Giorgio', lastName: '', title: 'Owner', quote: 'Run by Giorgio and Vicky, we are a small family run business' };
  assert.equal(firstNameOwners([row], pages).length, 1);
  assert.equal(firstNameOwners([{ ...row, firstName: 'Marco' }], pages).length, 0, 'a name the page does not say');
  assert.equal(firstNameOwners([{ ...row, title: 'Barista' }], pages).length, 0);
  const old = [{ url: 'https://carlo.co.uk/about', title: '', description: '', text: 'Our story begins with our founder, Carlo, his wife Maria and three sons.', links: [] }] as never;
  assert.equal(firstNameOwners([{ firstName: 'Carlo', lastName: '', title: 'Founder', quote: 'Our story begins with our founder, Carlo, his wife Maria' }], old).length, 0, 'a founder from long ago may be gone');
});

test('places link to their own site, not to a page that mentions them', async () => {
  const { isOwnSite } = await import('../supabase/functions/_shared/discovery/sources/places.ts');
  assert.equal(isOwnSite('Veterinary Management Group (VMG)', 'https://vetmg.com'), true);
  assert.equal(isOwnSite('Society of Practising Veterinary Surgeons (SPVS)', 'https://www.spvs.org.uk/about'), true);
  assert.equal(isOwnSite('Bira - British Independent Retailers Association', 'https://bira.co.uk'), true);
  assert.equal(isOwnSite('Bira - British Independent Retailers Association', 'https://contactout.com/company/bira-british-independent-retailers-association'), false);
  assert.equal(isOwnSite('Speciality & Fine Food Fair', 'https://www.specialityandfinefoodfairs.co.uk/'), true);
  assert.equal(isOwnSite('Speciality & Fine Food Fair', 'https://foodtech.wiki/events'), false);
  assert.equal(isOwnSite("Nisa Today's", 'https://www.fas.usda.gov/data/report.pdf'), false);
});

test('an AI answer in the wrong wrapper is still read, a broken one is not', async () => {
  const { parseAnswer } = await import('../supabase/functions/_shared/discovery/brief.ts');
  const ask = 'x\n\nReturn {"domains":["example.com"]}', people = 'Return {"organisations":[{"id":""}]}';
  assert.deepEqual(parseAnswer('["a.com","b.com"]', ask), { domains: ['a.com', 'b.com'] });
  assert.deepEqual(parseAnswer('```json\n{"domains":["a.com",]}\n```', ask), { domains: ['a.com'] });
  assert.deepEqual(parseAnswer('[{"id":"a"},{"id":"b"}]', people), { organisations: [{ id: 'a' }, { id: 'b' }] });
  assert.deepEqual(parseAnswer('[{"organisations":[{"id":"a"}]}]', people), { organisations: [{ id: 'a' }] });
  for (const bad of ['', 'Sorry', '{"domains":["a.com"', 'null']) assert.equal(parseAnswer(bad, ask), null);
});

test('Hacker News: adverts are left out and people talking about their own work come first', async () => {
  const { worthReading } = await import('../supabase/functions/_shared/discovery/sources/hackernews.ts');
  const make = (id: string, text: string) => ({ id, author: id, text, at: 1 });
  const list = worthReading([make('opinion', 'Alert fatigue is a real problem in this industry.'), make('advert', 'Prowork | Senior SRE | Full-time. On-call alerts.'), make('worker', 'Our on-call rotation gets paged for nothing twice a night.')]);
  assert.deepEqual(list.map((item) => item.id), ['worker', 'opinion']);
});
