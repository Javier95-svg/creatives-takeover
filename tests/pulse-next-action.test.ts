import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { createNextActionFilter, nextActionCheckText, nextActionTaskKey, parseNextActionBlock, readNextAction, splitNextAction } from '../src/lib/pulseNextAction.ts';
import { asksHowTo } from '../src/lib/pulseGuides.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

// Next Action & Success Check as a structured card, and the loop that follows
// it. All data is synthetic.
const project = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const session = '11111111-1111-4111-8111-111111111111';
const scenarios = JSON.parse(readFileSync(new URL('./pulse-golden/scenarios.json', import.meta.url), 'utf8')).scenarios as { id: string; dashboard?: unknown }[];
const dashboard = scenarios.find(item => item.id === 'next-step-dashboard')!.dashboard;
let turnCounter = 0;
const nextTurn = () => `33333333-3333-4333-8333-${String(++turnCounter).padStart(12, '0')}`;

const BLOCK = { action: 'Draft one ICP for incubator program managers in ICP Builder', why: 'The Dashboard recommends defining the highest-value segment first.',
  basis: 'nextStep', tool: 'icp_builder', output: 'A saved ICP for one segment', done: 'One ICP draft is saved for program managers',
  evidence: 'At least 3 of 10 shortlisted programs fit the profile', decide: 'If fewer than 3 fit, narrow the segment before outreach', dueInDays: 3 };
const PROSE = 'Focus on one buyer first: program managers hold the budget.\n\nYour research lists 80 incubators.';

function withProject(db = new PulseDatabase()) {
  db.tables.projects = [{ id: project, user_id: 'owner', title: 'Cohort tool', idea_summary: 'Software for incubator programs', archived_at: null }];
  db.tables.chatbot_conversations[0].business_context.pulseScope.projectId = project;
  db.rpcs.get_dashboard_snapshot_v4 = dashboard;
  return db;
}

/** One turn: the answer streams in the given chunks; returns events, prompts and the saved row. */
async function turn(db: PulseDatabase, message: string, chunks: string[], options: { turnId?: string; plan?: Record<string, unknown> } = {}) {
  const original = globalThis.fetch;
  (globalThis as any).Deno = { env: { get: () => 'test-only-key' } };
  const prompts: string[] = [];
  const jsonCalls: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [] });
    const body = JSON.parse(String(init?.body));
    const system = body.messages.filter((m: { role: string }) => m.role === 'system').map((m: { content: string }) => m.content).join('\n');
    if (body.stream) {
      prompts.push(system);
      const events = chunks.map(chunk => `data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`).join('');
      return new Response(`${events}data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`);
    }
    const extraction = system.includes('extract at most 2');
    jsonCalls.push(extraction ? 'memory' : 'planner');
    const content = extraction ? { memories: [], tasks: [{ title: 'A task from extraction', dueOn: null }] } : (options.plan ?? { depth: 'strategy' });
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] });
  };
  try {
    const turnId = options.turnId ?? nextTurn();
    const text = await (await handlePulseHome(db as never, 'owner', { sessionId: session, turnId, message, projectId: project }, db as never)).text();
    assert.match(text, /"type":"complete"/);
    const events = text.split('\n').filter(line => line.startsWith('data: ')).map(line => JSON.parse(line.slice(6)));
    return { events, shown: events.filter(event => event.type === 'delta').map(event => event.content).join(''), prompt: prompts[0] ?? '', jsonCalls,
      saved: db.tables.chatbot_messages.find(row => row.role === 'assistant' && row.metadata?.homeTurnId === turnId) };
  } finally { globalThis.fetch = original; delete (globalThis as any).Deno; }
}

// ---- The stream filter ------------------------------------------------------
test('the block never reaches the screen, even when its marker is split across chunks', () => {
  const filter = createNextActionFilter();
  const raw = `${PROSE}\n\n<next_action>${JSON.stringify(BLOCK)}</next_action>`;
  // Every split point: what is shown is the prose, never part of the marker.
  for (let at = 1; at < raw.length; at += 7) {
    const each = createNextActionFilter();
    const shown = each.push(raw.slice(0, at)) + each.push(raw.slice(at)) + each.end();
    assert.equal(shown.trimEnd(), PROSE, `split at ${at}`);
  }
  assert.equal(filter.push('A < b and 5 <'), 'A < b and 5 ');
  assert.equal(filter.push(' 7.'), '< 7.');
  assert.equal(filter.end(), '');
});

