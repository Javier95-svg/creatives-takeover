/** Aggregate-only projection for downstream AI, including historical reports.
 * Never spread arbitrary objects or copy a saved label, narrative or identifier.
 */
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const choice = (v: unknown, allowed: string[]) => typeof v === 'string' && allowed.includes(v) ? v : undefined;
const count = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
const level = (v: unknown) => choice(v, ['low', 'medium', 'high']);

export function publicPmfEvidence(input: unknown, fallback?: unknown) {
  const data = record(input);
  const states = record(data.claims);
  const checks = record(data.checks);
  const claims: Record<string, { state: string; people?: number }> = {};
  for (const key of ['problem', 'priority', 'gap', 'commitment', 'fit']) {
    const claim = record(states[key]);
    const state = choice(claim.state, ['supported', 'mixed', 'rejected', 'untested', 'leaning_yes', 'leaning_no']);
    if (state) claims[key] = { state, people: count(claim.people) };
  }
  return {
    decision: choice(data.decision ?? fallback, ['build', 'narrow', 'pivot', 'stop', 'none']),
    firm: typeof data.firm === 'boolean' ? data.firm : undefined,
    confidence: level(data.confidence),
    confidenceChecks: Object.fromEntries(['people', 'quotes', 'sources', 'agreement'].map(k => [k, level(checks[k])])),
    claims,
    signalCounts: { evidenceSignalCount: count(data.evidenceSignalCount), commitments: count(data.commitments) },
  };
}
