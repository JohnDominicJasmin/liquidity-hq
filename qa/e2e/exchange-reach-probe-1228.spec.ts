/* CAN A GITHUB RUNNER READ THE EXCHANGES' PUBLIC PRICES BY NORMAL REQUESTS? (QA, 28 Dec; PM: the Quick / Deep recording must leave the owner's laptop). One test, no app, no sign-in: the test process itself makes a few public GET requests (the same market data any visitor of the exchanges can read) and prints, per host and endpoint: the HTTP status, the time and whether the answer carries candles / numbers. Prints nothing else. Writes nothing. */
import { test } from '@playwright/test';
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 120_000 });
const PROBES: Array<[string, string]> = [
  ['binance data-api spot klines', 'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=15m&limit=5'],
  ['binance api spot klines', 'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=15m&limit=5'],
  ['binance futures klines', 'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=15m&limit=5'],
  ['binance futures funding', 'https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT'],
  ['binance futures open interest', 'https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT'],
  ['binance futures long/short ratio', 'https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=15m&limit=3'],
  ['bybit v5 klines (linear)', 'https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=15&limit=5'],
  ['bybit v5 tickers (linear)', 'https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT'],
  ['bybit v5 open interest', 'https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=15min&limit=3'],
  ['bybit v5 long/short ratio', 'https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=15min&limit=3'],
  ['bybit v5 funding history', 'https://api.bybit.com/v5/market/funding/history?category=linear&symbol=BTCUSDT&limit=3'],
  ['okx candles', 'https://www.okx.com/api/v5/market/candles?instId=BTC-USDT&bar=15m&limit=5'],
  ['coingecko simple price', 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd'],
];
test('the runner reads public exchange prices by normal requests', async () => {
  for (const [name, url] of PROBES) {
    const t0 = Date.now();
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }); const body = await r.text();
      const rows = /^\s*\[/.test(body) ? (JSON.parse(body) as unknown[]).length : (/"list":\s*\[/.test(body) || /"data":\s*\[/.test(body) ? 'list' : /retCode":0/.test(body) ? 'retCode 0' : '-');
      console.log(`[REACH] ${name}: HTTP ${r.status} in ${Date.now() - t0} ms, ${body.length} bytes, rows ${rows}${r.status >= 400 ? ', answer: ' + body.replace(/\s+/g, ' ').slice(0, 90) : ''}`);
    } catch (e) { console.log(`[REACH] ${name}: no answer (${String(e).slice(0, 80)}) after ${Date.now() - t0} ms`); }
  }
});
