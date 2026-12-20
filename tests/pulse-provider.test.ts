import assert from 'node:assert/strict';
import test from 'node:test';
import { resetProviderBreakers } from '../supabase/functions/_shared/json-generation.ts';
import { GEMINI_OPENAI_URL, PulseLlmError, pulseCandidates, pulseJson, pulseStream } from '../supabase/functions/_shared/pulse-llm.ts';
import { PULSE_GEMINI_MODELS, PULSE_PLANNER_SPEC, PULSE_QUICK_SPEC, PULSE_STRATEGY_SPEC } from '../supabase/functions/_shared/pulse-routing.ts';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

type Call = { url: string; model: string; stream: boolean; reasoning?: string };
const sse = (...events: unknown[]) => new Response(events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''));
const delta = (content: string, finish_reason: string | null = null) => ({ choices: [{ delta: { content }, finish_reason }] });

/** Runs fn with every key set (or only `keys`) and fetch answered by `answer`. */
async function withGateway(answer: (call: Call) => Response | Promise<Response>, fn: (calls: Call[]) => Promise<void>, keys?: string[]) {
  const originalFetch = globalThis.fetch;
  const calls: Call[] = [];
  (globalThis as any).Deno = { env: { get: (name: string) => (!keys || keys.includes(name) ? 'test-only-key' : undefined) } };
  resetProviderBreakers();
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://api.groq.com/openai/v1/models') return Response.json({ data: [{ id: 'llama-3.1-8b-instant' }, { id: 'llama-3.3-70b-versatile' }] });
    const body = JSON.parse(String(options?.body));
    const call = { url: String(url), model: body.model, stream: Boolean(body.stream), reasoning: body.reasoning_effort };
    calls.push(call);
    return answer(call);
  };
  const errors: unknown[][] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try { await fn(calls); }
  finally { globalThis.fetch = originalFetch; console.error = originalError; delete (globalThis as any).Deno; resetProviderBreakers(); }
  return errors;
}

const streamOptions = (onDelta: (text: string) => void = () => {}) => ({
  maxTokens: () => 4096, connectTimeoutMs: () => 5000, deadline: Date.now() + 60000, onDelta, isCancelled: () => false,
});

test('Gemini models come first, in order, then Lovable and Groq; OpenAI is never used', async () => {
  await withGateway(() => new Response('unused'), async () => {
    const candidates = await pulseCandidates([PULSE_STRATEGY_SPEC, PULSE_QUICK_SPEC]);
    assert.deepEqual(candidates.map(candidate => `${candidate.provider}:${candidate.model}`), [
      `gemini:${PULSE_STRATEGY_SPEC.model}`, `gemini:${PULSE_QUICK_SPEC.model}`, 'lovable:google/gemini-2.5-flash', 'groq:llama-3.1-8b-instant', // Groq's live model is picked when it is tried
    ]);
    assert.equal(candidates[0].url, GEMINI_OPENAI_URL);
  });
  assert.ok(PULSE_GEMINI_MODELS.every(model => model.startsWith('gemini-3')), 'no retired 2.5 models');
});

test('a Gemini 404 hands the answer to Lovable, and the failed attempt is logged with its status and body', async () => {
  const errors = await withGateway(call => call.url === GEMINI_OPENAI_URL
    ? new Response('{"error":{"code":404,"message":"models/gemini-x is not found"}}', { status: 404 })
    : sse(delta('Hello'), delta(' there', 'stop'), '[DONE]'),
  async calls => {
    const shown: string[] = [];
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions(text => shown.push(text)));
    assert.equal(result.provider, 'lovable');
    assert.equal(result.answer, 'Hello there');
    assert.deepEqual(shown, ['Hello', ' there']);
    assert.equal(result.attempts.length, 1);
    assert.equal(result.attempts[0].status, 404);
    assert.match(result.attempts[0].error, /not found/);
    assert.deepEqual(calls.map(call => call.url.includes('lovable')), [false, true]);
  });
  assert.ok(errors.some(([label, details]) => label === 'pulse_llm_attempt_failed' && (details as { status: number }).status === 404));
});

