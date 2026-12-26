import assert from 'node:assert/strict';
import test from 'node:test';
import { decideTest, groupReasons, likelyRange, readNames, resultAsText, type DemoTest, type TestAnswer, type TestInvite } from '../src/lib/demoStudio/demandTest.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2027-01-05T12:00:00Z');
const bet = (patch: Partial<DemoTest> = {}): DemoTest => ({ id: 't', demo_id: 'd', audience: 'salon owners', price: '$29 a month', people: 20, target: 4, ends_at: new Date(NOW + DAY).toISOString(), locked_at: null, closed_at: null, ...patch });
const ended = bet({ ends_at: new Date(NOW - DAY).toISOString() });
const group = (opened: number, yes: number, no = 0, unopened = 0): TestInvite[] => Array.from({ length: opened + unopened }, (_, i) => ({
  id: `${i}`, name: `P${i}`, token: `${i}`, opened_at: i < opened ? new Date(NOW - DAY + i * 1000).toISOString() : null, finished_at: null,
  answer: (i < yes ? (i % 2 ? 'book_call' : 'reserve') : i < yes + no ? 'not_for_me' : null) as TestAnswer | null, reason: null,
}));
const verdict = (t: DemoTest, invites: TestInvite[]) => decideTest(t, invites, NOW).verdict;

test('4 of 20 builds, 1 to 3 changes, 0 stops, and 19 openers decide nothing', () => {
  assert.deepEqual([0, 1, 3, 4, 9].map((yes) => verdict(ended, group(20, yes))), ['stop', 'change', 'change', 'build', 'build']);
  assert.equal(verdict(ended, group(19, 10)), 'too_few');
  assert.equal(verdict(bet(), group(19, 10)), null);
});

test('a running test only settles early on a yes; a no waits for the last answers', () => {
  assert.equal(verdict(bet(), group(20, 4)), 'build');
  assert.equal(verdict(bet(), group(20, 3)), null);
  assert.equal(verdict(bet({ closed_at: new Date(NOW).toISOString() }), group(20, 3)), 'change');
});

test('asking more people does not make the pass mark easier: the first 20 to open it count', () => {
  const invites = group(30, 3);
  invites[25].answer = 'reserve';
  assert.equal(verdict(ended, invites), 'change');
  const result = decideTest(ended, group(20, 2, 5, 4), NOW);
  assert.deepEqual([result.yes.length, result.no.length, result.silent.length, result.notOpened.length], [2, 5, 13, 4]);
});

test('the ranges shown match the published ones', () => {
  assert.deepEqual(likelyRange(4, 20), [6, 44]);
  assert.deepEqual(likelyRange(5, 20), [9, 49]);
  assert.deepEqual(likelyRange(0, 20), [0, 14]);
  assert.deepEqual(likelyRange(20, 20), [83, 100]);
});

test('names are read one per line, without repeats, up to the room left', () => {
  assert.deepEqual(readNames(' Dana  Ortiz \n\ndana ortiz\r\nTom', ['Tom']), ['Dana Ortiz']);
  assert.equal(readNames(Array.from({ length: 80 }, (_, i) => `P${i}`).join('\n'), [], 7).length, 7);
});

test('the copied result carries reasons but nobody’s name', () => {
  const invites = group(20, 1, 3).map((invite) => (invite.answer === 'not_for_me' ? { ...invite, name: 'Dana Ortiz', reason: 'The price' } : { ...invite, name: 'Tom Becker' }));
  const text = resultAsText('Bookly', ended, decideTest(ended, invites, NOW));
  assert.match(text, /^Bookly: Change/);
  assert.match(text, /The price \(3\)/);
  assert.doesNotMatch(text, /Dana|Tom/);
  assert.deepEqual(groupReasons([{ reason: null }, { reason: ' ' }]), [['Gave no reason', 2]]);
});
