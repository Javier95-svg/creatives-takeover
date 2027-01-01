import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

(globalThis as any).Deno ??= { env: { get: () => undefined } };
const { pairQueries, pickCountries, takeTurns, listCountries } = await import('../supabase/functions/_shared/discovery/targets.ts');
const { toBrief, webQueries, whereText } = await import('../supabase/functions/_shared/discovery/brief.ts');
const { BUSINESS_TYPES, typesFor } = await import('../supabase/functions/_shared/discovery/business-types.ts');
const { isOwnPage, jobInEnglish, namePages, readNames, withoutIds } = await import('../supabase/functions/_shared/discovery/owner-names.ts');
const { peopleAt } = await import('../supabase/functions/_shared/discovery/read-sites.ts');
const { nextSites } = await import('../supabase/functions/_shared/discovery/sources/businesses.ts');
const { listedBusinesses } = await import('../supabase/functions/_shared/discovery/business-lists.ts');
const { sameBusiness } = await import('../supabase/functions/_shared/discovery/registers.ts');
const { nextFinder } = await import('../supabase/functions/_shared/discovery/kinds.ts');
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const EUROPE = ['AL', 'AD', 'AT', 'BY', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'XK', 'LV', 'LI', 'LT', 'LU', 'MT', 'MD', 'MC', 'ME', 'NL', 'MK', 'NO', 'PL', 'PT', 'RO', 'SM', 'RS', 'SK', 'SI', 'ES', 'SE', 'CH', 'UA', 'GB'];
const SETUP = { customer: 'Independent restaurant owners', problem: 'No-shows cost them money on busy nights', topic: 'no-shows' } as any;
const page = (text: string, url = 'https://example.com/impressum', title = '') => ({ url, title, description: '', text, links: [] }) as any;

test('a search over all of Europe names one country per query, never a list', () => {
  const targets = pickCountries(EUROPE);
  assert.equal(targets.length, 6);
  const { brief } = toBrief({ kind: 'local_owner', companyQueries: ['independent bistro our story owner', 'family restaurant about us', 'chef owner restaurant'], localQueries: [{ country: 'DE', query: 'inhabergeführtes Restaurant über uns' }, { country: 'ZZ', query: 'nowhere at all' }] }, SETUP, null, EUROPE, targets);
  const queries = webQueries(brief);
  assert.equal(queries.length, 8);
  assert.equal(queries[0].query, 'inhabergeführtes Restaurant über uns Germany');
  assert.ok(new Set(queries.map((item) => item.country)).size >= 4);
  for (const { query } of queries) { assert.doesNotMatch(query, / and \d+ more|Albania/); assert.doesNotMatch(query, /, /); }
  assert.doesNotMatch(whereText(brief), /\d+ more/);
  assert.equal(brief.localQueries.length, 1, 'a query for a country we are not looking in is dropped');
});

test('"Search again" moves on to other countries, and comes back when there are none left', () => {
  const first = pickCountries(EUROPE), second = pickCountries(EUROPE, first);
  assert.equal(second.filter((code) => first.includes(code)).length, 0);
  assert.deepEqual(pickCountries(['FR'], ['FR']), ['FR']);
  assert.equal(pickCountries([]).length, 6, 'no country chosen still looks somewhere real');
  assert.equal(listCountries(['DE', 'FR']), 'Germany and France');
  assert.deepEqual(takeTurns([[1, 2, 3], [4], [5, 6]], 5), [1, 4, 5, 2, 6]);
  assert.deepEqual(pairQueries(['a', 'b'], []), [{ query: 'a', country: null }, { query: 'b', country: null }]);
});

test('the customer leads to kinds of business in the table, and only to those', () => {
  assert.ok(typesFor(['restaurant', 'made_up'], 'x').includes('restaurant')); assert.ok(!typesFor(['made_up'], 'x').includes('made_up'));
  assert.ok(typesFor(undefined, 'Independent restaurant owners').includes('restaurant'));
  assert.equal(new Set(BUSINESS_TYPES.map((item: any) => item.key)).size, BUSINESS_TYPES.length);
});

