/**
 * Paid AI accounts we do not pay for. A paused provider is never called: tools
 * go straight to one that answers, and the daily health check leaves it alone.
 *
 * 2026-12-29: OpenAI, Anthropic and Perplexity have had no credit since at least
 * November, and the budget goes to the free providers first. To bring one back,
 * add credit and set the AI_PAUSED_PROVIDERS secret to the ones still paused,
 * e.g. "anthropic,perplexity", or "none".
 */
const PAUSED_BY_DEFAULT = "openai,anthropic,perplexity";

export function providerPaused(provider: string): boolean {
  const setting = Deno.env.get("AI_PAUSED_PROVIDERS")?.trim() || PAUSED_BY_DEFAULT;
  return setting.toLowerCase().split(",").some((name) => name.trim() === provider);
}
