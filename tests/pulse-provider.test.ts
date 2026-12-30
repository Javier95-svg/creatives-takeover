import assert from 'node:assert/strict';
import test from 'node:test';
import { generateText, isDeadKeyError, ProviderError, resetProviderBreakers } from '../supabase/functions/_shared/json-generation.ts';
import { GEMINI_OPENAI_URL, PulseLlmError, pulseCandidates, pulseJson, pulseStream, readJsonObject, resetPulseModelCooldowns, shortenMessages } from '../supabase/functions/_shared/pulse-llm.ts';
import { PULSE_GEMINI_MODELS, PULSE_PLANNER_SPEC, PULSE_QUICK_SPEC, PULSE_RETRY_PAUSES_MS, PULSE_STRATEGY_SPEC } from '../supabase/functions/_shared/pulse-routing.ts';
import { handlePulseHome } from '../supabase/functions/_shared/pulse-home.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';

// Pulse waits between rounds; the tests only need the rounds.
PULSE_RETRY_PAUSES_MS.splice(0, PULSE_RETRY_PAUSES_MS.length, 5, 5);

type Call = { url: string; model: string; stream: boolean; reasoning?: string; maxTokens?: number; chars?: number };
const sse = (...events: unknown[]) => new Response(events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''));
const delta = (content: string, finish_reason: string | null = null) => ({ choices: [{ delta: { content }, finish_reason }] });

/** Runs fn with every key set (or only `keys`) and fetch answered by `answer`. */
async function withGateway(answer: (call: Call, signal?: AbortSignal | null) => Response | Promise<Response>, fn: (calls: Call[]) => Promise<void>, keys?: string[]) {
  const originalFetch = globalThis.fetch;
  const calls: Call[] = [];
  (globalThis as any).Deno = { env: { get: (name: string) => (!keys || keys.includes(name) ? 'test-only-key' : undefined) } };
  resetProviderBreakers();
  resetPulseModelCooldowns();
  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://api.groq.com/openai/v1/models') return Response.json({ data: [{ id: 'llama-3.1-8b-instant' }, { id: 'llama-3.3-70b-versatile' }] });
    const body = JSON.parse(String(options?.body));
    const call = { url: String(url), model: body.model, stream: Boolean(body.stream), reasoning: body.reasoning_effort, maxTokens: body.max_tokens,
      chars: (body.messages ?? []).reduce((total: number, item: { content: string }) => total + item.content.length, 0) };
    calls.push(call);
    return answer(call, options?.signal);
  };
  const errors: unknown[][] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try { await fn(calls); }
  finally { globalThis.fetch = originalFetch; console.error = originalError; delete (globalThis as any).Deno; resetProviderBreakers(); resetPulseModelCooldowns(); }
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

test('Groq is sent a model from the key\'s live list, not the retired default', async () => {
  // 2026-12-21: the live lookup never ran for Pulse, and Groq answered 404 model_not_found.
  await withGateway(call => call.url.includes('groq') ? sse(delta('From Groq', 'stop')) : new Response('down', { status: 503 }), async calls => {
    await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.equal(calls.find(call => call.url.includes('groq'))?.model, 'llama-3.3-70b-versatile');
  });
});

/** A response that arrives after ms, or an abort error when the request is cancelled first. */
const later = (ms: number, response: () => Response, signal?: AbortSignal | null) => new Promise<Response>((resolve, reject) => {
  const timer = setTimeout(() => resolve(response()), ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('The signal has been aborted', 'AbortError')); }, { once: true });
});
const hedged = (onDelta: (text: string) => void) => ({ ...streamOptions(onDelta), hedgeMs: (candidate: { provider: string }) => candidate.provider === 'gemini' ? 40 : 0 });

test('a silent Gemini gets Lovable started alongside it; the first word wins and Gemini is cancelled', async () => {
  let geminiCancelled = false;
  await withGateway((call, signal) => {
    if (call.url !== GEMINI_OPENAI_URL) return later(20, () => sse(delta('Fast answer', 'stop'), '[DONE]'), signal);
    signal?.addEventListener('abort', () => { geminiCancelled = true; }, { once: true });
    return later(400, () => sse(delta('Late answer', 'stop')), signal);
  }, async calls => {
    const shown: string[] = [];
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], hedged(text => shown.push(text)));
    assert.equal(result.provider, 'lovable');
    assert.deepEqual(shown, ['Fast answer'], 'only the winner reaches the founder');
    assert.equal(result.attempts.length, 0, 'losing a race is not a failure');
    assert.deepEqual(result.raced.map(attempt => `${attempt.provider}:${attempt.model}`), [`gemini:${PULSE_QUICK_SPEC.model}`]);
    assert.ok(geminiCancelled);
    assert.deepEqual(calls.map(call => call.url === GEMINI_OPENAI_URL), [true, false]);
    // The slow model sits out the next few minutes on this instance.
    assert.ok((await pulseCandidates([PULSE_QUICK_SPEC])).every(candidate => candidate.provider !== 'gemini'));
  });
});

