import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { founderIdCardState, GOAL_PHRASE, introUpdateDraft, projectSetupCardVisible, type FounderIdCardInput, type FounderIdCardSlot } from '../src/lib/founderIdCompletion.ts';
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

test("a founder's first week is Project Setup's; after it the Founder ID card can take the slot", () => {
  const waiting = { ...base, projectSetupPending: true };
  assert.equal(founderIdCardState({ ...waiting, createdAt: '2026-12-15T13:00:00Z' }).show, false, 'day 6: Project Setup still has the slot');
  assert.deepEqual(founderIdCardState({ ...waiting, createdAt: '2026-12-14T11:00:00Z' }), { show: true, reason: 'day2' }, 'past day 7 the card shows');
  assert.deepEqual(founderIdCardState({ ...waiting, completedStages: 1, createdAt: '2026-12-01T00:00:00Z' }), { show: true, reason: 'stage' });
  assert.equal(founderIdCardState({ ...waiting, createdAt: null }).show, false, 'unknown signup date: Project Setup keeps it');
  assert.equal(founderIdCardState({ ...waiting, createdAt: '2026-12-01T00:00:00Z', dismissedAt: '2026-12-19T00:00:00Z' }).show, false, '"Not now" still holds');

  const setupCard = (founderIdCard: FounderIdCardSlot, createdAt: string | null, pending = true) => projectSetupCardVisible({ pending, createdAt, founderIdCard, now: NOW });
  assert.equal(setupCard('loading', '2026-12-18T00:00:00Z'), true, 'first week: shown without waiting');
  assert.equal(setupCard('loading', null), true, 'unknown signup date counts as the first week');
  assert.equal(setupCard('loading', '2026-12-01T00:00:00Z'), false, 'later: waits for the Founder ID card, so nothing swaps on screen');
  assert.equal(setupCard('shown', '2026-12-01T00:00:00Z'), false, 'later: never beside the Founder ID card');
  assert.equal(setupCard('hidden', '2026-12-01T00:00:00Z'), true, 'later: back when the Founder ID card shows nothing');
  assert.equal(setupCard('hidden', '2026-12-01T00:00:00Z', false), false, 'never once saved or dismissed');
});

