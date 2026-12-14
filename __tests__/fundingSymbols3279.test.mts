/* QA: PR #3279. The Funding table looks each coin up by its FUTURES symbol, not by the chart maps. After the hotfix (#3244) prod showed FET with no Bybit rate and 1000BONK / 1000PEPE with no Binance rate.
 *   S1  the two helpers, REAL: bybit fet = FETUSDT; binance bonk / pepe = the 1000x symbols; every coin the chart map already knows keeps the very same symbol (nothing else moves); no Bybit symbol for a coin Bybit does not list
 *   S2  the REAL /api/funding route with the venues stood in: FET has a Bybit rate scaled by its 4 h interval, BONK and PEPE a Binance rate (BONK scaled by its 4 h interval), BTC unchanged on both venues; the old maps are not read by the route
 * WHAT IT CANNOT PROVE: that the live exchanges still list these symbols with these intervals (the live check is Bybit's instruments-info and Binance's exchangeInfo), and how the Funding page draws the rows. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { COINS, BINANCE_SYMS, BYBIT_SYMS, binanceFuturesSymbol, bybitFuturesSymbol } from '../lib/coins.ts';

const FR = readFileSync(new URL('../app/api/funding/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('S1. the symbol helpers: the three missing coins are found, every coin the chart map had keeps its symbol', () => {
  assert.equal(bybitFuturesSymbol('fet'), 'FETUSDT'); assert.equal(binanceFuturesSymbol('bonk'), '1000BONKUSDT'); assert.equal(binanceFuturesSymbol('pepe'), '1000PEPEUSDT');
  assert.equal(binanceFuturesSymbol('btc'), 'BTCUSDT'); assert.equal(bybitFuturesSymbol('btc'), 'BTCUSDT');
  let n = 0; for (const [c, sym] of Object.entries(BYBIT_SYMS)) { if (!sym) continue; n++; assert.equal(bybitFuturesSymbol(c), sym, `${c}: the Bybit symbol moved`); }
  let m = 0; for (const [c, sym] of Object.entries(BINANCE_SYMS)) { if (!sym) continue; m++; assert.equal(binanceFuturesSymbol(c), sym, `${c}: the Binance symbol moved`); }
  assert.ok(n > 40 && m > 40, `CONTROL: only ${n} Bybit and ${m} Binance symbols were compared`);
  assert.equal(bybitFuturesSymbol('not-a-coin'), undefined); assert.equal(binanceFuturesSymbol('not-a-coin'), undefined);
  assert.equal(binanceFuturesSymbol('anthropic'), undefined, 'a coin Binance does not trade got a Binance symbol');
  assert.ok(COINS.includes('fet') && COINS.includes('bonk') && COINS.includes('pepe'), 'CONTROL: the three coins are in the list the route reads');
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch; const realNow = Date.now; Date.now = () => Date.UTC(2026, 5, 1);
globalThis.fetch = (async (input: unknown) => {
  const url = new URL(String((input as { url?: string }).url ?? input));
  if (/binance\.com$/.test(url.host) && url.pathname === '/fapi/v1/fundingInfo') return json(200, [{ symbol: '1000BONKUSDT', fundingIntervalHours: 4 }]);
  if (/binance\.com$/.test(url.host) && url.pathname === '/fapi/v1/premiumIndex') return json(200, [{ symbol: 'BTCUSDT', lastFundingRate: '0.0001', nextFundingTime: 1 }, { symbol: '1000BONKUSDT', lastFundingRate: '-0.00008909', nextFundingTime: 1 }, { symbol: '1000PEPEUSDT', lastFundingRate: '0.00003', nextFundingTime: 1 }]);
  if (url.host === 'api.bybit.com') return json(200, { retCode: 0, result: { list: [{ symbol: 'BTCUSDT', fundingRate: '0.0002', nextFundingTime: '1', fundingIntervalHour: '8' }, { symbol: 'FETUSDT', fundingRate: '0.00005', nextFundingTime: '1', fundingIntervalHour: '4' }] } });
  return json(404, {});
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; Date.now = realNow; });
const close = (a: number | null, b: number, w: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-12, `${w}: ${a} vs ${b}`);

test('S2. /api/funding: FET has a Bybit rate, BONK and PEPE a Binance rate, each scaled by its own interval; BTC is unchanged; the route no longer reads the chart maps', async () => {
  const { GET } = await import('../app/api/funding/route.ts') as { GET: (q: NextRequest) => Promise<Response> };
  const res = await GET(new NextRequest('http://localhost/api/funding', { headers: { 'x-forwarded-for': '10.9.0.1' } })); assert.equal(res.status, 200);
  const b = await res.json() as { data: { coin: string; binance: number | null; bybit: number | null }[] }; const row = (c: string) => b.data.find((r) => r.coin === c)!;
  close(row('fet').bybit, 0.0001, 'fet bybit (4 h x2)'); close(row('bonk').binance, -0.00017818, 'bonk binance (4 h x2)'); close(row('pepe').binance, 0.00003, 'pepe binance (8 h)');
  close(row('btc').binance, 0.0001, 'btc binance'); close(row('btc').bybit, 0.0002, 'btc bybit');
  assert.equal(row('fet').binance, null, 'a rate nobody served was invented for fet on Binance'); assert.equal(row('bonk').bybit, null, 'a rate nobody served was invented for bonk on Bybit');
  assert.equal(/\bBINANCE_SYMS\b|\bBYBIT_SYMS\b/.test(FR), false, 'the route reads a chart map again');
  assert.ok(/binanceFuturesSymbol/.test(FR) && /bybitFuturesSymbol/.test(FR), 'the route does not use the futures-symbol helpers');
});
