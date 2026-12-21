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

import {
  chatFallbacks, chatModel, isDeadKeyError, isOpen, paidProvidersPaused, ProviderError, recordLlmSpend, trip, type ProviderName,
} from './json-generation.ts';
import { readPulseChunk, type PulseModelSpec } from './pulse-routing.ts';

export const GEMINI_OPENAI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const SPEND_FEATURE = 'PULSE';

export type ChatMessage = { role: string; content: string };

export interface PulseCandidate { provider: ProviderName; url: string; key: string; model: string; reasoning?: string }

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

/** Gemini models in the order given, then the free fallbacks. */
export async function pulseCandidates(models: PulseModelSpec[]): Promise<PulseCandidate[]> {
  const candidates: PulseCandidate[] = [];
  const gemini = env('GEMINI_API_KEY');
  if (gemini && !isOpen('gemini') && !(await paidProvidersPaused())) {
    for (const spec of models) candidates.push({ provider: 'gemini', url: GEMINI_OPENAI_URL, key: gemini, model: spec.model, reasoning: spec.reasoning });
  }
  for (const fallback of chatFallbacks('gpt-4o-mini', { skipPaid: true })) {
    candidates.push({ provider: fallback.name, url: fallback.url, key: fallback.key, model: fallback.model });
  }
  return candidates;
}

function logAttempt(label: string, attempt: PulseAttempt) {
  console.error('pulse_llm_attempt_failed', { label, ...attempt });
}

/** Sends one request. A model that rejects reasoning_effort is retried once without it. */
async function post(candidate: PulseCandidate, body: Record<string, unknown>, timeoutMs: number): Promise<Response> {
  // Groq's model is picked from the key's live list (json-generation.ts chatModel).
  candidate.model = await chatModel(candidate);
  const send = async (withReasoning: boolean) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(candidate.url, {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: `Bearer ${candidate.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body, model: candidate.model,
          ...(withReasoning && candidate.reasoning ? { reasoning_effort: candidate.reasoning } : {}),
          ...(candidate.provider === 'gemini' && body.stream ? { stream_options: { include_usage: true } } : {}),
        }),
      });
    } finally {
      // Only the wait for headers is timed here; a stream is timed per chunk.
      clearTimeout(timer);
    }
  };
  const response = await send(true);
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
  logAttempt(label, attempt);
  return attempt;
}

export interface PulseJsonResult { data: Record<string, unknown>; provider: ProviderName; model: string; attempts: PulseAttempt[] }

/** A JSON object from the first provider that returns a complete, parseable one. */
export async function pulseJson(label: string, models: PulseModelSpec[], messages: ChatMessage[], options: { maxTokens: number; timeoutMs: number; totalMs: number; temperature?: number }): Promise<PulseJsonResult> {
  const deadline = Date.now() + options.totalMs;
  const attempts: PulseAttempt[] = [];
  for (const candidate of await pulseCandidates(models)) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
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
      const data = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not a JSON object');
      recordLlmSpend(SPEND_FEATURE, { provider: candidate.provider, inputTokens: json?.usage?.prompt_tokens, outputTokens: json?.usage?.completion_tokens });
      return { data, provider: candidate.provider, model: candidate.model, attempts };
    } catch (error) {
      attempts.push(await failure(label, candidate, started, error));
    }
  }
  throw new PulseLlmError(label, attempts);
}

export interface PulseStreamResult {
  answer: string; provider: ProviderName; model: string; candidate: PulseCandidate;
  /** The provider stopped at max_tokens: the answer is real but incomplete. */
  cutShort: boolean; cancelled: boolean; attempts: PulseAttempt[]; firstTokenAt: number | null;
  /** Token counts the provider reported, when it did (Gemini does for streams). */
  usage: PulseUsage | null;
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
 * Streams an answer from the first provider that produces text. Before the
 * first delta any failure moves on to the next candidate; after it, a failure
 * throws with the stage "stream" so the founder is told the answer broke off.
 */
export async function pulseStream(label: string, models: PulseModelSpec[], messages: ChatMessage[], options: {
  maxTokens: (candidate: PulseCandidate) => number; connectTimeoutMs: (candidate: PulseCandidate) => number;
  deadline: number; onDelta: (text: string) => void; isCancelled: () => boolean;
  onReader?: (reader: ReadableStreamDefaultReader<Uint8Array>) => void;
}): Promise<PulseStreamResult> {
  const attempts: PulseAttempt[] = [];
  const decoder = new TextDecoder();
  for (const candidate of await pulseCandidates(models)) {
    if (Date.now() > options.deadline - 5000) break;
    const started = Date.now();
    let response: Response | undefined;
    let answer = '';
    try {
      response = await post(candidate, { messages, stream: true, temperature: 0.3, max_tokens: options.maxTokens(candidate) }, options.connectTimeoutMs(candidate));
      if (!response.ok || !response.body) { attempts.push(await failure(label, candidate, started, null, response)); continue; }
      const reader = response.body.getReader();
      options.onReader?.(reader);
      let buffer = '', finished = false, cutShort = false, firstTokenAt: number | null = null;
      let usage: { prompt_tokens?: number; completion_tokens?: number; [key: string]: unknown } | undefined;
      try {
        while (!options.isCancelled()) {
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
            if (typeof delta === 'string' && delta) { firstTokenAt ??= Date.now(); answer += delta; options.onDelta(delta); }
          }
          if (done) break;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      if (options.isCancelled()) return { answer, provider: candidate.provider, model: candidate.model, candidate, cutShort: false, cancelled: true, attempts, firstTokenAt, usage: readPulseUsage(usage) };
      if (!answer.trim()) throw new Error(`no text (finished ${finished})`);
      if (!finished) throw new Error('stream closed before the provider finished');
      recordLlmSpend(SPEND_FEATURE, { provider: candidate.provider, inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens });
      return { answer, provider: candidate.provider, model: candidate.model, candidate, cutShort, cancelled: false, attempts, firstTokenAt, usage: readPulseUsage(usage) };
    } catch (error) {
      attempts.push(await failure(label, candidate, started, error));
      // Text already shown cannot be swapped for another provider's answer.
      if (answer) throw new PulseLlmError('stream', attempts, 'The answer broke off mid-stream');
    }
  }
  throw new PulseLlmError('answer', attempts);
}
