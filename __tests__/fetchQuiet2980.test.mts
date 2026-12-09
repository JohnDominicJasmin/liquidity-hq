/* #2980 (142o): a free read asks again by itself, twice (1.5 s, 4 s), for a network failure or a 5xx; a 4xx is an answer. The waits are recorded, not waited out. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchQuiet } from '../lib/fetchQuiet.ts';

const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;
let waits: number[] = [];
let answers: (number | 'network')[] = [];
let calls: { url: string; signal: unknown }[] = [];
globalThis.setTimeout = ((fn: () => void, ms?: number) => { if (ms === 1_500 || ms === 4_000) { waits.push(ms); return realSetTimeout(fn, 0); } return realSetTimeout(fn, ms); }) as unknown as typeof setTimeout;
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  calls.push({ url: String(url), signal: init?.signal });
  const a = answers.shift() ?? 200;
  if (a === 'network') throw new TypeError('fetch failed');
  return new Response('{}', { status: a });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; globalThis.setTimeout = realSetTimeout; });
beforeEach(() => { waits = []; answers = []; calls = []; });

test('a good answer is asked once', async () => {
  assert.equal((await fetchQuiet('/x')).status, 200);
  assert.equal(calls.length, 1); assert.deepEqual(waits, []);
});

test('a 5xx or a network failure is asked again, and each attempt has its own time limit', async () => {
  answers = [503, 'network', 200];
  assert.equal((await fetchQuiet('/x')).status, 200);
  assert.equal(calls.length, 3); assert.deepEqual(waits, [1_500, 4_000]);
  assert.equal(new Set(calls.map((c) => c.signal)).size, 3, 'attempts share one time limit');
});

test('after the third attempt the failure reaches the caller: the 5xx answer, or the error', async () => {
  answers = [500, 500, 502];
  assert.equal((await fetchQuiet('/x')).status, 502); assert.equal(calls.length, 3);
  calls = []; answers = ['network', 'network', 'network'];
  await assert.rejects(fetchQuiet('/x'), /fetch failed/); assert.equal(calls.length, 3);
});

test('a refusal or a rate limit is an answer: no second ask', async () => {
  for (const status of [400, 401, 404, 429]) {
    calls = []; waits = []; answers = [status];
    assert.equal((await fetchQuiet('/x')).status, status);
    assert.equal(calls.length, 1, String(status)); assert.deepEqual(waits, []);
  }
});
