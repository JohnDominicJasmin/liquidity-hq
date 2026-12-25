/* QA (owner's list 2026-12-25, item 2): candles:long-read MUST BE ABLE TO BECOME OK AGAIN. lib/ribbonCandles.ts reports the source 'candles:long-read' as not ok when the first venue gives no long read and the next venue does (the held set is replaced by the next venue's);
 * nothing ever reports it ok, so the health row stays red until the next deploy. The REAL lib/ribbonCandles.ts and lib/apiHealth.ts run with the exchanges and the database stood in (the stand-in records the rows the health writer sends). The clock the writer's throttle reads is moved by hand.
 *   L1  failure, success, failure: a fallback to the next venue is reported not ok; a later long read served by the first venue (the same operation, succeeding) is reported OK; a further fallback is reported not ok again: [false, true, false]
 *   L2  the long read served by the first venue in a LATER candle (nothing held, a fresh long read) after a fallback also reports OK
 *   L3  no report is made for a long read that was fine all along (a healthy row is not rewritten by every read: the writer's own throttle decides, so at most one ok row per 30 s; here the rows are counted for ONE successful long read: at most one) */
import test, { after, beforeEach } from 'node:test';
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

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const TF = 900_000;                                   // 15m
const BUCKET = Math.floor(Date.UTC(2026, 11, 24, 12, 7, 0) / TF) * TF;
const LAST_CLOSED = BUCKET - TF;                      // the open time of the newest closed bar
const AT = (secondsInto: number) => BUCKET + secondsInto * 1000;

type Mode = 'ok' | 'stale' | 'empty' | '418' | '429' | 'longEmpty';
const w = { binance: 'ok' as Mode, bybit: 'ok' as Mode, okx: 'ok' as Mode, calls: [] as Array<{ host: string; symbol: string; interval: string; limit: number }>, posts: [] as Array<Record<string, unknown>[]>, missing: new Set<string>(), unknownError: false };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** closed bars ending at `lastTime`, `forming` = also the bar of the current bucket (the venue has rolled over) */
function times(count: number, lastTime: number): number[] { return Array.from({ length: count }, (_, i) => lastTime - (count - 1 - i) * TF); }
function barsFor(mode: Mode, limit: number): number[] {
  const rolled = mode !== 'stale';
  const last = rolled ? BUCKET : LAST_CLOSED;                      // a stale venue's newest bar is the one that should have closed: it has not rolled over to the new forming bar
  return times(Math.min(limit, 1200), last);
}
const health: Array<Record<string, unknown>> = [];
const row = (t: number) => [t, '100', '110', '90', '105', '12'];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    const limit = Number(url.searchParams.get('limit') ?? 0);
    const host = url.host;
    w.calls.push({ host, symbol: url.searchParams.get('symbol') ?? url.searchParams.get('instId') ?? '', interval: url.searchParams.get('interval') ?? url.searchParams.get('bar') ?? '', limit });
    const mode = host === 'fapi.binance.com' ? w.binance : host === 'api.bybit.com' ? w.bybit : w.okx;
    if (mode === '418') return json(418, { code: -1003, msg: 'banned' });
    if (mode === '429') return json(429, { retCode: 10006, retMsg: 'rate limit' }, { 'retry-after': '1' });
    if (mode === 'empty' || (mode === 'longEmpty' && limit >= 1000)) return host === 'www.okx.com' ? json(200, { code: '0', data: [] }) : host === 'api.bybit.com' ? json(200, { result: { list: [] } }) : json(200, []);
    const ts = barsFor(mode, limit);
    if (host === 'fapi.binance.com') return json(200, ts.map(row));
    if (host === 'api.bybit.com') return json(200, { result: { list: [...ts].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '1200']) } });
    return json(200, { code: '0', data: [...ts.filter((t) => t < BUCKET)].reverse().map((t) => [String(t), '100', '110', '90', '105', '12', '12', '1200', '1']) });
  }
  if (url.host === 'stand-in.invalid') {
    if (req.method === 'POST' && url.pathname.endsWith('_alert_fires')) {
      const rows = JSON.parse(await req.text()) as Record<string, unknown>[];
      w.posts.push(rows);
      const gone = [...w.missing].filter((c) => rows.some((r) => c in r));
      if (w.unknownError) return json(400, { code: 'PGRST204', message: "Could not find the 'zzz_not_ours' column of 'lhq_dev_alert_fires' in the schema cache" });
      if (gone.length) return json(400, { code: 'PGRST204', message: `Could not find the '${gone[0]}' column of 'lhq_dev_alert_fires' in the schema cache` });
      return new Response(null, { status: 201 });
    }
    if (req.method === 'POST' && req.url.includes('/rpc/')) { try { const body = JSON.parse(await req.text()) as { p_rows?: Array<Record<string, unknown>> }; for (const r of body.p_rows ?? []) health.push(r); } catch { /* not a health write */ } return new Response(null, { status: 204 }); }
    if (req.method === 'GET') return json(200, []);
    return new Response(null, { status: 204 });
  }
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const realFetch = fetch;   // (the stand-in above)
after(() => { /* the process ends with the file */ void realFetch; });

