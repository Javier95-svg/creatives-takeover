import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { explainVerdict } from '../supabase/functions/_shared/pmf-findings.ts';
import { decideVerdict } from '../supabase/functions/_shared/pmf-verdict.ts';

import { buildInvitation, fitReasons, outreachAdvice, rankPeople, type PersonLead } from '../src/lib/pmfPeople.ts';

const lead = (id: string, extra: Partial<PersonLead> = {}): PersonLead => ({ id, status: 'new', source: 'web', username: id, rank_score: 0, last_seen_at: '2026-12-01T00:00:00Z', ...extra });
const now = new Date('2026-12-30T12:00:00Z');

test('agreed calls and replies come before new people, then the best fit first', () => {
  const order = rankPeople([
    lead('stranger', { rank_score: 99 }), lead('friend', { source: 'network', customer_group: 'Clinics' }),
    lead('replied', { status: 'replied' }), lead('booked', { status: 'interview_scheduled' }),
    lead('done', { status: 'interviewed' }), lead('no', { status: 'dismissed' }), lead('waiting', { status: 'contacted' }),
    lead('needed', { customer_group: 'Salons' }),
  ], ['Clinics', 'Salons'], 'Salons', now).map((item) => item.id);
  assert.deepEqual(order, ['booked', 'replied', 'needed', 'friend', 'stranger']);
});

test('every person comes with a reason in words', () => {
  assert.deepEqual(fitReasons(lead('a', { source: 'referral', referred_by: 'Ana', customer_group: 'Clinics' }), ['Clinics']), ['Matches Clinics', 'Introduced by Ana']);
  assert.deepEqual(fitReasons(lead('b'), ['Clinics']), ['Check that they have this problem before you write']);
});

test('after ten unanswered messages the advice is to change the message, not to add people', () => {
  const sent = (count: number) => Array.from({ length: count }, (_, index) => lead(String(index), { status: 'contacted' }));
  assert.equal(outreachAdvice(sent(9)), null);
  assert.match(outreachAdvice(sent(10)) ?? '', /Do not add more names yet/);
  assert.equal(outreachAdvice([...sent(12), lead('yes', { status: 'replied' })]), null);
});

test('no invitation without a personal detail, and no demo link before the problem is tested', () => {
  const input = { name: 'Ana Ruiz', detail: 'You wrote about losing Fridays to invoices', topic: 'late invoices', customer: 'studio owners', demoUrl: 'https://demo.test' };
  assert.equal(buildInvitation({ ...input, detail: 'hi' }), null);
  const first = buildInvitation(input) ?? '';
  assert.match(first, /^Hi Ana,\n\nYou wrote about losing Fridays to invoices\./);
  assert.doesNotMatch(first, /demo\.test/);
  assert.doesNotMatch(first, /would you (use|pay|buy)/i);
  assert.match(buildInvitation({ ...input, problemTested: true }) ?? '', /demo\.test/);
  assert.match(buildInvitation({ ...input, bookingUrl: 'https://cal.test/me' }) ?? '', /pick a time here: https:\/\/cal\.test\/me/);
});

test('a claim most people deny is a warning; a split is not reported as a no', () => {
  const people = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, group: 'Clinics', target: 'yes' as const, source: 'network', order: index }));
  const said = (count: number, yes: number) => people(count).map((person, index) => ({ id: `f${index}`, personId: person.id, claim: 'problem' as const, supports: index < yes, strength: 'example' as const, quoted: true }));
  assert.match(explainVerdict(decideVerdict(people(4), said(4, 0)), 'clinics'), /Most of the 4 people so far say no/);
  assert.match(explainVerdict(decideVerdict(people(4), said(4, 2)), 'clinics'), /does not mean the idea is bad/);
});

test('the next conversation starts with a clean form, so "not my customer" never carries over', () => {
  const form = readFileSync(new URL('../src/components/pmf/lab/ConversationForm.tsx', import.meta.url), 'utf8');
  assert.match(form, /setText\(''\); setKind\(null\);[\s\S]{0,120}setPerson\(personFromLead\(lead, setup\)\)/);
});
