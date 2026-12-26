import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/migrations/20261226140000_demo_tests.sql', import.meta.url), 'utf8');
const [me, other, demo] = ['1', '2', '3'].map((n) => `${n}0000000-0000-0000-0000-000000000001`);

async function fixture() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('t.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
    CREATE TABLE auth.users(id uuid PRIMARY KEY); INSERT INTO auth.users VALUES ('${me}'), ('${other}');
    CREATE TABLE demo_studio_demos(id uuid PRIMARY KEY, owner_id uuid); GRANT SELECT ON demo_studio_demos TO authenticated;
    INSERT INTO demo_studio_demos VALUES ('${demo}', '${me}');`);
  await db.exec(migration);
  await db.exec(migration); // safe to run twice
  const as = async (role, uid, sql) => {
    await db.exec(`RESET ROLE; SELECT set_config('t.uid', '${uid ?? ''}', false); SET ROLE ${role};`);
    try { return (await db.query(sql)).rows; } finally { await db.exec('RESET ROLE'); }
  };
  const start = (uid = me, extra = '') => as('authenticated', uid, `INSERT INTO demo_tests(demo_id, audience, price, ends_at) VALUES ('${demo}', 'salon owners', '$29', now() + interval '14 days') ${extra} RETURNING id`);
  return { db, as, start };
}

test('only the owner of a demo can start and read its test', async () => {
  const { as, start } = await fixture();
  await assert.rejects(start(other), /row-level security/);
  const [{ id }] = await start();
  await as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name) VALUES ('${id}', 'Dana')`);
  assert.equal((await as('authenticated', me, 'SELECT * FROM demo_test_invites')).length, 1);
  assert.equal((await as('authenticated', other, 'SELECT * FROM demo_test_invites')).length, 0);
  assert.equal((await as('authenticated', other, 'SELECT * FROM demo_tests')).length, 0);
  await assert.rejects(as('authenticated', other, `INSERT INTO demo_test_invites(test_id, name) VALUES ('${id}', 'X')`), /row-level security/);
  await assert.rejects(as('anon', null, 'SELECT * FROM demo_test_invites'), /permission denied/);
  await assert.rejects(start(), /demo_tests_one_open_idx/);
});

test('a founder cannot write answers, or delete a person who opened it', async () => {
  const { as, start } = await fixture();
  const [{ id }] = await start();
  await as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name) VALUES ('${id}', 'Dana'), ('${id}', 'Tom')`);
  await assert.rejects(as('authenticated', me, `UPDATE demo_test_invites SET answer = 'reserve'`), /permission denied/);
  await assert.rejects(as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name, answer) VALUES ('${id}', 'X', 'reserve')`), /permission denied/);
  await assert.rejects(as('authenticated', me, `UPDATE demo_tests SET locked_at = NULL`), /permission denied/);
  await as('service_role', null, `UPDATE demo_test_invites SET opened_at = now(), answer = 'not_for_me' WHERE name = 'Dana'`);
  assert.equal((await as('authenticated', me, 'DELETE FROM demo_test_invites RETURNING id')).length, 1);
  const [left] = await as('authenticated', me, `UPDATE demo_test_invites SET name = '' RETURNING name, answer`);
  assert.deepEqual(left, { name: '', answer: 'not_for_me' });
});

test('the bet is fixed once someone opens it, and closes only once', async () => {
  const { as, start } = await fixture();
  const [{ id }] = await start();
  await as('authenticated', me, 'UPDATE demo_tests SET target = 5');
  await as('service_role', null, 'UPDATE demo_tests SET locked_at = now()');
  await assert.rejects(as('authenticated', me, 'UPDATE demo_tests SET target = 2'), /fixed/);
  await assert.rejects(as('authenticated', me, `UPDATE demo_tests SET ends_at = now() + interval '90 days'`), /fixed/);
  const [closed] = await as('authenticated', me, `UPDATE demo_tests SET closed_at = '2001-01-01' RETURNING closed_at`);
  assert.ok(closed.closed_at.getFullYear() > 2020, 'stamped with the real time');
  const [still] = await as('authenticated', me, 'UPDATE demo_tests SET closed_at = NULL RETURNING closed_at');
  assert.deepEqual(still.closed_at, closed.closed_at);
  await assert.rejects(as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name) VALUES ('${id}', 'Late')`), /ended/);
  assert.equal((await start()).length, 1, 'a new bet can follow');
});

test('a test holds at most 50 people', async () => {
  const { as, start } = await fixture();
  const [{ id }] = await start();
  await as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name) SELECT '${id}', 'P' || n FROM generate_series(1, 50) n`);
  await assert.rejects(as('authenticated', me, `INSERT INTO demo_test_invites(test_id, name) VALUES ('${id}', 'P51')`), /50 people/);
});
