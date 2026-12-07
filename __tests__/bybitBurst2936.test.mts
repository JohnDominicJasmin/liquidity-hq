/* QA: PR #2936, at most 40 Bybit requests start within any one second. The REAL limiter runs over a stubbed fetch with real time (a few seconds); nothing leaves the machine.
 * WHAT IT CANNOT PROVE: that Bybit stops refusing, or that the alert job still finishes inside its 30 s. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore, BYBIT_SECOND_MAX, BYBIT_WINDOW_MAX, BYBIT_WINDOW_MS } from '../lib/exchangeGuard.ts';

let starts: number[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => { starts.push(Date.now()); return new Response('{"retCode":0}', { status: 200 }); }) as typeof fetch;
beforeEach(() => { _setExchangeBreakerStore(null); _resetExchangeGuard(); starts = []; });
after(() => { globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const busiest = (times: number[], span: number) => Math.max(...times.map((t) => times.filter((u) => u >= t && u < t + span).length));
const burst = (url: string, n: number) => Promise.all(Array.from({ length: n }, () => exchangeFetch(url).then((r) => r.text())));

test('a burst never starts more than 40 Bybit requests in one second, and all of them are sent', { timeout: 60_000 }, async () => {
  assert.equal(BYBIT_SECOND_MAX, 40);
  const n = 130;
  await burst('https://api.bybit.com/v5/market/kline?symbol=BTCUSDT', n);
  assert.equal(starts.length, n, 'a request was dropped');
  const peak = busiest(starts, 950); /* 50 ms of slack: the stub reads the clock a few ms after the limiter does (994 to 1000 ms measured between a request and the 40th before it) */
  assert.ok(peak <= BYBIT_SECOND_MAX, `${peak} requests started within one second`);
  assert.ok(peak >= 30, `CONTROL: the burst only reached ${peak} a second`);
  assert.ok(busiest(starts, BYBIT_WINDOW_MS - 10) <= BYBIT_WINDOW_MAX, 'the 5-second budget broke');
});

test('Binance is not slowed', { timeout: 60_000 }, async () => {
  const from = Date.now();
  await burst('https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT', 130);
  assert.equal(starts.length, 130);
  assert.ok(Date.now() - from < 1_500, `130 Binance requests took ${Date.now() - from} ms`);
});
