/* QA, #3644 row 204 (the klines route): each visitor's share of Hyperliquid's weight, and the one window. The REAL route handler runs with real NextRequests; only the network is a stand-in (api.hyperliquid.xyz answers a candle snapshot and records every body it was sent) and the clock is Node's mocked Date. Every cell has its own symbol / interval / limit combination, so one cell's cache cannot answer for another.
 *   R1 one IP's Hyperliquid candle reads stop at 50 weight a minute with a plain 429 ("Rate limit exceeded"); a minute later the share is back
 *   R2 a visitor's refusal is never stored as the answer for everyone: a second IP asking the same key gets the candles; an IP over its share still gets a CACHED answer
 *   R3 not charged: a fresh cache entry, a held failure, a call already in flight for the same key
 *   R4 the window: start only and old -> 400 and nothing charged; start only and recent -> passes; end only with limit 1500 -> passes; start and end within 1,500 candles -> passes, over 1,500 -> 400; end before start -> 400; limit 1500 with no start or end passes
 *   R5 the charge is hlWeightOf of the body that was sent (read from the stand-in network), for two different windows
 *   R6 a read the guard refuses gives the visitor's charge back (the budget is full: three refused reads cost the visitor nothing)
 *   R7 a normal visitor's candles (Bybit, Binance, OKX) are never refused by the Hyperliquid budget or share, whatever those hold
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { after, afterEach, mock } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true };
     return next(specifier, context);
   }`));

const NOW = Date.UTC(2026, 9, 1, 0, 0, 0);
mock.timers.enable({ apis: ['Date'], now: NOW });
const tick = (ms: number) => mock.timers.tick(ms);

const net = { hlBodies: [] as string[], hlMode: 'ok' as 'ok' | number, other: 0, unexpected: [] as string[] };
const hlRows = (n = 5) => Array.from({ length: n }, (_, i) => ({ t: 1_700_000_000_000 + i * 60_000, T: 1_700_000_000_000 + (i + 1) * 60_000 - 1, s: 'BTC', i: '1m', o: '100', c: '100.5', h: '101', l: '99', v: '10', n: 7 }));
const BINANCE_BODY = Array.from({ length: 5 }, (_, i) => [1_700_000_000_000 + i * 60_000, '100', '101', '99', '100.5', '10']);
const BYBIT_BODY = { retCode: 0, result: { list: Array.from({ length: 5 }, (_, i) => [String(1_700_000_000_000 + (4 - i) * 60_000), '100', '101', '99', '100.5', '10']) } };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  await new Promise((r) => setImmediate(r));
  if (url.host === 'api.hyperliquid.xyz') { net.hlBodies.push(String(init?.body ?? '')); return net.hlMode === 'ok' ? Response.json(hlRows()) : new Response('refused', { status: net.hlMode }); }
  if (url.host === 'api.binance.com' || url.host === 'fapi.binance.com') { net.other++; return Response.json(BINANCE_BODY); }
  if (url.host === 'api.bybit.com') { net.other++; return Response.json(BYBIT_BODY); }
  if (url.host === 'www.okx.com') { net.other++; return Response.json({ code: '0', msg: '', data: Array.from({ length: 5 }, (_, i) => [String(1_700_000_000_000 + (4 - i) * 60_000), '100', '101', '99', '100.5', '10', '10', '1000', '1']) }); }
  net.unexpected.push(url.host); return new Response('[]', { status: 200 });
}) as typeof fetch;

const { GET } = await import('../app/api/market/klines/route.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore, exchangeFetch, hlWeightOf } = await import('../lib/exchangeGuard.ts');
_setExchangeBreakerStore(null);
const savedRuntime = process.env.NEXT_RUNTIME;
afterEach(() => { _resetApiHealthQueue(); _resetExchangeGuard(); net.hlMode = 'ok'; if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; });
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); _setExchangeBreakerStore(undefined); });

const call = async (ip: string, qs: string) => {
  const r = await GET(new NextRequest(`https://qa.invalid/api/market/klines?${qs}`, { headers: { 'cf-connecting-ip': ip } }));
  let body: unknown = null; try { body = await r.json(); } catch { /* not json */ }
  return { status: r.status, body: body as { error?: string } | unknown[] | null };
};
const hlq = (limit: number, extra = '', sym = 'BTC', iv = '1m') => `source=hyperliquid&symbol=${sym}&interval=${iv}&limit=${limit}${extra}`;
/* limit is snapped to a bucket (1, 5, 25, ...), so a read of limit 5 is a 7-candle window; a distinct key is a distinct symbol / interval */
const SYMS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'HYPE', 'NEAR', 'SUI', 'DOGE', 'AVAX', 'LINK', 'ADA', 'DOT', 'ATOM', 'WIF', 'LTC', 'BCH', 'TRX', 'XLM', 'ETC', 'FIL', 'ARB', 'OP', 'APT', 'SEI', 'INJ', 'TIA', 'AAVE'];
const hlk = (i: number) => hlq(5, '', SYMS[i % SYMS.length], i >= SYMS.length ? '5m' : '1m');
const W = (limit: number) => hlWeightOf(JSON.stringify({ type: 'candleSnapshot', req: { coin: 'BTC', interval: '1m', startTime: 0, endTime: (limit + 2) * 60_000 } }));