test('Gemini and Lovable both down: Groq answers', async () => {
  await withGateway(call => call.url.includes('groq') ? sse(delta('From Groq', 'stop')) : new Response('down', { status: 503 }), async () => {
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.equal(result.provider, 'groq');
    assert.equal(result.attempts.length, 2);
  });
});

test('every provider failing throws an answer-stage error carrying each attempt', async () => {
  await withGateway(() => new Response('quota', { status: 429 }), async () => {
    await assert.rejects(pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions()),
      (error: unknown) => error instanceof PulseLlmError && error.stage === 'answer' && error.attempts.length === 3 && error.attempts.every(a => a.status === 429));
  });
});

test('after text has been shown, a broken stream is reported, never replaced by another provider', async () => {
  await withGateway(call => call.url === GEMINI_OPENAI_URL ? sse(delta('Half an ans'), { error: { message: 'boom' } }) : sse(delta('Other answer', 'stop')), async calls => {
    await assert.rejects(pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions()),
      (error: unknown) => error instanceof PulseLlmError && error.stage === 'stream');
    assert.equal(calls.length, 1);
  });
});

test('an empty stream moves on before anything is shown; a length stop keeps the answer as cut short', async () => {
  await withGateway(call => call.url === GEMINI_OPENAI_URL ? sse({ choices: [{ delta: {}, finish_reason: 'stop' }] }) : sse(delta('Long answer', 'length')), async () => {
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.equal(result.provider, 'lovable');
    assert.equal(result.cutShort, true);
    assert.equal(result.answer, 'Long answer');
  });
});

test('thinking level is sent to Gemini only, and a model that rejects it is retried without it', async () => {
  await withGateway(call => {
    if (call.url === GEMINI_OPENAI_URL && call.reasoning) return new Response('Invalid argument: reasoning_effort is not supported', { status: 400 });
    return Response.json({ choices: [{ message: { content: '{"depth":"quick"}' }, finish_reason: 'stop' }] });
  }, async calls => {
    const result = await pulseJson('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'json please' }], { maxTokens: 1024, timeoutMs: 5000, totalMs: 10000 });
    assert.equal(result.provider, 'gemini');
    assert.deepEqual(result.data, { depth: 'quick' });
    assert.deepEqual(calls.map(call => call.reasoning), [PULSE_QUICK_SPEC.reasoning, undefined]);
  });
});

test('JSON calls skip empty, cut-off or unparseable answers to the next provider', async () => {
  let gemini = 0;
  await withGateway(call => {
    if (call.url === GEMINI_OPENAI_URL) {
      gemini += 1;
      return gemini === 1
        ? Response.json({ choices: [{ message: { content: '' }, finish_reason: 'length' }] })
        : Response.json({ choices: [{ message: { content: '{"depth":' }, finish_reason: 'length' }] });
    }
    return Response.json({ choices: [{ message: { content: '```json\n{"depth":"strategy"}\n```' }, finish_reason: 'stop' }] });
  }, async () => {
    const result = await pulseJson('test', [PULSE_PLANNER_SPEC, PULSE_QUICK_SPEC], [{ role: 'user', content: 'json' }], { maxTokens: 1024, timeoutMs: 5000, totalMs: 10000 });
    assert.equal(result.provider, 'lovable');
    assert.deepEqual(result.data, { depth: 'strategy' });
    assert.equal(result.attempts.length, 2);
  });
});

test('a dead Gemini key is skipped for later calls', async () => {
  await withGateway(call => call.url === GEMINI_OPENAI_URL ? new Response('API key not valid', { status: 403 }) : Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] }), async calls => {
    await pulseJson('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'json' }], { maxTokens: 1024, timeoutMs: 5000, totalMs: 10000 });
    const before = calls.length;
    await pulseJson('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'json' }], { maxTokens: 1024, timeoutMs: 5000, totalMs: 10000 });
    assert.ok(calls.slice(before).every(call => call.url !== GEMINI_OPENAI_URL));
  });
});