test('a code fence opened for the block is hidden with it; prose without a block is shown in full', () => {
  const fenced = createNextActionFilter();
  const shown = fenced.push(`${PROSE}\n\n\`\`\`json\n`) + fenced.push(`<next_action>${JSON.stringify(BLOCK)}</next_action>\n\`\`\``) + fenced.end();
  assert.equal(shown.trimEnd(), PROSE);
  const plain = createNextActionFilter();
  const code = 'Run this:\n```\nnpm test\n```';
  assert.equal(plain.push(code.slice(0, 12)) + plain.push(code.slice(12)) + plain.end(), code);
});

// ---- Parsing and grounding --------------------------------------------------
test('a valid block becomes a next action; grounding and the tool are decided by the server', () => {
  const tool = (key: string) => key === 'icp_builder' ? { id: 'icp_builder', title: 'ICP Builder', route: '/icp-builder' } : null;
  const { answer, block } = splitNextAction(`${PROSE}\n<next_action>${JSON.stringify(BLOCK)}</next_action>`);
  assert.equal(answer, PROSE);
  const parsed = parseNextActionBlock(block, { basis: ['nextStep', 'research'], tool })!;
  assert.equal(parsed.action, BLOCK.action);
  assert.equal(parsed.grounded, true);
  assert.deepEqual(parsed.tool, { id: 'icp_builder', title: 'ICP Builder', route: '/icp-builder' });
  assert.equal(parsed.dueInDays, 3);
  // A basis the turn did not have is not grounded; an unknown tool is dropped; a bad due date is the default.
  const invented = parseNextActionBlock(JSON.stringify({ ...BLOCK, basis: 'pmf', tool: 'hack_tool', dueInDays: 90 }), { basis: ['nextStep'], tool })!;
  assert.equal(invented.grounded, false);
  assert.equal(invented.tool, null);
  assert.equal(invented.dueInDays, 7);
  // Unreadable, vague or incomplete blocks give no card.
  assert.equal(parseNextActionBlock('{not json', { basis: [], tool }), null);
  assert.equal(parseNextActionBlock(JSON.stringify({ ...BLOCK, done: '' }), { basis: [], tool }), null);
  assert.equal(parseNextActionBlock(JSON.stringify({ ...BLOCK, action: 'Do it' }), { basis: [], tool }), null);
  // A block cut off before its end is removed from the answer but gives no card.
  assert.deepEqual(splitNextAction(`${PROSE}\n<next_action>{"action":"Dra`), { answer: PROSE, block: null });
});

test('saved next actions are re-read defensively and turn into a task description and key', () => {
  assert.equal(readNextAction({ action: 'x'.repeat(20) }), null);
  const read = readNextAction({ ...BLOCK, grounded: 'yes', tool: { id: 'icp_builder', title: 'ICP Builder', route: '//evil.example' } })!;
  assert.equal(read.grounded, false);
  assert.equal(read.tool, null);
  assert.match(nextActionCheckText(read), /^Done when: One ICP draft is saved[\s\S]*Then decide: If fewer than 3 fit/);
  assert.equal(nextActionTaskKey(project, 'turn'), `pulse:next:${project}:turn`);
  assert.equal(nextActionTaskKey(null, 'turn'), 'pulse:next:account:turn');
});

// ---- Routing ----------------------------------------------------------------
test('"how should we…" is advice: the planner classifies it instead of the guide shortcut', async () => {
  // The production turn of 2026-12-20 that was answered as an ICP Builder walkthrough.
  const message = 'How should we flesh out our target buyer persona before running outreach?';
  assert.equal(asksHowTo(message), false);
  assert.equal(asksHowTo('How do I use Demo Studio?'), true);
  assert.equal(asksHowTo('How should I set up my ICP Builder profile?'), true);
  const { saved, prompt } = await turn(withProject(), message, [PROSE]);
  assert.equal(saved.metadata.performance.plannerMode, 'model');
  assert.equal(saved.metadata.depth, 'strategy');
  assert.match(prompt, /<next_action>/, 'an advice answer may end in a next action');
});