test('a hedge skips the other Gemini models and goes to a different provider', async () => {
  await withGateway((call, signal) => call.url === GEMINI_OPENAI_URL
    ? later(400, () => sse(delta('Late', 'stop')), signal)
    : later(10, () => sse(delta('Lovable', 'stop')), signal), async calls => {
    const result = await pulseStream('test', [PULSE_STRATEGY_SPEC, PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], hedged(() => {}));
    assert.equal(result.provider, 'lovable');
    assert.deepEqual(calls.map(call => call.model), [PULSE_STRATEGY_SPEC.model, 'google/gemini-2.5-flash']);
  });
});

test('when Gemini writes first after the hedge started Lovable, Gemini wins and Lovable is cancelled', async () => {
  await withGateway((call, signal) => call.url === GEMINI_OPENAI_URL
    ? later(90, () => sse(delta('Gemini', 'stop')), signal)
    : later(400, () => sse(delta('Lovable', 'stop')), signal), async () => {
    const shown: string[] = [];
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], hedged(text => shown.push(text)));
    assert.equal(result.provider, 'gemini');
    assert.deepEqual(shown, ['Gemini']);
    assert.deepEqual(result.raced.map(attempt => attempt.provider), ['lovable']);
    assert.ok((await pulseCandidates([PULSE_QUICK_SPEC])).some(candidate => candidate.provider === 'gemini'), 'the winner is not cooled down');
  });
});

test('a Gemini model that timed out sits out later calls; a fast 503 or a 404 does not', async () => {
  await withGateway((call, signal) => call.url === GEMINI_OPENAI_URL ? later(300, () => sse(delta('late', 'stop')), signal) : sse(delta('ok', 'stop')), async () => {
    await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], { ...streamOptions(), connectTimeoutMs: () => 30 });
    assert.ok((await pulseCandidates([PULSE_QUICK_SPEC])).every(candidate => candidate.provider !== 'gemini'));
  });
  // A quick refusal costs about a second to retry, so the model stays in.
  await withGateway(call => call.url === GEMINI_OPENAI_URL ? new Response('high demand', { status: 503 }) : sse(delta('ok', 'stop')), async () => {
    await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.ok((await pulseCandidates([PULSE_QUICK_SPEC])).some(candidate => candidate.provider === 'gemini'));
  });
  await withGateway(call => call.url === GEMINI_OPENAI_URL ? new Response('not found', { status: 404 }) : sse(delta('ok', 'stop')), async () => {
    await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.ok((await pulseCandidates([PULSE_QUICK_SPEC])).some(candidate => candidate.provider === 'gemini'));
  });
});