// ---- Pulse Home end to end on the fake database ---------------------------
const turn = { sessionId: '11111111-1111-4111-8111-111111111111', turnId: '44444444-4444-4444-8444-444444444444', message: 'Where do I find my tasks?' };

test('Pulse Home answers through the fallback when Gemini refuses, and records the provider and the failed attempt', async () => {
  await withGateway(call => {
    if (call.url === GEMINI_OPENAI_URL) return new Response('{"error":{"code":404}}', { status: 404 });
    if (!call.stream) return Response.json({ choices: [{ message: { content: '{"depth":"quick"}' }, finish_reason: 'stop' }] });
    return sse(delta('Open your tasks page.', 'stop'), '[DONE]');
  }, async () => {
    const db = new PulseDatabase();
    const text = await (await handlePulseHome(db as never, 'owner', turn)).text();
    const saved = db.tables.chatbot_messages.find(row => row.role === 'assistant');
    assert.ok(saved, text);
    assert.equal(saved.metadata.provider, 'lovable');
    assert.equal(saved.metadata.model, 'lovable/google/gemini-2.5-flash');
    // "Where do I find my tasks?" is answered by the Tasks guide, so no planner
    // call is made (Phase D); the answer still goes through the fallback.
    assert.equal(saved.metadata.performance.plannerMode, 'guide');
    assert.ok(saved.metadata.performance.failedAttempts.some((attempt: { status: number }) => attempt.status === 404));
    assert.match(text, /"type":"complete"/);
  });
});

test('Pulse Home logs the failing stage and every attempt, and tells the founder what happened', async () => {
  const errors = await withGateway(() => new Response('{"error":"quota"}', { status: 429 }), async () => {
    const db = new PulseDatabase();
    const text = await (await handlePulseHome(db as never, 'owner', turn)).text();
    assert.match(text, /AI providers are not answering right now/);
    assert.equal(db.tables.chatbot_messages.filter(row => row.role === 'assistant').length, 0);
    const userRows = db.tables.chatbot_messages.filter(row => row.role === 'user');
    assert.equal(userRows.length, 1, 'the message is kept for retry');
    // The failed turn is countable in SQL, and the turn id survives for a retry.
    const marker = userRows[0].metadata as { homeTurnId: string; failure: { stage: string; at: string; attempts: { provider: string; status: number }[] } };
    assert.equal(marker.homeTurnId, turn.turnId);
    assert.equal(marker.failure.stage, 'answer');
    assert.ok(!Number.isNaN(Date.parse(marker.failure.at)));
    assert.ok(marker.failure.attempts.length >= 3 && marker.failure.attempts.every(attempt => attempt.status === 429));
    assert.doesNotMatch(JSON.stringify(marker), /quota/, 'no provider response bodies on the row');
  });
  const failure = errors.find(([label, details]) => label === 'pulse_home_operation' && (details as { outcome: string }).outcome === 'failure');
  assert.ok(failure);
  const details = failure[1] as { stage: string; attempts: { status: number }[] };
  assert.equal(details.stage, 'answer');
  assert.ok(details.attempts.length >= 3 && details.attempts.every(attempt => attempt.status === 429));
});

test('Pulse Home keeps an answer that hit the length limit and says it was cut short', async () => {
  await withGateway(call => call.stream ? sse(delta('A long answer', 'length')) : Response.json({ choices: [{ message: { content: '{"depth":"quick"}' }, finish_reason: 'stop' }] }), async () => {
    const db = new PulseDatabase();
    await (await handlePulseHome(db as never, 'owner', turn)).text();
    const saved = db.tables.chatbot_messages.find(row => row.role === 'assistant');
    assert.ok(saved);
    assert.equal(saved.metadata.cutShort, true);
    assert.match(saved.content, /^A long answer[\s\S]*cut short/);
  });
});
