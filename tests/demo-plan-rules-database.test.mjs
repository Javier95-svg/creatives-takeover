import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/migrations/20261225100000_demo_studio_server_rules.sql', import.meta.url), 'utf8');
const owner = '10000000-0000-0000-0000-000000000001';

async function fixture() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE FUNCTION public.normalize_subscription_tier(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower(p) $$;
    CREATE TABLE subscribers(user_id uuid, subscription_tier text, subscribed boolean, updated_at timestamptz);
    CREATE TABLE user_credits(user_id uuid, subscription_tier text);
    CREATE TABLE profiles(id uuid, subscription_tier text);
    CREATE TABLE launch_cohorts(id uuid, status text, pilot_plan text, start_date date, end_date date);
    CREATE TABLE cohort_members(cohort_id uuid, user_id uuid, status text);
    CREATE TABLE demo_studio_demos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid, public_id text, status text DEFAULT 'draft', theme jsonb DEFAULT '{}');
    INSERT INTO profiles VALUES ('${owner}', 'rookie');`);
  await db.exec(migration);
  await db.exec(migration); // safe to run twice
  await db.exec(`GRANT ALL ON demo_studio_demos TO authenticated; GRANT USAGE ON SCHEMA public TO anon, authenticated;`);
  return db;
}
const setPlan = (db, plan) => db.query('UPDATE profiles SET subscription_tier=$1', [plan]);
const publish = (db, id, theme = { watermark: false, ownerPlan: 'pro' }) => db.query(
  `INSERT INTO demo_studio_demos(owner_id, public_id, status, theme) VALUES('${owner}', $1, 'published', $2)`, [id, JSON.stringify(theme)]);
const shows = async (db, id) => (await db.query('SELECT demo_show_watermark_v1($1) AS v', [id])).rows[0].v;

test('a free or Starter owner cannot hide the mark by writing the plan themselves', async () => {
  const db = await fixture();
  await db.exec('SET ROLE authenticated');
  await publish(db, 'd1');
  await db.exec('RESET ROLE');
  assert.equal(await shows(db, 'd1'), true);
  assert.equal((await db.query('SELECT theme FROM demo_studio_demos')).rows[0].theme.ownerPlan, 'rookie');
  await setPlan(db, 'starter');
  assert.equal(await shows(db, 'd1'), true);
});

test('Rising and Pro can hide it, and a downgrade brings it back', async () => {
  const db = await fixture();
  for (const plan of ['rising', 'pro']) {
    await setPlan(db, plan);
    await publish(db, plan);
    assert.equal(await shows(db, plan), false);
  }
  await publish(db, 'kept', {});
  assert.equal(await shows(db, 'kept'), true, 'shown unless they opt out');
  await setPlan(db, 'rookie');
  assert.equal(await shows(db, 'pro'), true);
});

test('a running cohort pilot plan counts, an ended one does not', async () => {
  const db = await fixture();
  const cohort = '20000000-0000-0000-0000-000000000001';
  await db.exec(`INSERT INTO launch_cohorts VALUES ('${cohort}','active','rising',current_date-1,current_date+1);
    INSERT INTO cohort_members VALUES ('${cohort}','${owner}','active');`);
  await publish(db, 'p');
  assert.equal(await shows(db, 'p'), false);
  await db.exec('UPDATE launch_cohorts SET end_date=current_date-1, start_date=current_date-2');
  assert.equal(await shows(db, 'p'), true);
});

test('a free account stops at three published demos; republishing still works', async () => {
  const db = await fixture();
  for (const id of ['a', 'b', 'c']) await publish(db, id);
  await assert.rejects(publish(db, 'd'), /demo_publish_limit/);
  await db.exec(`UPDATE demo_studio_demos SET theme='{"primaryColor":"#111"}' WHERE public_id='a'`);
  await setPlan(db, 'starter');
  await publish(db, 'd');
});

test('viewers can ask about published demos only, and never read the plan', async () => {
  const db = await fixture();
  await db.exec(`INSERT INTO demo_studio_demos(owner_id, public_id) VALUES('${owner}','hidden')`);
  await publish(db, 'open');
  await db.exec('SET ROLE anon');
  assert.equal(await shows(db, 'open'), true);
  assert.equal((await db.query(`SELECT demo_show_watermark_v1('hidden') AS v`)).rows[0]?.v ?? null, null);
  await assert.rejects(db.query(`SELECT private.demo_owner_plan_v1('${owner}')`), /permission denied/);
});

const workingDemos = readFileSync(new URL('../supabase/migrations/20261226100000_demo_studio_working_demo.sql', import.meta.url), 'utf8');

test('working demos: stored as data, sized, and never half-set; older demos are untouched', async () => {
  const db = await fixture();
  await db.exec(`ALTER TABLE demo_studio_demos ADD COLUMN asset_mode text;
    INSERT INTO demo_studio_demos(asset_mode) VALUES (NULL), ('uploaded_screenshots'), ('generated_placeholders');`);
  await db.exec(workingDemos);
  await db.exec(workingDemos); // safe to run twice
  const add = (mode, prototype) => db.query('INSERT INTO demo_studio_demos(owner_id, asset_mode, prototype) VALUES ($1, $2, $3)', [owner, mode, prototype === null ? null : JSON.stringify(prototype)]);
  await add('working_demo', { kind: 'working_demo', v: 1 });
  await add('uploaded_screenshots', null);
  await assert.rejects(add('working_demo', null), /prototype_check/);
  await assert.rejects(add('uploaded_screenshots', { kind: 'working_demo' }), /prototype_check/);
  await assert.rejects(add(null, { kind: 'working_demo' }), /prototype_check/);
  await assert.rejects(add('working_demo', { v: 1 }), /prototype_check/, 'a missing kind is refused, not waved through as unknown');
  await assert.rejects(add('working_demo', ['working_demo']), /prototype_check/);
  await assert.rejects(add('working_demo', { kind: 'working_demo', pad: 'x'.repeat(200_001) }), /prototype_check/);
  await assert.rejects(add('something_else', null), /asset_mode_check/);
});
