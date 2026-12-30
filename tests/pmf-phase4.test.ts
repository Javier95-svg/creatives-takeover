import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { encodeWav, founderLines, nameSpeakers, PART_SECONDS, SAMPLE_RATE, spokenLines, wavSeconds } from '../supabase/functions/_shared/pmf-recording.ts';
import type { ConversationRow, EvidenceItem } from '../supabase/functions/_shared/pmf-findings.ts';
import { bookingLink, calendarFile, personalLink } from '../src/lib/pmfBookingTimes.ts';
import { nextObjection, segmentText, winningCustomer, withInterviewNotes } from '../src/lib/pmfHandover.ts';
import { pmfSuccessRows, type PmfSuccess } from '../src/lib/pmfSuccess.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const setup = { customer: 'salon owners', problem: 'Clients cancel at the last minute.', topic: 'last-minute cancellations', groups: ['salon owners', 'barbers'] };
const person = (id: string, over: Partial<ConversationRow> = {}): ConversationRow => ({
  id, interviewee_name: `Person ${id}`, basic_profile: '', segment: 'salon owners', target_match: 'yes', relationship: 'stranger', found_through: 'web',
  solution_pitched: false, incentivized: false, source_lead_id: null, participant_key: `key-${id}`, talked_on: '2026-12-01', created_at: `2026-12-0${id}T10:00:00Z`, ...over });
let n = 0;
const item = (interview: string, claim: EvidenceItem['claim'], over: Partial<EvidenceItem> = {}): EvidenceItem => ({
  id: `i${++n}`, interview_id: interview, source_id: null, claim, supports: true, strength: 'active', statement: `${claim} is real for them`, quote: `Exact words ${claim} ${interview}`,
  origin: 'they_said', theme: null, status: 'accepted', created_at: '2026-12-10T10:00:00Z', ...over });

test('GTM Strategist gets a customer only once the problem is proven for them', () => {
  const conversations = ['1', '2', '3', '4', '5'].map((id) => person(id));
  assert.equal(winningCustomer({ setup, conversations, items: [] }), null);
  assert.equal(winningCustomer({ setup, conversations, items: conversations.map((row) => item(row.id, 'problem', { strength: 'opinion' })) }), null);
  const items = conversations.flatMap((row) => [item(row.id, 'problem'), item(row.id, 'priority')]);
  const winner = winningCustomer({ setup, conversations, items })!;
  assert.equal(winner.group, 'salon owners');
  assert.equal(winner.people, 5);
  assert.equal(winningCustomer({ setup, conversations, items: items.map((entry) => ({ ...entry, status: 'suggested' as const })) }), null);
  assert.equal(segmentText(winner, setup), 'salon owners who deal with last-minute cancellations');
});

test('Quotes and names never reach the plan, and using the customer twice does not repeat the notes', () => {
  const conversations = ['1', '2', '3', '4'].map((id) => person(id));
  const winner = winningCustomer({ setup, conversations, items: conversations.flatMap((row) => [item(row.id, 'problem'), item(row.id, 'priority')]) })!;
  assert.ok(winner.quotes.length > 0);
  const notes = withInterviewNotes(withInterviewNotes('My own note', winner), winner);
  assert.equal(notes.split('From PMF Lab interviews').length, 2);
  assert.match(notes, /^My own note/);
  assert.doesNotMatch(notes, /Exact words|Person \d/);
  assert.doesNotMatch(read('src/components/gtm/GTMWorkspaceIntake.tsx'), /winner\.quotes/);
});

test('The next objection is the one most customers raised, each person once', () => {
  const conversations = [person('1'), person('2'), person('3'), person('4', { target_match: 'no' })];
  const no = { supports: false } as const;
  const objection = nextObjection({ conversations, items: [
    item('1', 'gap', no), item('1', 'gap', no), item('1', 'gap', no),
    item('2', 'fit', no), item('3', 'fit', { ...no, quote: null, statement: 'They did not trust the reminder' }),
    item('4', 'priority', no), item('4', 'priority', no),
  ] })!;
  assert.equal(objection.claim, 'fit');
  assert.equal(objection.people, 2);
  assert.deepEqual(objection.heard.map((entry) => entry.quoted), [true, false]);
  assert.equal(nextObjection({ conversations, items: [item('1', 'gap'), item('2', 'fit', { ...no, status: 'suggested' }), item('4', 'fit', no)] }), null);
});

test('Recordings are cut into parts the free service accepts', () => {
  const part = encodeWav(new Float32Array(PART_SECONDS * SAMPLE_RATE));
  assert.equal(wavSeconds(part), PART_SECONDS);
  assert.ok(part.byteLength < 25_000_000);
  assert.equal(wavSeconds(new ArrayBuffer(10)), null);
  const lines = spokenLines([{ text: ' How do you do it today?' }, { text: ' I call each client.' }]);
  assert.equal(lines.length, 2);
  const guessed = nameSpeakers(lines, founderLines({ founder: [1] }, 2) ?? [1]);
  assert.match(guessed, /^Me: How do you do it today\?\nCustomer: I call each client\.$/m);
  assert.match(nameSpeakers(lines, null), /^Someone: /);
});

test('Recordings never go to Google and are never stored', () => {
  const source = read('supabase/functions/pmf-transcribe/index.ts');
  assert.doesNotMatch(source, /gemini|googleapis|storage\.from/i);
  assert.match(source, /reserve_pmf_audio/);
});

test('A booking link remembers the person, and other calendars are left alone', () => {
  const token = 'a'.repeat(32);
  assert.equal(personalLink(bookingLink('https://example.com', token), 'lead-1'), `https://example.com/talk/${token}?p=lead-1`);
  assert.equal(personalLink('https://cal.com/me', 'lead-1'), 'https://cal.com/me');
  assert.equal(personalLink(null, 'lead-1'), null);
});

test('The calendar file has the right times and cannot be broken by the text in it', () => {
  const file = calendarFile({ startsAt: '2027-01-05T09:30:00.000Z', minutes: 45, place: 'My office, 2nd floor;\nring twice' }, 'Conversation with Ana', new Date('2026-12-31T08:00:00Z'));
  assert.match(file, /DTSTART:20270105T093000Z\r\nDTEND:20270105T101500Z/);
  assert.match(file, /LOCATION:My office\\, 2nd floor\\;\\nring twice\r\n/);
});

test('The booking page is open to guests, hidden from search and works on a fresh load', () => {
  assert.match(read('src/App.tsx'), /path="\/talk\/:token"/);
  assert.match(read('src/pages/pmf/PMFBookingPage.tsx'), /noindex/);
  assert.match(read('vercel.json'), /\|talk\|?|talk\|/);
  const booking = read('supabase/functions/pmf-booking/index.ts');
  assert.match(booking, /book_pmf_slot/);
  const sql = read('supabase/migrations/20261231100000_pmf_lab_phase4.sql');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.book_pmf_slot/);
});

test('The report judges a target only when enough founders are counted', () => {
  const share = (done: number, of: number) => ({ done, of });
  const data: PmfSuccess = { generatedAt: '', decided: 0, confirmed: share(2, 4), agreed: share(3, 10), agreedWarm: share(2, 4), agreedCold: share(1, 6),
    fiveTalks: share(0, 0), verdict: share(1, 10), medianDays: null, quoted: share(0, 0), acted: share(0, 0) };
  const rows = pmfSuccessRows(data);
  assert.deepEqual(rows.slice(0, 5).map((row) => row.met), [null, true, null, false, null]);
  assert.equal(rows[2].value, 'Nobody yet');
});
