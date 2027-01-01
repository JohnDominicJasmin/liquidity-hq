/* QA, #3794 (row 366): ONE CANDLE MARKET PER COIN for the chart, its marks, the alerts, the signal log and the AI read. The REAL lib/candleMarket.ts, lib/ribbonCandles.ts and lib/exchangeGuard.ts run with the exchanges stood in (fetch); every request is counted. Written from the PR's words and PM's cases.
 *   K1  the market is decided by the coin list: a coin Binance lists reads Binance futures, then Bybit linear, then OKX; PEPE, BONK and XAU (not listed on Binance) read Bybit linear, then OKX
 *   K2  same coin and timeframe: the visitor's read (the chart's marks), the job's read (the alert pass), the plain series reader and the held venue (what the signal log stores) give the SAME closed candles, the same venue, after ONE request: BTC 1h, ETH 15m, GMT 1m, PEPE 15m (a Bybit coin)
 *   K3  Binance futures refuses (429): the marks' candles and the alert pass's candles are the SAME Bybit candles at once, and Binance is not asked again for that candle
 *   K4  the visitors' share of Binance futures is spent: a visitor's read answers from Bybit AT ONCE (no wait), the alert pass on the same candle still reads Binance futures and its set is its own; the visitor read after it is the jobs' set (no second Binance request)
 *   K5  the other way round: the alert pass reads first (Binance futures), then a visitor's read of the same candle, even with the visitors' share spent, gets that same set with no request
 *   K6  Binance futures HANGS (never answers): the read ends inside the server's own limit with Bybit's candles, never an empty answer
 *   K7  the Arena's top price is the chart's last price: fresh and in the same unit it is shown; after the coin changes it is the new coin's fallback, never the price of the coin before; a stale or 1000x price is never shown (lib/chartLastPrice.ts, run over a stand-in for the React hook)
 *   K8  source pins: the signal log, the signal accuracy panel, the alert pass, its preview and the AI read's server chart read the shared set, not an exchange of their own
 * WHAT THIS CANNOT PROVE: the browser (the chart's own reads and its stream), the real exchanges; the browser cases are the runner specs. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.UTC(2026, 11, 24, 12, 7, 30);
type Mode = 'ok' | '429' | 'hang';
const TFMS: Record<string, number> = { '1m': 60_000, '15m': 900_000, '1h': 3_600_000 };
const w = { binance: 'ok' as Mode, bybit: 'ok' as Mode, tf: '15m', used: 0, hangs: [] as Array<{ at: number; abortedAt: number | null }>, calls: [] as Array<{ host: string; symbol: string; limit: number }> };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const bucket = () => Math.floor(NOW / TFMS[w.tf]) * TFMS[w.tf];
/** the candles a venue sends: bars up to and including the forming one; every venue has its own prices, so two readers on different venues could never look alike */
function rows(base: number, limit: number): number[][] {
  const tf = TFMS[w.tf], last = bucket(), n = Math.min(limit, 1200);
  return Array.from({ length: n }, (_, i) => { const t = last - (n - 1 - i) * tf; const p = base + ((t / tf) % 13); return [t, p, p + 2, p - 2, p + 1, 10]; });
}
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    const limit = Number(url.searchParams.get('limit') ?? 0);
    w.calls.push({ host: url.host, symbol: url.searchParams.get('symbol') ?? url.searchParams.get('instId') ?? '', limit });
    const mode = url.host === 'fapi.binance.com' ? w.binance : url.host === 'api.bybit.com' ? w.bybit : 'ok';
    if (mode === '429') return json(429, { code: -1003, retCode: 10006, msg: 'rate limit' }, { 'retry-after': '1' });
    if (mode === 'hang') return await new Promise<Response>((_, reject) => { const s = (init?.signal ?? req.signal) as AbortSignal; /* the guard's own signal, held by this listener: a timeout signal nobody holds can be collected before it fires */ const h = { at: Date.now(), abortedAt: null as number | null }; w.hangs.push(h); if (s.aborted) { h.abortedAt = Date.now(); reject(s.reason); } s.addEventListener('abort', () => { h.abortedAt = Date.now(); reject(s.reason ?? new Error('aborted')); }); });
    if (url.host === 'fapi.binance.com') return json(200, rows(100, limit), w.used > 0 ? { 'x-mbx-used-weight-1m': String(w.used) } : {});   /* Binance reports the minute's used weight in this header; the guard reads it */
    if (url.host === 'api.bybit.com') return json(200, { result: { list: [...rows(200, limit)].reverse().map((r) => r.map(String).concat(['1200'])) } });
    return json(200, { code: '0', data: [...rows(300, limit)].filter((r) => r[0] < bucket()).reverse().map((r) => [String(r[0]), String(r[1]), String(r[2]), String(r[3]), String(r[4]), '10', '10', '1200', '1']) });
  }
  if (url.host === 'stand-in.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const { getClosedCandles, fetchRibbonCandles, heldCandleVenue, clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { candleVenues } = await import('../lib/candleMarket.ts');
const { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const bn = () => w.calls.filter((c) => c.host === 'fapi.binance.com'), by = () => w.calls.filter((c) => c.host === 'api.bybit.com');
beforeEach(() => { w.binance = 'ok'; w.bybit = 'ok'; w.tf = '15m'; w.used = 0; w.hangs = []; w.calls = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
/** Spends the visitors' share of Binance futures: Binance says the minute's used weight is 1250 (over the visitors' 1200, under the jobs' 1800); the next visitor read is refused at once by the guard. */
async function spendVisitorShare(): Promise<void> {
  w.used = 1250; const url = 'https://fapi.binance.com/fapi/v1/klines?symbol=ETHUSDT&interval=1h&limit=1500';
  const r = await exchangeFetch(url, { cache: 'no-store', caller: 'visitor' }); await r.arrayBuffer();
  await assert.rejects(exchangeFetch(url, { cache: 'no-store', caller: 'visitor' }), /visitor share/, 'CONTROL: the visitors\' share is not spent at a used weight of 1250');
}

test('K1. the market comes from the coin list: Binance futures, Bybit linear, OKX for a listed coin; Bybit linear, OKX for PEPE, BONK and XAU', () => {
  for (const c of ['btc', 'eth', 'sol', 'gmt', 'mana']) assert.deepEqual([...candleVenues(c)], ['binance-futures', 'bybit', 'okx'], c);
  for (const c of ['pepe', 'bonk', 'xau']) assert.deepEqual([...candleVenues(c)], ['bybit', 'okx'], c);
});

test('K2. one coin, one timeframe: the marks, the alert pass, the series reader and the signal log name the same closed candles from one venue after ONE request', async () => {
  for (const [coin, tf, venue] of [['btc', '1h', 'binance-futures'], ['eth', '15m', 'binance-futures'], ['gmt', '1m', 'binance-futures'], ['pepe', '15m', 'bybit']] as const) {
    clearCandleCache(); _resetExchangeGuard(); w.calls = []; w.tf = tf;
    const visitor = await getClosedCandles({ coin, tf, limit: 300, nowMs: NOW, caller: 'visitor' });
    const job = await getClosedCandles({ coin, tf, limit: 300, nowMs: NOW, caller: 'job' });
    const series = await fetchRibbonCandles(coin, tf, NOW, 300, 'job');
    assert.ok(visitor && job, `${coin} ${tf}: no set`);
    assert.equal(visitor.venue, venue, `${coin} ${tf}: the marks' venue`); assert.equal(job.venue, venue, `${coin} ${tf}: the alert pass's venue`); assert.equal(heldCandleVenue(coin, tf, NOW), venue, `${coin} ${tf}: the venue the signal log stores`);
    assert.deepEqual(visitor.candles, job.candles, `${coin} ${tf}: the marks and the alert pass hold other candles`);
    const closedOfSeries = series.filter((c) => c.time + TFMS[tf] <= NOW); assert.deepEqual(closedOfSeries.slice(-job.candles.length), job.candles, `${coin} ${tf}: the series reader holds other closed candles`);
    assert.equal(w.calls.length, 1, `${coin} ${tf}: ${w.calls.length} upstream requests for one candle, expected ONE (${w.calls.map((c) => c.host).join(', ')})`);
    assert.equal(w.calls[0].host, venue === 'bybit' ? 'api.bybit.com' : 'fapi.binance.com', `${coin} ${tf}: the first request went to the wrong host`);
    assert.ok(job.candles.length >= 200, `CONTROL: only ${job.candles.length} candles`);
  }
});

test('K3. Binance futures refuses (429): the marks and the alert pass both read the same Bybit linear candles at once, and Binance is not asked again', async () => {
  w.binance = '429'; w.tf = '1h';
  const visitor = await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: NOW, caller: 'visitor' });
  const job = await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: NOW, caller: 'job' });
  assert.ok(visitor && job); assert.equal(visitor.venue, 'bybit'); assert.equal(job.venue, 'bybit');
  assert.deepEqual(visitor.candles, job.candles, 'the marks and the alert pass hold other candles after a refusal');
  assert.equal(bn().length, 1, `Binance futures was asked ${bn().length} times, a refused venue is asked once for one candle`); assert.ok(by().length >= 1 && by().length <= 2, `Bybit was asked ${by().length} times (one for the visitor's held answer, one for the jobs' set at most)`);
});

