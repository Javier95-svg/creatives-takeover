import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPulseJourney } from '../src/lib/pulseJourney.ts';
import { PROJECT_IMPORT_ROUTES, UNSUPPORTED_IMPORTS, availableImportRoutes, unsupportedConnectionRequest } from '../src/lib/projectImportRoutes.ts';
import { homeToolActions } from '../src/lib/pulseHomeRecommendations.ts';
import { importedProject, resolvePulseContext } from '../supabase/functions/_shared/pulse-context.ts';
import { formatProjectContext } from '../supabase/functions/_shared/project-context.ts';
import { connectionRequestRule, importRoutesRule } from '../supabase/functions/_shared/pulse-journey.ts';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { readPulseUsage, resetPulseModelCooldowns } from '../supabase/functions/_shared/pulse-llm.ts';
import { validateHomeActions } from '../src/lib/pulseHome.ts';
import { pulseScope } from '../src/lib/pulseScope.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

// Two journeys: a Founder brings an existing project in, a Builder starts from
// an idea; both can document progress on their Founder ID. All data is synthetic.
const project = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const session = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-21T12:00:00Z');
const emptyId = { startup_name: null, startup_tagline: null, startup_description: null, startup_links: null, website_url: null };
const ready = (tool: string, on: string) => ({ tool, status: 'ready', completed_at: on, updated_at: on });

const IMPORT = {
  name: 'ClinicSlot', pitch: 'Bookings for dental clinics', description: 'Online booking for independent dental clinics.',
  problem: 'Front desks lose hours to phone bookings', customer: 'Independent dental clinic owners', businessModel: 'subscription', stage: 'mvp',
  customers: '4 pilot clinics', traction: '120 bookings in October', team: 'Two founders', industry: ['HealthTech'], website: 'https://clinicslot.example',
  demo: '', pitchDeck: '', sources: { problem: 'deck.pdf', customer: 'deck.pdf', traction: 'deck.pdf', demo: 'deck.pdf' }, importedAt: '2026-12-10T09:00:00.000Z',
};

// ---- The journey block (pure) ---------------------------------------------
test('a Builder with an idea picked is on step 2 of 3: define who it is for in ICP Builder', () => {
  const journey = buildPulseJourney({ userType: 'builder', now: NOW, outcomes: [], posts: { count: 0, lastAt: null }, answers: [],
    profile: { ...emptyId, created_at: '2026-12-18T00:00:00Z', user_preferences: { validationDraft: { chosenIdeaId: 'idea-2' } } } });
  assert.deepEqual(journey.builderPath, { step: 2, of: 3, done: 1, next: { tool: 'ICP Builder', title: 'Define who it is for', route: '/icp-builder' }, complete: false });
  assert.equal(journey.projectImport, undefined, 'import status is a Founder concern');
  assert.equal(journey.daysSinceSignup, 3);
});

test('a Builder with a ready ICP and PMF result has finished the path, and both stages are listed', () => {
  const journey = buildPulseJourney({ userType: 'builder', now: NOW, posts: { count: 0, lastAt: null }, answers: [], profile: emptyId,
    outcomes: [ready('icp_builder', '2026-12-01T00:00:00Z'), ready('pmf_lab', '2026-12-15T00:00:00Z'), { tool: 'demo_studio', status: 'draft' }] });
  assert.equal(journey.builderPath?.complete, true);
  assert.equal(journey.builderPath?.next, null);
  assert.deepEqual(journey.completedStages.map(stage => [stage.stage, stage.on]), [['IDENTITY', '2026-12-01'], ['VALIDATING', '2026-12-15']]);
  assert.doesNotMatch(JSON.stringify(journey.completedStages), /PROTOTYPE/, 'a draft never completes a stage');
});

test('answered lists only onboarding answers actually given, from the project or the profile', () => {
  const journey = buildPulseJourney({ userType: 'founder', now: NOW, outcomes: [], posts: { count: 0, lastAt: null }, profile: emptyId,
    answers: [{ primaryGoal: 'first_customers', blocker: 'customer_clarity', runwayMonths: '', weeklyCapacityHours: null, sectors: [] }, { fundraisingStatus: 'not_now' }, { startupBrief: null }] });
  assert.deepEqual(journey.answered.sort(), ['blocker', 'fundraisingStatus', 'primaryGoal']);
});

