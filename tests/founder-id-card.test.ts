import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { founderIdCardState, GOAL_PHRASE, introUpdateDraft, type FounderIdCardInput } from '../src/lib/founderIdCompletion.ts';
import { POST_MAX_LENGTH } from '../src/lib/profilePosts.ts';

// The Founder ID start card on Pulse Home and the first update it prepares.
// All data is synthetic.
const NOW = new Date('2026-12-21T12:00:00Z');
const base: FounderIdCardInput = {
  userType: 'founder', updates: 0, completedStages: 0, projectImported: false, projectSetupPending: false,
  createdAt: '2026-12-21T09:00:00Z', dismissedAt: null, now: NOW,
};

test('shown once there is something to say: a completed stage, an import, or the second day', () => {
  assert.deepEqual(founderIdCardState(base), { show: false, reason: null }, 'not on the first day with nothing done');
  assert.deepEqual(founderIdCardState({ ...base, completedStages: 1 }), { show: true, reason: 'stage' });
  assert.deepEqual(founderIdCardState({ ...base, projectImported: true }), { show: true, reason: 'import' });
  assert.deepEqual(founderIdCardState({ ...base, createdAt: '2026-12-19T09:00:00Z' }), { show: true, reason: 'day2' });
  assert.deepEqual(founderIdCardState({ ...base, userType: 'builder', completedStages: 1 }), { show: true, reason: 'stage' });
});

test('never after the first update, never beside Project Setup, never for other account types', () => {
  const ready = { ...base, completedStages: 2 };
  assert.equal(founderIdCardState({ ...ready, updates: 1 }).show, false);
  assert.equal(founderIdCardState({ ...ready, projectSetupPending: true }).show, false);
  // Builders have no Project Setup card, so it never blocks them.
  assert.equal(founderIdCardState({ ...ready, userType: 'builder', projectSetupPending: true }).show, true);
  for (const userType of ['mentor', 'marketplace', 'investor', null]) assert.equal(founderIdCardState({ ...ready, userType }).show, false);
});

test('"Not now" hides it for 14 days, then it can come back', () => {
  const ready = { ...base, completedStages: 1 };
  assert.equal(founderIdCardState({ ...ready, dismissedAt: '2026-12-10T12:00:00Z' }).show, false);
  assert.equal(founderIdCardState({ ...ready, dismissedAt: '2026-12-06T12:00:00Z' }).show, true);
});

test('the founder draft introduces the project from saved fields, and leaves gaps blank to fill in', () => {
  const draft = introUpdateDraft('founder', { name: 'ClinicSlot', pitch: 'Bookings for dental clinics.', problem: 'Front desks lose hours to phone bookings', goal: GOAL_PHRASE.win_first_customer });
  assert.equal(draft, [
    'Introducing ClinicSlot: Bookings for dental clinics.',
    '',
    "The problem we're solving: Front desks lose hours to phone bookings",
    "What I'm working on now: Winning the first paying customer",
    '',
    "I'll share progress here as it happens.",
  ].join('\n'));
  const empty = introUpdateDraft('founder', {});
  assert.match(empty, /^Introducing my project\.\n/);
  assert.match(empty, /The problem we're solving: \n/);
});

test('the builder draft starts from the idea and the next step on the Builder path', () => {
  const draft = introUpdateDraft('builder', { pitch: 'Online booking for small clinics', goal: 'Define who it is for' });
  assert.match(draft, /^I'm starting to build something new\.\n/);
  assert.match(draft, /The problem I want to solve: Online booking for small clinics\n/);
  assert.match(draft, /What I'm doing first: Define who it is for\n/);
});

test('the draft never carries customers, traction, team or research, even when they are saved', () => {
  const imported = {
    name: 'ClinicSlot', pitch: 'Bookings', problem: 'Phone bookings', goal: 'Win the first customer',
    customers: '4 pilot clinics: Smile Co, Dent Plus', traction: '$1,200 MRR', team: 'Ana and Luis', research: 'Interview with Dr. Ruiz',
  };
  const draft = introUpdateDraft('founder', imported as Parameters<typeof introUpdateDraft>[1]);
  for (const secret of ['Smile Co', 'MRR', 'Luis', 'Dr. Ruiz', 'pilot clinics']) assert.doesNotMatch(draft, new RegExp(secret));
  // Long saved text is cut, and the whole draft fits a post.
  const long = introUpdateDraft('founder', { name: 'N'.repeat(500), pitch: 'P'.repeat(5000), problem: 'Q'.repeat(5000), goal: 'G'.repeat(5000) });
  assert.ok(long.length < POST_MAX_LENGTH && long.length < 1000);
});

test('the card prepares the draft in the composer and publishes nothing itself', () => {
  const card = readFileSync(new URL('../src/components/pulse/FounderIdStartCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /stageJourneyDraft\(user\.id, view\.draft, 'intro'\)/);
  assert.doesNotMatch(card, /\.insert\(|publish_profile_update/);
  assert.match(card, /Nothing is posted until you choose to/);
  for (const event of ['founder_id_card_shown', 'founder_id_card_opened', 'founder_id_card_dismissed']) assert.match(card, new RegExp(`'${event}', \\{ user_type`));
  const composer = readFileSync(new URL('../src/components/profile/JourneyPostComposer.tsx', import.meta.url), 'utf8');
  assert.match(composer, /intro: 'Started from your saved project details/);
});
