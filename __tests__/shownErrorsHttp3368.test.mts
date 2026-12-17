/* QA: PR #3368, second part (alerts and account failures reach us, server and network only, never a 4xx). Behaviour, with the browser parts stood in (window, fetch).
 *   H1  reportShownHttp does nothing for a 4xx (400, 401, 403, 404, 429, 499): the customer's own situation, not a product failure
 *   H2  it reports when there was no answer at all (null): source "network", no status
 *   H3  it reports a 500 and up: source "server", the status kept; a context coin is kept; an explicit source is not overwritten
 *   S1  shownStatusOf reads the three-digit status at the end of a thrown message ("price-alerts 503" = 503), and gives null for a plain network message, a non-Error and a message without one
 * ONE MODULE, ONE PAGE: the once-per-page rule (8 distinct reports) lives in the module, so this file uses each key once and stays under 8.
 * WHAT THIS CANNOT PROVE: that every caller passes the status it caught (the wiring in the alerts and account components), and the real network call. */
import test from 'node:test';
import assert from 'node:assert/strict';

const calls: { url: string; body: Record<string, unknown> }[] = [];
(globalThis as unknown as { window: unknown }).window = {};
(globalThis as unknown as { fetch: unknown }).fetch = (url: string, init?: { body?: string }) => {
  calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
  return Promise.resolve({ ok: true, status: 204 });
};
const { reportShownHttp, shownStatusOf } = await import('../lib/shownErrors.ts');
const posted = () => calls.filter((c) => c.url === '/api/shown-error');

test('H1. a 4xx is never reported', () => {
  const before = posted().length;
  for (const [i, s] of [400, 401, 403, 404, 429, 499].entries()) reportShownHttp('alerts', `ALERTS_NO_REPORT_${i}`, s);
  assert.equal(posted().length, before, 'a 4xx reached the intake: the customer\'s own mistake or limit is being counted as a product failure');
});

test('H2. no answer at all is reported as a network failure with no status', () => {
  const before = posted().length;
  reportShownHttp('alerts', 'ALERTS_LOAD_FAILED_NET', null);
  assert.equal(posted().length, before + 1, 'a request that never got an answer was not reported');
  const b = posted().at(-1)!.body;
  assert.equal(b.area, 'alerts'); assert.equal(b.key, 'ALERTS_LOAD_FAILED_NET');
  assert.equal(b.source, 'network', 'no answer must read as a network failure');
  assert.equal(b.status, null, 'a status was invented for a request that had none');
});

test('H3. a 500 and up is reported as a server failure with its status; coin kept; an explicit source kept', () => {
  const n0 = posted().length;
  reportShownHttp('account', 'ACCOUNT_CHANGE_EMAIL_FAILED', 500);
  reportShownHttp('payments', 'PAYMENTS_CHECKOUT_FAILED', 503, { coin: 'btc' });
  reportShownHttp('alerts', 'ALERTS_SAVE_FAILED', 599, { source: 'binance' });
  assert.equal(posted().length, n0 + 3, 'a 5xx was not reported');
  const [a, b, c] = posted().slice(-3).map((x) => x.body);
  assert.deepEqual([a.source, a.status], ['server', 500]);
  assert.deepEqual([b.source, b.status, b.coin], ['server', 503, 'btc']);
  assert.deepEqual([c.source, c.status], ['binance', 599], 'a source the caller gave was overwritten');
});

test('S1. the status at the end of a thrown message, else null', () => {
  assert.equal(shownStatusOf(new Error('price-alerts 503')), 503);
  assert.equal(shownStatusOf(new Error('alerts 500')), 500);
  assert.equal(shownStatusOf(new Error('Failed to fetch')), null);
  assert.equal(shownStatusOf(new Error('price-alerts 50')), null, 'two digits are not a status');
  assert.equal(shownStatusOf('price-alerts 503'), null, 'a plain string is not a thrown error');
  assert.equal(shownStatusOf(null), null);
  assert.equal(shownStatusOf(undefined), null);
});