test('Founder ID: what is missing, and the stages completed since the last update', () => {
  const journey = buildPulseJourney({ userType: 'founder', now: NOW, answers: [],
    profile: { ...emptyId, username: 'ana', startup_name: 'ClinicSlot', website_url: 'https://clinicslot.example' },
    posts: { count: 1, lastAt: '2026-12-05T00:00:00Z' },
    outcomes: [ready('icp_builder', '2026-12-01T00:00:00Z'), ready('pmf_lab', '2026-12-15T00:00:00Z')] });
  assert.deepEqual(journey.founderId, { hasLink: true, missing: ['tagline', 'description'], updates: 1, lastUpdateOn: '2026-12-05', unsharedMilestones: ['VALIDATING'] });
  const none = buildPulseJourney({ userType: 'founder', now: NOW, answers: [], profile: emptyId, posts: { count: 0, lastAt: null }, outcomes: [ready('icp_builder', '2026-12-01T00:00:00Z')] });
  assert.deepEqual(none.founderId.missing, ['name', 'tagline', 'description', 'links', 'update']);
  assert.deepEqual(none.founderId.unsharedMilestones, ['IDENTITY']);
});

test('a Founder\'s import status: this project\'s import wins over the account-wide preference', () => {
  const base = { userType: 'founder' as const, now: NOW, answers: [], outcomes: [], posts: { count: 0, lastAt: null } };
  assert.equal(buildPulseJourney({ ...base, profile: emptyId }).projectImport, 'not_started');
  assert.equal(buildPulseJourney({ ...base, profile: { ...emptyId, user_preferences: { project_import_dismissed_at: '2026-12-01' } } }).projectImport, 'dismissed');
  assert.equal(buildPulseJourney({ ...base, profile: { ...emptyId, user_preferences: { project_import_completed_at: '2026-12-01' } } }).projectImport, 'saved');
  // Imported another project, not this one.
  assert.equal(buildPulseJourney({ ...base, projectImported: false, profile: { ...emptyId, user_preferences: { project_import_completed_at: '2026-12-01' } } }).projectImport, 'not_started');
  assert.equal(buildPulseJourney({ ...base, projectImported: true, profile: emptyId }).projectImport, 'saved');
});

// ---- Imported project details -----------------------------------------------
test('imported details are read compactly, dated and labelled founder-reported; sources only for fields kept', () => {
  const imported = importedProject(IMPORT)!;
  assert.equal(imported.importedOn, '2026-12-10');
  assert.match(imported.provenance, /Founder-reported, not verified/);
  assert.match(imported.provenance, /outranks it/);
  const fields = imported.fields as Record<string, unknown>;
  assert.equal(fields.problem, IMPORT.problem);
  assert.equal(fields.traction, IMPORT.traction);
  assert.equal(fields.demo, undefined, 'empty fields are left out');
  assert.equal(fields.name, undefined, 'the name is already the project title');
  assert.deepEqual(imported.sources, { problem: 'deck.pdf', customer: 'deck.pdf', traction: 'deck.pdf' });
  assert.ok(JSON.stringify(imported).length < 2200);
  assert.equal(importedProject(null), null);
  assert.equal(importedProject({ name: 'Only a name', sources: {} }), null);
});

function founderDb(fields: Record<string, unknown> = {}) {
  const db = new PulseDatabase();
  db.tables.projects = [{ id: project, user_id: 'owner', title: 'ClinicSlot', idea_summary: 'Bookings for dental clinics', archived_at: null,
    context: { source: 'import', answers: { primaryGoal: 'first_customers', blocker: 'customer_clarity' }, import: IMPORT }, ...fields }];
  db.tables.chatbot_conversations[0].business_context.pulseScope.projectId = project;
  db.tables.profiles[0] = { ...db.tables.profiles[0], username: 'ana', created_at: '2026-12-01T00:00:00Z', user_preferences: { project_import_completed_at: IMPORT.importedAt } };
  db.tables.journey_outcomes = [
    { user_id: 'owner', ...ready('icp_builder', '2026-12-12T00:00:00Z') },
    // Another account's progress and posts never reach this founder's context.
    { user_id: 'someone-else', ...ready('pmf_lab', '2026-12-14T00:00:00Z') },
  ];
  db.tables.profile_posts = [{ user_id: 'someone-else', created_at: '2026-12-20T00:00:00Z' }];
  return db;
}