test('K4. the visitors\' share is spent: the visitor\'s read answers from Bybit at once; the alert pass on the same candle still reads Binance futures, with its own set; the visitor after it gets that set', async () => {
  await spendVisitorShare();
  w.calls = []; w.tf = '15m';
  const t0 = Date.now(); const visitor = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NOW, caller: 'visitor' }); const took = Date.now() - t0;
  assert.ok(visitor); assert.equal(visitor.venue, 'bybit', 'the visitor must be answered from Bybit linear'); assert.ok(took < 2_000, `the visitor waited ${took} ms: it must not wait for Binance`); assert.equal(bn().length, 0, 'a spent share must not send another request to Binance futures for a visitor');
  const job = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NOW, caller: 'job' });
  assert.ok(job); assert.equal(job.venue, 'binance-futures', 'the alert pass must still read Binance futures'); assert.equal(heldCandleVenue('btc', '15m', NOW), 'binance-futures', 'the visitor\'s Bybit answer replaced the jobs\' set');
  assert.equal(bn().length, 1); const again = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NOW, caller: 'visitor' });
  assert.ok(again); assert.equal(again.venue, 'binance-futures', 'the visitor read after the alert pass must be the alert pass\'s set'); assert.deepEqual(again.candles, job.candles); assert.equal(bn().length, 1, 'no second Binance request for the same candle');
});

