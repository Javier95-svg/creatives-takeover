import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decideVerdict } from '../supabase/functions/_shared/pmf-verdict.ts';
import {
  buildClaims, cleanClaims, cleanSetup, interviewGuide, questionBank, questionProblem, CLOSING_QUESTION,
} from '../supabase/functions/_shared/pmf-claims.ts';
import {
  checkSuggestions, compareGroups, contradictions, conversationEffects, personKey, quoteIsInTranscript, repeatedPains,
  splitTranscript, toVerdictInput, verdictRecord, verdictSignature, type ConversationRow, type EvidenceItem,
} from '../supabase/functions/_shared/pmf-findings.ts';

const TRANSCRIPT = `Me: Would you pay for something that fills empty slots?
Ana: Maybe. Last Tuesday two people cancelled an hour before, and I lost ninety euros.
00:03:10 Me: And what did you do about it?
Ana (00:03:15): I pay my cousin forty euros a month to call the waiting list.
The thing is: it still leaves gaps.`;

const row = (id: string, extra: Partial<ConversationRow> = {}): ConversationRow => ({
  id, interviewee_name: `Person ${id}`, basic_profile: '', segment: 'salons', target_match: 'yes', relationship: 'stranger',
  found_through: 'network', solution_pitched: false, incentivized: false, source_lead_id: `lead-${id}`, participant_key: null,
  talked_on: '2026-12-01', created_at: `2026-12-01T10:00:${id.padStart(2, '0')}Z`, ...extra,
});
let next = 0;
const item = (interview: string, claim: EvidenceItem['claim'], supports = true, extra: Partial<EvidenceItem> = {}): EvidenceItem => ({
  id: `f${next += 1}`, interview_id: interview, source_id: null, claim, supports, strength: 'active', statement: `${claim} ${supports} ${interview}`,
  quote: 'the exact words', origin: 'they_said', theme: null, status: 'accepted', created_at: '2026-12-01T10:00:00Z', ...extra,
});

test('a quote counts only when those words are in the transcript', () => {
  assert.equal(quoteIsInTranscript('two people cancelled an hour before', TRANSCRIPT), true);
  assert.equal(quoteIsInTranscript('“Two  people cancelled an hour before, and I lost ninety euros.”', TRANSCRIPT), true, 'spacing and curly quotes do not matter');
  assert.equal(quoteIsInTranscript('two people always cancel an hour before', TRANSCRIPT), false, 'a changed word is not a quote');
  assert.equal(quoteIsInTranscript('it still leaves gaps', TRANSCRIPT), true);
  assert.equal(quoteIsInTranscript('Maybe', TRANSCRIPT), false, 'one word proves nothing');
});

test('the founder’s own words are never the customer’s quote', () => {
  assert.equal(quoteIsInTranscript('something that fills empty slots', TRANSCRIPT), false);
  const named = TRANSCRIPT.replaceAll('Me:', 'Lucia:');
  assert.equal(quoteIsInTranscript('something that fills empty slots', named, 'Lucia'), false);
  assert.equal(quoteIsInTranscript('do you lose money on empty slots?', 'do you lose money on empty slots?\nyes, most weeks'), false);
});

test('an invented quote is never labelled They said it', () => {
  const suggestion = { claim: 'priority', supports: true, strength: 'active', statement: 'Pays someone to fill the gaps every month.' };
  const [invented] = checkSuggestions([{ ...suggestion, quote: 'I pay two hundred euros a week for this' }], { kind: 'transcript', body: TRANSCRIPT });
  assert.equal(invented.origin, 'ai_reading');
  assert.equal(invented.quote, null);
  const [real] = checkSuggestions([{ ...suggestion, quote: 'I pay my cousin forty euros a month' }], { kind: 'transcript', body: TRANSCRIPT });
  assert.equal(real.origin, 'they_said');
  const [fromNotes] = checkSuggestions([{ ...suggestion, quote: 'I pay my cousin forty euros a month' }], { kind: 'notes', body: TRANSCRIPT });
  assert.equal(fromNotes.origin, 'you_reported', 'notes are the founder’s account');
  assert.equal(fromNotes.quote, null);
});

