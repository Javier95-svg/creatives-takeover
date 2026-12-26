import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { readWorkingDemo } from '../supabase/functions/_shared/working-demo.ts';
import { likelyScreen } from '../src/lib/demoStudio/screenshotMatch.ts';
import { bookly } from './fixtures/working-demos.ts';

const raw = readFileSync(new URL('../supabase/functions/demo-try-resume-email/index.ts', import.meta.url), 'utf8');
const js = (await transform(raw.replace(/^import .*;\r?\n/gm, ''), { loader: 'ts', format: 'iife' })).code;

function fixture({ sendError = null, rateError = null } = {}) {
  let handler;
  const log = { rows: [], updates: [], deletes: 0, emails: [], background: [] };
  const table = {
    insert: (row) => { log.rows.push(row); return { select: () => ({ single: async () => ({ data: { id: 'row-1' }, error: null }) }) }; },
    update: (row) => { log.updates.push(row); return { eq: async () => ({ error: null }) }; },
    delete: () => { log.deletes += 1; return { eq: async () => ({ error: null }) }; },
  };
  const context = vm.createContext({
    Request, Response, URL, TextEncoder, crypto, encodeURIComponent, console: { error() {} },
    Deno: { env: { get: (name) => ({ APP_URL: 'https://app.test', FROM_EMAIL: 'hello@verified.test' }[name] ?? 'test-only') } },
    EdgeRuntime: { waitUntil: (work) => log.background.push(work) },
    serve: (value) => { handler = value; },
    createClient: () => ({ rpc: async () => ({ error: rateError }), from: () => table }),
    Resend: class { emails = { send: async (email) => { log.emails.push(email); return { error: sendError }; } }; },
    readWorkingDemo,
  });
  vm.runInContext(js, context);
  const post = (body) => handler(new Request('https://x.invalid/', { method: 'POST', body: JSON.stringify(body) }));
  return { post, log };
}
const draft = (demo = bookly) => ({ kind: 'working_demo', description: 'A booking app', demo, extra: 'not ours' });

test('a working demo is stored, emailed once, and never followed up', async () => {
  const { post, log } = fixture();
  const response = await post({ email: ' Me@Example.com ', draft: draft({ ...bookly, productName: 'A <b>bold</b> app' }) });
  assert.equal(response.status, 200);
  assert.equal(log.rows[0].email, 'me@example.com');
  assert.equal(log.rows[0].artifact.kind, 'working_demo');
  assert.equal('extra' in log.rows[0].artifact, false);
  assert.equal(log.emails.length, 1);
  assert.equal(log.emails[0].from, 'Creatives Takeover <hello@verified.test>');
  assert.ok(log.emails[0].html.includes(`https://app.test/demo-studio/try?resume=${log.rows[0].resume_token}`));
  assert.equal(log.emails[0].html.includes('<b>'), false);
  assert.ok(log.updates[0].delivered_at);
  assert.equal('next_followup_at' in log.updates[0], false);
});

test('an email that was not accepted is reported, and nothing is kept', async () => {
  const { post, log } = fixture({ sendError: { message: 'no' } });
  assert.equal((await post({ email: 'me@example.com', draft: draft() })).status, 502);
  assert.equal(log.deletes, 1);
});

test('a broken demo, a bad address and too many requests send nothing', async () => {
  for (const [options, body, status] of [
    [{}, { email: 'me@example.com', draft: draft({ ...bookly, screens: [] }) }, 422],
    [{}, { email: 'nope', draft: draft() }, 422],
    [{ rateError: { message: 'rate_limit_exceeded' } }, { email: 'me@example.com', draft: draft() }, 429],
  ]) {
    const { post, log } = fixture(options);
    assert.equal((await post(body)).status, status);
    assert.equal(log.emails.length + log.rows.length, 0);
  }
});

test('drafts from the older page still work', async () => {
  const { post, log } = fixture();
  assert.equal((await post({ email: 'me@example.com', draft: { v: 1, productName: 'Old', contextUrl: '', steps: [{ dataUrl: 'data:image/png;base64,AA', title: 'One', caption: '' }] } })).status, 200);
  await Promise.all(log.background);
  assert.equal(log.emails.length, 1);
});

test('a screenshot opens on the screen its note describes, else in the order given', () => {
  const { demo } = readWorkingDemo(bookly);
  const last = demo.screens.at(-1);
  assert.equal(likelyScreen(demo, `${last.label} ${last.title}`, 0), last.id);
  assert.equal(likelyScreen(demo, undefined, 1), demo.screens[1].id);
});
