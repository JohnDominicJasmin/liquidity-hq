/* QA, row 366 (one market per coin): THE SAME COIN GIVES THE CHART AND THE ALERT THE SAME CANDLES, AND THE TWO MARKETS DISAGREE ON REAL CANDLES. Stored BTC candles of both markets (qa/data/sweep3794: 15m and 5m, Binance futures and Bybit linear, public market data). The real session-sweep strategy, pastSignals, alternateMarks and the shared candle set run; the exchanges are a stand-in that serves these files.
 *   S1  CONTROL, the markets differ: on 15m and on 5m the marks of the two venues are not the same set of candles (the reason for one market), and each venue's marks are what its own candles give
 *   S2  the chart's read (a visitor) and the alert pass (a job) of BTC 15m and 5m take the same venue (Binance futures) and the same candles, and the marks drawn on that set are the marks of the Binance candles, the log's candles
 *   S3  with Binance futures refusing, both take the same Bybit set and the marks are the Bybit candles' marks: the two readers never sit on different markets
 * WHAT THIS CANNOT PROVE: the drawing of the marks (the runner specs). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const load = (name: string): Cn[] => JSON.parse(readFileSync(new URL(`../qa/data/sweep3794/${name}.json`, import.meta.url), 'utf8')) as Cn[];
const TFMS: Record<string, number> = { '15m': 900_000, '5m': 300_000 };
const NOWS: Record<string, number> = { '15m': Date.UTC(2027, 0, 1, 14, 0, 30), '5m': Date.UTC(2027, 0, 1, 14, 10, 30) };
const DATA: Record<string, { bn: Cn[]; by: Cn[] }> = { '15m': { bn: load('BTCUSDT-15m-binance-futures'), by: load('BTCUSDT-15m-bybit') }, '5m': { bn: load('BTCUSDT-5m-binance-futures'), by: load('BTCUSDT-5m-bybit') } };
const w = { tf: '15m', binance: 'ok' as 'ok' | '429', calls: 0 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** what a venue sends at the stand-in's moment: its candles up to now plus the candle forming now (a copy of the last close) */
function served(a: Cn[], tf: string, limit: number): Cn[] {
  const now = NOWS[tf], ms = TFMS[tf], bucket = Math.floor(now / ms) * ms; const closed = a.filter((c) => c.timestamp < bucket); const last = closed[closed.length - 1];
  return [...closed, { timestamp: bucket, open: last.close, high: last.close, low: last.close, close: last.close, volume: 1 }].slice(-limit);
}
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    w.calls++; const limit = Number(url.searchParams.get('limit') ?? 500); const d = DATA[w.tf];
    if (url.host === 'fapi.binance.com') return w.binance === '429' ? json(429, { code: -1003, msg: 'rate limit' }) : json(200, served(d.bn, w.tf, limit).map((c) => [c.timestamp, c.open, c.high, c.low, c.close, c.volume]));
    if (url.host === 'api.bybit.com') return json(200, { result: { list: [...served(d.by, w.tf, limit)].reverse().map((c) => [String(c.timestamp), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '0']) } });
    return json(200, { code: '0', data: [] });
  }
  if (url.host === 'stand-in.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const { getClosedCandles, clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const { pastSignals } = await import('../lib/strategies/chartDrawings.ts');
const { alternateMarks } = await import('../lib/strategyAlternate.ts');
const def = findStrategy('session_sweep')!;
beforeEach(() => { w.binance = 'ok'; w.calls = 0; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
const ohlcv = (a: Cn[]) => a.map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
async function marksOf(candles: Array<{ time: number }>, tf: string): Promise<string[]> {
  const idx = new Map(candles.map((c, i) => [c.time, i] as const)); const ctx = { coin: 'btc', tf, tfMs: TFMS[tf] } as never;
  const raw = await pastSignals(def, candles as never, ctx, {}); return alternateMarks(raw, (ts) => idx.get(ts) ?? -1).map((m) => `${m.dir === 'long' ? 'Buy' : 'Sell'} ${new Date(m.ts).toISOString().slice(0, 16)}`).sort();
}
const closedOnly = (a: Cn[], tf: string) => ohlcv(a.filter((c) => c.timestamp < Math.floor(NOWS[tf] / TFMS[tf]) * TFMS[tf]));

for (const tf of ['15m', '5m'] as const) {
  test(`S1 ${tf}. the two markets give different marks on these candles`, async () => {
    const bn = await marksOf(closedOnly(DATA[tf].bn, tf), tf), by = await marksOf(closedOnly(DATA[tf].by, tf), tf);
    console.log(`[SWEEP3794] ${tf}: Binance futures ${bn.slice(-5).join(' | ')}; Bybit linear ${by.slice(-5).join(' | ')}`);
    assert.ok(bn.length >= 1 && by.length >= 1, `CONTROL: a venue has no mark at all on ${tf} (${bn.length}, ${by.length})`); assert.notDeepEqual(bn, by, `CONTROL: the two markets give the same marks on ${tf}, the case proves nothing`);
  });
  test(`S2 ${tf}. the chart's read and the alert pass take Binance futures and the same candles; the marks are the Binance candles' marks`, async () => {
    w.tf = tf; const now = NOWS[tf];
    const chart = await getClosedCandles({ coin: 'btc', tf, limit: 999, nowMs: now, caller: 'visitor' }); const alert = await getClosedCandles({ coin: 'btc', tf, limit: 999, nowMs: now, caller: 'job' });
    assert.ok(chart && alert); assert.equal(chart.venue, 'binance-futures'); assert.equal(alert.venue, 'binance-futures'); assert.deepEqual(chart.candles, alert.candles, 'the chart and the alert pass hold other candles'); assert.equal(w.calls, 1, `one request served both (${w.calls})`);
    const ref = await marksOf(closedOnly(DATA[tf].bn, tf).slice(-chart.candles.length), tf); const got = await marksOf(chart.candles, tf); const logged = await marksOf(alert.candles, tf);
    assert.deepEqual(got, ref, `${tf}: the marks drawn on the shared set are not the Binance candles' marks`); assert.deepEqual(logged, got, `${tf}: the alert pass's marks are not the chart's`);
  });
  test(`S3 ${tf}. with Binance futures refusing both take the same Bybit set and the Bybit candles' marks`, async () => {
    w.tf = tf; w.binance = '429'; const now = NOWS[tf];
    const chart = await getClosedCandles({ coin: 'btc', tf, limit: 999, nowMs: now, caller: 'visitor' }); const alert = await getClosedCandles({ coin: 'btc', tf, limit: 999, nowMs: now, caller: 'job' });
    assert.ok(chart && alert); assert.equal(chart.venue, 'bybit'); assert.equal(alert.venue, 'bybit'); assert.deepEqual(chart.candles, alert.candles);
    const ref = await marksOf(closedOnly(DATA[tf].by, tf).slice(-chart.candles.length), tf); assert.deepEqual(await marksOf(chart.candles, tf), ref, `${tf}: the marks on the Bybit set are not the Bybit candles' marks`);
  });
}
