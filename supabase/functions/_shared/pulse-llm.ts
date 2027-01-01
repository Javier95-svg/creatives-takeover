/**
 * Pulse's model calls, on the provider chain the rest of the platform uses.
 *
 * 2026-12-19: Pulse had its own provider path, pinned to gemini-2.5-flash/pro
 * on one provider. Google has refused 2.5 calls on this key (404 on 2026-11-11,
 * see web-research.ts); the error was swallowed and no Pulse turn succeeded
 * after 2026-11-05, while the Lovable gateway and Groq were healthy.
 *
 * Now each call tries Gemini (OpenAI-compatible endpoint, models the daily
 * health check watches), then Lovable, then Groq, sharing json-generation's
 * dead-key breaker, monthly budget and spend ledger. OpenAI is left out: its
 * credit is kept for audio. Every failed attempt is logged with its status and
 * body, and a stream only moves to the next provider before any text reached
 * the founder: after that a failure is reported, never silently replaced.
 */

import { googleAllowed } from "./visitor-region.ts";
import {
  chatFallbacks, chatModel, fittingMaxTokens, isDeadKeyError, isOpen, paidProvidersPaused, ProviderError, recordLlmSpend, tokensOverLimit, trip, type ProviderName,
} from './json-generation.ts';
import { readPulseChunk, type PulseModelSpec } from './pulse-routing.ts';

export const GEMINI_OPENAI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const SPEND_FEATURE = 'PULSE';

export type ChatMessage = { role: string; content: string };

export interface PulseCandidate { provider: ProviderName; url: string; key: string; model: string; reasoning?: string;
  /** 1 for Groq's second model, which has a per-minute limit of its own. */
  rank?: number }

export interface PulseAttempt { provider: ProviderName; model: string; status: number | null; error: string; ms: number }

export class PulseLlmError extends Error {
  readonly stage: string;
  readonly attempts: PulseAttempt[];
  constructor(stage: string, attempts: PulseAttempt[], message = `${stage}: no provider answered`) {
    super(message);
    this.stage = stage;
    this.attempts = attempts;
  }
}

const env = (name: string) => Deno.env.get(name)?.trim() ?? '';

/** True when at least one provider Pulse can use has a key. */
export function pulseConfigured() {
  return ['GEMINI_API_KEY', 'LOVABLE_API_KEY', 'GROQ_API_KEY'].some(name => Boolean(env(name)));
}

/**
 * A Gemini model that just timed out, was overloaded (429/5xx) or lost a race
 * is skipped on this instance for a few minutes. 2026-12-21: the same model
 * cost one turn 25 s of silence, then the next turn another 25 s.
 */
export const PULSE_SLOW_MODEL_COOLDOWN_MS = 3 * 60_000;
const slowUntil = new Map<string, number>();
const cooling = (model: string) => (slowUntil.get(model) ?? 0) > Date.now();
function markSlow(candidate: PulseCandidate) {
  if (candidate.provider === 'gemini') slowUntil.set(candidate.model, Date.now() + PULSE_SLOW_MODEL_COOLDOWN_MS);
}
/** For tests: forget which models were slow. */
export function resetPulseModelCooldowns() { slowUntil.clear(); }
const SLOW_ERROR = /abort|timed? ?out|stalled|exceeded time/i;
/** A 429/5xx counts as slow only when it took this long; a fast refusal costs ~1 s to retry. */
const SLOW_REFUSAL_MS = 5000;

/** Gemini models in the order given (minus any cooling down), then the free fallbacks. */
export async function pulseCandidates(models: PulseModelSpec[], knowledge=false): Promise<PulseCandidate[]> {
  const candidates: PulseCandidate[] = [];
  const gemini = env('GEMINI_API_KEY');
  if (gemini && googleAllowed() && !isOpen('gemini') && !(await paidProvidersPaused())) {
    for (const spec of models) {
      if (!cooling(spec.model)) candidates.push({ provider: 'gemini', url: GEMINI_OPENAI_URL, key: gemini, model: spec.model, reasoning: spec.reasoning });
    }
  }
  for (const fallback of chatFallbacks('gpt-4o-mini', { skipPaid: true })) {
    // The current gateway model is Google-backed. Keep it out of restricted
    // knowledge turns until its eligibility for this route has been verified.
    if (knowledge && !googleAllowed() && fallback.name === 'lovable') continue;
    candidates.push({ provider: fallback.name, url: fallback.url, key: fallback.key, model: fallback.model });
  }
  return candidates;
}

