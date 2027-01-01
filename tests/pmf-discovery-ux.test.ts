import assert from 'node:assert/strict';
import test from 'node:test';

import { followUpMessage } from '../src/lib/pmfDiscoveryOutreach.ts';
import {
  conversationProgress, followUpDate, followUpLabel, followUpState, groupConversations, nextAction, tabFor,
  type ConversationLead,
} from '../src/lib/pmfConversations.ts';
import { buildSequenceCopy } from '../supabase/functions/_shared/retention-sequence-copy.ts';
import { readFileSync } from 'node:fs';

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const now = new Date(2026, 9, 15, 12, 0, 0);
const lead = (id: string, status: ConversationLead['status'], extra: Partial<ConversationLead> = {}): ConversationLead =>
  ({ id, status, rank_score: 50, last_seen_at: '2026-10-10T00:00:00Z', follow_up_at: null, ...extra });

test('conversations group into four tabs, with due follow-ups first and not-a-fit kept apart', () => {
  assert.equal(tabFor('new'), 'to_contact');
  assert.equal(tabFor('saved'), 'to_contact');
  assert.equal(tabFor('interview_scheduled'), 'booked');
  assert.equal(tabFor('dismissed'), null);

  const { groups, dismissed } = groupConversations([
    lead('later', 'contacted', { follow_up_at: new Date(2026, 9, 20, 9).toISOString() }),
    lead('overdue', 'contacted', { follow_up_at: new Date(2026, 9, 13, 9).toISOString() }),
    lead('today', 'contacted', { follow_up_at: new Date(2026, 9, 15, 9).toISOString() }),
    lead('low', 'new', { rank_score: 10 }),
    lead('high', 'saved', { rank_score: 90 }),
    lead('gone', 'dismissed'),
  ], now);
  assert.deepEqual(groups.contacted.map((item) => item.id), ['overdue', 'today', 'later']);
  assert.deepEqual(groups.to_contact.map((item) => item.id), ['high', 'low']);
  assert.deepEqual(dismissed.map((item) => item.id), ['gone']);
});

test('each person has one next step, and follow-ups read in plain words', () => {
  assert.equal(nextAction('new').action, 'write_message');
  assert.equal(nextAction('contacted').label, 'They said yes: book an interview');
  assert.equal(nextAction('interview_scheduled').action, 'log_interview');
  assert.equal(nextAction('interviewed').action, 'see_evidence');
  assert.equal(nextAction('dismissed').action, 'restore');

  const reminder = followUpDate(3, now);
  assert.equal(reminder.getDate(), 18);
  assert.equal(reminder.getHours(), 9);
  assert.equal(followUpState(lead('x', 'contacted', { follow_up_at: reminder.toISOString() }), now), 'upcoming');
  // A reminder only matters while waiting for a reply.
  assert.equal(followUpState(lead('x', 'interview_scheduled', { follow_up_at: reminder.toISOString() }), now), null);
  assert.equal(followUpLabel(new Date(2026, 9, 15, 9).toISOString(), now), 'Follow up today');
  assert.equal(followUpLabel(new Date(2026, 9, 16, 9).toISOString(), now), 'Follow up tomorrow');
  assert.equal(followUpLabel(new Date(2026, 9, 1, 9).toISOString(), now), 'Follow-up overdue');
});

test('progress counts conversations against the five a first read needs', () => {
  const progress = conversationProgress([
    lead('a', 'new'), lead('b', 'saved'),
    lead('c', 'contacted', { follow_up_at: new Date(2026, 9, 14, 9).toISOString() }),
    lead('d', 'contacted', { follow_up_at: new Date(2026, 9, 30, 9).toISOString() }),
  ], 2, now);
  assert.deepEqual(progress, { interviews: 2, target: 5, percent: 40, toContact: 2, followUpsDue: 1 });
  assert.equal(conversationProgress([], 9, now).percent, 100);
});

test('the follow-up email names the person and points to Customer Discovery', () => {
  const facts = { firstName: 'Maya', projectTitle: 'Invoice Nudge' } as Parameters<typeof buildSequenceCopy>[1];
  const discovery = buildSequenceCopy('follow_up_due', facts, { followUpName: 'u/ana_designs', followUpKind: 'discovery' });
  assert.equal(discovery.subject, 'Time to follow up with u/ana_designs');
  assert.match(discovery.opener, /reached out to u\/ana_designs on Invoice Nudge/);
  assert.match(discovery.followUp[0], /Customer Discovery/);
  const investor = buildSequenceCopy('follow_up_due', facts, { followUpKind: 'investor' });
  assert.equal(investor.subject, 'Your investor follow-up is due');
});

