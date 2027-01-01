import assert from 'node:assert/strict';
import test from 'node:test';

const env: Record<string, string> = {};
(globalThis as any).Deno = { env: { get: (name: string) => env[name] } };
const { czechDirectors, hasRegister, numberOn, registerCountry, registeredPerson, sameUkCompany, soleTrader, ukDirectors } = await import('../supabase/functions/_shared/discovery/registers.ts');
const { hasRegisterEntry } = await import('../supabase/functions/_shared/company-people.ts');
const { namePages } = await import('../supabase/functions/_shared/discovery/owner-names.ts');
const { registerName } = await import('../src/lib/officialRegisters.ts');
const { foundAt, fitReasons } = await import('../src/lib/pmfPeople.ts');
const page = (text: string) => ({ url: 'https://example.com/', title: '', text, links: [] }) as any;

/** Answers by address; anything else is "not found". Counts how many run at once. */
async function withRegister<T>(answers: Record<string, unknown>, work: (seen: { urls: string[]; most: number; auth: string[] }) => Promise<T>): Promise<T> {
  const real = globalThis.fetch, seen = { urls: [] as string[], most: 0, auth: [] as string[] };
  let open = 0;
  globalThis.fetch = (async (url: string, init?: any) => {
    seen.urls.push(String(url)); seen.auth.push(init?.headers?.Authorization ?? ''); open += 1; seen.most = Math.max(seen.most, open);
    await new Promise((resolve) => setTimeout(resolve, 5)); open -= 1;
    const key = Object.keys(answers).find((item) => String(url).endsWith(item));
    const answer = key ? answers[key] : 404;
    return typeof answer === 'number' ? new Response('', { status: answer }) : Response.json(answer);
  }) as any;
  try { return await work(seen); } finally { globalThis.fetch = real; }
}

