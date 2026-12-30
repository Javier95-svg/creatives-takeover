import assert from 'node:assert/strict';
import test from 'node:test';
import { PULSE_GUIDES, PULSE_GUIDE_EXCLUSIONS, findPulseGuide, pulseGuideForCapability, refersToOpenPage } from '../src/lib/pulseGuides.ts';
import { PULSE_PAGE_QUICK_REPLIES, pulsePageGreeting, pulsePageQuickReplies } from '../src/lib/pulsePageHelp.ts';
import { validatePulseToolState } from '../src/lib/pulseToolState.ts';
import { gtmStrategistPulseState, icpBuilderPulseState, pmfLabPulseState, tractionEnginePulseState } from '../src/lib/pulseToolStates.ts';
import { validateHomeActions } from '../src/lib/pulseHome.ts';
import { homeToolActions } from '../src/lib/pulseHomeRecommendations.ts';
import { WORKSPACE_CAPABILITIES, workspaceCapabilityForPath } from '../src/lib/workspaceCapabilities.ts';
import { WORKSPACE_SECTION_TOOLS } from '../src/lib/workspaceSections.ts';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

const sidebar = Object.values(WORKSPACE_SECTION_TOOLS).flat().map(name => {
  const capability = WORKSPACE_CAPABILITIES.find(item => item.name === name);
  assert.ok(capability, `sidebar tool "${name}" has no workspace capability`);
  return capability;
});

test('every sidebar tool has a Pulse guide or a stated reason not to', () => {
  const missing = sidebar.filter(tool => !pulseGuideForCapability(tool.id) && !PULSE_GUIDE_EXCLUSIONS[tool.id]).map(tool => tool.name);
  assert.deepEqual(missing, [], `write a guide in src/lib/pulseGuides.ts (or add an exclusion) for: ${missing.join(', ')}`);
  for (const id of Object.keys(PULSE_GUIDE_EXCLUSIONS)) assert.ok(WORKSPACE_CAPABILITIES.some(tool => tool.id === id), `stale exclusion: ${id}`);
});