const names = (text: string, options: any = {}) => readNames([page(text, options.url)], { roles: ['owner'], site: true, business: 'Zum Anker', ...options }).map((item: any) => `${item.firstName} ${item.lastName}`);
test('the owner is read from a legal page without AI, in several languages', () => {
  assert.deepEqual(names('Impressum\nZum Anker\nInhaber: Petra Lindner\nHauptstr. 1'), ['Petra Lindner']);
  assert.deepEqual(names('Anker Gastro GmbH\nGeschäftsführer: Jonas Weber\nAmtsgericht Berlin'), ['Jonas Weber']);
  assert.deepEqual(names('Mentions légales\nDirecteur de la publication : Claire Moreau', { business: 'Le Port' }), ['Claire Moreau']);
});
test('words that are not a person are never a name', () => {
  for (const text of ['Betreiber: Der Anbieter', 'Inhaber: Zum Anker GmbH', 'Geschäftsführer: siehe Impressum', 'Owner: All Rights Reserved', 'Propriétaire du site : Le Port SARL']) assert.deepEqual(names(text), [], text);
});

const berlin = { domain: 'zum-anker.example', url: 'https://zum-anker.example', name: 'Zum Anker', country: 'DE', city: 'Berlin', phone: '+49 30 1234', type: 'restaurant' };
test('a person from the list carries a quote from their own page, and a phone first in Germany', () => {
  const pages = [page('Zum Anker\nInhaber: Petra Lindner\nHauptstr. 1, 10115 Berlin', 'https://zum-anker.example/impressum', 'Zum Anker')];
  const [person] = peopleAt(berlin, pages, { roles: ['restaurant owner'], kind: 'local_owner' }, () => true);
  assert.equal(person.name, 'Petra Lindner'); assert.equal(person.role, 'Owner'); assert.equal(person.contactRoute, '+49 30 1234'); assert.equal(person.place, 'Berlin, Germany');
  assert.match(person.evidence[0].quote, /Petra Lindner/); assert.equal(person.evidence[0].url, 'https://zum-anker.example/impressum');
  assert.match(person.evidence[1].quote, /open business list/, 'what the list says is never passed off as a quote from the site');
});
test("somebody else's page on the same address gives nobody", () => {
  const parked = [page('Casino Bonus\nOwner: Petra Lindner', 'https://other.example/', 'Casino Bonus')];
  assert.equal(isOwnPage('Goldene Gans', 'other.example', parked), false);
  assert.deepEqual(peopleAt({ ...berlin, name: 'Goldene Gans', domain: 'other.example' }, parked, { roles: ['owner'], kind: 'local_owner' }, () => true), []);
});
test('a job role needs that job, not whoever signs the legal page', () => {
  const pages = [page('Zum Anker\nInhaber: Petra Lindner', 'https://zum-anker.example/impressum', 'Zum Anker')];
  assert.deepEqual(peopleAt(berlin, pages, { roles: ['practice manager'], kind: 'job_role' }, (title) => /practice manager/i.test(title)), []);
});
test('the legal page is read first', () => {
  const home = { ...page('', 'https://zum-anker.example/'), links: ['https://zum-anker.example/kontakt', 'https://zum-anker.example/impressum', 'https://zum-anker.example/ueber-uns'] };
  assert.match(namePages([home])[0], /impressum/); assert.equal(jobInEnglish('Inhaberin'), 'Owner'); assert.equal(jobInEnglish('Geschäftsführer'), 'Managing director');
});