test('Pulse Home wires one card per visit', () => {
  const live = readFileSync(new URL('../src/components/pulse/PulseHomeLive.tsx', import.meta.url), 'utf8');
  const setup = readFileSync(new URL('../src/components/pulse/ProjectSetupCard.tsx', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../src/components/pulse/FounderIdStartCard.tsx', import.meta.url), 'utf8');
  assert.match(live, /<ProjectSetupCard navigate=\{enterWorkspaceRoute\} founderIdCard=\{founderIdCard\} \/>/);
  assert.match(live, /onSlot=\{holdFounderIdSlot\}/);
  assert.match(live, /current === 'shown' \? current : slot/, 'once shown, the slot is kept for the visit');
  assert.match(setup, /projectSetupCardVisible\(\{ \.\.\.current, founderIdCard \}\)/);
  assert.match(setup, /select\('user_preferences,created_at'\)/);
  assert.match(card, /if \(!onSlot \|\| \(journeyType && user && data\.isPending\)\) return;/, 'reports only once the card has decided');
  assert.match(card, /project_setup_pending: view\.setupPending/);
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
  assert.match(card, /stageJourneyDraft\(user\.id, view\.draft, 'intro', \{ projectId, milestone: 'intro' \}\)/);
  assert.doesNotMatch(card, /\.insert\(|publish_profile_update/);
  assert.match(card, /Nothing is posted until you choose to/);
  for (const event of ['founder_id_card_shown', 'founder_id_card_opened', 'founder_id_card_dismissed']) assert.match(card, new RegExp(`'${event}', \\{ user_type`));
  const composer = readFileSync(new URL('../src/components/profile/JourneyPostComposer.tsx', import.meta.url), 'utf8');
  assert.match(composer, /intro: 'Started from your saved project details/);
});

// ---- Milestone share prompt (Pulse Home + Dashboard) ---------------------------
import { milestoneShareStage, STAGE_OUTPUT, stageLabel, stageSharePromptKey } from '../src/lib/milestoneShare.ts';

const milestone = {
  updates: 1, unshared: ['IDENTITY', 'VALIDATING'], handled: () => false, lastPromptAt: null, now: NOW,
  completedStages: [{ stage: 'IDENTITY', on: '2026-12-12' }, { stage: 'VALIDATING', on: '2026-12-18' }],
};

test('a stage completed since the last update is offered once, the furthest first', () => {
  assert.equal(milestoneShareStage(milestone), 'VALIDATING');
  assert.equal(milestoneShareStage({ ...milestone, handled: stage => stage === 'VALIDATING' }), 'IDENTITY');
  assert.equal(milestoneShareStage({ ...milestone, unshared: [] }), null, 'already shared after the last update');
  assert.equal(milestoneShareStage({ ...milestone, updates: 0 }), null, 'the first update has its own card');
});

test('at most one prompt a week, and only for stages finished in the last 14 days', () => {
  assert.equal(milestoneShareStage({ ...milestone, lastPromptAt: '2026-12-18T00:00:00Z' }), null);
  assert.equal(milestoneShareStage({ ...milestone, lastPromptAt: '2026-12-10T00:00:00Z' }), 'VALIDATING');
  assert.equal(milestoneShareStage({ ...milestone, completedStages: [{ stage: 'IDENTITY', on: '2026-11-20' }], unshared: ['IDENTITY'] }), null);
});

test('the Dashboard and Pulse Home share one key per stage, and the draft names what the stage gave', () => {
  assert.equal(stageSharePromptKey('u1', 'IDENTITY'), 'ct:stage-update-prompt:v1:u1:IDENTITY');
  assert.equal(stageLabel('VALIDATING'), 'Validation');
  for (const output of Object.values(STAGE_OUTPUT)) assert.doesNotMatch(output, /\d/, 'no figures');
  const panel = readFileSync(new URL('../src/components/dashboard/FounderJourneyPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /stageShareHandled\(userId, stage\)/);
  assert.match(panel, /markStageShareHandled\(userId, stage\)/);
  assert.doesNotMatch(panel, /ct:stage-update-prompt:v1/);
  const drafts = readFileSync(new URL('../src/lib/profileUpdateDraft.ts', import.meta.url), 'utf8');
  assert.match(drafts, /stage of my startup\$\{output \? `: I now have \$\{output\}` : ''\}\./);
});

// Posts linked to their project and milestone (profile_posts.project_id, milestone_key).
test('a prepared update carries its project and milestone; junk is dropped and a plain draft clears it', async () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) },
  });
  const { writeDraftLink, readDraftLink, clearDraftLink, POST_MILESTONE_KEYS } = await import('../src/lib/profileDraftLink.ts');
  const project = '7a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

  writeDraftLink('u1', { projectId: project, milestone: 'intro' });
  assert.deepEqual(readDraftLink('u1'), { project_id: project, milestone_key: 'intro' });
  assert.deepEqual(readDraftLink('u2'), {}, 'one founder never reads another founder\'s link');

  writeDraftLink('u1', { milestone: 'VALIDATING' });
  assert.deepEqual(readDraftLink('u1'), { milestone_key: 'VALIDATING' }, 'a milestone post names the stage only');

  writeDraftLink('u1', { projectId: 'not-a-uuid', milestone: 'FUNDRAISE' });
  assert.deepEqual(readDraftLink('u1'), {}, 'malformed ids and unknown stages never reach the insert');

  writeDraftLink('u1', { projectId: project });
  writeDraftLink('u1', {});
  assert.deepEqual(readDraftLink('u1'), {}, 'a later draft about nothing in particular clears the link');

  writeDraftLink('u1', { milestone: 'LAUNCH' });
  clearDraftLink('u1');
  assert.deepEqual(readDraftLink('u1'), {});

  values.set('ct:journey-draft-link:v1:u1', '{broken');
  assert.deepEqual(readDraftLink('u1'), {}, 'a corrupt entry is ignored, not thrown');

  const migration = readFileSync(new URL('../supabase/migrations/20261221100000_profile_posts_project_milestone.sql', import.meta.url), 'utf8');
  for (const key of POST_MILESTONE_KEYS) assert.ok(migration.includes(`'${key}'`), `${key} is allowed by the database check`);
  assert.match(migration, /user_id = NEW\.user_id/, 'the database keeps only the author\'s own project');
});

test('the composer writes the link only for a prepared draft, and the prompts pass it', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const composer = read('../src/components/profile/JourneyPostComposer.tsx');
  assert.match(composer, /const link = draftSource \? readDraftLink\(userId\) : \{\}/);
  assert.match(composer, /\.\.\.link,/, 'direct posts insert the columns');
  assert.match(composer, /roomKind && Object\.keys\(link\)\.length/, 'Rooms posts link after the RPC');
  const card = read('../src/components/pulse/FounderIdStartCard.tsx');
  assert.match(card, /'intro', \{ projectId, milestone: 'intro' \}/);
  assert.match(card, /'stage', \{ milestone: view\.stage \}/);
  assert.match(read('../src/components/dashboard/FounderJourneyPanel.tsx'), /'stage', \{ milestone: stage \}/);
});