test('K5. the alert pass reads first, then a visitor reads the same candle: the same set with no request, even with the visitors\' share spent', async () => {
  await spendVisitorShare(); w.calls = []; w.tf = '1h';
  const job = await getClosedCandles({ coin: 'eth', tf: '1h', limit: 300, nowMs: NOW, caller: 'job' });
  assert.ok(job); assert.equal(job.venue, 'binance-futures'); assert.equal(w.calls.length, 1);
  const visitor = await getClosedCandles({ coin: 'eth', tf: '1h', limit: 300, nowMs: NOW, caller: 'visitor' });
  assert.ok(visitor); assert.equal(visitor.venue, 'binance-futures', 'the visitor must read the alert pass\'s set'); assert.deepEqual(visitor.candles, job.candles); assert.equal(w.calls.length, 1, 'the visitor caused a request the set already answered');
});

test('K6. Binance futures hangs: a VISITOR\'s read answers from Bybit linear in about 6 s (#3795), never an empty answer', { timeout: 90_000 }, async () => {
  w.binance = 'hang'; w.tf = '1h'; const t0 = Date.now();
  const got = await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: NOW, caller: 'visitor' }); const took = Date.now() - t0;
  console.log(`[MKT3794] K6: Binance hangs, the visitor's read answered from ${got?.venue} after ${took} ms; the hanging request was cut at +${JSON.stringify(w.hangs.map((h) => (h.abortedAt == null ? null : h.abortedAt - h.at)))} ms`);
  assert.ok(got, 'an empty answer'); assert.equal(got.venue, 'bybit'); assert.ok(got.candles.length >= 200, `only ${got.candles.length} candles`); assert.ok(took >= 5_000 && took <= 7_500, `the visitor's read took ${took} ms: about 6 s was meant (the limit of a visitor's Binance read)`);
});

