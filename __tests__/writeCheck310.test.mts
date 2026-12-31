/* QA (1 Jan): a write the page stopped waiting for may still have been done; the three checks that ask the server (#3778, row 310 of #3767). lib/writeCheck.ts is imported and run for real (isTimeout, readPriceAlerts, findAdded, editTook), with the real deadlineSignal from lib/deadlineSignal.ts; the network is a fake fetch.
 *   D1  isTimeout: true for the error a really fired deadlineSignal gives (the native one and the fallback timer one) and for a plain abort; false for a network failure, any other error, null, undefined, strings
 *   D2  readPriceAlerts: the alerts the server holds (an empty list is a list, not a failure); null for a refused answer, an answer that is not JSON, a body without a list, and a fetch that throws; the call goes to /api/price-alerts with the bearer token (or none) and an abort signal
 *   D3  findAdded: the saved alert is the one with the same coin, direction and price (to 1e-9 relative) among ids not known before; undefined when the server has none; null when the list could not be read; an alert that was there before is never taken for the new one
 *   D4  editTook: null when the list could not be read; undefined row when the alert is gone; took only when every changed field matches (price to 1e-9, direction, note with a missing note read as empty); nothing changed = took
 *   D5  the default wait for the second read is 15 s
 * WHAT IT CANNOT PROVE: that the pages use these answers (writeCheckAlertsPage310, writeCheckArena310 run the pages' own code), the real server's list. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineSignal } from '../lib/deadlineSignal.ts';
import { isTimeout, readPriceAlerts, findAdded, editTook } from '../lib/writeCheck.ts';
import type { PriceAlertRow } from '../lib/writeCheck.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const G = globalThis as unknown as { fetch: unknown };
const abortReason = (s: AbortSignal): Promise<unknown> => new Promise((resolve) => { if (s.aborted) resolve(s.reason); else s.addEventListener('abort', () => resolve(s.reason), { once: true }); });

test('writeCheck310 D1. isTimeout: true for a fired deadlineSignal (native and fallback) and a plain abort; false for everything else', async () => {
  const native = await abortReason(deadlineSignal(1));
  assert.equal(isTimeout(native), true, 'the native AbortSignal.timeout reason');
  const timeoutFn = (AbortSignal as unknown as { timeout?: unknown }).timeout;
  assert.equal(typeof timeoutFn, 'function', 'CONTROL: this Node has AbortSignal.timeout, so the next line really switches paths');
  (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
  try { const fallback = await abortReason(deadlineSignal(1)); assert.equal(isTimeout(fallback), true, 'the fallback timer\'s reason (older browsers)'); }
  finally { (AbortSignal as unknown as { timeout?: unknown }).timeout = timeoutFn; }
  const c = new AbortController(); c.abort();
  assert.equal(isTimeout(c.signal.reason), true, 'a plain abort (AbortError) counts as a stopped wait');
  assert.equal(isTimeout({ name: 'TimeoutError' }), true); assert.equal(isTimeout({ name: 'AbortError' }), true);
  for (const other of [new TypeError('Failed to fetch'), new Error('x'), new Error('TimeoutError'), { name: 'NetworkError' }, { name: 'timeouterror' }, null, undefined, 'TimeoutError', 0, {}]) assert.equal(isTimeout(other), false, `${String(other)}`);
});

type Call = { url: string; headers: Record<string, string>; signal: unknown };
async function withFetch<T>(impl: (c: Call) => Promise<unknown>, run: (calls: Call[]) => Promise<T>): Promise<T> {
  const calls: Call[] = []; const orig = G.fetch;
  G.fetch = async (url: string, init?: { headers?: Record<string, string>; signal?: unknown }) => { const c = { url, headers: init?.headers ?? {}, signal: init?.signal }; calls.push(c); return impl(c); };
  try { return await run(calls); } finally { G.fetch = orig; }
}
const row = (id: string | number, coin = 'btc', target_price = 70000, direction = 'above', label?: string | null): PriceAlertRow => ({ id, coin, target_price, direction, label });

test('writeCheck310 D2. readPriceAlerts: the list the server holds, else null', async () => {
  const held = [row(1), row(2, 'eth', 3000, 'below')];
  await withFetch(async () => ({ ok: true, json: async () => ({ alerts: held }) }), async (calls) => {
    assert.deepEqual(await readPriceAlerts('tok'), held);
    assert.equal(calls[0].url, '/api/price-alerts'); assert.deepEqual(calls[0].headers, { Authorization: 'Bearer tok' }); assert.ok(calls[0].signal instanceof AbortSignal, 'the read has its own time limit');
    assert.deepEqual(await readPriceAlerts(null), held); assert.deepEqual(calls[1].headers, {}, 'no token: no Authorization header');
  });
  await withFetch(async () => ({ ok: true, json: async () => ({ alerts: [] }) }), async () => assert.deepEqual(await readPriceAlerts('tok'), [], 'an empty list is a list'));
  await withFetch(async () => ({ ok: false, status: 500, json: async () => ({ alerts: held }) }), async () => assert.equal(await readPriceAlerts('tok'), null, 'a refused answer'));
  await withFetch(async () => ({ ok: true, json: async () => { throw new SyntaxError('bad json'); } }), async () => assert.equal(await readPriceAlerts('tok'), null, 'an answer that is not JSON'));
  await withFetch(async () => ({ ok: true, json: async () => ({ alerts: 'x' }) }), async () => assert.equal(await readPriceAlerts('tok'), null, 'a list that is not a list'));
  await withFetch(async () => ({ ok: true, json: async () => ({}) }), async () => assert.equal(await readPriceAlerts('tok'), null, 'a body without a list'));
  await withFetch(async () => ({ ok: true, json: async () => null }), async () => assert.equal(await readPriceAlerts('tok'), null, 'an empty body'));
  await withFetch(async () => { throw new TypeError('Failed to fetch'); }, async () => assert.equal(await readPriceAlerts('tok'), null, 'no answer at all'));
});

const want = { coin: 'btc', target_price: 70000, direction: 'above' };
test('writeCheck310 D3. findAdded: same coin, direction and price among the ids not known before; undefined when absent; null when unread', () => {
  const known = new Set(['1']);
  const rows = [row(1), row(2, 'btc', 70000, 'above'), row(3, 'eth', 70000, 'above')];
  assert.equal(findAdded(rows, want, known)?.id, 2, 'the new alert is found');
  assert.equal(findAdded([row(1)], want, known), undefined, 'CONTROL: an alert that was there before the add is not the new one');
  assert.equal(findAdded([row(1), row(2, 'eth', 70000, 'above')], want, known), undefined, 'another coin');
  assert.equal(findAdded([row(1), row(2, 'btc', 70000, 'below')], want, known), undefined, 'another direction');
  assert.equal(findAdded([row(1), row(2, 'btc', 70000.0001, 'above')], want, known), undefined, 'another price');
  assert.equal(findAdded([row(1), row(2, 'btc', 69999, 'above')], want, known), undefined, 'another price (a whole number off)');
  assert.equal(findAdded([row(1), row(2, 'btc', 70000.00000001, 'above')], want, known)?.id, 2, 'a price off by float noise (1e-9 relative) is the same');
  assert.equal(findAdded([row(7, 'pepe', 0.0000038)], { coin: 'pepe', target_price: 0.0000038, direction: 'above' }, new Set())?.id, 7, 'a per-token price');
  assert.equal(findAdded([row(7, 'pepe', 0.0000039)], { coin: 'pepe', target_price: 0.0000038, direction: 'above' }, new Set()), undefined, 'a per-token price 2.6% off is another price');
  assert.equal(findAdded([{ ...row(2), target_price: '70000' as unknown as number }], want, known)?.id, 2, 'a price the server sends as a string is compared as a number');
  assert.equal(findAdded([row(5), row(6)], want, new Set(['5', '6'])), undefined, 'every id known');
  assert.equal(findAdded([row(5)], want, new Set(['5']).add('9')), undefined, 'ids are compared as strings (a number id against a string set)');
  assert.equal(findAdded(null, want, known), null, 'the list could not be read');
  assert.equal(findAdded([], want, known), undefined, 'an empty list holds nothing');
});

test('writeCheck310 D4. editTook: took only when every changed field matches; undefined row when gone; null when unread', () => {
  const rows = [row(1, 'btc', 70000, 'above', 'note'), row(2, 'eth', 3000, 'below', null)];
  assert.deepEqual(editTook(null, 1, { target_price: 1 }), { row: null, took: false }, 'the list could not be read');
  assert.deepEqual(editTook(rows, 99, { target_price: 1 }), { row: undefined, took: false }, 'the alert is gone');
  assert.equal(editTook(rows, 1, { target_price: 70000 }).took, true); assert.equal(editTook(rows, 1, { target_price: 70001 }).took, false);
  assert.equal(editTook(rows, 1, { target_price: 70000.00000001 }).took, true, 'float noise');
  assert.equal(editTook(rows, 1, { direction: 'above' }).took, true); assert.equal(editTook(rows, 1, { direction: 'below' }).took, false);
  assert.equal(editTook(rows, 1, { label: 'note' }).took, true); assert.equal(editTook(rows, 1, { label: 'other' }).took, false);
  assert.equal(editTook(rows, 2, { label: '' }).took, true, 'a missing note on the server reads as empty');
  assert.equal(editTook(rows, 2, { label: 'x' }).took, false);
  assert.equal(editTook(rows, 1, { target_price: 70000, direction: 'above', label: 'note' }).took, true, 'all three match');
  assert.equal(editTook(rows, 1, { target_price: 70000, direction: 'below', label: 'note' }).took, false, 'one of three does not');
  assert.equal(editTook(rows, 1, { target_price: 70001, direction: 'above', label: 'note' }).took, false);
  assert.equal(editTook(rows, 1, { target_price: 70000, direction: 'above', label: 'x' }).took, false);
  assert.equal(editTook(rows, 1, {}).took, true, 'nothing changed: nothing to miss');
  assert.equal(editTook(rows, '1', { target_price: 70000 }).row?.id, 1, 'ids are compared as strings');
  assert.deepEqual(editTook(rows, 2, { direction: 'above' }), { row: rows[1], took: false }, 'the row as the server holds it comes back with the answer');
});

test('writeCheck310 D5. the default time limit of the second read is 15 seconds', () => {
  assert.ok(read('lib/writeCheck.ts').includes('export async function readPriceAlerts(token: string | null, ms = 15_000)'), 'the read of the list has another limit');
});
