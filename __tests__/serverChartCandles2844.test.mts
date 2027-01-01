/* QA: PR #2844 (#1263 owner item 97): the server-built chart reads fresh candles from the Arena chart's own market. The real fetchers run; the exchanges are a stand-in.
 *   F1 two reads inside one candle period: the second shows the exchange's price now (last close, high), unlike the cached closed-candle series
 *   F2 BTC reads Binance spot, a futures-only coin (SPX) reads futures; the signal series still reads futures
 *   F3 a refused or empty Binance answer falls back to Bybit, and nothing is cached by the chart read
 *   F4 only the server chart uses it; the quoted levels keep the cached series; the switch is still off unless set */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { candleCacheSize, clearCandleCache, fetchChartCandles, fetchRibbonCandles } from '../lib/ribbonCandles.ts';
import { chartFromCandles } from '../lib/arenaChartServer.ts';
import * as nodeModule from 'node:module';
import { inArenaUnit, arenaPriceUnit } from '../lib/coins.ts';
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;

const HOUR = 3_600_000, open = Math.floor(Date.now() / HOUR) * HOUR;
const world = { live: 100, binance: 'ok' as 'ok' | 'down' | 'empty', asked: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  world.asked.push(`${url.host}${url.pathname}?${url.searchParams.get('symbol')}`);
  const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  const row = (i: number) => { const c = i === 299 ? world.live : 100; return [open - (299 - i) * HOUR, '100', String(Math.max(c, 101)), '99', String(c), '10']; };
  const rows = Array.from({ length: 300 }, (_, i) => row(i));
  if (url.host === 'api.bybit.com') return ok({ retCode: 0, result: { list: rows.map((r) => r.map(String).concat('0')).reverse() } });
  if (world.binance === 'down') return new Response('refused', { status: 451 });
  return ok(world.binance === 'empty' ? [] : rows);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
beforeEach(() => { world.live = 100; world.binance = 'ok'; world.asked = []; clearCandleCache(); });

test('F1. the second read in a period is the price now', async () => {
  const first = chartFromCandles('1h', await fetchChartCandles('btc', '1h'))!;
  await fetchRibbonCandles('btc', '1h', open + 60_000);
  world.live = 120;
  const later = chartFromCandles('1h', await fetchChartCandles('btc', '1h'))!;
  assert.deepEqual([first.lastClose, first.hi, later.lastClose, later.hi], [100, 101, 120, 120]);
  const cached = chartFromCandles('1h', await fetchRibbonCandles('btc', '1h', open + 51 * 60_000))!;
  assert.equal(cached.lastClose, 100, 'CONTROL: the signal series is the cached one');
});

test('F2. the chart\'s own market: the perpetual for every coin (1 Jan 2027, #3794: BTC is read from Binance futures, no longer spot)', async () => {
  await fetchChartCandles('btc', '1h'); await fetchChartCandles('spx', '1h'); await fetchRibbonCandles('eth', '1h');
  assert.deepEqual(world.asked, ['fapi.binance.com/fapi/v1/klines?BTCUSDT', 'fapi.binance.com/fapi/v1/klines?SPXUSDT', 'fapi.binance.com/fapi/v1/klines?ETHUSDT']);
});

test('F3. Bybit when Binance cannot answer, and nothing cached', async () => {
  for (const mode of ['down', 'empty'] as const) {
    world.binance = mode; world.asked = []; world.live = 130;
    const got = await fetchChartCandles('btc', '1h');
    assert.equal(got.at(-1)?.close, 130, mode);
    assert.ok(world.asked.at(-1)!.startsWith('api.bybit.com/'), `${mode}: ${world.asked.join(' ')}`);
  }
  assert.equal(candleCacheSize(), 0);
});

test('F4. only the server chart uses it, and the switch is ON by default; GROK_SERVER_CHART=0 turns it off (#3146, owner yes 2026-12-09)', async () => {
  const route = readFileSync(new URL('../app/api/grok/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  /* RE-ANCHORED for #3587 (T3): the server chart's candles are handed over in the ARENA's price (a 1000x contract in its own unit), whatever the helper spells it as. The line that builds the chart is CUT OUT of the route and run with the real inArenaUnit and a stand-in
     fetchChartCandles that answers per-token candles; the chart builder is a recorder, so what it is handed is what is read. */
  const m = /const built = [^\n]*;/.exec(route); assert.ok(m, 'CONTROL re-point: the line that builds the server chart was not found');
  const run = new Function(`${stripTypeScriptTypes(`async function _t(coin, tf, chartFromCandles, inArenaUnit, fetchChartCandles, arenaPriceUnit) {${m![0]}\nreturn built;}`)}\nreturn _t;`)() as (...v: unknown[]) => Promise<unknown>;
  for (const [coin, tokenPx] of [['btc', 71_000], ['pepe', 0.0000038], ['sats', 0.000042]] as const) {
    let handed: Array<{ open: number; high: number; low: number; close: number }> = [];
    const perToken = async () => Array.from({ length: 5 }, (_, i) => ({ time: i, open: tokenPx, high: tokenPx * 1.01, low: tokenPx * 0.99, close: tokenPx * (1 + i / 1000), volume: 1 }));
    try { await run(coin, '1h', (_tf: string, c: typeof handed) => { handed = c; return {}; }, inArenaUnit, perToken, arenaPriceUnit); } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: ${e.message}`); throw e; }
    const want = tokenPx * arenaPriceUnit(coin);
    assert.ok(handed.length === 5 && Math.abs(handed[0].open - want) / want < 1e-9, `${coin}: the server chart was handed candles at ${handed[0]?.open} where the Arena's price is ${want}`);
  }
  assert.equal(route.split('fetchChartCandles(').length - 1, 1);
  assert.ok(route.includes("await fetchRibbonCandles(coin, tf as EMASignalTF, Date.now(), 400, 'visitor')"), 'the quoted levels keep the shared closed-candle series, read as a visitor (#3794)');
  assert.ok(route.includes("if (process.env.GROK_SERVER_CHART !== '0' && coin"), 'the server chart is no longer on by default');
  assert.equal(route.includes("GROK_SERVER_CHART === '1'"), false, 'the old opt-in switch is back');
});