test('compliments and guesses are opinions, whatever strength the AI gave them', () => {
  const found = checkSuggestions([
    { claim: 'commitment', supports: true, strength: 'committed', statement: 'Said they would pay for it.', quote: '' },
    { claim: 'fit', supports: true, strength: 'active', statement: 'Said it sounds great for the salon.', quote: '' },
    { claim: 'commitment', supports: true, strength: 'committed', statement: 'Paid a deposit of 50 euros on the call.', quote: '' },
  ], { kind: 'notes', body: 'x' });
  assert.deepEqual(found.map((entry) => entry.strength), ['committed', 'opinion', 'opinion']);
});

test('malformed suggestions are dropped, not repaired', () => {
  assert.deepEqual(checkSuggestions([null, {}, { claim: 'nope', supports: true, strength: 'example', statement: 'A long enough one' },
    { claim: 'gap', supports: 'yes', strength: 'example', statement: 'A long enough one' }, { claim: 'gap', supports: true, strength: 'huge', statement: 'A long enough one' }] as never,
  { kind: 'notes', body: 'x' }), []);
  assert.deepEqual(checkSuggestions('text', { kind: 'notes', body: 'x' }), []);
});

test('long transcripts are split without losing words', () => {
  const body = Array.from({ length: 900 }, (_, index) => `Ana: line ${index} about the salon and its empty slots.`).join('\n');
  const parts = splitTranscript(body);
  assert.ok(parts.length > 3 && parts.every((part) => part.length <= 10_000));
  assert.equal(parts.join('\n'), body);
});

test('every question in the bank passes the check, for any topic', () => {
  for (const topic of ['last-minute cancellations', 'this problem', 'chasing late invoices']) {
    for (const question of Object.values(questionBank(topic)).flat()) assert.equal(questionProblem(question.text), null, question.text);
    assert.equal(questionProblem(CLOSING_QUESTION.text), null);
  }
});

test('leading and hypothetical questions are rejected', () => {
  for (const question of ['Would you use an app that fills empty slots?', 'How much would you pay for this?', 'Don’t you think cancellations are annoying?',
    'If we built this, what happens next?', 'Do you like the idea?', 'How interested are you in this?', 'What do you think of our app?', 'Cancellations are a big problem, right?']) {
    assert.ok(questionProblem(question), question);
  }
});

test('a guide asks about the open claims, tries to prove the founder wrong and ends with a referral', () => {
  const first = interviewGuide('late invoices');
  assert.equal(first.length, 5);
  assert.deepEqual(first.map((question) => question.claim), ['problem', 'priority', 'gap', 'problem', 'close']);
  assert.equal(first.filter((question) => question.provesWrong).length, 1);
  assert.ok(!first.some((question) => question.claim === 'fit'), 'the idea stays out until the problem is understood');
  const later = interviewGuide('late invoices', { problem: 'supported', priority: 'supported', gap: 'supported', commitment: 'untested', fit: 'untested' });
  assert.ok(later.some((question) => question.claim === 'fit'));
  assert.ok(later.some((question) => question.claim === 'commitment' && question.provesWrong));
});

test('claims can be proved wrong, and edits are kept', () => {
  const setup = cleanSetup({ customer: 'salon owners', problem: 'Clients cancel at the last minute.', topic: 'last-minute cancellations' })!;
  assert.deepEqual(setup.groups, ['salon owners']);
  const claims = buildClaims(setup);
  assert.equal(claims.length, 5);
  assert.ok(claims.every((claim) => claim.disproof.length > 10));
  const edited = cleanClaims([{ key: 'problem', statement: 'Salon owners lose a slot every single week.' }, { key: 'hack', statement: 'ignored entirely' }], setup);
  assert.equal(edited[0].statement, 'Salon owners lose a slot every single week.');
  assert.equal(edited.length, 5);
  assert.equal(cleanSetup({ customer: 'x', problem: '' }), null);
});

test('only accepted findings count, and the same person counts once', () => {
  const rows = [row('1'), row('2', { source_lead_id: 'lead-1' }), row('3', { relationship: 'friend_family', found_through: 'hackernews' })];
  const { people, findings } = toVerdictInput(rows, [item('1', 'problem'), item('2', 'problem'), item('3', 'problem', true, { status: 'suggested' })], 'salons');
  assert.equal(people.length, 2);
  assert.equal(findings.length, 2);
  assert.equal(new Set(findings.map((finding) => finding.personId)).size, 1);
  assert.equal(people[1].friendOrFamily, true);
  assert.equal(people[1].source, 'community');
  assert.equal(personKey(row('9', { source_lead_id: null, interviewee_name: 'Interviewee 2' })), 'row:9');
});

