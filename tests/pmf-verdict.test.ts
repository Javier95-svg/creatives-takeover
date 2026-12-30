import test from 'node:test';
import assert from 'node:assert/strict';

import { decideVerdict, whatWouldChange } from '../supabase/functions/_shared/pmf-verdict.ts';
import { buildCase, CASES } from './helpers/pmfVerdictCases.ts';

const run = (name: string) => { const c = CASES.find((item) => item.name === name)!; return buildCase(c.batches); };

for (const item of CASES) {
  test(`verdict case: ${item.name}`, () => {
    const { people, findings } = buildCase(item.batches);
    const result = decideVerdict(people, findings);
    assert.equal(result.verdict, item.expect, JSON.stringify(result, null, 1));
    if (item.focus) assert.equal(result.focus, item.focus);
    if (item.firm !== undefined) assert.equal(result.firm, item.firm, JSON.stringify(result.missing));
    if (result.verdict === 'none') assert.ok(result.missing.length > 0, 'says what is missing');
  });
}

test('the order evidence is stored in never changes the verdict', () => {
  for (const item of CASES) {
    const { people, findings } = buildCase(item.batches);
    assert.deepEqual(
      { ...decideVerdict([...people].reverse(), [...findings].reverse()), decidingFindingIds: 0, claims: 0 },
      { ...decideVerdict(people, findings), decidingFindingIds: 0, claims: 0 });
  }
});

test('repeating the same person adds nothing', () => {
  const { people, findings } = run('Three great first calls');
  const again = findings.map((item, index) => ({ ...item, id: `again-${index}` }));
  assert.equal(decideVerdict(people, [...findings, ...again]).claims.problem.people, decideVerdict(people, findings).claims.problem.people);
});

test('weak conversations never turn a non-Build into Build', () => {
  const strong = CASES.find((item) => item.name === 'Six strong calls, nobody asked to commit')!;
  const { people, findings } = buildCase([...strong.batches, { n: 20, says: { problem: '+general', commitment: '+opinion' } }]);
  assert.notEqual(decideVerdict(people, findings).verdict, 'build');
});

test('what would change the verdict comes from re-running the rules', () => {
  const { people, findings } = run('Six strong calls, nobody asked to commit');
  const yes = whatWouldChange(people, findings, 'Main group').find((item) => item.answer === 'yes');
  assert.deepEqual([yes?.people, yes?.verdict], [3, 'build']);
});

test('more good news from the winning group never erases Narrow', () => {
  for (let clinics = 4; clinics <= 20; clinics += 1) {
    const { people, findings } = buildCase([
      { n: 3, says: { problem: '-example', priority: '-example' }, group: 'Salons' },
      { n: clinics, says: { problem: '+example', priority: '+active', gap: '+example' }, group: 'Clinics' },
    ]);
    const result = decideVerdict(people, findings);
    assert.deepEqual([result.verdict, result.focus], ['narrow', 'Clinics'], `${clinics} clinics`);
  }
});

test('after narrowing, the group left out no longer blocks Build', () => {
  const { people, findings } = run('Ready to build, but not for everyone');
  const narrowed = people.map((person) => (person.group === 'Salons' ? { ...person, target: 'no' as const } : person));
  assert.equal(decideVerdict(narrowed, findings).verdict, 'build');
});