// ---- The turn ---------------------------------------------------------------
test('an advice turn shows prose, sends the next action as its own event and saves it, without an extra extraction call', async () => {
  const db = withProject();
  const block = `<next_action>${JSON.stringify(BLOCK)}</next_action>`;
  const { events, shown, prompt, saved, jsonCalls } = await turn(db, 'What should I focus on this week?', [`${PROSE}\n\n<next_`, block.slice(6)]);
  assert.doesNotMatch(shown, /next_action|dueInDays/);
  assert.equal(shown.trimEnd(), PROSE);
  assert.match(prompt, /basis: the saved source it relies on, exactly one of \[[^\]]*"nextStep"/);
  assert.equal(saved.content, PROSE);
  assert.equal(saved.metadata.nextAction.grounded, true);
  assert.equal(saved.metadata.nextAction.tool.route, '/icp-builder');
  assert.equal(saved.metadata.performance.nextAction, 'shown');
  assert.deepEqual(events.find(event => event.type === 'next_action').nextAction, saved.metadata.nextAction);
  assert.deepEqual(jsonCalls, ['planner'], 'the card carries the task: no memory/task extraction call');
  assert.equal(saved.metadata.taskSuggestions, undefined);

  // A retried turn replays the same card.
  const replay = await turn(db, 'What should I focus on this week?', ['unused'], { turnId: saved.metadata.homeTurnId });
  assert.deepEqual(replay.events.find(event => event.type === 'next_action').nextAction, saved.metadata.nextAction);
});

test('a how-to answer gets no block rule, and a block written anyway is dropped', async () => {
  const db = withProject();
  const { prompt, shown, saved } = await turn(db, 'How do I use Demo Studio?', [`Open Demo Studio.\n<next_action>${JSON.stringify(BLOCK)}</next_action>`]);
  assert.doesNotMatch(prompt, /<next_action>/);
  assert.equal(shown.trim(), 'Open Demo Studio.');
  assert.equal(saved.content, 'Open Demo Studio.');
  assert.equal(saved.metadata.nextAction, undefined);
  assert.equal(saved.metadata.performance.nextAction, 'dropped');
});

test('an advice answer without a block keeps the old task extraction', async () => {
  const db = withProject();
  const { saved, jsonCalls } = await turn(db, 'What should I focus on this week?', [PROSE]);
  assert.equal(saved.metadata.performance.nextAction, 'missing');
  assert.deepEqual(jsonCalls, ['planner', 'memory']);
  assert.equal(saved.metadata.taskSuggestions[0].title, 'A task from extraction');
});

// ---- The loop ---------------------------------------------------------------
test('Pulse sees its open actions, asks once about a finished one, and reads the reply for a result', async () => {
  const db = withProject();
  const recent = new Date(Date.now() - 86400000).toISOString();
  db.tables.daily_tasks = [
    { id: 'done-task', user_id: 'owner', task_source: 'platform', source_tool: 'pulse', recommendation_key: `pulse:next:${project}:t1`, task_text: 'Interview five program managers',
      task_description: 'Done when: five interviews are logged', is_completed: true, completed_at: recent, created_at: recent, dismissed_at: null },
    { id: 'open-task', user_id: 'owner', task_source: 'platform', source_tool: 'pulse', recommendation_key: `pulse:next:${project}:t2`, task_text: 'Draft a pilot offer',
      is_completed: false, created_at: recent, dismissed_at: null },
    // Another project's action and someone else's never reach this context.
    { id: 'other-project', user_id: 'owner', task_source: 'platform', source_tool: 'pulse', recommendation_key: 'pulse:next:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:t3', task_text: 'OTHER_PROJECT_ACTION', is_completed: false, dismissed_at: null },
    { id: 'other-user', user_id: 'other', task_source: 'platform', source_tool: 'pulse', recommendation_key: `pulse:next:${project}:t4`, task_text: 'OTHER_USER_ACTION', is_completed: true, completed_at: recent, dismissed_at: null },
  ];
  const first = await turn(db, 'What should I focus on this week?', [PROSE]);
  const pulseActions = JSON.parse(first.prompt.match(/"pulseActions":\{"basis":"[^"]*","items":(\[.*?\])\}/)![1]);
  assert.deepEqual(pulseActions.map((item: { taskId: string; status: string }) => `${item.taskId}:${item.status}`).sort(), ['done-task:done', 'open-task:open']);
  assert.doesNotMatch(first.prompt, /OTHER_USER_ACTION/);
  assert.match(first.prompt, /marked a next action Pulse suggested as done: "Interview five program managers"/);
  assert.deepEqual(first.saved.metadata.actionCheck, { taskId: 'done-task' });

  // The founder answers: the reply is read for a result even though it states no plan.
  const reply = await turn(db, 'Three of them said budgets are set in January', [PROSE]);
  assert.doesNotMatch(reply.prompt, /marked a next action Pulse suggested as done/, 'asked once, never again');
  assert.ok(reply.jsonCalls.includes('memory'));
  assert.equal(reply.saved.metadata.actionCheck, undefined);
});