const fakeDb = (files: Record<string, unknown>) => ({ storage: { from: () => ({ download: async (path: string) => (files[path] ? { data: new Blob([JSON.stringify(files[path])]), error: null } : { data: null, error: { message: 'not found' } }) }) } }) as any;
test('countries take turns, and websites already read stay out', async () => {
  const db = fakeDb({ 'v1/restaurant/DE.json': [['A', 'a.example', 'Berlin', ''], ['B', 'b.example', 'Bonn', '']], 'v1/restaurant/FR.json': [['C', 'https://www.c.example/x', 'Lyon', '']] });
  const listed = await listedBusinesses(db, ['restaurant'], ['DE', 'FR', 'AL'], { limit: 10, skip: ['b.example'] });
  assert.deepEqual(listed.map((item: any) => item.domain), ['a.example', 'c.example']);
});
test('a country that has its share waits until the others had their turn', () => {
  const site = (country: string, index: number) => ({ ...berlin, country, domain: `${country}${index}.example` });
  const waiting = [...Array.from({ length: 12 }, (_, i) => site('DE', i)), ...Array.from({ length: 4 }, (_, i) => site('FR', i))];
  const { batch, rest } = nextSites(waiting, { DE: 10 }, 2, 10);
  assert.ok(batch.every((item: any) => item.country === 'FR')); assert.equal(rest.length, 12);
  assert.equal(nextSites(rest, { DE: 10 }, 2, 10).batch.length, 10, 'then it goes on rather than stopping');
});

