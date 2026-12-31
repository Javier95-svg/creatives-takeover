/** The seven findings of the 31 December review, each written from its failing example. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCase } from './helpers/pmfVerdictCases.ts';
import { CLAIMS, decideVerdict, whatWouldChange } from '../supabase/functions/_shared/pmf-verdict.ts';
import { exclusion, reviewed, verdictRecord, type EvidenceItem } from '../supabase/functions/_shared/pmf-findings.ts';
import { buildClaims, cleanClaims, testChange, type PmfSetup } from '../supabase/functions/_shared/pmf-claims.ts';
import { toBrief } from '../supabase/functions/_shared/discovery/brief.ts';
import { formatIcpRevisionBlock } from '../supabase/functions/_shared/icp-revision.ts';
import { suggestedNote } from '../src/lib/pmfHandover.ts';

const yes = { kind: 'job_role', sensitive: false, professionalAdults: true };
const names = (customer: string, problem = 'Paperwork takes too long', answer: Record<string, unknown> = yes) =>
  { const brief = toBrief(answer, { customer, problem, topic: 'paperwork', groups: [customer] }, null, []); return brief.namesAllowed && !brief.sensitive; };

test('R1: any profession can be searched when the model is sure, whatever the problem mentions', () => {
  for (const customer of ['dentists', 'independent vets', 'lawyers at small firms', 'recruiters', 'Head of Compliance, Head of Risk, MLRO', 'Fitness Coach', 'Multi-tool Ecommerce Sellers',
    'Pharmaceutical Manufacturer', 'Electronic music promoter', 'architects', 'photographers', 'plumbers', 'teachers', 'primary school teachers', 'data analysts', 'yoga teachers', 'buyers at retail chains',
    'student housing managers', "children's clothing shop owners", 'health visitors', 'patient care managers', 'debt advisers', 'dueños de restaurantes', 'directores de colegios', 'people operations managers', 'parents who run a business'])
    assert.equal(names(customer), true, customer);
  assert.equal(names('HR managers', 'Health insurance renewals take weeks'), true);
  assert.equal(names('private school managers', 'Students leave in the middle of the year'), true);
  assert.equal(names('nursery owners', 'Children arrive late and staff wait'), true);
  assert.equal(names('dentists', 'Kids miss their appointments'), true);
});

test('R1: private people, minors and sensitive subjects still get places only, even when the model says yes', () => {
  for (const customer of ['students', 'students at a university', 'high school pupils', 'student founders', 'kid entrepreneurs', 'teen developers', 'parents', 'parents of toddlers', 'patients', 'Cat owners aged 25-40',
    'Frequent Travelers', 'people in debt', 'people with diabetes', 'managers with depression', 'consumers', 'job seekers', 'home owners', 'women over 50', 'immigrants', 'estudiantes', 'pacientes de clínicas',
    'personas con ansiedad', 'menores de edad', '17-year-old founders', 'software engineers under 18', 'newlyweds', '高校生', 'школьники'])
    assert.equal(names(customer), false, customer);
  assert.equal(names('salon owners', 'They hide that they are bankrupt'), false);
  assert.equal(names('managers', undefined, { ...yes, roles: ['teenager'] }), false);
  assert.equal(names('dentists', undefined, { ...yes, professionalAdults: false }), false);
  assert.equal(names('dentists', undefined, { ...yes, sensitive: true }), false);
});

const base: PmfSetup = { customer: 'salon owners', problem: 'Clients cancel late.', topic: 'late cancellations', groups: ['salon owners'], revision: 1 };
const item = (claim: string, revision: number, more: object = {}) => ({ id: claim + revision, claim, supports: true, strength: 'active', status: 'accepted', origin: 'they_said',
  observation: { revision, verified: true, ...(claim === 'commitment' ? { event: 'paid', amount: 100, currency: 'USD' } : {}), ...more } }) as unknown as EvidenceItem;

test('R2: the page can tell better words from new terms before saving', () => {
  const claims = buildClaims(base), current = { ...base, hypotheses: claims };
  assert.deepEqual(testChange(current, base, claims), { changed: false, terms: false });
  assert.deepEqual(testChange(current, { ...base, bookingUrl: 'https://cal.com/x', groups: ['a', 'b'], focus: 'gap' }, claims), { changed: false, terms: false });
  assert.deepEqual(testChange(current, { ...base, problem: 'Clients cancel too late.' }, claims), { changed: true, terms: false });
  assert.deepEqual(testChange(current, base, claims.map((claim) => ({ ...claim, disproof: 'Nobody can describe it at all.' }))), { changed: true, terms: false });
  assert.deepEqual(testChange(current, { ...base, payment: { amount: 100, currency: 'USD' } }, claims), { changed: true, terms: true });
  assert.deepEqual(testChange({ ...current, payment: { amount: 100, currency: 'USD' }, requiredEvent: 'paid' }, { ...base, payment: { amount: 100, currency: 'USD' } }, claims), { changed: false, terms: false });
  assert.deepEqual(testChange({ ...base }, base, cleanClaims([], base)), { changed: false, terms: false });
});

test('R2: after new terms the same test keeps everything but the commitments', () => {
  const items = [item('problem', 1), item('gap', 1), item('commitment', 1), item('commitment', 2, { amount: 200 })];
  const terms: PmfSetup = { ...base, revision: 2, alsoFrom: [1], payment: { amount: 200, currency: 'USD' } };
  assert.deepEqual(reviewed(items, terms).map((entry) => entry.id), ['problem1', 'gap1', 'commitment2']);
  assert.deepEqual(reviewed(items, { ...base, revision: 2 }).map((entry) => entry.id), ['commitment2']);
  assert.deepEqual(reviewed(items, base).map((entry) => entry.id), ['problem1', 'gap1', 'commitment1']);
});

test('R3: refusing less counts against a price, refusing more says nothing', () => {
  const setup = { ...base, requiredEvent: 'paid' as const, payment: { amount: 100, currency: 'USD' } };
  const counts = (supports: boolean, amount: number, currency = 'USD') => exclusion({ ...item('commitment', 1, { event: supports ? 'paid' : 'declined', amount, currency }), supports }, setup) === null;
  assert.deepEqual([20, 99, 100, 101, 5000].map((amount) => counts(false, amount)), [true, true, true, false, false]);
  assert.deepEqual([20, 99, 100, 101, 5000].map((amount) => counts(true, amount)), [false, false, true, true, true]);
  assert.equal(counts(false, 0), false);
  assert.equal(counts(false, 50, 'PEN'), false);
  assert.match(exclusion({ ...item('commitment', 1, { event: 'declined', amount: 500 }), supports: false }, setup)!, /higher price/);
});

const good = { problem: '+active', priority: '+active', gap: '+active' } as const;
test('R4: only a group the founder named, or a text they approved, leaves the evidence view', () => {
  const { people, findings } = buildCase([{ n: 8, group: 'Clinics', says: good }, { n: 6, group: 'Salons', says: { problem: '-example', priority: '-active' } }]);
  const result = decideVerdict(people, findings);
  assert.equal(result.focus, 'Clinics');
  assert.equal(verdictRecord(result, [], 'x', 'now', ['clinics', 'salons']).focus, 'clinics');
  assert.equal(verdictRecord(result, [], 'x', 'now', ['salons']).focus, null);
  assert.equal(verdictRecord(result, [], 'x', 'now').focus, null);
  const block = formatIcpRevisionBlock('narrow', { firm: true, focus: 'clinics', sharedNote: 'They keep a paper list.', buyingSignals: ['SECRET'] });
  assert.match(block, /clinics/); assert.match(block, /paper list/); assert.doesNotMatch(block, /SECRET/);
  // The draft is written in one go: it cannot ask anybody anything.
  for (const text of [block, formatIcpRevisionBlock('pivot', {})]) assert.doesNotMatch(text, /Ask the founder/);
  assert.match(formatIcpRevisionBlock('pivot', {}), /do not guess/);
});
test('R4: the suggested text has no names or quotes', () => {
  const claims = decideVerdict([], []).claims;
  const rows = [{ ...item('gap', 1), statement: "Anna Ruiz's reminder app does not refill slots, says Anna.", quote: 'PRIVATE' }, { ...item('gap', 1), statement: 'Annabel is another word' }] as EvidenceItem[];
  const note = suggestedNote({ verdict: 'build', focus: null, claims }, rows, ['Anna Ruiz']);
  assert.match(note, /a customer's reminder app does not refill slots, says a customer/);
  assert.doesNotMatch(note, /Anna\b|Ruiz|PRIVATE/); assert.match(note, /Annabel/);
  assert.match(suggestedNote({ verdict: 'pivot', focus: 'late suppliers', claims }, [], []), /late suppliers/);
  assert.ok(suggestedNote({ verdict: 'build', focus: null, claims }, rows, ['A.*(', '']).length > 0);
});

test('R5: the advice never asks for something the rules refuse', () => {
  const { people, findings } = buildCase([{ n: 6, says: good }]);
  const [advice] = decideVerdict(people, findings).missing;
  assert.match(advice, /start a pilot, sign or introduce/);
  assert.match(advice, /booked call does not count/);
  for (const event of ['paid', 'pilot', 'other'] as const) assert.equal(exclusion(item('commitment', 1, { event }), base), null);
  assert.ok(exclusion(item('commitment', 1, { event: 'booked' }), base));
});

test('R6: an early founder sees a real way to a verdict, with every claim named', () => {
  for (const n of [0, 1, 2, 3]) {
    const { people, findings } = buildCase(n ? [{ n, source: 'referral', says: good }] : []);
    const route = whatWouldChange(people, findings, 'Main group').find((change) => change.answer === 'yes');
    assert.ok(route, `${n} people`);
    assert.ok(route.claims.length > 1); assert.notEqual(route.verdict, 'none');
  }
  const { people, findings } = buildCase([{ n: 6, says: good }]);
  assert.ok(whatWouldChange(people, findings, 'Main group').every((change) => change.claims.length === 1));
});

test('R6: a question whose yes and no lead to the same place is not offered', () => {
  const { people, findings } = buildCase([{ n: 8, group: 'A', says: { ...good, commitment: '+active' } }, { n: 4, group: 'B', says: { problem: '-example', priority: '-active' } }]);
  const changes = whatWouldChange(people, findings, 'A');
  for (const change of changes) assert.ok(!changes.some((other) => other !== change && other.claim === change.claim && other.verdict === change.verdict && other.focus === change.focus && other.firm === change.firm));
});

test('R7: there is always a next step', () => {
  const all = { ...good, commitment: '+active' } as const;
  const { people, findings } = buildCase([{ n: 3, group: 'A', says: all }, { n: 3, group: 'B', says: all }, { n: 2, group: 'clinics', says: { problem: '-active', priority: '-active' } }]);
  const result = decideVerdict(people, findings);
  assert.equal(result.verdict, 'none');
  assert.match(result.missing.join(' '), /Clinics: people here do not agree/);
  // Every mix of a few people and answers.
  const answers = ['+active', '-active', '+example', '-example'] as const;
  let seed = 7; const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let round = 0; round < 1500; round += 1) {
    const batches = Array.from({ length: 1 + pick(4) }, (_, index) => ({ n: 1 + pick(5), group: 'ABC'[pick(3)], source: ['referral', 'event', 'demo'][pick(3)],
      says: Object.fromEntries(CLAIMS.filter(() => pick(3) > 0).map((claim) => [claim, answers[pick(4)]])), index }));
    const made = buildCase(batches as Parameters<typeof buildCase>[0]);
    const answer = decideVerdict(made.people, made.findings);
    if (answer.verdict === 'none') assert.ok(answer.missing.length > 0, JSON.stringify(batches));
  }
});
