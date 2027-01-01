/* QA, row 349 (the shared reads): the REAL lib/binancePremiumIndex.ts and lib/takerKlines.ts run over the REAL guard and a stood-in fetch. Expected ages and sizes are written out (60 s = 60_000, 15 min = 900_000), never read from a constant.
 *   P1 two readers within 60 s: ONE request, the same rows; a reader at exactly 60 s asks again
 *   P2 readers that arrive while a read is in flight share it: one request
 *   P3 a failed read (every host refuses, or answers an empty list) is not held: the next reader asks again
 *   P4 the hosts are asked in order fapi, fapi1, fapi2, and the first non-empty answer is the rows, unchanged
 *   K1 takerKlines: the second call in the same candle makes no request and returns the same rows; the buy and sell volumes are field 9 and field 5 minus field 9
 *   K2 the first call after the candle closes asks again
 *   K3 a read that lacks the newest closed bar, or lacks the forming bar, is used once and not held
 *   K4 a caller that needs more candles than are held asks again; one that needs the same or fewer does not
 *   K5 a refused read returns its HTTP status and is not held; the request is the futures klines URL with the symbol, interval and limit
 *   K6 the request is cut after callMs: a read that never answers ends in about that time with an abort, never hangs
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { afterEach, beforeEach, mock } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const T0 = Date.UTC(2026, 11, 31, 12, 0, 0);
mock.timers.enable({ apis: ['Date'], now: T0 });

const guard = await import('../lib/exchangeGuard.ts');
const { readBinancePremiumIndex, PREMIUM_INDEX_AGE_MS } = await import('../lib/binancePremiumIndex.ts');
const { takerKlines, clearTakerKlines } = await import('../lib/takerKlines.ts');

/* ── stand-in network ── */
type Reply = { status?: number; body?: unknown; never?: boolean; gate?: Promise<void> };
const net = { urls: [] as string[], signals: [] as Array<AbortSignal | null | undefined>, reply: (_url: string, _n: number): Reply => ({ body: [] }) };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  net.urls.push(url); net.signals.push(init?.signal);
  const r = net.reply(url, net.urls.length);
  if (r.gate) await r.gate;
  if (r.never) await new Promise<never>((_, reject) => { const s = init?.signal; if (s) { if (s.aborted) reject(s.reason); s.addEventListener('abort', () => reject(s.reason)); } });
  return new Response(JSON.stringify(r.body ?? []), { status: r.status ?? 200 });
}) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });

let run = 0;
/** Every test starts in its own hour, so a read held by an earlier test is older than any age under test. */
beforeEach(() => { run++; mock.timers.setTime(T0 + run * 3_600_000); guard._setExchangeBreakerStore(null); guard._resetExchangeGuard(); clearTakerKlines(); net.urls = []; net.signals = []; net.reply = () => ({ body: [] }); });
afterEach(() => { guard._resetExchangeGuard(); guard._setExchangeBreakerStore(undefined); });
const tick = (ms: number) => mock.timers.tick(ms);

const ROWS = [{ symbol: 'BTCUSDT', lastFundingRate: '0.0001', nextFundingTime: 1_800_000_000_000 }, { symbol: 'ETHUSDT', lastFundingRate: '-0.0002', nextFundingTime: 1_800_000_000_000 }];

test('P1. two readers within 60 s share one request; at 60 s the next reader asks again', async () => {
  assert.equal(PREMIUM_INDEX_AGE_MS, 60_000);
  net.reply = () => ({ body: ROWS });
  const a = await readBinancePremiumIndex(); assert.equal(net.urls.length, 1); assert.deepEqual(a, ROWS, 'the rows are Binance\'s, unchanged');
  tick(10_000); const b = await readBinancePremiumIndex(); assert.equal(net.urls.length, 1, 'a second reader 10 s later asked again'); assert.deepEqual(b, ROWS);
  tick(49_999); await readBinancePremiumIndex(); assert.equal(net.urls.length, 1, 'a reader at 59.999 s asked again');
  tick(1); await readBinancePremiumIndex(); assert.equal(net.urls.length, 2, 'a reader at 60 s did not ask again');
});