test('Pulse context carries the import and the journey, from this account only', async () => {
  const context = await resolvePulseContext(founderDb() as never, 'owner', project);
  assert.equal((context.activeProject?.imported?.fields as Record<string, unknown>).customer, IMPORT.customer);
  assert.equal(context.journey?.userType, 'founder');
  assert.equal(context.journey?.projectImport, 'saved');
  assert.deepEqual(context.journey?.completedStages.map(stage => stage.stage), ['IDENTITY']);
  assert.equal(context.journey?.founderId.updates, 0);
  assert.deepEqual(context.journey?.answered.sort(), ['blocker', 'primaryGoal', 'startupBrief']);
  assert.ok(!context.unavailableSources.includes('journey'));
});

test('a failed journey read is reported as unavailable, and the rest of the context still loads', async () => {
  const db = founderDb();
  db.failures.add('profile_posts');
  const context = await resolvePulseContext(db as never, 'owner', project);
  assert.equal(context.journey, null);
  assert.ok(context.unavailableSources.includes('journey'));
  assert.ok(context.activeProject?.imported);
});

test('tools get the imported details in their project block, without the journey reads', async () => {
  const db = founderDb();
  const context = await resolvePulseContext(db as never, 'owner', project, false, { journey: false });
  assert.equal(context.journey, undefined);
  assert.ok(!db.reads.includes('journey_outcomes') && !db.reads.includes('profile_posts'));
  const block = formatProjectContext(context, 'pmf_scoring')!;
  assert.match(block.text, /Imported project details \(basis: Reviewed and saved by the founder in Project Setup on 2026-12-10/);
  assert.match(block.text, /Front desks lose hours/);
  assert.equal(block.sources[0], 'import');
});

// ---- Import routes ------------------------------------------------------------
test('every import route opens a real page from a next action card; GTM ones need a saved plan', () => {
  for (const route of PROJECT_IMPORT_ROUTES) {
    const [card] = homeToolActions([route.id]);
    assert.equal(card.route, route.route);
    assert.equal(card.title, route.title);
  }
  assert.equal(homeToolActions(['decision_sprint'])[0].route, '/decision-sprint');
  assert.deepEqual(availableImportRoutes({}).filter(route => route.available).map(route => route.id), ['project_setup', 'pmf_notes']);
  assert.equal(availableImportRoutes({ gtm: 'available' }).every(route => route.available), true);
});

test('the import rule names what is not available, so Pulse can say so and offer the alternative', () => {
  const rule = importRoutesRule({});
  assert.match(rule, /HubSpot/);
  assert.match(rule, /say plainly that it is not available/);
  assert.match(rule, /Never claim an import ran/);
  assert.ok(UNSUPPORTED_IMPORTS.every(item => item.instead.length > 20));
});

test('a request to connect a missing tool is recognised without a model call; other mentions are not', () => {
  const key = (message: string) => unsupportedConnectionRequest(message)?.key ?? null;
  assert.equal(key('Can I connect my CRM?'), 'crm');
  assert.equal(key('Can I connect HubSpot so you can see my pipeline?'), 'crm');
  assert.equal(key('How do I import my leads from Pipedrive?'), 'crm');
  assert.equal(key('Can Pulse read my Google Analytics?'), 'analytics');
  assert.equal(key('Sync my Mixpanel data'), 'analytics');
  assert.equal(key('Can you access my GitHub repo?'), 'github');
  assert.equal(key('Import my Typeform answers'), 'survey');
  assert.equal(key('Should I use HubSpot or Pipedrive as my first CRM?'), null, 'choosing a CRM is a normal question');
  assert.equal(key('Connect Stripe to my app'), null, 'payments in an app are not an analytics import');
  assert.equal(key('How do I find my first customers?'), null);
  assert.equal(key('Import my interview notes'), null, 'a supported import, not a missing connection');
});

test('the connection rule names the route that works for this project, or the step before it', () => {
  const crm = unsupportedConnectionRequest('Can I connect my CRM?')!;
  const withPlan = connectionRequestRule(crm, { gtm: { state: 'available' } } as never);
  assert.match(withPlan, /does not exist in Creatives Takeover\. Say so plainly in your first sentence/);
  assert.match(withPlan, /works for this project now: GTM pipeline: import CSV/);
  assert.match(withPlan, /Its card is shown under your answer/);
  assert.match(withPlan, /Do not suggest other ways to bring that data in/);
  const noPlan = connectionRequestRule(crm, {} as never);
  assert.match(noPlan, /It needs a saved GTM plan first, so name GTM Strategist as the step before it/);
  assert.doesNotMatch(noPlan, /card is shown/);
  const github = connectionRequestRule(unsupportedConnectionRequest('Can you access my GitHub repo?')!, {} as never);
  assert.match(github, /The supported alternative: MVP Builder can connect GitHub to push and import its own project code/);
  // The general rule lists only what and instead, not the internal fields.
  assert.doesNotMatch(importRoutesRule({}), /routeId/);
});

// ---- Pulse Home turns -----------------------------------------------------------
async function turn(db: PulseDatabase, message: string, answer: string, memory: Record<string, unknown> = { memories: [], tasks: [] }) {
  const original = globalThis.fetch;
  (globalThis as any).Deno = { env: { get: () => 'test-only-key' } };
  const prompts: string[] = [];
  const answerCalls: { messages: { role: string; content: string }[] }[] = [];
  const jsonCalls: { messages: { role: string; content: string }[] }[] = [];
  resetPulseModelCooldowns();
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [] });
    const body = JSON.parse(String(init?.body));
    if (!body.stream) jsonCalls.push(body); else answerCalls.push(body);
    const system = body.messages.filter((m: { role: string }) => m.role === 'system').map((m: { content: string }) => m.content).join('\n');
    if (body.stream) {
      prompts.push(`${system}\n${body.messages.filter((m: { role: string }) => m.role === 'system').length}`);
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: answer } }] })}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`);
    }
    const content = system.includes('extract at most 2') ? memory : { depth: 'strategy' };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] });
  };
  try {
    const turnId = `33333333-3333-4333-8333-${String(Math.floor(Math.random() * 1e12)).padStart(12, '0')}`;
    const text = await (await handlePulseHome(db as never, 'owner', { sessionId: session, turnId, message, projectId: project }, db as never)).text();
    assert.match(text, /"type":"complete"/);
    return { text, prompt: prompts[0] ?? '', jsonCalls, answerCalls, saved: db.tables.chatbot_messages.find(row => row.role === 'assistant' && row.metadata?.homeTurnId === turnId) };
  } finally { globalThis.fetch = original; delete (globalThis as any).Deno; }
}
const block = (fields: Record<string, unknown>) => `Start with your interview notes.\n\n<next_action>${JSON.stringify({
  action: 'Paste notes from your four pilot clinic calls into PMF Lab', why: 'Your import lists four pilot clinics but no interview evidence.',
  output: 'Four structured conversations', done: 'Four conversations are saved', evidence: 'Three of four describe the same booking pain',
  decide: 'If fewer than three agree, interview two more clinics', dueInDays: 3, ...fields })}</next_action>`;

test('a Founder\'s turn: the journey and import rules are in the prompt, and an import route can be the next action', async () => {
  const { prompt, saved } = await turn(founderDb(), 'What should I focus on this week?', block({ basis: 'import', tool: 'pmf_notes' }));
  assert.match(prompt, /journey\.answered lists onboarding answers they already gave: never ask for any of them again/);
  assert.match(prompt, /Ways to bring an existing project's data into Creatives Takeover/);
  assert.match(prompt, /This founder already has a project \(a Founder account\)/);
  assert.match(prompt, /basis: the saved source it relies on, exactly one of \[[^\]]*"import"[^\]]*"journey"/);
  assert.equal(saved.metadata.nextAction.grounded, true);
  assert.deepEqual(saved.metadata.nextAction.tool, { id: 'pmf_notes', title: 'PMF Lab: paste interview notes', route: '/pmf-lab?step=interviews' });
});

test('"Can I connect my CRM?" with a saved GTM plan: the focused rule and the CSV import card', async () => {
  const db = founderDb();
  db.tables.gtm_plans = [{ id: 'gtm-1', user_id: 'owner', project_id: project, plan_title: 'ClinicSlot GTM', status: 'active', plan_content: {}, created_at: '2026-12-15T00:00:00Z', updated_at: '2026-12-15T00:00:00Z' }];
  const { prompt, saved } = await turn(db, 'Can I connect my CRM?', 'There is no CRM connection. Export a CSV and import it into your GTM pipeline.');
  assert.match(prompt, /This message asks to connect CRM connections/);
  assert.match(prompt, /works for this project now: GTM pipeline: import CSV/);
  assert.equal(saved.metadata.homeActions[0].id, 'gtm_pipeline_csv');
  assert.equal(saved.metadata.homeActions[0].route, '/go-to-market?view=review&open=pipeline');
});

test('"Can I connect my CRM?" without a GTM plan: no CSV card, GTM Strategist named as the step before', async () => {
  const { prompt, saved } = await turn(founderDb(), 'Can I connect my CRM?', 'There is no CRM connection.');
  assert.match(prompt, /name GTM Strategist as the step before it/);
  assert.ok(!(saved.metadata.homeActions ?? []).some((action: { id: string }) => action.id === 'gtm_pipeline_csv'));
});

test('every turn records where its time went and how big the prompt was', async () => {
  const { saved } = await turn(founderDb(), 'What should I focus on this week?', 'Start with your interview notes.');
  const performance = saved.metadata.performance;
  for (const step of ['lookup', 'context', 'activity', 'activityWait', 'planner', 'plannerWait', 'turnRowsWait', 'saveMessage', 'historyWait', 'retrieval', 'answerWait', 'stream']) {
    assert.equal(typeof performance.steps[step], 'number', step);
  }
  assert.ok(performance.prompt.chars > performance.prompt.context && performance.prompt.context > 1000);
  assert.ok(performance.prompt.history > 0 && performance.prompt.blocks > 5);
  assert.equal(performance.plannerMode, 'model');
  assert.equal(performance.usage, null, 'the test stream reports no usage');
});

test('the memory reader\'s request ends on the founder\'s side, which Gemini and Lovable require', async () => {
  // 2026-12-21: it ended on Pulse's answer and every provider refused it (400).
  const { jsonCalls } = await turn(founderDb(), 'What should I focus on this week?', 'Start with your interview notes.');
  const memory = jsonCalls.find(call => call.messages.some(message => message.role === 'system' && message.content.includes('extract at most 2')));
  assert.ok(memory, 'the memory reader ran');
  assert.equal(memory.messages.at(-1)?.role, 'user');
  assert.equal(memory.messages.at(-2)?.content, 'Start with your interview notes.');
});

test('the turn completes before the memory and task read; its chips follow and are saved with the answer', async () => {
  const { text, saved } = await turn(founderDb(), 'What should I focus on this week?', 'Start with your interview notes.',
    { memories: [], tasks: [{ title: 'Paste the four clinic interviews into PMF Lab' }] });
  const events = [...text.matchAll(/^data: (.+)$/gm)].map(match => JSON.parse(match[1]).type);
  assert.ok(events.indexOf('complete') >= 0 && events.indexOf('complete') < events.indexOf('task_suggestions'), events.join(','));
  assert.deepEqual(saved.metadata.taskSuggestions.map((task: { title: string }) => task.title), ['Paste the four clinic interviews into PMF Lab']);
  assert.equal(typeof saved.metadata.performance.steps.memory, 'number');
  assert.equal(saved.content, 'Start with your interview notes.');
});

test('a strategy question that only names incubators gets the strategy model and no directory cards', async () => {
  const strategy = await turn(founderDb(), 'Should I sell to incubators or directly to founders first?', 'Start with founders.');
  assert.equal(strategy.saved.metadata.depth, 'strategy');
  assert.deepEqual(strategy.saved.metadata.performance.retrievalKinds, []);
  // Asking for a list still searches the directory.
  const list = await turn(founderDb(), 'Which incubators should I apply to?', 'Here are two.');
  assert.ok(list.saved.metadata.performance.retrievalKinds.includes('accelerator'));
  assert.equal(list.saved.metadata.depth, 'quick');
});

test('Pulse says what it is doing: the saved results it uses, a lookup, then deeper reasoning', async () => {
  const phases = (text: string) => [...text.matchAll(/^data: (.+)$/gm)].map(match => JSON.parse(match[1])).filter(event => event.type === 'status');
  const withTask = founderDb();
  withTask.tables.daily_tasks = [{ id: 'task-1', user_id: 'owner', task_text: 'Call five clinics', task_date: '2026-12-21', priority: 'high', is_completed: false,
    completed_at: null, dismissed_at: null, recommendation_status: null, feedback_status: null, updated_at: '2026-12-20T00:00:00Z' }];
  const strategy = phases((await turn(withTask, 'Should I sell to incubators or directly to founders first?', 'Start with founders.')).text);
  assert.deepEqual(strategy.map(event => event.phase), ['read', 'understand', 'think']);
  assert.equal(strategy[1].detail, 'Using your Account tasks');
  assert.equal(strategy[2].detail, 'Strategy question · deeper reasoning');
  const list = phases((await turn(founderDb(), 'Which incubators should I apply to?', 'Here are two.')).text);
  assert.deepEqual(list.map(event => event.phase), ['read', 'understand', 'lookup', 'think']);
  assert.equal(list[2].text, 'Looking up accelerators and incubators…');
  // A quick answer never claims deeper reasoning.
  assert.equal(list[3].detail, undefined);
});

test('the next action format is the last instruction before the conversation', async () => {
  // Third of twenty blocks, it was ignored on every live turn (2026-12-19..21).
  const { answerCalls } = await turn(founderDb(), 'What should I focus on this week?', 'Start with your interview notes.');
  const system = answerCalls[0].messages.filter(message => message.role === 'system');
  assert.match(system.at(-1)!.content, /^When your answer recommends something the founder should do, end with exactly one block/);
  assert.doesNotMatch(system[0].content, /\bEnd with at most one question/);
});

test('the answer prompt rules out a closing menu of options', async () => {
  const { prompt } = await turn(founderDb(), 'What should I focus on this week?', 'Start with your interview notes.');
  assert.match(prompt, /Never close with a menu of options, a "Suggested next steps" section or "Would you like to…" offers/);
});

test('the screen keeps import-route and Builder-path cards the server sends, with their real routes', () => {
  // 2026-12-21: the CSV import card was saved with the answer but never shown.
  const cards = homeToolActions(['gtm_pipeline_csv', 'decision_sprint', 'project_setup']);
  assert.equal(cards.length, 3);
  const shown = validateHomeActions(cards.map(card => ({ ...card, route: 'https://evil.invalid' })));
  assert.deepEqual(shown.map(card => [card.id, card.route]), cards.map(card => [card.id, card.route]));
  assert.deepEqual(validateHomeActions([{ kind: 'tool', id: 'not_a_tool', title: 'x', reason: 'y', route: '/x' }]), []);
});

test('token usage is read from the shapes providers send, thinking included', () => {
  assert.deepEqual(readPulseUsage({ prompt_tokens: 5200, completion_tokens: 1400, total_tokens: 6600, completion_tokens_details: { reasoning_tokens: 1150 }, prompt_tokens_details: { cached_tokens: 4096 } }),
    { prompt: 5200, completion: 1400, thinking: 1150, cached: 4096, total: 6600 });
  assert.deepEqual(readPulseUsage({ prompt_tokens: 10, completion_tokens: 3 }), { prompt: 10, completion: 3, thinking: null, cached: null, total: null });
  assert.equal(readPulseUsage(undefined), null);
  assert.equal(readPulseUsage('nope'), null);
});

test('a GTM import route is refused while the project has no saved GTM plan', async () => {
  const { saved } = await turn(founderDb(), 'What should I focus on this week?', block({ basis: 'import', tool: 'gtm_pipeline_csv' }));
  assert.equal(saved.metadata.nextAction.tool, null);
});

test('a Builder\'s turn gets builder guidance, and Decision Sprint can be the next step', async () => {
  const db = new PulseDatabase();
  db.tables.profiles[0] = { id: 'owner', user_type: 'builder', approval_status: 'approved', user_preferences: {} };
  db.tables.projects = [{ id: project, user_id: 'owner', title: 'My idea', idea_summary: 'Something for clinics', archived_at: null }];
  db.tables.chatbot_conversations[0].business_context = { pulseScope: pulseScope('builder', project) };
  const { prompt, saved } = await turn(db, 'Where do I start?', block({ action: 'Compare your three clinic ideas in Decision Sprint and pick one', basis: 'journey', tool: 'decision_sprint' }));
  assert.match(prompt, /starting from an idea or still choosing one \(a Builder account\)/);
  assert.match(prompt, /Do not assume they have a product, customers, a team or a technical build/);
  assert.match(prompt, /"builderPath":\{"step":1,"of":3,"done":0,"next":\{"tool":"Decision Sprint"/);
  assert.equal(saved.metadata.nextAction.tool.route, '/decision-sprint');
  assert.equal(saved.metadata.nextAction.grounded, true);
});