const { getClosedCandles, fetchRibbonCandles, clearCandleCache, BASE_SET_LIMIT, LONG_SET_LIMIT, BAR_RETRY_MS } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { _resetApiHealthWriteState, _resetApiHealthQueue } = await import('../lib/apiHealth.ts');

beforeEach(() => {
  w.binance = 'ok'; w.bybit = 'ok'; w.okx = 'ok'; w.calls = []; w.posts = []; w.missing = new Set(); w.unknownError = false;
  clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); _resetApiHealthWriteState(); _resetApiHealthQueue(); health.length = 0;
});
const to = (host: string) => w.calls.filter((c) => c.host === host);


const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset; after(() => { Date.now = realNow; });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** what the health writer sent for this source, in order, as ok flags (the writer batches for 1 s: wait for it) */
const longRead = async () => { await sleep(1250); return health.filter((r) => r.source === 'candles:long-read').map((r) => r.ok); };
const NEXT = AT(300);

test('L1. a fallback is reported not ok, the same long read served by the first venue later is reported ok, a further fallback not ok again', async () => {
  /* 1: a short set from Binance, then Binance gives no long read and Bybit does: reported not ok */
  await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NEXT });
  w.binance = 'longEmpty'; const f1 = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: NEXT });
  assert.equal(f1!.venue, 'bybit', 'set-up: the long read was expected from the next venue');
  assert.deepEqual(await longRead(), [false], 'the fallback to the next venue must be reported once, not ok');
  /* 2: the same operation, now served by the first venue: reported ok */
  offset += 40_000; w.binance = 'ok';
  await getClosedCandles({ coin: 'eth', tf: '15m', limit: 300, nowMs: NEXT });
  const s = await getClosedCandles({ coin: 'eth', tf: '15m', limit: 1000, nowMs: NEXT });
  assert.equal(s!.venue, 'binance-futures', 'set-up: the long read was expected from the first venue');
  assert.deepEqual(await longRead(), [false, true], 'a long read served by the first venue after a fallback must report ok: the row can only turn green by being told so');
  /* 3: a further fallback: not ok again */
  offset += 40_000; w.binance = 'longEmpty';
  await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: NEXT }).catch(() => null);
  w.binance = 'ok'; await getClosedCandles({ coin: 'sol', tf: '15m', limit: 300, nowMs: NEXT + 1 }).catch(() => null);
  w.binance = 'longEmpty'; await getClosedCandles({ coin: 'sol', tf: '15m', limit: 1000, nowMs: NEXT + 2 }).catch(() => null);
  const rows = await longRead();
  assert.deepEqual(rows, [false, true, false], 'a further fallback must report not ok again; the rows were ' + JSON.stringify(rows));
});

test('L2. a fresh long read served by the first venue in a later candle, after a fallback, reports ok', async () => {
  await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NEXT });
  w.binance = 'longEmpty'; await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: NEXT });
  assert.deepEqual(await longRead(), [false]);
  offset += 40_000; w.binance = 'ok';
  const later = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: NEXT + TF });   /* the next candle: nothing held, a fresh long read */
  assert.equal(later!.venue, 'binance-futures'); assert.ok(later!.candles.length > 900, 'set-up: a long set from the first venue');
  const rows = await longRead();
  assert.deepEqual(rows, [false, true], 'a long read served by the first venue after a fallback must report ok; the rows were ' + JSON.stringify(rows));
});

test('L3. a long read that was fine all along writes at most one ok row', async () => {
  await getClosedCandles({ coin: 'btc', tf: '15m', limit: 300, nowMs: NEXT });
  const a = await getClosedCandles({ coin: 'btc', tf: '15m', limit: 1000, nowMs: NEXT });
  assert.equal(a!.venue, 'binance-futures');
  const rows = await longRead();
  assert.ok(rows.length <= 1 && rows.every((x) => x === true), 'a healthy long read must not report a failure and at most one ok row; the rows were ' + JSON.stringify(rows));
});
