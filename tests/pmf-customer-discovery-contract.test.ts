import test from 'node:test';
import assert from 'node:assert/strict';
import { createRedditClient } from '../supabase/functions/_shared/reddit.ts';

const originalFetch = globalThis.fetch;
const originalDeno = (globalThis as any).Deno;

const setEdgeEnv = (values: Record<string, string | undefined>) => {
  (globalThis as any).Deno = { env: { get: (key: string) => values[key] } };
};

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  (globalThis as any).Deno = originalDeno;
});

test('missing Reddit credentials are explicit and never use anonymous endpoints', async () => {
  setEdgeEnv({});
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called');
  };

  const client = await createRedditClient();
  assert.equal(client.sourceState.status, 'missing_credentials');
  assert.deepEqual(await client.searchReddit('founder pain'), []);
  assert.equal(fetchCalls, 0);
});

test('invalid Reddit OAuth credentials return authentication_failed', async () => {
  setEdgeEnv({ REDDIT_CLIENT_ID: 'client', REDDIT_CLIENT_SECRET: 'invalid-secret' });
  globalThis.fetch = async () => new Response('', { status: 401 });

  const client = await createRedditClient();
  assert.equal(client.sourceState.status, 'authentication_failed');
  assert.equal(client.sourceState.httpStatus, 401);
  assert.deepEqual(await client.searchReddit('founder pain'), []);
});

test('Reddit API rate limiting remains distinguishable from a valid empty result', async () => {
  setEdgeEnv({ REDDIT_CLIENT_ID: 'client', REDDIT_CLIENT_SECRET: 'secret' });
  let call = 0;
  globalThis.fetch = async () => {
    call += 1;
    if (call === 1) {
      return new Response(JSON.stringify({ access_token: 'token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('', { status: 429 });
  };

  const client = await createRedditClient();
  assert.deepEqual(await client.searchReddit('founder pain'), []);
  assert.equal(client.sourceState.status, 'rate_limited');
  assert.equal(client.sourceState.httpStatus, 429);
});

test('valid Reddit empty results keep the source available for NO_LEADS_FOUND handling', async () => {
  setEdgeEnv({ REDDIT_CLIENT_ID: 'client', REDDIT_CLIENT_SECRET: 'secret' });
  let call = 0;
  globalThis.fetch = async () => {
    call += 1;
    return call === 1
      ? new Response(JSON.stringify({ access_token: 'token' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      : new Response(JSON.stringify({ data: { children: [] } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const client = await createRedditClient();
  assert.deepEqual(await client.searchReddit('very specific pain'), []);
  assert.equal(client.sourceState.status, 'available');
});
