/* QA: PR #2936, at most 40 Bybit requests start within any one second. The REAL limiter runs over a stubbed fetch with real time (a few seconds); nothing leaves the machine.
 * WHAT IT CANNOT PROVE: that Bybit stops refusing, or that the alert job still finishes inside its 30 s. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore, BYBIT_SECOND_MAX, BYBIT_WINDOW_MAX, BYBIT_WINDOW_MS } from '../lib/exchangeGuard.ts';

let starts: number[] = [];
/* Node loads Response on first use. Left to the stub, that stall lands inside the first batch and pushes its timestamps towards the second one. */
new Response('');
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => { starts.push(Date.now()); return new Response('{"retCode":0}', { status: 200 }); }) as typeof fetch;
/* The cap applies to the running server only; Next sets NEXT_RUNTIME there (node_modules/next/dist/build/define-env.js). */
const savedRuntime = process.env.NEXT_RUNTIME;
beforeEach(() => { process.env.NEXT_RUNTIME = 'nodejs'; _setExchangeBreakerStore(null); _resetExchangeGuard(); starts = []; });
after(() => { if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const busiest = (times: number[], span: number) => Math.max(...times.map((t) => times.filter((u) => u >= t && u < t + span).length));
const burst = (url: string, n: number) => Promise.all(Array.from({ length: n }, () => exchangeFetch(url).then((r) => r.text())));

test('a burst never starts more than 40 Bybit requests in one second, and all of them are sent', { timeout: 60_000 }, async () => {
  assert.equal(BYBIT_SECOND_MAX, 40);
  const n = 130;
  await burst('https://api.bybit.com/v5/market/kline?symbol=BTCUSDT', n);
  assert.equal(starts.length, n, 'a request was dropped');
  /* The stub stamps a request some time after the limiter let it go, and on a busy runner that delay differs between requests (44 seen inside 950 ms, check 147486859520).
     So the window is 800 ms, and the whole burst must also take three seconds or more: 40, 40, 40, then 10. A delay can only make that longer. */
  const peak = busiest(starts, 800);
  assert.ok(peak <= BYBIT_SECOND_MAX, `${peak} requests started within one second`);
  const span = Math.max(...starts) - Math.min(...starts);
  assert.ok(span >= 2_700, `${n} requests were all started within ${span} ms`);
  assert.ok(peak >= 30, `CONTROL: the burst only reached ${peak} a second`);
  assert.ok(busiest(starts, BYBIT_WINDOW_MS - 10) <= BYBIT_WINDOW_MAX, 'the 5-second budget broke');
});

test('Binance is not slowed', { timeout: 60_000 }, async () => {
  const from = Date.now();
  await burst('https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT', 130);
  assert.equal(starts.length, 130);
  assert.ok(Date.now() - from < 1_500, `130 Binance requests took ${Date.now() - from} ms`);
});

test('outside the running server the per-second cap is off, so tests that stop the clock do not hang', { timeout: 60_000 }, async () => {
  delete process.env.NEXT_RUNTIME;
  const from = Date.now();
  await burst('https://api.bybit.com/v5/market/kline?symbol=BTCUSDT', 130);
  assert.equal(starts.length, 130);
  assert.ok(Date.now() - from < 1_500, `130 requests took ${Date.now() - from} ms`);
});