test('reminders are scheduled with the person, and reach the founder', () => {
  const leadsLib = source('src/lib/pmfDiscoveryLeads.ts');
  assert.match(leadsLib, /reasonKey: 'discovery_follow_up_due'/);
  assert.match(leadsLib, /ctaUrl: `\/pmf-lab\?mode=discover&lead=\$\{encodeURIComponent\(lead\.id\)\}`/);
  assert.match(leadsLib, /metadata: \{ name: leadDisplayHandle\(lead\), kind: 'discovery' \}/);
  // Booking, logging or dismissing someone clears their reminder.
  assert.match(source('src/hooks/useDiscoveryLeads.ts'), /if \(lead && status !== 'contacted'\) \{\s*await clearLeadFollowUp/);

  const cues = source('supabase/functions/process-return-cues/index.ts');
  assert.match(cues, /if \(!isServiceRoleToken\(authorization, serviceKey\) && \(!cronSecret \|\| suppliedCron !== cronSecret\)\)/);
  assert.match(cues, /sequence: 'follow_up_due'/);
  assert.doesNotMatch(cues, /sequence: 'progress_nudge'/);
  // The role claim is only trusted behind the gateway's signature check.
  assert.match(source('supabase/config.toml'), /\[functions\.process-return-cues\][^[]*verify_jwt = true/);

  const migration = source('supabase/migrations/20261016120000_discovery_follow_ups.sql');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS follow_up_at timestamptz/);
  assert.match(migration, /WHEN 'discovery_follow_up_due' THEN left\('Time to follow up with '/);
  assert.match(migration, /'Authorization', 'Bearer ' \|\| \(SELECT value FROM private\.service_config WHERE key = 'supabase_service_key'\)/);
  assert.doesNotMatch(migration, /return_cue_cron_secret/);
});

test('a Rooms question is drafted for the stage, in the matching room', async () => {
  const { askRoom, draftCommunityQuestion, PMF_DISCOVERY_ORIGIN } = await import('../src/lib/pmfCommunityAsk.ts');
  assert.deepEqual([askRoom('problem_discovery').room, askRoom('solution_validation').room, askRoom('pricing').room], ['customers', 'product', 'pricing']);
  const draft = draftCommunityQuestion({ stage: 'problem_discovery', audience: 'freelance designers', problem: 'Clients pay invoices weeks late.' });
  assert.equal(draft.title, 'Freelance designers: does this happen to you?');
  assert.match(draft.body, /freelance designers have:\n\nClients pay invoices weeks late\.\n\n/);
  assert.match(draft.body, /No pitch/);
  assert.equal(draft.kind, 'discussion');
  assert.equal(draftCommunityQuestion({ stage: 'pricing', audience: '', problem: 'x' }).title, 'Founders: what does this cost you today?');
  assert.equal(PMF_DISCOVERY_ORIGIN, 'pmf_discovery');

  // The rooms used must exist.
  const topics = source('src/lib/launchpadTopics.ts');
  for (const room of ['customers', 'product', 'pricing']) assert.match(topics, new RegExp(`slug: '${room}'`));
});

test('asking in Rooms keeps the founder on PMF Lab, links the post to the idea and turns replies into people', () => {
  const composer = source('src/components/launchpad/PostComposerDialog.tsx');
  assert.match(composer, /if \(onPublished\) onPublished\(id\);\s*else navigate\(postPath\(id\)\);/);
  assert.match(composer, /setTitle\(initialTitle \?\? ''\);\s*setContent\(initialBody \?\? ''\);/);
  // source_type only allows legacy values, so the origin lives in source_data.
  const launchpad = source('src/lib/launchpad.ts');
  assert.match(launchpad, /source_type: 'manual',\s*source_data: input\.source \? \{ origin: input\.source\.origin, \.\.\.\(input\.source\.data \?\? \{\}\) \} : null/);
  assert.match(launchpad, /\.contains\('source_data', source\)/);

  const ask = source('src/components/pmf/PMFAskCommunity.tsx');
  assert.match(ask, /const source = \{ origin: PMF_DISCOVERY_ORIGIN, validationContextId \};/);
  assert.match(ask, /filter\(\(comment\) => comment\.user_id !== user\?\.id\)/);
  assert.match(ask, /upsertPlatformLead\(user\.id, \{\s*validationContextId,\s*platformUserId: comment\.user_id/);
  assert.match(source('src/lib/pmfDiscoveryLeads.ts'), /platform: 'Rooms'/);
});

test('a contacted person can be answered either way, and a no is recorded as a reply', () => {
  const pipeline = source('src/components/pmf/PMFDiscoveryPipeline.tsx');
  assert.match(pipeline, /setStatus\(lead\.id, 'dismissed', 'said_no'\)[\s\S]{0,200}They said no/);
  const leadsLib = source('src/lib/pmfDiscoveryLeads.ts');
  assert.match(leadsLib, /logDiscoveryLeadActivity\(userId, leadId, 'status_changed', reason \? \{ status, reason \} : \{ status \}\)/);
  assert.match(source('src/hooks/useDiscoveryLeads.ts'), /updateDiscoveryLeadStatus\(user\.id, leadId, status, reason\)/);
});

test('each idea has its own list, so the list matches that idea\'s progress', () => {
  const migration = source('supabase/migrations/20261017120000_discovery_leads_per_idea.sql');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS validation_context_id uuid\s+REFERENCES public\.prebuild_validation_contexts\(id\) ON DELETE SET NULL/);
  assert.match(migration, /DROP CONSTRAINT IF EXISTS pmf_discovery_leads_user_id_source_normalized_username_key/);
  assert.match(migration, /UNIQUE \(user_id, validation_context_id, source, normalized_username\)/);
  // A search's people join the search's idea.
  assert.match(migration, /SELECT validation_context_id INTO v_context_id\s+FROM public\.pmf_customer_discovery/);
  assert.match(migration, /ON CONFLICT \(user_id, validation_context_id, source, normalized_username\) DO UPDATE/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.finalize_pmf_discovery_leads\(uuid, uuid, jsonb\) TO service_role/);

  const leadsLib = source('src/lib/pmfDiscoveryLeads.ts');
  assert.match(leadsLib, /validation_context_id\.eq\.\$\{validationContextId\},validation_context_id\.is\.null/);
  assert.equal((leadsLib.match(/onConflict: LEAD_CONFLICT/g) ?? []).length, 2, 'Rooms and people added by hand both key on the idea');
  assert.match(leadsLib, /const LEAD_CONFLICT = 'user_id,validation_context_id,source,normalized_username';/);
  assert.match(source('src/pages/PMFLabPage.tsx'), /useDiscoveryLeads\(Boolean\(user && hasAccess && validationContextId\), validationContextId\)/);
  assert.match(source('src/components/pmf/PMFAskCommunity.tsx'), /upsertPlatformLead\(user\.id, \{\s*validationContextId,/);
});

test('finding people starts with someone you know, then a search, the places they meet and one shared list', () => {
  const page = source('src/pages/PMFLabPage.tsx');
  assert.match(page, /useCustomerDiscovery\(user && hasAccess \? validationContextId : null, originatingHandoffId\)/);
  assert.match(page, /<FindPeople[\s\S]*known=\{<AddPeople[\s\S]*<PMFDiscoveryPipeline[\s\S]*<NextConversation[\s\S]*<BookingTimes/);
  const ways = source('src/components/pmf/lab/FindPeople.tsx');
  assert.match(ways, /Add someone you know[\s\S]*Search for people[\s\S]*Places they meet[\s\S]*\{list\}[\s\S]*Pay to reach people/);
  const pipeline = source('src/components/pmf/PMFDiscoveryPipeline.tsx');
  assert.match(pipeline, /From your latest search/);
  assert.match(pipeline, /fetchLeadActivities/);
  assert.match(pipeline, /Export CSV/);
  assert.match(pipeline, /<WhyThisPerson/);
  assert.doesNotMatch(pipeline, /useDiscoveryLeads\(/, 'the pipeline uses the list it is given');
  assert.match(followUpMessage('ana'), /^Hi ana, just following up/);
});