test('one source after another, and a broken one hands over', () => {
  const sources = [{ key: 'businesses', why: '' }, { key: 'companies', why: '' }] as any;
  assert.equal(nextFinder(sources, 'businesses', 3), 'companies');
  assert.equal(nextFinder(sources, 'businesses', 20), null);
  assert.equal(nextFinder(sources, 'companies', 3), null);
  assert.match(read('supabase/functions/pmf-discovery-worker/index.ts'), /A source that failed hands over to the next one/);
});
test('the list names businesses only, and the database keeps it private', () => {
  const sql = read('supabase/migrations/20270101100000_people_finder_engine.sql');
  assert.match(sql, /'business-lists', false/); assert.match(sql, /v_new >= 20/); assert.match(sql, /'businesses'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.set_pmf_discovery_progress_v1/);
  assert.match(read('scripts/build-business-lists.mjs'), /no people and no email addresses/);
});
test('menus, letters after a name and history are never a person', () => {
  for (const text of ['Owner Portal Login', 'Land Agent Director\nour land is large, ask an agent', 'BVetMed MRCVS Principal', 'The building was started in 1220 by Archbishop Walter de Grey', 'Non-Executive Director Sandy Mitchell', 'den tidligere ejer Henrik Novak'])
    assert.deepEqual(names(text, { business: 'Some Place' }), [], text);
  assert.deepEqual(names('Inhaber Jasmin & Herbert Hochreiter'), ['Jasmin Hochreiter']);
  assert.deepEqual(names('Our two current directors – Lucy Butler and Giles Moore'), ['Lucy Butler']);
  assert.deepEqual(names('Founded in late 2016 by Edward Jones, a local vet'), ['Edward Jones']);
  assert.deepEqual(names('Soy Virginia Millares, educadora y creadora de este espacio'), ['Virginia Millares']);
});
test('identity numbers and birth dates next to a name are not kept', () => {
  const [person] = readNames([page('Titular: Olga Campos Ruiz – 12345678Z')], { business: 'Pilates' });
  assert.equal(person.quote, 'Titular: Olga Campos Ruiz');
  assert.doesNotMatch(withoutIds('Inhaber: Jan Novak, geb. 01.02.1970'), /1970/);
});
test('the Norwegian register only counts for the same name in the same town', () => {
  const listed = { name: 'Kafé Strandro', city: 'Ålesund' };
  assert.ok(sameBusiness(listed, { navn: 'KAFE STRANDRO AS', forretningsadresse: { kommune: 'ÅLESUND' } }));
  assert.ok(!sameBusiness(listed, { navn: 'KAFE STRANDRO AS', forretningsadresse: { kommune: 'OSLO' } }));
  assert.ok(!sameBusiness(listed, { navn: 'STRANDRO EIENDOM AS', forretningsadresse: { kommune: 'ÅLESUND' } }));
});
test('a country that names nobody stops holding up the others, and old pages keep their letters', async () => {
  const waiting = ['SE', 'NO'].flatMap((country) => Array.from({ length: 20 }, (_, i) => ({ ...berlin, country, domain: `${country}${i}.example` })));
  assert.ok(nextSites(waiting, { NO: 1 }, 2, 10, { SE: 32, NO: 14 }).batch.every((item: any) => item.country === 'NO'));
  const { decodePage } = await import('../supabase/functions/_shared/site-crawler.ts');
  assert.equal(decodePage(new Uint8Array([0x66, 0xfc, 0x72]), 'text/html; charset=iso-8859-1'), 'für');
  assert.equal(decodePage(new TextEncoder().encode('für'), 'text/html'), 'für');
});
test('faults found by hand on 1 January 2027 stay fixed', () => {
  const none = (text: string, business = 'Some Place') => assert.deepEqual(names(text, { business }), [], text);
  none("Directrice de la publication : Sonia Figuères, Maire de Malakoff"); none('© 2025 by Simon Glazing. Proudly created by Lifestyle Printing');
  none('Persönlich haftende Gesellschafterin: Marktplatz Mittelstand Verwaltungs GmbH'); none('Titular: FY Wellness y Formación Deportiva, SL.');
  none('Website Betreiber Georg Burger im Auftrag der Eigentümer');
  assert.deepEqual(names('Meet Dr Najeeb Hussain\nPrincipal Dentist', { roles: ['principal dentist'] }), ['Najeeb Hussain']);
  assert.equal(jobInEnglish('The Principal Dentist and proud owner of Healthodontic in'), 'Principal Dentist and proud owner');
  assert.equal(isOwnPage('La Farandole des Pains', 'malakoff.example', [page('La Farandole des Pains, boulangerie')], 'https://malakoff.example/annuaire/commerces/farandole'), false);
  const shop = { ...berlin, country: 'US', city: 'Miami', name: 'Wayside Florist', domain: 'wayside.example', url: 'https://wayside.example' };
  assert.deepEqual(peopleAt(shop, [page('Sign Up\nMiami Florist\nWayside')], { roles: ['florist', 'owner'], kind: 'local_owner' }, () => true), []);
});
test('somebody praising the business from another company is not its owner', () => {
  assert.deepEqual(names('Great horses!\nAnnie Steiner CEO, Greenprint\nmore', { business: 'Friezenstal Grupje' }), []);
  assert.deepEqual(names("I'm Ken Norman, owner and chief designer", { business: 'Floral Inspirations' }), ['Ken Norman']);
});
test('in Germany and Austria the page prepares a call, not an email', async () => {
  const { askByPhone, buildCallScript, foundAt } = await import('../src/lib/pmfPeople.ts');
  const lead = (place: string, more = {}) => ({ source: 'company', place, relationship: 'stranger', company: 'Anker', ...more }) as any;
  assert.ok(askByPhone(lead('Berlin, Germany'))); assert.ok(askByPhone(lead('Fiss, Austria'))); assert.ok(!askByPhone(lead('Lyon, France')));
  assert.ok(!askByPhone(lead('Berlin, Germany', { relationship: 'introduced' })), 'an introduction is not a cold message');
  assert.doesNotMatch(buildCallScript({ name: 'Petra Lindner', detail: 'You change the menu each week', topic: 'no-shows', customer: 'restaurant owners' }) ?? '', /https?:|email/i);
  assert.equal(foundAt(lead('Oslo, Norway', { latest_permalink: 'https://virksomhet.brreg.no/nb/oppslag/enheter/123456789' })), 'the Norwegian business register');
});

test('a postcode is not shown as a town, and capitals are calmed', async () => {
  const { townName } = await import('../supabase/functions/_shared/discovery/business-lists.ts');
  assert.equal(townName('67550'), '');
  assert.equal(townName('MAUERBACH'), 'Mauerbach');
  assert.equal(townName('La Côte-St-André'), 'La Côte-St-André');
});
