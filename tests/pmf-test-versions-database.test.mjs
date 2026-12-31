import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('better words keep a test, new terms version it, and an earlier test comes back', async (t) => {
  const db = new PGlite(); t.after(() => db.close());
  const u = '00000000-0000-4000-8000-000000000001', c = '00000000-0000-4000-8000-000000000002', stranger = '00000000-0000-4000-8000-000000000003';
  await db.exec(`create schema auth; create role anon; create role authenticated; create role service_role;
    create table auth.users(id uuid primary key); insert into auth.users values('${u}');
    create table prebuild_validation_contexts(id uuid primary key,user_id uuid,project_id uuid,icp_analysis_id uuid,pmf_setup jsonb);
    insert into prebuild_validation_contexts(id,user_id) values('${c}','${u}');
    create table journey_assumptions(user_id uuid,project_id uuid,validation_context_id uuid,claim_key text,statement text,disproof text,fingerprint text,source_artifact_id uuid,latest_source_tool text);
    create unique index on journey_assumptions(validation_context_id,claim_key) where claim_key is not null;
    create table pmf_test_history(context_id uuid,owner_id uuid,revision int,setup jsonb,replaced_at timestamptz default now(),primary key(context_id,revision));`);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261231200000_pmf_test_versions.sql', import.meta.url), 'utf8'));
  const claim = (statement) => [{ key: 'problem', statement, disproof: 'Nobody can say when.' }];
  const save = async (setup, expected, owner = u) => (await db.query('select pmf_save_test($1,$2,$3,$4) r', [owner, c, JSON.stringify(setup), expected])).rows[0].r;
  const restore = async (target, expected, owner = u) => (await db.query('select pmf_restore_test($1,$2,$3,$4) r', [owner, c, target, expected])).rows[0].r;
  const versions = async () => (await db.query('select revision from pmf_test_history order by 1')).rows.map((row) => row.revision);
  const first = { customer: 'salon owners', problem: 'Clients cancel', topic: 'x', hypotheses: claim('It hapened'), alsoFrom: [99] };

  let now = await save(first, 1);
  assert.equal(now.revision, 1); assert.equal(now.alsoFrom, undefined, 'the browser cannot set this');
  now = await save({ ...first, hypotheses: claim('It happened'), sameTest: true }, 1);
  assert.equal(now.revision, 1); assert.equal(now.sameTest, undefined); assert.deepEqual(await versions(), []);
  assert.equal((await db.query('select statement from journey_assumptions')).rows[0].statement, 'It happened');

  const priced = { ...first, hypotheses: claim('It happened'), payment: { amount: 100, currency: 'USD' }, requiredEvent: 'paid' };
  now = await save({ ...priced, sameTest: true }, 1);
  assert.equal(now.revision, 2, 'a price always starts a version'); assert.deepEqual(now.alsoFrom, [1]);
  now = await save({ ...priced, problem: 'Clients cancel late', bookingUrl: 'https://a.b', sameTest: true }, 2);
  assert.equal(now.revision, 2); assert.deepEqual(now.alsoFrom, [1], 'better words keep what already counted');

  now = await save({ ...priced, customer: 'dentists', bookingUrl: 'https://a.b' }, 2);
  assert.equal(now.revision, 3); assert.equal(now.alsoFrom, undefined);

  await assert.rejects(restore(2, 1), /Test changed/); await assert.rejects(restore(9, 3), /not found/); await assert.rejects(restore(1, 3, stranger));
  now = await restore(1, 3);
  assert.equal(now.revision, 1); assert.equal(now.payment, undefined); assert.equal(now.bookingUrl, 'https://a.b');
  assert.deepEqual(await versions(), [1, 2, 3]);
  now = await restore(2, 1);
  assert.equal(now.customer, 'salon owners'); assert.deepEqual(now.alsoFrom, [1]);

  now = await save({ ...priced, customer: 'vets' }, 2);
  assert.equal(now.revision, 4, 'an earlier number is never reused');
  await assert.rejects(save(first, 4, stranger));
  // The page that is live today sends no answer: everything works as before.
  assert.equal((await save({ ...priced, customer: 'vets again' }, 4)).revision, 5);
});