test('every guide card is a destination Pulse may render, and guide ids are unique', () => {
  assert.equal(new Set(PULSE_GUIDES.map(guide => guide.id)).size, PULSE_GUIDES.length);
  for (const guide of PULSE_GUIDES) {
    assert.ok(guide.steps.length >= 2, `${guide.id} needs steps`);
    assert.ok(guide.steps.every(step => !/https?:\/\/|\s\/[a-z-]+\//i.test(step)), `${guide.id} names a path or URL; steps name pages in words`);
    if (!guide.card) continue;
    const rendered = guide.card.kind === 'tool' ? homeToolActions([guide.card.id])
      : validateHomeActions([{ kind: 'browse', id: guide.card.id, title: guide.card.title, reason: guide.card.reason }]);
    assert.equal(rendered.length, 1, `${guide.id} card ${guide.card.id} does not resolve`);
  }
});

test('every sidebar tool has its own widget quick replies and greeting', () => {
  for (const tool of sidebar) {
    const replies = pulsePageQuickReplies(tool.id);
    assert.ok(replies && replies.length === 3, `${tool.name} has no quick replies in src/lib/pulsePageHelp.ts`);
  }
  for (const id of Object.keys(PULSE_PAGE_QUICK_REPLIES)) assert.ok(WORKSPACE_CAPABILITIES.some(tool => tool.id === id), `stale quick replies: ${id}`);
  assert.equal(pulsePageQuickReplies(workspaceCapabilityForPath('/pmf-lab?step=talk')?.id)?.[0], 'What should I validate first?');
  assert.equal(pulsePageQuickReplies(null), null);
  assert.match(pulsePageGreeting('PMF Lab'), /PMF Lab/);
});

test('each core tool page has a guide named after it', () => {
  const expected: Record<string, string> = { icp_builder: 'icp-builder', pmf_lab: 'pmf-lab', gtm_strategist: 'gtm-strategist', demo_studio: 'demo-studio',
    traction_engine: 'traction-engine', mvp_builder: 'mvp-builder', find_a_mentor: 'book-mentor', marketplace: 'marketplace-contact', podcast: 'newspaper-podcast' };
  for (const [capability, guide] of Object.entries(expected)) assert.equal(pulseGuideForCapability(capability)?.id, guide, capability);
});

test('vague questions refer to the open page; named tasks and strategy questions do not', () => {
  for (const message of ['How does this work?', 'What do I do here?', 'help', 'Where do I start on this page?', 'What is this for?', "What's left before I can publish?"]) {
    assert.ok(refersToOpenPage(message), message);
  }
  for (const message of ['How do I book a call with a mentor?', 'Should we pivot to vets instead of dentists?', 'Remind me what we decided about our first customers.']) {
    assert.ok(!refersToOpenPage(message), message);
  }
});

test('the new guides answer their own questions and leave look-alikes alone', () => {
  const cases: Record<string, string> = {
    'Where do I find my tasks?': 'tasks', 'How do I set up a daily routine?': 'routine', 'How do I upload a document?': 'my-files',
    'How do referral rewards work?': 'referrals', 'How do I find VCs that invest in my sector?': 'vc-search',
    'How do I get feedback on my pitch deck?': 'pitch-deck-analyzer', 'How do I find accelerators to apply to?': 'accelerator-hunt',
    'What are Rooms and how do I join one?': 'rooms', 'How do I post on Find a Co-Founder?': 'find-cofounder',
    'How do message requests work?': 'messages', 'How do directory visits work?': 'directories', 'How does Tech Stack Builder work?': 'tech-stack',
    'How do I use Startup Pedia?': 'startup-pedia', 'How does Insighta Test work?': 'insighta-test', 'How do I watch a podcast episode?': 'newspaper-podcast',
  };
  for (const [message, id] of Object.entries(cases)) assert.equal(findPulseGuide(message)?.id, id, message);
  // A business that is a marketplace is not the CT Marketplace; drafting is work, not a how-to.
  assert.equal(findPulseGuide("I'm building a marketplace for freelance translators in Spain."), null);
  assert.equal(findPulseGuide('Write me the problem slide for my pitch deck.'), null);
  assert.equal(findPulseGuide('Summarise what my customer interviews told us.'), null);
  assert.equal(findPulseGuide('Where do I start on this page?'), null, 'the open page decides, not the word "page"');
});

test('the core tools publish bounded state the server accepts', () => {
  const states = [
    icpBuilderPulseState({ currentScreen: 'guided_pain', mode: 'guided', draftPreview: null, savedAnalysisId: null, unlockRequired: false }),
    pmfLabPulseState({ confirmed: true, customer: 'Studio owners', conversations: 2, toCheck: 1, peopleToContact: 4, verdict: 'No verdict yet', firm: false, confidence: null, missing: 'Talk to 2 more target customers.', claims: ['The problem is real: untested', 'It matters enough to act: untested', 'Today\'s options fall short: untested', 'They would give something up: untested', 'Our answer fits: untested'] }),
    gtmStrategistPulseState({ phase: 'results', workspace: 'plan', planSaved: true, plays: [{ channelName: 'LinkedIn', status: 'active' }, { channelName: 'Cold email', status: 'backlog' }] }),
    tractionEnginePulseState({ activeSprintChannels: ['LinkedIn'], experimentsDrafted: 2, weeksLogged: 3, loggedThisWeek: false, consecutiveWeeks: 2, lastScore: 61 }),
  ];
  for (const state of states) {
    const valid = validatePulseToolState(state);
    assert.ok(valid, `${state.tool} state was rejected`);
    assert.deepEqual(valid.summary, state.summary, `${state.tool} lost fields in validation`);
    assert.ok(WORKSPACE_CAPABILITIES.some(tool => tool.id === state.tool));
  }
  assert.equal(states[0].summary.screen, 'Guided mode: the pain');
  assert.equal(states[2].summary.activePlays, 1);
  assert.deepEqual(states[2].summary.activeChannels, ['LinkedIn']);
});

// ---- The server: page guide in, strategy questions keep their depth ----------
const turn = { sessionId: '11111111-1111-4111-8111-111111111111', turnId: '22222222-2222-4222-8222-222222222222' };
async function promptsFor(input: Record<string, unknown>, planner: string) {
  const db = new PulseDatabase();
  if (input.surface === 'pulse_widget') db.tables.chatbot_conversations[0].business_context.pulseScope.channel = 'widget';
  const original = globalThis.fetch;
  (globalThis as any).Deno = { env: { get: () => 'test-only-key' } };
  const streamed: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(String(options?.body));
    if (body.stream) { streamed.push(JSON.stringify(body.messages)); return new Response('data: {"choices":[{"delta":{"content":"Answer."}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'); }
    return Response.json({ choices: [{ message: { content: planner }, finish_reason: 'stop' }] });
  };
  try {
    const text = await (await handlePulseHome(db as never, 'owner', { ...turn, ...input })).text();
    assert.match(text, /"type":"complete"/);
    return { prompt: streamed[0] ?? '', text };
  } finally { globalThis.fetch = original; delete (globalThis as any).Deno; }
}

test('a vague widget question on a tool page gets that tool\'s guide, without a card back to the same page', async () => {
  const { prompt, text } = await promptsFor({ message: 'How does this work?', surface: 'pulse_widget', pagePath: '/pmf-lab' }, '{"depth":"quick"}');
  assert.match(prompt, /Verified platform how-to guide/);
  assert.match(prompt, /\\"id\\":\\"pmf-lab\\"/);
  assert.match(prompt, /mean that tool: name it/);
  assert.doesNotMatch(text.match(/"type":"recommendations".*/)?.[0] ?? '', /"id":"pmf_lab"/);
});

test('a strategy question that names a tool gets no tutorial and keeps strategy depth', async () => {
  const { prompt, text } = await promptsFor({ message: 'Should I run more interviews in PMF Lab or start building the MVP now?' }, '{"depth":"strategy"}');
  assert.doesNotMatch(prompt, /Verified platform how-to guide \(/);
  assert.match(text, /"depth":"strategy"/);
});