test('K6b. Binance futures hangs: a JOB\'s read (the alert pass) keeps its 9 s', { timeout: 90_000 }, async () => {
  w.binance = 'hang'; w.tf = '1h'; const t0 = Date.now();
  const got = await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: NOW, caller: 'job' }); const took = Date.now() - t0;
  console.log(`[MKT3794] K6b: Binance hangs, the job's read answered from ${got?.venue} after ${took} ms`);
  assert.ok(got, 'an empty answer'); assert.equal(got.venue, 'bybit'); assert.ok(took >= 8_000 && took <= 11_000, `the job's read took ${took} ms: 9 s was meant`);
});

/* ── K7: lib/chartLastPrice.ts over a stand-in for React's useSyncExternalStore (the real file, its import line cut) ── */
async function loadChartPrice() {
  const src = read('lib/chartLastPrice.ts').replace(/^import \{ useSyncExternalStore \} from 'react';\n/m, '');
  assert.ok(!src.includes("from 'react'"), 'CONTROL: the react import was not cut'); assert.ok(src.includes('useSyncExternalStore(subscribe, snapshot, () => null)'), 'CONTROL: the hook call moved');
  const dir = mkdtempSync(join(tmpdir(), 'lhq-chartprice-')); const f = join(dir, 'chartLastPrice.mts');
  writeFileSync(f, `const useSyncExternalStore = (_sub: unknown, snap: () => unknown, _server: unknown) => snap();\n${src}`);
  return await import(pathToFileURL(f).href) as { publishChartPrice: (coin: string, price: number) => void; useChartPrice: (coin: string, fallback: number) => number; CHART_PRICE_MAX_AGE_MS: number };
}
test('K7. the Arena\'s top price is the chart\'s last price: fresh and in the same unit; never the coin before; never stale; never a 1000x price', async () => {
  const m = await loadChartPrice(); const realNow = Date.now; let clock = 1_800_000_000_000; Date.now = () => clock;
  try {
    m.publishChartPrice('btc', 61_500.5); assert.equal(m.useChartPrice('btc', 61_400), 61_500.5, 'the chart\'s last price is not shown');
    assert.equal(m.useChartPrice('eth', 3_000), 3_000, 'after the coin changes the price of the coin before is shown'); assert.equal(m.useChartPrice('sol', 150), 150);
    m.publishChartPrice('eth', 3_010); assert.equal(m.useChartPrice('eth', 3_000), 3_010); assert.equal(m.useChartPrice('btc', 61_400), 61_400, 'the price of the coin before (eth) is shown for btc');
    clock += m.CHART_PRICE_MAX_AGE_MS + 1; assert.equal(m.useChartPrice('eth', 3_000), 3_000, 'a stale chart price is shown');
    clock += 1; m.publishChartPrice('pepe', 0.0000092); assert.equal(m.useChartPrice('pepe', 0.0000091), 0.0000092); m.publishChartPrice('pepe', 0.0092); assert.equal(m.useChartPrice('pepe', 0.0000091), 0.0000091, 'a 1000x contract price is shown as the price');
    m.publishChartPrice('btc', Number.NaN); m.publishChartPrice('btc', -5); m.publishChartPrice('btc', 0); assert.equal(m.useChartPrice('pepe', 0.0000091), 0.0000091);
  } finally { Date.now = realNow; }
});

test('K8. the signal log, the signal accuracy panel, the alert pass, its preview and the AI read read the shared set, not an exchange of their own', () => {
  for (const f of ['app/api/signals/track/route.ts', 'app/api/signal-accuracy/route.ts']) assert.ok(/getClosedCandles|fetchRibbonCandles/.test(read(f)), `${f} does not read the shared set`);
  assert.ok(!/fapi\.binance\.com|api\.bybit\.com|www\.okx\.com/.test(read('app/api/signals/track/route.ts')), 'the signal log still names an exchange of its own');
  for (const f of ['app/api/telegram/alert/route.ts', 'app/api/alerts/preview/route.ts']) assert.ok(/fetchRibbonCandles\(/.test(read(f)), `${f} does not read the shared set`);
  assert.ok(/fetchChartCandles|fetchRibbonCandles/.test(read('app/api/grok/route.ts')), 'the AI read does not read the shared set');
  assert.ok(read('lib/useEMAStrategy.ts').includes('candleVenues'), 'the marks and the strategy card do not take their venue order from lib/candleMarket.ts');
});
