import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = readFileSync(new URL('../supabase/functions/demo-studio-event/index.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const from = source.indexOf('const firstWord');
const code = stripTypeScriptTypes(source.slice(from, source.indexOf('\nserve(', from)));
const visitInvite = new Function('json', `${code}; return visitInvite;`)((body, status = 200) => ({ status, ...body }));

/** Runs one visit and returns what was written. */
async function visit({ step, reason, ownerView = false, test: patch = {}, invite = {}, demoId = 'd1' }) {
  const writes = [];
  const row = {
    id: 'i1', name: 'Dana Ortiz', opened_at: null, finished_at: null, answer: null, reason: null, ...invite,
    demo_tests: { id: 't1', demo_id: 'd1', owner_id: 'o1', price: '$29', ends_at: new Date(Date.now() + 1e8).toISOString(), closed_at: null, locked_at: null, ...patch },
  };
  const admin = { from: (table) => {
    const chain = { eq: () => chain, is: () => chain, select: () => chain, maybeSingle: async () => ({ data: table === 'profiles' ? { full_name: 'Maya Lee' } : row, error: null }), then: (done) => done({ error: null }),
      update: (value) => { writes.push([table, value]); return chain; }, upsert: (value) => { writes.push([table, value]); return chain; } };
    return chain;
  } };
  const result = await visitInvite(admin, { id: demoId, project_id: 'p1' }, { validation_context_id: 'case-1' }, { invite: 'x', step, reason }, ownerView);
  return { result, writes, tables: writes.map(([table]) => table) };
}

test('the first open fixes the bet before it counts the person', async () => {
  const { result, writes, tables } = await visit({ step: 'open' });
  assert.deepEqual(tables, ['demo_tests', 'demo_test_invites']);
  assert.deepEqual(Object.keys(writes[1][1]), ['opened_at']);
  assert.deepEqual([result.view.name, result.view.sender, result.view.price], ['Dana', 'Maya', '$29']);
  assert.deepEqual((await visit({ step: 'open', invite: { opened_at: 'x' }, test: { locked_at: 'x' } })).writes, [], 'coming back changes nothing');
});

test('an answer is saved and reaches PMF Lab once per person, with the price', async () => {
  const { writes } = await visit({ step: 'reserve', reason: 'ignored' });
  assert.equal(writes[1][1].answer, 'reserve');
  assert.equal(writes[1][1].reason, null);
  const [table, response] = writes[2];
  assert.equal(table, 'demo_studio_responses');
  assert.deepEqual([response.response, response.objection, response.viewer_hash, response.validation_context_id], ['interested', 'Reserved a place at $29', 'invite:i1', 'case-1']);
  assert.equal((await visit({ step: 'not_for_me', reason: ' The price ' })).writes[2][1].objection, 'The price');
});

test('the owner, a finished test and another demo’s link never count', async () => {
  assert.deepEqual((await visit({ step: 'reserve', ownerView: true })).writes, []);
  for (const over of [{ closed_at: 'x' }, { ends_at: '2020-01-01' }]) {
    const { result, writes } = await visit({ step: 'reserve', test: over });
    assert.deepEqual([writes, result.view.ended], [[], true]);
  }
  const wrong = await visit({ step: 'open', demoId: 'd2' });
  assert.deepEqual([wrong.result.status, wrong.writes], [404, []]);
});