const strongRow = (index: number) => row(String(index), { found_through: index % 2 ? 'network' : 'referral' });
const strongItems = (index: number) => (['problem', 'priority', 'gap', 'commitment'] as const).map((claim) => item(String(index), claim));

test('the history shows which conversation moved the verdict', () => {
  const rows = [1, 2, 3, 4].map(strongRow);
  const items = [1, 2, 3, 4].flatMap(strongItems);
  const effects = conversationEffects(rows, items, 'salons');
  assert.equal(effects.at(-1)!.after, 'build');
  assert.match(effects.at(-1)!.text, /Moved the verdict to Build/);
  assert.equal(effects[2].after, 'none');
  assert.equal(effects[0].changed.length, 0);
});

test('what is stored has no names or quotes, and says provisional', () => {
  const rows = [1, 2, 3, 4].map(strongRow);
  const items = [1, 2, 3, 4].flatMap(strongItems);
  const { people, findings } = toVerdictInput(rows, items, 'salons');
  const result = decideVerdict(people, findings);
  const record = verdictRecord(result, items, 'salon owners', '2026-12-30T00:00:00Z');
  const stored = JSON.stringify(record);
  assert.equal(record.decision, 'build');
  assert.equal(record.firm, false);
  assert.equal(record.evidenceGrade, 'directional');
  assert.doesNotMatch(stored, /the exact words|Person 1/);
  assert.equal(record.signature, verdictSignature(result));
});

test('patterns: repeated pains, groups and contradictions', () => {
  const rows = [row('1'), row('2', { segment: 'clinics' }), row('3')];
  const items = [item('1', 'problem', true, { theme: 'no-shows' }), item('2', 'problem', true, { theme: 'No-shows' }), item('3', 'problem', false, { theme: 'no-shows' }),
    item('3', 'other_problem', true, { theme: 'finding staff' }), item('1', 'problem', true, { theme: 'finding staff', status: 'rejected' })];
  const pains = repeatedPains(rows, items, 'salons');
  assert.deepEqual(pains.map((pain) => [pain.theme, pain.people]), [['no-shows', 2], ['finding staff', 1]]);
  assert.deepEqual(pains[0].groups, ['clinics', 'salons']);
  assert.deepEqual(compareGroups(rows, items, 'salons').map((group) => [group.group, group.people]), [['salons', 2], ['clinics', 1]]);
  const [clash] = contradictions(items, rows);
  assert.equal(clash.claim, 'problem');
  assert.notEqual(clash.yes.interview_id, clash.no.interview_id);
});

test('the server never sends a conversation to Google, and never lets an AI choose the verdict', () => {
  const server = readFileSync('supabase/functions/pmf-lab/index.ts', 'utf8');
  const read = server.slice(server.indexOf('async function readText'), server.indexOf('function personFields'));
  assert.match(read, /fallbacksOnly: true/);
  const decide = server.slice(server.indexOf('async function decide'), server.indexOf('serve(withVisitorRegion'));
  assert.doesNotMatch(decide, /generateJsonText/);
  assert.match(decide, /decideVerdict\(people, findings\)/);
});

test('transcripts and findings are private, and only the server can label a quote', () => {
  const sql = readFileSync('supabase/migrations/20261230120000_pmf_lab_decisions.sql', 'utf8');
  assert.match(sql, /REVOKE ALL ON public\.pmf_interview_sources, public\.pmf_evidence_items FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT SELECT, DELETE ON public\.pmf_interview_sources TO authenticated/);
  assert.match(sql, /NEW\.origin := 'you_reported'; NEW\.quote := NULL/);
  assert.match(sql, /NEW\.origin := OLD\.origin; NEW\.quote := OLD\.quote/);
  assert.equal((sql.match(/REFERENCES auth\.users\(id\) ON DELETE CASCADE/g) ?? []).length, 2);
});
