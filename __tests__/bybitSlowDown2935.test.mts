/* QA: PR #2935, Bybit says "slow down" inside a normal 200 reply. The REAL limiter runs over a stubbed fetch; nothing leaves the machine.
 * WHAT IT CANNOT PROVE: that Bybit words the reply this way in every case, or that the live error stops. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, exchangeCoolingDown, _resetExchangeGuard, _setExchangeBreakerStore, RETRY_AFTER_FLOOR_MS } from '../lib/exchangeGuard.ts';

const BYBIT = 'https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT';
const BINANCE = 'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT';
let body = '';
let sent: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => { sent.push(String(input)); return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }); }) as typeof fetch;
beforeEach(() => { _setExchangeBreakerStore(null); _resetExchangeGuard(); sent = []; });
after(() => { globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

for (const code of [10006, 10018]) {
  test(`a 200 carrying retCode ${code} pauses Bybit only, for about five seconds; the first caller still reads its body`, async () => {
    body = JSON.stringify({ retCode: code, retMsg: 'Too many visits', result: {} });
    const first = await exchangeFetch(BYBIT);
    assert.equal(first.status, 200);
    assert.equal(await first.text(), body, 'the caller\'s body was consumed or changed');
    const paused = exchangeCoolingDown('bybit');
    assert.ok(paused, 'Bybit was not paused');
    assert.ok(paused.until - Date.now() <= RETRY_AFTER_FLOOR_MS && paused.until > Date.now(), 'not a short pause');
    assert.equal(exchangeCoolingDown('binance'), null);
    sent = [];
    const next = await exchangeFetch(BYBIT).then((r) => r.status, () => 'refused');
    assert.deepEqual(sent, [], 'the next Bybit call still made a request');
    assert.notEqual(next, 200);
    body = '[]';
    assert.equal((await exchangeFetch(BINANCE)).status, 200, 'Binance was refused too');
  });
}

test('an ordinary reply does not pause, and a code that only appears later in the body does not either', async () => {
  for (const text of [JSON.stringify({ retCode: 0, result: { list: [] } }), JSON.stringify({ retCode: 100060 }), JSON.stringify({ retCode: 0, retMsg: '"retCode":10006' })]) {
    _resetExchangeGuard(); body = text;
    const r = await exchangeFetch(BYBIT);
    assert.equal(await r.text(), text);
    assert.equal(exchangeCoolingDown('bybit'), null, `paused by ${text}`);
  }
});

test('the same reply from another exchange pauses nothing', async () => {
  body = JSON.stringify({ retCode: 10006 });
  await (await exchangeFetch(BINANCE)).text();
  assert.equal(exchangeCoolingDown('binance'), null);
});
