import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { claimGuestDemo, visitorAddress, visitorHash } from '../supabase/functions/_shared/guest-demo-limit.ts';
import { firstWait, nextWait, waitView } from '../src/lib/demoStudio/demoWait.ts';

const migration = readFileSync(new URL('../supabase/migrations/20261226180000_demo_guest_uses.sql', import.meta.url), 'utf8');
const from = (ip) => new Headers({ 'cf-connecting-ip': ip });

async function fixture() {
  const db = new PGlite();
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  await db.exec(migration);
  await db.exec(migration);
  const admin = { rpc: async (name, args) => {
    try {
      const { rows } = await db.query(`SELECT public.${name}(${Object.keys(args).map((key, i) => `${key} => $${i + 1}`).join(', ')}) AS value`, Object.values(args));
      return { data: rows[0].value, error: null };
    } catch (error) { return { data: null, error }; }
  } };
  return { db, claim: (ip, kind = 'demo') => claimGuestDemo(admin, from(ip), 'secret', kind) };
}

test('a guest makes one demo; the second asks for an account; others are not affected', async () => {
  const { db, claim } = await fixture();
  await (await claim('1.1.1.1'))(true);
  assert.equal(await claim('1.1.1.1'), null);
  assert.ok(await claim('2.2.2.2'));
  await db.exec("UPDATE demo_guest_uses SET first_seen = now() - interval '31 days'");
  assert.ok(await claim('1.1.1.1'), 'forgotten after 30 days');
});

test('a failed demo does not use up the free one, and two at once do not both pass', async () => {
  const { db, claim } = await fixture();
  const first = await claim('1.1.1.1');
  assert.equal(await claim('1.1.1.1'), null, 'one is being made');
  await first(false);
  assert.ok(await claim('1.1.1.1'));
  await db.exec("UPDATE demo_guest_uses SET working_since = now() - interval '4 minutes'");
  assert.ok(await claim('1.1.1.1'), 'an attempt that never reported back lets go');
});

test('a guest may change their demo five times, before or after the free one is used', async () => {
  const { claim } = await fixture();
  await (await claim('1.1.1.1'))(true);
  for (let i = 0; i < 5; i += 1) assert.ok(await claim('1.1.1.1', 'change'));
  assert.equal(await claim('1.1.1.1', 'change'), null);
});

test('the address comes from our host, is stored only as a code, and nobody can read it', async () => {
  assert.equal(visitorAddress(new Headers({ 'x-forwarded-for': '9.9.9.9, 1.1.1.1', 'cf-connecting-ip': '1.1.1.1' })), '1.1.1.1');
  assert.equal(visitorAddress(from('2001:db8:1:2:aaaa::1')), visitorAddress(from('2001:0db8:1:2:bbbb:1:2:3')));
  assert.notEqual(visitorAddress(from('2001:db8:1:2::1')), visitorAddress(from('2001:db8:1:3::1')));
  const { db, claim } = await fixture();
  await claim('1.1.1.1');
  const { rows } = await db.query('SELECT * FROM demo_guest_uses');
  assert.equal(rows[0].visitor_hash, await visitorHash('1.1.1.1', 'secret'));
  assert.doesNotMatch(JSON.stringify(rows), /1\.1\.1\.1/);
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(db.query('SELECT * FROM demo_guest_uses'), /permission denied/);
    await assert.rejects(db.query("SELECT claim_guest_demo_v1(repeat('a', 64), 'demo')"), /permission denied/);
    await db.exec('RESET ROLE');
  }
});

test('without an address, guests are not lumped together', async () => {
  const { db } = await fixture();
  assert.ok(await claimGuestDemo({ rpc: () => assert.fail('not counted') }, new Headers(), 'secret', 'demo'));
  await db.close();
});

test('the wait counts down, grows for a repair, and never claims to be done', () => {
  const start = firstWait(0);
  assert.equal(waitView(start, 0).text, 'About 10 seconds left');
  assert.equal(waitView(start, 6).text, 'About 4 seconds left');
  const fixing = nextWait(start, 'fixing', 9, 0);
  assert.equal(waitView(fixing, 9).text, 'About 8 seconds left');
  assert.equal(nextWait(fixing, 'fixing', 12, 0), fixing);
  assert.match(waitView(start, 40).text, /longer than usual/);
  assert.ok(waitView(start, 500).share < 1);
  assert.ok(firstWait(3).due > start.due);
});