test('P2. readers that arrive while a read is in flight share it', async () => {
  let open!: () => void; const gate = new Promise<void>((r) => { open = r; });
  net.reply = () => ({ body: ROWS, gate });
  const first = readBinancePremiumIndex(); const second = readBinancePremiumIndex(); const third = readBinancePremiumIndex();
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); assert.equal(net.urls.length, 1, 'three readers made more than one request');
  open(); const all = await Promise.all([first, second, third]); assert.equal(net.urls.length, 1); for (const rows of all) assert.deepEqual(rows, ROWS);
});

test('P3. a failed read is not held', async () => {
  net.reply = () => ({ status: 500, body: {} });
  await assert.rejects(() => readBinancePremiumIndex(), /binance premiumIndex unavailable/); assert.equal(net.urls.length, 3, 'all three hosts are asked before it fails');
  net.reply = () => ({ body: [] });
  await assert.rejects(() => readBinancePremiumIndex(), /binance premiumIndex unavailable/, 'an empty list is a failed read'); assert.equal(net.urls.length, 6, 'the second reader did not ask again after a failure');
  net.reply = () => ({ body: ROWS });
  assert.deepEqual(await readBinancePremiumIndex(), ROWS); assert.equal(net.urls.length, 7, 'the failure was held: the next reader did not ask');
});

test('P4. the hosts are asked in order and the first non-empty answer is the rows', async () => {
  net.reply = (url) => url.startsWith('https://fapi.binance.com/') ? { status: 500, body: {} } : url.startsWith('https://fapi1.binance.com/') ? { body: [] } : { body: ROWS };
  assert.deepEqual(await readBinancePremiumIndex(), ROWS);
  assert.deepEqual(net.urls, ['https://fapi.binance.com/fapi/v1/premiumIndex', 'https://fapi1.binance.com/fapi/v1/premiumIndex', 'https://fapi2.binance.com/fapi/v1/premiumIndex']);
});

/* ── takerKlines ── */
const TF = '15m', TF_MS15 = 900_000, SYM = 'BTCUSDT';
const NOW = T0 + 40 * 60_000 + 7_000;                      // 12:40:07, inside the 12:30 candle
const BUCKET = Math.floor(NOW / TF_MS15) * TF_MS15;        // 12:30:00
/** A klines row: open time, whole volume (field 5), taker buy volume (field 9). */
const kl = (open: number, vol: number, buy: number) => [open, '1', '1', '1', '1', String(vol), 0, '0', 0, String(buy), '0', '0'];
/** `n` candles ending at the one that opens at `lastOpen`. */
const klines = (lastOpen: number, n: number) => Array.from({ length: n }, (_, i) => kl(lastOpen - (n - 1 - i) * TF_MS15, 10 + i, 4 + i));

test('K1. the second call in the same candle makes no request; buy is field 9, sell is field 5 minus field 9', async () => {
  net.reply = () => ({ body: klines(BUCKET, 5) });
  const a = await takerKlines(SYM, TF, 5, 5_000, NOW); assert.equal(net.urls.length, 1); assert.ok(a instanceof Map);
  assert.equal(a.size, 5); assert.deepEqual(a.get(BUCKET), { buy: 8, sell: 6 }, 'the forming bar: vol 14, buy 8'); assert.deepEqual(a.get(BUCKET - 4 * TF_MS15), { buy: 4, sell: 6 });
  const b = await takerKlines(SYM, TF, 5, 5_000, NOW + 60_000); assert.equal(net.urls.length, 1, 'a call a minute later in the same candle asked again'); assert.equal(b, a, 'the held rows are returned');
  await takerKlines(SYM, TF, 5, 5_000, BUCKET + TF_MS15 - 1); assert.equal(net.urls.length, 1, 'the last millisecond of the candle asked again');
  await takerKlines('ETHUSDT', TF, 5, 5_000, NOW); assert.equal(net.urls.length, 2, 'another symbol is another read'); await takerKlines(SYM, '1h', 5, 5_000, NOW); assert.equal(net.urls.length, 3, 'another timeframe is another read');
});