test('CONTROL. the stand-in answers a Hyperliquid read and the share is 50 weight (a read of 3 candles costs 21)', async () => {
  const a = await call('203.0.113.1', hlk(3)); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(net.hlBodies.length, 1, 'CONTROL: the stand-in saw one request');
  assert.equal(hlWeightOf(net.hlBodies[0]), 21, 'CONTROL: the body weighs 21'); assert.equal(net.unexpected.length, 0, `unexpected hosts: ${net.unexpected.join(',')}`);
});

test('R1. one IP stops at 50 weight a minute with a plain 429, and the share comes back after a minute', async () => {
  const ip = '203.0.113.11'; const r = [await call(ip, hlk(4)), await call(ip, hlk(5)), await call(ip, hlk(6))];
  assert.deepEqual(r.map((x) => x.status), [200, 200, 429], 'two reads of 21 fit in 50, the third does not');
  assert.deepEqual(r[2].body, { error: 'Rate limit exceeded' }, 'the route\'s existing plain 429 answer');
  tick(61_000); assert.equal((await call(ip, hlk(7))).status, 200, 'a minute later the share is back');
});

test('R2. a visitor\'s refusal is never the answer for everyone; an over-share visitor is still served what is cached', async () => {
  const a = '203.0.113.21', b = '203.0.113.22'; await call(a, hlk(8)); await call(a, hlk(9));
  const refused = await call(a, hlk(10)); assert.equal(refused.status, 429, 'CONTROL: IP a is over its share on this key');
  const other = await call(b, hlk(10)); assert.equal(other.status, 200, 'a second IP asking the SAME key is not refused'); assert.ok(Array.isArray(other.body) && other.body.length > 0, 'and gets candles');
  const again = await call(a, hlk(10)); assert.equal(again.status, 200, 'now the key is cached: IP a, still over its share, is served the cached answer at no cost');
});

test('R3. a cached answer, a held failure and a call already in flight cost nothing', async () => {
  const ip = '203.0.113.31';
  for (let i = 0; i < 6; i++) assert.equal((await call(ip, hlk(11))).status, 200, 'the same key six times: one charge of 21');
  assert.equal((await call(ip, hlk(12))).status, 200, 'a second distinct key: 42 of 50, still passes');
  assert.equal((await call(ip, hlk(13))).status, 429, 'CONTROL: a third distinct key is over the share (so the six repeats were not charged)');
  const ip2 = '203.0.113.32'; net.hlMode = 500; const f1 = await call(ip2, hlk(14)); assert.notEqual(f1.status, 200, 'CONTROL: a failing read is a failure');
  for (let i = 0; i < 4; i++) await call(ip2, hlk(14));   // held for 30 s: not sent, not charged
  net.hlMode = 'ok'; assert.equal((await call(ip2, hlk(15))).status, 200, 'after the held failure the IP can still make a read (the repeats were free)');
  const ip3 = '203.0.113.33'; const pair = await Promise.all([call(ip3, hlk(16)), call(ip3, hlk(16))]); assert.deepEqual(pair.map((x) => x.status), [200, 200], 'two calls for one key at once');
  assert.equal((await call(ip3, hlk(17))).status, 200, 'one charge for the pair (21) + one more (42): passes'); assert.equal((await call(ip3, hlk(18))).status, 429, 'CONTROL: the next is over, so the pair was charged once, not twice');
});

test('R4. the window: one window feeds the cap, the charge and the request', async () => {
  const min = 60_000; const now = Date.now();
  const sentAt = net.hlBodies.length; const old = await call('203.0.113.41', hlq(5, '&start=1')); assert.equal(old.status, 400, 'start only and old (more than 1,500 candles ago)'); assert.equal(net.hlBodies.length, sentAt, 'nothing sent');
  for (const [i, n] of [[1, 1], [2, 2]] as const) assert.equal((await call('203.0.113.41', hlq(19 + i))).status, 200, `nothing was charged by the 400: read ${n} of 2 passes`);
  const recent = await call('203.0.113.42', hlq(5, `&start=${now - 1000 * min}`)); assert.equal(recent.status, 200, 'start only, 1,000 candles back: passes');
  assert.equal(hlWeightOf(net.hlBodies.at(-1)), 37, 'and its request is the 1,000-candle window (37)');
  const endOnly = await call('203.0.113.43', hlq(1500, `&end=${now}`)); assert.equal(endOnly.status, 200, 'end only with limit 1500 passes'); const noEnd = await call('203.0.113.44', hlq(1500)); assert.equal(noEnd.status, 200, 'limit 1500 with no start or end passes');
  assert.equal((await call('203.0.113.45', hlq(5, `&start=${now - 1500 * min}&end=${now}`))).status, 200, 'start and end exactly 1,500 candles apart');
  assert.equal((await call('203.0.113.46', hlq(5, `&start=${now - 1501 * min}&end=${now}`))).status, 400, 'over 1,500');
  assert.equal((await call('203.0.113.47', hlq(5, `&start=${now}&end=${now - min}`))).status, 400, 'end before start'); assert.equal((await call('203.0.113.47', hlq(5, `&start=${now}&end=${now}`))).status, 400, 'end at the start');
});

