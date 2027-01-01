/* QA, #3794 (row 366), PM's live case of 1 Jan 2027: RSI divergence, BTC 15m, the candle of 02:30Z. Binance futures gives a Buy there (the alert went out at 02:45Z), Bybit linear gives none, and the chart showed nothing because it read Bybit.
 * STORED CANDLES of both markets (qa/data/rsi3794: BTC 15m, 999 closed candles each, read 1 Jan 2027 about 11:00Z from Binance futures and from Bybit linear, public market data). The REAL RSI-divergence detector and the REAL shared candle set run; the exchanges are a stand-in that serves these files.
 *   R1  CONTROL, the customer's case is in the files: the detector on Binance futures' candles up to 02:30 gives a Buy on that candle; on Bybit's candles up to the same candle it gives no Buy (so the two markets really disagree on this candle)
 *   R2  the chart's read (a visitor) and the alert pass (a job) of the same coin, timeframe and candle both get Binance futures' set, and both see this Buy on the 02:30 candle
 *   R3  with Binance futures refusing, both get the SAME Bybit set and the same answer (none): the chart and the alert never disagree, whichever market answered
 * WHAT THIS CANNOT PROVE: the chart's drawing of the mark (the runner spec), or what the exchanges sent on the night. */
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
const load = (name: string): Cn[] => JSON.parse(readFileSync(new URL(`../qa/data/rsi3794/${name}.json`, import.meta.url), 'utf8')) as Cn[];
const BN = load('BTCUSDT-15m-binance-futures'), BY = load('BTCUSDT-15m-bybit');
const TF = 900_000, SIGNAL_OPEN = Date.UTC(2027, 0, 1, 2, 30), NOW = Date.UTC(2027, 0, 1, 2, 45, 30);   // 02:45:30, the alert pass reading the 02:30 candle it just closed
const BUCKET = Math.floor(NOW / TF) * TF;                                                                   // 02:45, the forming candle
const w = { binance: 'ok' as 'ok' | '429', calls: [] as string[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** what a venue would have sent at 02:45:30: every candle up to and including the forming one of 02:45 */
const upToNow = (a: Cn[], limit: number) => a.filter((c) => c.timestamp <= BUCKET).slice(-limit);
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    w.calls.push(url.host); const limit = Number(url.searchParams.get('limit') ?? 500);
    if (url.host === 'fapi.binance.com') return w.binance === '429' ? json(429, { code: -1003, msg: 'rate limit' }) : json(200, upToNow(BN, limit).map((c) => [c.timestamp, c.open, c.high, c.low, c.close, c.volume]));
    if (url.host === 'api.bybit.com') return json(200, { result: { list: [...upToNow(BY, limit)].reverse().map((c) => [String(c.timestamp), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '0']) } });
    return json(200, { code: '0', data: [] });
  }
  if (url.host === 'stand-in.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const { getClosedCandles, clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const def = findStrategy('rsi_divergence')!;
beforeEach(() => { w.binance = 'ok'; w.calls = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
const ohlcv = (a: Cn[]) => a.map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
const ctx = { coin: 'btc', tf: '15m', tfMs: TF } as never;
/** the detector's answer with the 02:30 candle as the last closed one */
function answerAt0230(candles: Array<{ time: number }>) { const i = candles.findIndex((c) => c.time === SIGNAL_OPEN); assert.ok(i > 100, 'CONTROL: the 02:30 candle is not in the stored set'); return def.detect((candles as never[]).slice(0, i + 1), ctx); }

test('R1. the customer\'s case is in the files: a Buy on Binance futures\' candles at 02:30, none on Bybit\'s', () => {
  const b = answerAt0230(ohlcv(BN)), y = answerAt0230(ohlcv(BY));
  console.log(`[RSI3794] R1: Binance futures ${b.verdict} ${b.signalTimestamp ? new Date(b.signalTimestamp).toISOString() : '-'}; Bybit linear ${y.verdict}`);
  assert.equal(b.verdict, 'buy', 'Binance futures\' candles must give the Buy of 02:30 the alert sent'); assert.equal(b.signalTimestamp, SIGNAL_OPEN, 'the Buy stands on the 02:30 candle');
  assert.notEqual(y.verdict, 'buy', 'CONTROL: Bybit\'s candles gave no Buy there, or the two markets do not disagree on this candle and the case proves nothing');
});

test('R2. the chart\'s read and the alert pass get the same Binance futures set and both see the Buy on the 02:30 candle', async () => {
  const chart = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 500, nowMs: NOW, caller: 'visitor' });
  const alert = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 500, nowMs: NOW, caller: 'job' });
  assert.ok(chart && alert); assert.equal(chart.venue, 'binance-futures'); assert.equal(alert.venue, 'binance-futures'); assert.deepEqual(chart.candles, alert.candles);
  assert.equal(w.calls.length, 1, `one request served both (${w.calls.join(', ')})`); assert.equal(chart.lastClosedTime, SIGNAL_OPEN, 'the newest closed candle is the 02:30 one');
  for (const [who, set] of [['the chart', chart], ['the alert pass', alert]] as const) { const r = def.detect(set.candles, ctx); assert.equal(r.verdict, 'buy', `${who} gives no Buy on the 02:30 candle`); assert.equal(r.signalTimestamp, SIGNAL_OPEN, `${who}: the Buy is not on the 02:30 candle`); }
});

test('R3. Binance futures refusing: the chart and the alert pass get the same Bybit set and the same answer, whichever market answered', async () => {
  w.binance = '429';
  const chart = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 500, nowMs: NOW, caller: 'visitor' });
  const alert = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 500, nowMs: NOW, caller: 'job' });
  assert.ok(chart && alert); assert.equal(chart.venue, 'bybit'); assert.equal(alert.venue, 'bybit'); assert.deepEqual(chart.candles, alert.candles);
  const a = def.detect(chart.candles, ctx), b = def.detect(alert.candles, ctx); assert.deepEqual([a.verdict, a.signalTimestamp], [b.verdict, b.signalTimestamp], 'the chart and the alert pass disagree on one set');
});