test('K2. the first call after the candle closes asks again', async () => {
  net.reply = () => ({ body: klines(BUCKET, 5) });
  await takerKlines(SYM, TF, 5, 5_000, NOW); assert.equal(net.urls.length, 1);
  net.reply = () => ({ body: klines(BUCKET + TF_MS15, 5) });
  const next = await takerKlines(SYM, TF, 5, 5_000, BUCKET + TF_MS15); assert.equal(net.urls.length, 2, 'the new candle did not ask again'); assert.ok(next instanceof Map && next.has(BUCKET + TF_MS15));
  await takerKlines(SYM, TF, 5, 5_000, BUCKET + TF_MS15 + 30_000); assert.equal(net.urls.length, 2, 'the new candle\'s read was not held');
});

test('K3. a read that lacks the newest closed bar, or the forming bar, is used once and not held', async () => {
  net.reply = () => ({ body: klines(BUCKET - TF_MS15, 5) });                       // made before Binance rolled over: the forming bar is missing
  const a = await takerKlines(SYM, TF, 5, 5_000, NOW); assert.ok(a instanceof Map); assert.equal(a.size, 5); assert.equal(net.urls.length, 1);
  await takerKlines(SYM, TF, 5, 5_000, NOW + 1_000); assert.equal(net.urls.length, 2, 'a read without the forming bar was held');
  net.reply = () => ({ body: [...klines(BUCKET - 2 * TF_MS15, 4), ...klines(BUCKET, 1)] });   // the newest closed bar (BUCKET - 15 min) is missing
  await takerKlines(SYM, TF, 5, 5_000, NOW); assert.equal(net.urls.length, 3); await takerKlines(SYM, TF, 5, 5_000, NOW + 1_000); assert.equal(net.urls.length, 4, 'a read without the newest closed bar was held');
  net.reply = () => ({ body: klines(BUCKET, 5) });
  await takerKlines(SYM, TF, 5, 5_000, NOW); assert.equal(net.urls.length, 5); await takerKlines(SYM, TF, 5, 5_000, NOW + 1_000); assert.equal(net.urls.length, 5, 'a complete read was not held');
});

test('K4. a caller that needs more candles than are held asks again; one that needs the same or fewer does not', async () => {
  net.reply = () => ({ body: klines(BUCKET, 20) });
  await takerKlines(SYM, TF, 20, 5_000, NOW); assert.equal(net.urls.length, 1);
  await takerKlines(SYM, TF, 20, 5_000, NOW); assert.equal(net.urls.length, 1, 'the same limit asked again'); await takerKlines(SYM, TF, 10, 5_000, NOW); assert.equal(net.urls.length, 1, 'a smaller limit asked again');
  net.reply = () => ({ body: klines(BUCKET, 40) });
  const more = await takerKlines(SYM, TF, 40, 5_000, NOW); assert.equal(net.urls.length, 2, 'a larger limit was served from fewer rows'); assert.ok(more instanceof Map && more.size === 40);
  await takerKlines(SYM, TF, 30, 5_000, NOW); assert.equal(net.urls.length, 2, 'the larger read was not kept for the smaller ask');
});

test('K5. a refused read returns its status and is not held; the request names symbol, interval and limit', async () => {
  net.reply = () => ({ status: 500, body: {} });
  assert.equal(await takerKlines(SYM, TF, 7, 5_000, NOW), 500); assert.equal(net.urls[0], 'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=15m&limit=7');
  net.reply = () => ({ body: klines(BUCKET, 7) });
  const ok = await takerKlines(SYM, TF, 7, 5_000, NOW); assert.equal(net.urls.length, 2, 'a failure was held'); assert.ok(ok instanceof Map); assert.equal(ok.size, 7);
  assert.equal(await takerKlines(SYM, TF, 7, 5_000, NOW), ok, 'the good read is held');
});

test('K6. the request is cut after callMs', { timeout: 10_000 }, async () => {
  net.reply = () => ({ never: true });
  const t0 = performance.now();
  await assert.rejects(() => takerKlines(SYM, TF, 5, 60, NOW), (e: Error) => /abort|timeout|timed out/i.test(`${e.name} ${e.message}`), 'a read that never answers must end in an abort');
  const took = performance.now() - t0; assert.ok(took >= 30 && took < 3_000, `it ended after ${Math.round(took)} ms (callMs was 60)`);
  assert.equal(net.signals.length, 1); assert.ok(net.signals[0], 'no signal on the request');
});