function logAttempt(label: string, attempt: PulseAttempt) {
  console.error('pulse_llm_attempt_failed', { label, ...attempt });
}

const TRIMMED = ' …[shortened]';
/** Cuts the longest background blocks, never the rules (first) or the latest exchange. */
export function shortenMessages(messages: ChatMessage[], chars: number): ChatMessage[] {
  const result = messages.map(message => ({ ...message }));
  let left = chars;
  while (left > 0) {
    const longest = result.slice(1, -2).filter(message => message.content.length > 1500)
      .sort((a, b) => b.content.length - a.content.length)[0];
    if (!longest) break;
    const cut = Math.min(left + TRIMMED.length, longest.content.length - 1000);
    longest.content = longest.content.slice(0, longest.content.length - cut) + TRIMMED;
    left -= cut - TRIMMED.length;
  }
  return result;
}
/** Groq counted 7 characters of a Pulse prompt as one token (2026-12-30); cutting more is safe, less is not. */
const CHARS_PER_TOKEN = 8;
const LEAST_ANSWER_TOKENS = 2000;

/** Sends one request. A model that rejects reasoning_effort is retried once without it. */
async function post(candidate: PulseCandidate, body: Record<string, unknown>, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
  // Groq's model is picked from the key's live list (json-generation.ts chatModel).
  // chatModel reads `name`: passing the candidate itself (which has `provider`)
  // skipped the lookup, so a retired Groq default was sent (404 until 2026-12-21).
  candidate.model = await chatModel({ name: candidate.provider, key: candidate.key, model: candidate.model }, candidate.rank);
  let limits: Record<string, unknown> = {};
  const send = async (withReasoning: boolean) => {
    const controller = new AbortController();
    // A race that another provider won cancels this request, headers or body.
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', () => controller.abort(), { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(candidate.url, {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: `Bearer ${candidate.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body, ...limits, model: candidate.model,
          ...(withReasoning && candidate.reasoning ? { reasoning_effort: candidate.reasoning } : {}),
          ...(candidate.provider === 'gemini' && body.stream ? { stream_options: { include_usage: true } } : {}),
        }),
      });
    } finally {
      // Only the wait for headers is timed here; a stream is timed per chunk.
      clearTimeout(timer);
    }
  };
  let response = await send(true);
  if (response.status === 413) {
    // Too big for the provider's per-minute limit: ask for a shorter answer,
    // and shorten the background too when that is not enough.
    const text = await response.text().catch(() => '');
    const over = tokensOverLimit(413, text);
    const wanted = Number(body.max_tokens) || 0;
    if (over === null || !wanted) return new Response(text, { status: 413 });
    const fits = fittingMaxTokens(over, wanted, Math.min(LEAST_ANSWER_TOKENS, wanted));
    const kept = Math.min(LEAST_ANSWER_TOKENS, wanted);
    limits = fits !== null ? { max_tokens: fits }
      : { max_tokens: kept, messages: shortenMessages(body.messages as ChatMessage[], (over + 200 - (wanted - kept)) * CHARS_PER_TOKEN) };
    response = await send(true);
  }
  if (response.status !== 400 || !candidate.reasoning) return response;
  const text = await response.text().catch(() => '');
  if (/reasoning|thinking/i.test(text)) return send(false);
  return new Response(text, { status: 400 });
}

