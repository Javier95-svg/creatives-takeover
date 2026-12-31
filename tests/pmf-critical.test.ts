import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { loadPulseMemory } from '../supabase/functions/_shared/pulse-context.ts';
import { PulseDatabase } from './helpers/pulseDatabase.ts';
import { buildCase } from './helpers/pmfVerdictCases.ts';
import { decideVerdict } from '../supabase/functions/_shared/pmf-verdict.ts';
import { verdictRecord, type EvidenceItem } from '../supabase/functions/_shared/pmf-findings.ts';
import { publicPmfEvidence } from '../supabase/functions/_shared/pmf-public.ts';
import { toBrief } from '../supabase/functions/_shared/discovery/brief.ts';
import { withInterviewNotes, withoutLegacyInterviewNotes } from '../src/lib/pmfHandover.ts';

const base = { problem: '+example', priority: '+active', gap: '+example', commitment: '+active' } as const;
const verified = { ...base, fit: '+example' } as const;
const run = (batches: Parameters<typeof buildCase>[0]) => {
  const { people, findings } = buildCase(batches);
  return decideVerdict(people, findings);
};
const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Firm Build needs solution evidence and commitment consensus', () => {
  const positive = run([{ n: 10, says: verified }]);
  assert.equal(positive.verdict, 'build');
  assert.equal(positive.firm, true);
  const untested = run([{ n: 10, says: base }]);
  assert.equal(untested.firm, false);
  assert.match(untested.missing.join(' '), /prototype/);
  const mixed = run([{ n: 4, says: verified }, { n: 6, says: { ...verified, commitment: '-active' } }]);
  assert.equal(mixed.verdict, 'none');
  assert.match(mixed.missing.join(' '), /conflicting commitments/);
  for (const n of [1, 2, 3, 4]) {
    const result = run([{ n: 10 - n, says: base }, { n, says: { ...base, fit: '-active' } }]);
    assert.equal(result.verdict, n < 4 ? 'none' : 'pivot');
  }
});

test('unrelated people cannot supply the population, stability or second source for Build', () => {
  const other = { n: 6, says: { other: ['unrelated', 'general'] as [string, 'general'] } };
  const voters = { n: 4, says: verified };
  for (const order of [[voters, other], [other, voters]]) {
    const result = run(order);
    assert.equal(result.targetPeople, 4);
    assert.equal(result.firm, false);
  }
  assert.equal(run([{ n: 10, says: verified, source: 'network' }, { ...other, source: 'event' }]).verdict, 'none');
  const adjacent = run([{ n: 8, group: 'Adjacent', target: 'no', says: verified },
    { n: 6, says: { problem: '-example', priority: '-active' } }]);
  assert.equal(adjacent.verdict, 'narrow');
  assert.equal(adjacent.firm, false);
});

test('discovery fails closed on missing, malformed, conflicting or sensitive classification', () => {
  const ok = { kind: 'job_role', sensitive: false, professionalAdults: true };
  const setup = { customer: 'practice managers', groups: ['practice managers'], topic: 'booking', problem: 'Missed bookings' };
  const eligible = (answer: Record<string, unknown> | null, customer = setup.customer, group: string | null = null) =>
    toBrief(answer, { ...setup, customer }, group, []).namesAllowed;
  assert.equal(eligible(ok), true);
  for (const answer of [null, {}, { ...ok, sensitive: true }, { ...ok, kind: 'consumer' },
    { ...ok, sensitive: undefined }, { ...ok, kind: 'unknown' }, { ...ok, professionalAdults: 'true' }]) {
    assert.equal(eligible(answer), false);
  }
  for (const text of ['estudiantes menores de edad', 'personas con diabetes', 'newlyweds',
    'parents', '17-year-old founders', 'managers with depression', 'gerentes con ansiedad', 'software engineers under 18']) {
    assert.equal(eligible(ok, text), false, text);
    assert.equal(eligible(ok, text, 'managers'), false, text);
  }
  assert.ok(toBrief(null, setup, null, []).brief.placeQueries.length);
  assert.match(read('supabase/functions/_shared/discovery/run.ts'), /run.plan.namesAllowed !== true/);
  assert.match(read('supabase/functions/pmf-discovery-worker/index.ts'), /if \(!namesAllowed\).*placesOnly/);
});

test('synthetic private markers stay out of reports, GTM notes and historical Pulse projections', () => {
  const marker = 'Private Person marker@example.invalid';
  const narrow = run([{ n: 8, group: marker, says: verified }, { n: 6, says: { problem: '-example', priority: '-active' } }]);
  assert.equal(narrow.focus, marker);
  const items = [{ status: 'accepted', claim: 'commitment', strength: 'committed', supports: true, statement: marker, quote: marker }] as EvidenceItem[];
  const saved = verdictRecord(narrow, items, marker, '2026-12-30');
  const legacy = publicPmfEvidence({ ...saved, focus: marker, summaryInsight: marker, buyingSignals: [marker],
    claims: { problem: { state: 'supported', people: 4, quote: marker }, fit: { state: marker } }, checks: { quotes: marker } });
  assert.equal(legacy.claims.problem.people, 4);
  const notes = withInterviewNotes('My notes', { group: marker, quotes: [marker], findings: [marker], people: 8, firm: false, verdict: 'narrow' });
  assert.equal(withoutLegacyInterviewNotes('My note\n\nFrom PMF Lab interviews (8 people, group):\n- ' + marker), 'My note');
  assert.ok(!JSON.stringify({ saved, legacy, notes }).includes(marker));
  assert.equal(run([{ n: 10, says: verified, quoted: false }]).directPeople, 0);
});

test('old project memory cannot reintroduce private PMF narratives into Pulse', async () => {
  const db = new PulseDatabase();
  const row = { user_id: 'owner', project_id: 'p', source_tool: 'pmf_lab', topic: 'pmf_finding', text: 'SENSITIVE', kind: 'fact' };
  db.tables.pulse_memories = [
    { ...row, status: 'active' },
    { ...row, status: 'needs_review' },
    { ...row, source_tool: 'icp_builder', topic: 'target_customer', text: 'Other tool', status: 'active' },
  ];
  db.tables.journey_assumptions = [{ user_id: 'owner', project_id: 'p', latest_source_tool: 'pmf_lab', status: 'confirmed', statement: 'SENSITIVE' }];
  const memory = JSON.stringify(await loadPulseMemory(db as never, 'owner', 'p'));
  assert.doesNotMatch(memory, /SENSITIVE/);
  assert.match(memory, /Other tool/);
});

test('sensitive AI requests stay on the restricted provider path', () => {
  for (const file of ['pmf-lab/index.ts', 'pmf-transcribe/index.ts', '_shared/discovery/tools.ts']) {
    assert.match(read('supabase/functions/' + file), /fallbacksOnly: true, groqOnly: true/);
  }
  const providers = read('supabase/functions/_shared/json-generation.ts');
  assert.match(providers, /useGoogle = !request.groqOnly/);
  assert.match(providers, /!request.groqOnly \|\| provider.name === 'groq'/);
});