test('R5. the visitor is charged hlWeightOf of the body that was sent', async () => {
  const ip = '203.0.113.51'; const before = net.hlBodies.length; const now = Date.now();
  assert.equal((await call(ip, hlq(5, `&start=${now - 1002 * 60_000}`))).status, 200); const w = hlWeightOf(net.hlBodies[before]); assert.equal(w, 37);
  assert.equal((await call(ip, hlq(5, `&start=${now - 1101 * 60_000}`))).status, 429, `${w} + ${hlWeightOf(JSON.stringify({ type: 'candleSnapshot', req: { interval: '1m', startTime: 0, endTime: 1100 * 60_000 } }))} is over 50: the second 1,000-candle read is refused`);
  const ip2 = '203.0.113.52'; assert.equal((await call(ip2, hlk(30))).status, 200); assert.equal(hlWeightOf(net.hlBodies.at(-1)), W(5)); assert.equal((await call(ip2, hlk(31))).status, 200, '21 + 21'); assert.equal((await call(ip2, hlk(32))).status, 429, 'a third small read is over 50 (63)');
});

test('R6. a read the guard refuses gives the visitor\'s charge back', { timeout: 30_000 }, async () => {
  process.env.NEXT_RUNTIME = 'nodejs'; const ip = '203.0.113.61';
  for (let i = 0; i < 15; i++) await exchangeFetch('https://api.hyperliquid.xyz/info', { method: 'POST', body: JSON.stringify({ type: 'metaAndAssetCtxs' }) });   // the shared budget is spent (300)
  const sentBefore = net.hlBodies.length;
  const refused = await Promise.all([call(ip, hlk(33)), call(ip, hlk(34)), call(ip, hlk(35))]);
  assert.ok(refused.every((x) => x.status !== 200), `CONTROL: the guard refused all three: ${refused.map((x) => x.status).join(',')}`); assert.equal(net.hlBodies.length, sentBefore, 'CONTROL: none left');
  delete process.env.NEXT_RUNTIME; _resetExchangeGuard();
  assert.equal((await call(ip, hlk(36))).status, 200, 'three refused reads cost the visitor nothing: the share is whole'); assert.equal((await call(ip, hlk(37))).status, 200, 'and a second read passes'); assert.equal((await call(ip, hlk(38))).status, 429, 'CONTROL: the share still counts real reads');
});

test('R7. a normal visitor\'s candles are never refused by the Hyperliquid budget or share', async () => {
  process.env.NEXT_RUNTIME = 'nodejs'; const ip = '203.0.113.71';
  for (let i = 0; i < 15; i++) await exchangeFetch('https://api.hyperliquid.xyz/info', { method: 'POST', body: JSON.stringify({ type: 'metaAndAssetCtxs' }) });
  await call(ip, hlk(40)); await call(ip, hlk(41)); assert.equal((await call(ip, hlk(42))).status === 200, false, 'CONTROL: this IP has used up the Hyperliquid share and the budget is spent');
  const reads: Array<[string, string, string]> = [['bybit', 'BTCUSDT', '15'], ['bybit', 'BTCUSDT', '60'], ['bybit', 'BTCUSDT', '240'], ['bybit', 'BTCUSDT', 'D'], ['binance', 'BTCUSDT', '15m'], ['binance', 'BTCUSDT', '1h'], ['binance', 'BTCUSDT', '4h'], ['binance', 'BTCUSDT', '1d'], ['binance-futures', 'BTCUSDT', '15m'], ['binance-futures', 'BTCUSDT', '1h'], ['okx', 'BTC-USDT-SWAP', '15m'], ['okx', 'BTC-USDT-SWAP', '1H']];
  const out: number[] = []; for (const [src, sym, iv] of reads) out.push((await call(ip, `source=${src}&symbol=${sym}&interval=${iv}&limit=100`)).status);
  assert.ok(out.every((s) => s === 200), `a read from another venue was refused while the Hyperliquid budget was spent: ${out.join(',')}`);
});