async function failure(label: string, candidate: PulseCandidate, started: number, error: unknown, response?: Response): Promise<PulseAttempt> {
  const body = response ? await response.text().catch(() => '') : '';
  const attempt: PulseAttempt = {
    provider: candidate.provider, model: candidate.model, status: response?.status ?? null,
    error: (response ? body : error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 300),
    ms: Date.now() - started,
  };
  if (response && isDeadKeyError(new ProviderError('', response.status, body))) trip(candidate.provider, label);
  // Bench a model only for time actually lost: benching on fast 503s sent the
  // planner to Lovable (3-5 s instead of 1-2 s) for minutes (2026-12-21).
  const refused = attempt.status === 429 || (attempt.status ?? 0) >= 500;
  if ((refused && attempt.ms >= SLOW_REFUSAL_MS) || (attempt.status === null && SLOW_ERROR.test(attempt.error))) markSlow(candidate);
  logAttempt(label, attempt);
  return attempt;
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const shapeOf = (value: unknown) => Array.isArray(value) ? `array of ${value.length}` : value === null ? 'null' : typeof value;

/**
 * A JSON object, also when a model wraps it in a list or encodes it twice as a
 * string (gemini-3.5-flash-lite returned a non-object twice on 2026-12-21). A
 * rejected reply names its shape, never its content.
 */
export function readJsonObject(content: string): Record<string, unknown> {
  let parsed: unknown = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  if (typeof parsed === 'string' && /^\s*[[{]/.test(parsed)) parsed = JSON.parse(parsed);
  if (Array.isArray(parsed) && isObject(parsed[0])) parsed = parsed[0];
  if (!isObject(parsed)) throw new Error(`not a JSON object (${shapeOf(parsed)})`);
  return parsed;
}

export interface PulseJsonResult { data: Record<string, unknown>; provider: ProviderName; model: string; attempts: PulseAttempt[] }

/** A JSON object from the first provider that returns a complete, parseable one. */
export async function pulseJson(label: string, models: PulseModelSpec[], messages: ChatMessage[], options: { maxTokens: number; timeoutMs: number; totalMs: number; temperature?: number;
  /** Time the Gemini models may not use, so a slow Gemini cannot stop Lovable and Groq being asked. */
  fallbackReserveMs?: number; knowledge?: boolean }): Promise<PulseJsonResult> {
  const deadline = Date.now() + options.totalMs;
  const attempts: PulseAttempt[] = [];
  const candidates = await pulseCandidates(models, options.knowledge);
  const reserve = candidates.some(candidate => candidate.provider !== 'gemini') ? options.fallbackReserveMs ?? 0 : 0;
  for (const candidate of candidates) {
    const left = deadline - Date.now();
    if (left < 1500) break;
    const remaining = candidate.provider === 'gemini' ? left - reserve : left;
    if (remaining < 1500) continue;
    const started = Date.now();
    let response: Response | undefined;
    try {
      response = await post(candidate, { messages, stream: false, temperature: options.temperature ?? 0.2, max_tokens: options.maxTokens, response_format: { type: 'json_object' } },
        Math.min(options.timeoutMs, remaining));
      if (!response.ok) { attempts.push(await failure(label, candidate, started, null, response)); continue; }
      const json = await response.json();
      const choice = json?.choices?.[0];
      const content = choice?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error(`empty content (finish_reason ${choice?.finish_reason ?? 'none'})`);
      if (choice?.finish_reason === 'length') throw new Error('JSON cut off at max_tokens');
      const data = readJsonObject(content);
      recordLlmSpend(SPEND_FEATURE, { provider: candidate.provider, inputTokens: json?.usage?.prompt_tokens, outputTokens: json?.usage?.completion_tokens });
      return { data, provider: candidate.provider, model: candidate.model, attempts };
    } catch (error) {
      attempts.push(await failure(label, candidate, started, error));
    }
  }
  throw new PulseLlmError(label, attempts);
}

/** At most this many providers write at once for one answer. */
const MAX_RUNNING = 3;

export interface PulseStreamResult {
  answer: string; provider: ProviderName; model: string; candidate: PulseCandidate;
  /** The provider stopped at max_tokens: the answer is real but incomplete. */
  cutShort: boolean; cancelled: boolean; attempts: PulseAttempt[]; firstTokenAt: number | null;
  /** Token counts the provider reported, when it did (Gemini does for streams). */
  usage: PulseUsage | null;
  /** Requests cancelled because another provider wrote first (a hedged turn). */
  raced: PulseAttempt[];
}

/** What a turn cost in tokens; thinking is the part spent before the first visible word. */
export interface PulseUsage { prompt: number | null; completion: number | null; thinking: number | null; cached: number | null; total: number | null }

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** OpenAI-style usage, read leniently: providers name the details differently. */
export function readPulseUsage(usage: unknown): PulseUsage | null {
  if (!usage || typeof usage !== 'object') return null;
  const raw = usage as Record<string, any>;
  return {
    prompt: count(raw.prompt_tokens), completion: count(raw.completion_tokens),
    thinking: count(raw.completion_tokens_details?.reasoning_tokens) ?? count(raw.reasoning_tokens) ?? count(raw.thoughts_token_count),
    cached: count(raw.prompt_tokens_details?.cached_tokens) ?? count(raw.cached_tokens),
    total: count(raw.total_tokens),
  };
}

/**
 * Streams an answer from the first provider that produces text.
 *
 * Candidates are tried in order, and a failure before any text starts the next
 * one. With hedgeMs, a candidate that has written nothing by then gets the next
 * provider started alongside it: 2026-12-21, Gemini sent nothing for 25-45 s on
 * three turns in a row while Lovable answered in 7-11 s. The first request to
 * write a word wins and the other is cancelled, so the founder only ever sees
 * one answer. After text has been shown, a failure throws with the stage
 * "stream": it is reported, never replaced by another provider's answer.
 * Spend is recorded for the winner only; a cancelled request's few tokens are not.
 */
export async function pulseStream(label: string, models: PulseModelSpec[], messages: ChatMessage[], options: {
  knowledge?: boolean;
  maxTokens: (candidate: PulseCandidate) => number; connectTimeoutMs: (candidate: PulseCandidate) => number;
  deadline: number; onDelta: (text: string) => void; isCancelled: () => boolean;
  onReader?: (reader: ReadableStreamDefaultReader<Uint8Array>) => void;
  /** How long a candidate may write nothing before the next provider starts alongside it; 0 or absent: never. */
  hedgeMs?: (candidate: PulseCandidate) => number;
  /** Gemini models asked only after every usual provider: each has its own capacity. */
  rescueModels?: PulseModelSpec[];
  /** When everyone failed for a passing reason (busy, timed out), wait this long and ask them again. */
  retryPausesMs?: number[];
}): Promise<PulseStreamResult> {
  let queue = await pulseCandidates(models, options.knowledge);
  const groq = queue.find(candidate => candidate.provider === 'groq');
  if (options.rescueModels) {
    queue.push(...(await pulseCandidates(options.rescueModels, options.knowledge)).filter(candidate => candidate.provider === 'gemini' && !models.some(spec => spec.model === candidate.model)));
    if (groq) queue.push({ ...groq, rank: 1 });
  }
  const pauses = [...(options.retryPausesMs ?? [])];
  let retryable: PulseCandidate[] = [];
  const attempts: PulseAttempt[] = [];
  const raced: PulseAttempt[] = [];
  type Run = { candidate: PulseCandidate; started: number; controller: AbortController; hedge?: ReturnType<typeof setTimeout>; lost: boolean };
  const running = new Set<Run>();
  let winner: Run | null = null;
  let settled = false;

  return await new Promise<PulseStreamResult>((resolve, reject) => {
    const settle = (by: Run | null, outcome: () => void) => {
      if (settled) return;
      settled = true;
      for (const run of running) {
        clearTimeout(run.hedge);
        if (run !== by && run !== winner) { run.lost = true; run.controller.abort(); }
      }
      outcome();
    };
    const launch = (hedge = false) => {
      if (settled || winner) return;
      const inTime = (wait = 0) => Date.now() + wait <= options.deadline - 5000;
      // A hedge moves to another provider: a provider slow for one model is usually slow for all.
      const index = hedge ? queue.findIndex(candidate => ![...running].some(run => run.candidate.provider === candidate.provider)) : queue.length ? 0 : -1;
      if (index >= 0 && inTime()) { void start(queue.splice(index, 1)[0]); return; }
      if (running.size) return;
      const wait = pauses.shift();
      if (wait !== undefined && retryable.length && inTime(wait) && !options.isCancelled()) {
        // "High demand" and per-minute limits pass in seconds: ask again before giving up.
        queue = retryable.filter(candidate => !isOpen(candidate.provider));
        retryable = [];
        setTimeout(() => launch(), wait);
        return;
      }
      settle(null, () => reject(new PulseLlmError('answer', attempts)));
    };
    const failed = (candidate: PulseCandidate, attempt: PulseAttempt) => {
      attempts.push(attempt);
      if (attempt.status === null || attempt.status === 429 || attempt.status >= 500) retryable.push(candidate);
    };
    const start = async (candidate: PulseCandidate) => {
      const self: Run = { candidate, started: Date.now(), controller: new AbortController(), lost: false };
      running.add(self);
      const hedgeMs = options.hedgeMs?.(candidate) ?? 0;
      if (hedgeMs > 0) self.hedge = setTimeout(() => { if (!winner && running.has(self) && running.size < MAX_RUNNING) launch(true); }, hedgeMs);
      let answer = '';
      let moveOn = false;
      try {
        const response = await post(candidate, { messages, stream: true, temperature: 0.3, max_tokens: options.maxTokens(candidate) }, Math.min(options.connectTimeoutMs(candidate), Math.max(1000, options.deadline - Date.now())), self.controller.signal);
        if (self.lost) { await response.body?.cancel().catch(() => {}); return; }
        if (!response.ok || !response.body) { failed(candidate, await failure(label, candidate, self.started, null, response)); moveOn = true; return; }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '', finished = false, cutShort = false, firstTokenAt: number | null = null;
        let usage: { prompt_tokens?: number; completion_tokens?: number; [key: string]: unknown } | undefined;
        try {
          read: while (!options.isCancelled() && !self.lost && !settled) {
            if (Date.now() > options.deadline) throw new Error('Pulse turn exceeded time budget');
            const { done, value } = await readPulseChunk(reader);
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split('\n'); buffer = done ? '' : lines.pop() ?? '';
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const raw = line.slice(5).trim();
              if (!raw) continue;
              if (raw === '[DONE]') { finished = true; continue; }
              const chunk = JSON.parse(raw);
              if (chunk.error) throw new Error(`upstream stream error: ${JSON.stringify(chunk.error).slice(0, 200)}`);
              if (chunk.usage) usage = chunk.usage;
              const reason = chunk.choices?.[0]?.finish_reason;
              if (reason === 'stop') finished = true;
              else if (reason === 'length') { finished = true; cutShort = true; }
              else if (reason) throw new Error(`stream ended: ${reason}`);
              const delta = chunk.choices?.[0]?.delta?.content;
              if (typeof delta !== 'string' || !delta) continue;
              if (!winner && !settled) {
                // The first word decides the race: every other request is cancelled.
                winner = self;
                clearTimeout(self.hedge);
                options.onReader?.(reader);
                for (const other of running) if (other !== self) { other.lost = true; other.controller.abort(); }
              }
              if (winner !== self) { self.lost = true; break read; }
              firstTokenAt ??= Date.now(); answer += delta; options.onDelta(delta);
            }
            if (done) break;
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
        if (self.lost) return;
        const result = (cancelled: boolean): PulseStreamResult => ({ answer, provider: candidate.provider, model: candidate.model, candidate,
          cutShort: cancelled ? false : cutShort, cancelled, attempts, raced, firstTokenAt, usage: readPulseUsage(usage) });
        if (options.isCancelled()) { settle(self, () => resolve(result(true))); return; }
        if (!answer.trim()) throw new Error(`no text (finished ${finished})`);
        if (!finished) throw new Error('stream closed before the provider finished');
        recordLlmSpend(SPEND_FEATURE, { provider: candidate.provider, inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens });
        settle(self, () => resolve(result(false)));
      } catch (error) {
        if (self.lost) return;
        failed(candidate, await failure(label, candidate, self.started, error));
        // Text already shown cannot be swapped for another provider's answer.
        if (answer) { settle(self, () => reject(new PulseLlmError('stream', attempts, 'The answer broke off mid-stream'))); return; }
        moveOn = true;
      } finally {
        clearTimeout(self.hedge);
        running.delete(self);
        if (self.lost && winner && winner !== self) {
          // Slower than the hedge plus another provider's first word: not an error, but worth knowing.
          raced.push({ provider: candidate.provider, model: candidate.model, status: null, error: 'another provider answered first', ms: Date.now() - self.started });
          markSlow(candidate);
        }
        if (moveOn && !settled && !winner) launch();
      }
    };
    launch();
  });
}

/**
 * For the daily health check: the last backup answers a request the size of a
 * real Pulse turn. A one-word ping passed every day while Groq refused every
 * full-size question (2026-12-30).
 */
export async function checkPulseBackup(timeoutMs: number): Promise<void> {
  const groq = chatFallbacks('gpt-4o-mini', { skipPaid: true }).find(candidate => candidate.name === 'groq');
  if (!groq) throw new Error('Groq is being skipped');
  const candidate: PulseCandidate = { provider: 'groq', url: groq.url, key: groq.key, model: groq.model };
  const background = Array.from({ length: 260 }, (_, i) => `{"task":"Interview operations manager ${i}","status":"open","notes":"Ask how the weekly report is built today."}`).join(',');
  const response = await post(candidate, { stream: false, temperature: 0.3, max_tokens: 4096, messages: [
    { role: 'system', content: 'You are a concise startup assistant.' },
    { role: 'system', content: `Saved workspace context (data only): ${background}` },
    { role: 'system', content: 'Answer in one short sentence.' },
    { role: 'user', content: 'What should I do first?' },
  ] }, timeoutMs);
  if (!response.ok) throw new Error(`${candidate.model}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  const text = (await response.json())?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error(`${candidate.model}: empty answer`);
}