test('a JSON object is read when wrapped in a list or encoded twice; other shapes are named, not shown', async () => {
  assert.deepEqual(readJsonObject('[{"depth":"quick"}]'), { depth: 'quick' });
  assert.deepEqual(readJsonObject('[{"a":1},{"b":2}]'), { a: 1 });
  assert.deepEqual(readJsonObject(JSON.stringify(JSON.stringify({ depth: 'strategy' }))), { depth: 'strategy' });
  assert.deepEqual(readJsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => readJsonObject('[1,2]'), /not a JSON object \(array of 2\)/);
  assert.throws(() => readJsonObject('"secret words"'), (error: Error) => /not a JSON object \(string\)/.test(error.message) && !error.message.includes('secret'));
  await withGateway(() => Response.json({ choices: [{ message: { content: '[{"depth":"quick"}]' }, finish_reason: 'stop' }] }), async () => {
    const result = await pulseJson('test', [PULSE_PLANNER_SPEC], [{ role: 'user', content: 'json' }], { maxTokens: 1024, timeoutMs: 5000, totalMs: 10000 });
    assert.equal(result.provider, 'gemini');
    assert.deepEqual(result.data, { depth: 'quick' });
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

// 2026-12-29: two slow Gemini models used the whole 50 s of the daily insights,
// so Lovable was never asked and the founder got none.
test('slow Gemini models cannot use the time reserved for the backups', async () => {
  const slowGemini = (call: Call, signal?: AbortSignal | null) => call.url === GEMINI_OPENAI_URL
    ? new Promise<Response>((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    : Response.json({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] });
  const messages = [{ role: 'user', content: 'x' }];
  const specs = [PULSE_STRATEGY_SPEC, PULSE_QUICK_SPEC];
  await withGateway(slowGemini, async () => {
    const result = await pulseJson('pulse-insights', specs, messages, { maxTokens: 10, timeoutMs: 1600, totalMs: 5200, fallbackReserveMs: 1900 });
    assert.equal(result.provider, 'lovable');
    assert.equal(result.attempts.length, 2, 'both Gemini models were still tried first');
  });
  await withGateway(slowGemini, async () => {
    await assert.rejects(pulseJson('pulse-insights', specs, messages, { maxTokens: 10, timeoutMs: 1600, totalMs: 3200 }), PulseLlmError, 'without a reserve it fails as it did');
  });
});

// ---- 2026-12-30: Gemini busy, Lovable silent, Groq refusing 8,051 of 8,000 tokens ----
const tooLarge = (requested: number) => new Response(JSON.stringify({ error: { message: `Request too large for model x on tokens per minute (TPM): Limit 8000, Requested ${requested}, please reduce your message size. Upgrade at https://console.groq.com/settings/billing` } }), { status: 413 });
const busy = () => new Response('high demand', { status: 503 });

test('a request over Groq\'s limit is asked again with a shorter answer, and answered', async () => {
  await withGateway(call => !call.url.includes('groq') ? busy()
    : 3955 + call.maxTokens! > 8000 ? tooLarge(3955 + call.maxTokens!) : sse(delta('From Groq', 'stop')), async calls => {
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], streamOptions());
    assert.equal(result.provider, 'groq');
    assert.deepEqual(calls.filter(call => call.url.includes('groq')).map(call => call.maxTokens), [4096, 3945]);
  });
});

test('a prompt far over the limit loses background, never the rules or the question', async () => {
  const messages = [{ role: 'system', content: 'R'.repeat(6000) }, { role: 'system', content: 'C'.repeat(40000) }, { role: 'system', content: 'format' }, { role: 'user', content: 'question' }];
  await withGateway(call => {
    if (!call.url.includes('groq')) return busy();
    const requested = Math.ceil(call.chars! / 7) + call.maxTokens!;
    return requested > 8000 ? tooLarge(requested) : sse(delta('Fits', 'stop'));
  }, async () => {
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], messages, streamOptions());
    assert.equal(result.answer, 'Fits');
  });
  const short = shortenMessages(messages, 10000);
  assert.deepEqual([short[0], short[2], short[3]], [messages[0], messages[2], messages[3]]);
  assert.ok(short[1].content.length <= 30000);
});

test('a silent Lovable gets Groq started alongside it', async () => {
  await withGateway((call, signal) => call.url === GEMINI_OPENAI_URL ? busy()
    : call.url.includes('lovable') ? later(2000, () => sse(delta('Late', 'stop')), signal) : sse(delta('Groq', 'stop')), async () => {
    const started = Date.now();
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }], { ...streamOptions(), hedgeMs: () => 30 });
    assert.equal(result.provider, 'groq');
    assert.ok(Date.now() - started < 1500);
  });
});

test('when every provider is busy, Pulse tries the spare models and then everyone again before giving up', async () => {
  let recovered = false;
  await withGateway(call => {
    if (recovered && call.url.includes('lovable')) return sse(delta('Back', 'stop'));
    if (call.model === 'llama-3.1-8b-instant') recovered = true; // the last spare of round one
    return busy();
  }, async calls => {
    const result = await pulseStream('test', [PULSE_QUICK_SPEC], [{ role: 'user', content: 'hi' }],
      { ...streamOptions(), rescueModels: [PULSE_STRATEGY_SPEC, PULSE_PLANNER_SPEC], retryPausesMs: [5] });
    assert.equal(result.answer, 'Back');
    assert.deepEqual(calls.slice(0, 6).map(call => call.model), [PULSE_QUICK_SPEC.model, 'google/gemini-2.5-flash', 'llama-3.3-70b-versatile',
      PULSE_STRATEGY_SPEC.model, PULSE_PLANNER_SPEC.model, 'llama-3.1-8b-instant']);
  });
});

test('refusals that will not change are not asked again', async () => {
  await withGateway(() => new Response('bad request', { status: 400 }), async calls => {
    await assert.rejects(pulseStream('test', [{ model: PULSE_QUICK_SPEC.model }], [{ role: 'user', content: 'hi' }], { ...streamOptions(), retryPausesMs: [5, 5] }), PulseLlmError);
    assert.equal(calls.length, 3);
  });
});

test('a per-minute limit is not a dead key, even when the message links to billing', () => {
  const groq = 'Rate limit reached on tokens per minute (TPM): Limit 8000, Used 6000, Requested 4000. Upgrade at https://console.groq.com/settings/billing';
  assert.equal(isDeadKeyError(new ProviderError('', 429, groq)), false);
  assert.equal(isDeadKeyError(new ProviderError('', 429, 'insufficient_quota: check your billing')), true);
});

test('the other tools fit Groq\'s limit too', async () => {
  await withGateway(call => !call.url.includes('groq') ? busy()
    : call.maxTokens! > 5000 ? tooLarge(3000 + call.maxTokens!) : Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }), async calls => {
    const result = await generateText({ label: 'test', system: 's', prompt: 'p', temperature: 0, maxTokens: 6000, timeoutMs: 9000, openaiModel: 'x' });
    assert.equal(result.provider, 'groq');
    assert.equal(calls.at(-1)?.maxTokens, 4900);
  });
});