test('a registration number counts only with its label, its check digit and no rival', () => {
  assert.equal(numberOn([page('Kontakt\nIČO: 036 89 000\nDIČ: CZ03689000')], 'CZ'), '03689000');
  assert.equal(numberOn([page('IČO: 03689001')], 'CZ'), null, 'wrong check digit');
  assert.equal(numberOn([page('Telefon: 03689000')], 'CZ'), null, 'no label');
  assert.equal(numberOn([page('IČO: 03689000\nIČO: 27074358')], 'CZ'), null, 'two companies');
  assert.equal(numberOn([page('Org. Nr. 925 807 877')], 'NO'), '925807877');
  assert.equal(numberOn([page('Tvorba webu: Studio s.r.o., IČO: 03689000')], 'CZ'), null, 'who built the site');
});
test('a British company number is not a charity, tax or phone number', () => {
  assert.equal(numberOn([page('Anker Ltd. Registered in England and Wales No. 01234567')], 'GB'), '01234567');
  assert.equal(numberOn([page('Company number: SC 123456')], 'GB'), 'SC123456');
  for (const text of ['Registered charity number 01234567', 'VAT registration number 01234567', 'Registered office. Tel: 01234567', 'Call 01234567', 'Registered with the GDC 01234567'])
    assert.equal(numberOn([page(text)], 'GB'), null, text);
});
test('a sole trader is registered under their own name', () => {
  assert.deepEqual(soleTrader('Ing. Jana Nováková - Květiny'), { first: 'Jana', last: 'Nováková' });
  assert.deepEqual(soleTrader('MUDr. Petr Malý, Ph.D.'), { first: 'Petr', last: 'Malý' });
  assert.equal(soleTrader('Květiny 24'), null);
});
test('only people in charge today are named, without birth dates', () => {
  const member = (jmeno: string, more = {}) => ({ fyzickaOsoba: { jmeno, prijmeni: 'NOVÁK', datumNarozeni: '1970-01-01' }, ...more });
  const answer = { zaznamy: [{ primarniZaznam: true, statutarniOrgany: [
    { typOrganu: 'STATUTARNI_ORGAN', clenoveOrganu: [member('OLD', { datumVymazu: '2020-01-01' }), member('GONE', { clenstvi: { funkce: { zanikFunkce: '2021-01-01' } } }), member('JAN')] },
    { typOrganu: 'KONTROLNI_ORGAN', clenoveOrganu: [member('AUDIT')] }] }] };
  assert.deepEqual(czechDirectors(answer), [{ first: 'JAN', last: 'NOVÁK' }]);
  assert.deepEqual(ukDirectors({ items: [
    { name: 'SMITH, John Paul', officer_role: 'director', date_of_birth: { year: 1970 } }, { name: 'LEFT, Ann', officer_role: 'director', resigned_on: '2020-01-01' },
    { name: 'DESK, Sue', officer_role: 'secretary' }, { name: 'HOLDINGS LIMITED', officer_role: 'corporate-director' }] }), [{ first: 'John', last: 'SMITH' }]);
});
test('the Czech register: number to company to director, one question at a time', async () => {
  const company = { ico: '03689000', obchodniJmeno: 'Lokál s.r.o.', pravniForma: '112', seznamRegistraci: { stavZdrojeVr: 'AKTIVNI' } };
  const directors = (count: number) => ({ zaznamy: [{ primarniZaznam: true, statutarniOrgany: [{ typOrganu: 'STATUTARNI_ORGAN', clenoveOrganu: Array.from({ length: count }, (_, i) => ({ fyzickaOsoba: { jmeno: 'JAN', prijmeni: `NOVÁK` } })) }] }] });
  const business = { name: 'Lokál', city: 'Praha', country: 'CZ' }, pages = [page('IČO: 03689000')];
  await withRegister({ 'ekonomicke-subjekty/03689000': company, 'ekonomicke-subjekty-vr/03689000': directors(1) }, async (seen) => {
    const [first] = await Promise.all([registeredPerson(business, pages), registeredPerson(business, pages), registeredPerson(business, pages)]);
    assert.deepEqual(first, { firstName: 'Jan', lastName: 'Novák', title: 'Managing director', quote: 'Lokál s.r.o.: Jan Novák, managing director (Czech business register)', sourceUrl: 'https://ares.gov.cz/ekonomicke-subjekty?ico=03689000' });
    assert.equal(seen.most, 1);
  });
  await withRegister({ 'ekonomicke-subjekty/03689000': company, 'ekonomicke-subjekty-vr/03689000': directors(5) }, async () => assert.equal(await registeredPerson(business, pages), null, 'a big board is not an owner'));
  await withRegister({}, async (seen) => { assert.equal(await registeredPerson(business, [page('Vítejte')]), null); assert.equal(seen.urls.length, 0, 'no number, no question'); });
});
test('the British register waits for its key, and then uses it', async () => {
  const business = { name: 'Posh Nosh', city: 'Rossendale', country: 'GB' }, pages = [page('Registered in England No. 01234567')];
  assert.equal(hasRegister('GB'), false);
  await withRegister({}, async (seen) => { assert.equal(await registeredPerson(business, pages), null); assert.equal(seen.urls.length, 0); });
  env.COMPANIES_HOUSE_API_KEY = 'test-key';
  try {
    const officers = { items: [{ name: "O'BRIEN, Mary Ann", officer_role: 'director' }] };
    await withRegister({ '/company/01234567': { company_number: '01234567', company_name: 'POSH NOSH LTD', company_status: 'active' }, '/company/01234567/officers?items_per_page=50': officers }, async (seen) => {
      const person = await registeredPerson(business, pages);
      assert.equal(`${person?.firstName} ${person?.lastName}`, "Mary O'Brien"); assert.equal(person?.title, 'Director');
      assert.equal(registerName(person?.sourceUrl), 'UK company register');
      assert.equal(seen.auth[0], `Basic ${btoa('test-key:')}`);
    });
    await withRegister({ '/company/01234567': { company_number: '01234567', company_name: 'POSH NOSH LTD', company_status: 'dissolved' } }, async () => assert.equal(await registeredPerson(business, pages), null));
    const item = { title: 'POSH NOSH LIMITED', company_status: 'active', address_snippet: '1 High St, Rossendale, BB4' };
    assert.ok(sameUkCompany(business, item)); assert.ok(!sameUkCompany(business, { ...item, address_snippet: 'London' })); assert.ok(!sameUkCompany(business, { ...item, title: 'POSH NOSH EVENTS LIMITED' }));
    // Last: a refusal stops further questions for a minute.
    await withRegister({ '/company/01234567': 429 }, async (seen) => { await registeredPerson(business, pages); await registeredPerson(business, pages); assert.equal(seen.urls.length, 1); });
  } finally { delete env.COMPANIES_HOUSE_API_KEY; }
});
test('GTM asks the register only for whoever runs a business with its own website', () => {
  const pages = [page('IČO: 03689000')], target = { id: '1', name: 'Lokál', domain: 'lokal.cz', roles: ['Owner'] };
  assert.equal(hasRegisterEntry(pages, target), 'CZ');
  assert.equal(hasRegisterEntry(pages, { ...target, roles: ['Head of Marketing'] }), null);
  assert.equal(hasRegisterEntry(pages, { ...target, url: 'https://lokal.cz/program' }), null);
  assert.equal(registerCountry('anker.com', [page('Registered in England and Wales')]), 'GB');
  assert.equal(registerCountry('anker.com', pages), null);
});
test('the page that prints the number is read last, and only where a register exists', () => {
  const home = { url: 'https://a.co.uk/', text: '', links: ['https://a.co.uk/terms', 'https://a.co.uk/about'] };
  assert.deepEqual(namePages([home], 3), ['https://a.co.uk/about']);
  assert.deepEqual(namePages([home], 3, true), ['https://a.co.uk/about', 'https://a.co.uk/terms']);
});
test('a long page keeps its footer', async () => {
  const { startAndEnd } = await import('../supabase/functions/_shared/site-crawler.ts');
  const text = startAndEnd(`Start ${'x '.repeat(10_000)}\nCompany number: 01234567`);
  assert.ok(text.startsWith('Start') && text.length < 11_000);
  assert.equal(numberOn([page(text)], 'GB'), '01234567');
});
test('the founder and the person are told which register', () => {
  const lead = { source: 'company', company: 'Lokál', place: 'Praha, Czechia', role: 'Managing director', latest_permalink: 'https://ares.gov.cz/ekonomicke-subjekty?ico=03689000' } as any;
  assert.equal(foundAt(lead), 'the Czech business register');
  assert.match(fitReasons(lead, [])[0], /^The Czech business register names them as Managing director/);
  assert.equal(registerName('https://ares.gov.cz.evil.example/'), null);
});
