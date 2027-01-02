import test, { after, afterEach, mock } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

/* QA, row 374 (PM, 1 Jan 2027): THE TAKER SPLIT MUST SURVIVE THE KLINES ROUTE. On the dev site CVD absorption said "Needs Binance taker data." for BTC 1h. Since row 366 the klines route answers a closed Binance futures read with SIX fields
 * (time, open, high, low, close, volume) from the shared candle set, and fetchTakerMap reads field 9 (taker buy base volume): every row gave NaN, the map stayed empty, the strategy answered "needs taker data". Every test was green because the
 * stand-ins handed the browser full 12-field rows, not what the route really returns.
 * WHAT RUNS: the REAL route handler (app/api/market/klines/route.ts) with real NextRequests, the REAL fetchTakerMap (lib/strategies/liveInputs.ts) calling it the way the hook does, the REAL detector (lib/strategies/cvdAbsorption.ts). ONLY THE
 * EXCHANGE IS A STAND-IN: fapi.binance.com answers in Binance's own 12-field shape, the way the real exchange does (field 9 is the taker buy base volume). The venue's numbers are worked out here from the time of each candle, not read back from the code.
 *   T1  BTC 15m, T2  BTC 1h, T3  BTC 4h: through the route, fetchTakerMap gives a taker entry for EVERY closed candle the route returned, with the venue's own buy volume and sell = volume - buy
 *   T4  the detector fed that map does not answer "needs taker data" (and the same detector with no map does: the control that the flag fires)
 *   T5  CONTROL: the stand-in exchange itself sends 12 fields with the split, so a missing split is lost between the exchange and the browser, not never sent
 *   T6  a taker=1 read that Binance refuses stays refused: fetchTakerMap gives nothing (never a map of zeros), the route does not answer 200, and Bybit (no split) is never asked. The Bybit stand-in answers, so a fallback WOULD show
 *   T7  the same read without taker=1 still comes from the shared candle set in its 6 fields, and the taker=1 read of the same candles has the full 12
 * A run that reaches the real network cannot pass: the fetch stand-in is checked before every test. */
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) { if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true }; return next(specifier, context); }`));
const BOUNDARY = Date.UTC(2026, 11, 31, 12, 0, 0);   // a multiple of 4 h, so a boundary for every timeframe below
const IVS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 };
mock.timers.enable({ apis: ['Date'], now: BOUNDARY + 30_000 });
/** what the venue shows for the candle that opens at t: one number per field, from the time alone */
const volOf = (t: number, iv: number) => 10 + ((t / iv) % 5);
const buyOf = (t: number, iv: number) => volOf(t, iv) * (0.3 + 0.1 * ((t / iv) % 5));
const closeOf = (t: number, iv: number) => 100 + 5 * Math.sin(t / iv / 9) + ((t / iv) % 3) * 0.2;
const venueRows = (iv: number, limit: number) => {
  const newest = Math.floor(Date.now() / iv) * iv;   // the venue's newest bar is the one still forming
  return Array.from({ length: limit }, (_, k) => {
    const t = newest - (limit - 1 - k) * iv; const o = closeOf(t - iv, iv), c = closeOf(t, iv);
    return [t, String(o), String(Math.max(o, c) + 0.5), String(Math.min(o, c) - 0.5), String(c), String(volOf(t, iv)), t + iv - 1, String(volOf(t, iv) * c), 100, String(buyOf(t, iv)), String(buyOf(t, iv) * c), '0'];
  });
};
const realFetch = globalThis.fetch;
const net = { hosts: [] as string[], exchangeFieldCounts: [] as number[], binanceRefuse: false };
let ip = 0;
let GET: (req: NextRequest) => Promise<Response>;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const raw = input instanceof Request ? input.url : String(input);
  await new Promise((r) => setImmediate(r));
  if (raw.startsWith('/api/')) return GET(new NextRequest(`https://qa.invalid${raw}`, { headers: { 'cf-connecting-ip': `198.51.100.${(ip++ % 250) + 1}-${ip}` } }));   // the page's own origin: the real route
  const url = new URL(raw); net.hosts.push(url.host);
  if (url.host === 'fapi.binance.com' && /\/klines$/.test(url.pathname)) {
    if (net.binanceRefuse) return new Response('banned', { status: 418 });
    const iv = IVS[url.searchParams.get('interval') ?? ''] ?? 3_600_000; const rows = venueRows(iv, Math.min(1500, Number(url.searchParams.get('limit') ?? 500)));
    net.exchangeFieldCounts.push(rows[0].length); return Response.json(rows);
  }
  if (url.host === 'api.bybit.com' && /\/kline$/.test(url.pathname)) {   // Bybit answers in its own shape, no taker split, newest first
    const iv = IVS[url.searchParams.get('interval') === '60' ? '1h' : url.searchParams.get('interval') === '240' ? '4h' : '15m'] ?? 900_000; const rows = venueRows(iv, Math.min(1000, Number(url.searchParams.get('limit') ?? 200)));
    return Response.json({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: rows.map((r) => [String(r[0]), r[1], r[2], r[3], r[4], r[5], r[7]]).reverse() } });
  }
  return new Response('[]', { status: 200 });
}) as typeof fetch;
const standIn = globalThis.fetch;
({ GET } = await import('../app/api/market/klines/route.ts'));
const { fetchTakerMap } = await import('../lib/strategies/liveInputs.ts');
const { detectCvdAbsorption } = await import('../lib/strategies/cvdAbsorption.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts'); const { _resetExchangeGuard } = await import('../lib/exchangeGuard.ts');
afterEach(() => { _resetApiHealthQueue(); _resetExchangeGuard(); net.hosts = []; net.exchangeFieldCounts = []; net.binanceRefuse = false; });
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const setNow = (iv: number, later = 0) => mock.timers.setTime(Math.floor(BOUNDARY / iv) * iv + (1 + later) * iv + 30_000);   // 30 s after a boundary of this timeframe (`later` boundaries on, so a cold cache)
const guard = () => assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed: this run would reach the real network');
const closedAnswer = async (tf: string, limit: number, extra = '') => { const r = await GET(new NextRequest(`https://qa.invalid/api/market/klines?source=binance-futures&symbol=BTCUSDT&interval=${tf}&limit=${limit}&closed=1${extra}`, { headers: { 'cf-connecting-ip': `198.51.100.${(ip++ % 250) + 1}-${ip}` } })); let rows: (string | number)[][] = []; try { rows = (await r.json()) as (string | number)[][]; } catch { /* no body */ } return { status: r.status, rows: Array.isArray(rows) ? rows : [] }; };
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

for (const [n, tf] of [['T1', '15m'], ['T2', '1h'], ['T3', '4h']] as const) {
  test(`${n}. BTC ${tf}: through the real route, fetchTakerMap gives every closed candle its venue buy volume, and the detector does not say "needs taker data"`, async () => {
    guard(); const iv = IVS[tf]; setNow(iv);
    const taker = await fetchTakerMap('btc', tf, 600);
    assert.ok(taker, `fetchTakerMap gave no map for BTC ${tf}: the route's closed Binance futures answer carries no taker split`);
    const ans = await closedAnswer(tf, 600); assert.equal(ans.status, 200);
    const candles = ans.rows.map((r) => ({ time: +r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
    assert.ok(candles.length >= 300, `the route returned ${candles.length} closed candles`);
    assert.ok(candles.every((c) => c.time + iv <= Date.now()), 'the route handed out an unfinished candle');
    /* the detector reads the 108 candles before the last one: every one of the newest 150 must have its entry */
    const newest = candles.slice(-150); const missing = newest.filter((c) => !taker.has(c.time)).length; assert.equal(missing, 0, `${missing} of the newest ${newest.length} closed candles have no taker entry (the map holds ${taker.size})`);
    for (const c of candles.filter((k) => taker.has(k.time))) {
      const t = taker.get(c.time)!; const buy = buyOf(c.time, iv), vol = volOf(c.time, iv);
      assert.ok(near(t.buy, buy), `candle ${new Date(c.time).toISOString()}: taker buy ${t.buy}, the venue shows ${buy}`);
      assert.ok(near(t.sell, vol - buy), `candle ${new Date(c.time).toISOString()}: taker sell ${t.sell}, the venue shows ${vol - buy}`);
    }
    const ctx = { coin: 'btc', tf, tfMs: iv, historyComplete: true } as never;
    const withMap = detectCvdAbsorption(candles, { ...(ctx as object), taker } as never);
    assert.notEqual(withMap.params?.noTaker, true, 'with the taker map the detector still answers "needs taker data"');
    const without = detectCvdAbsorption(candles, ctx);
    assert.equal(without.params?.noTaker, true, 'CONTROL: the detector without a map must say it needs taker data');
  });
}
test('T5. CONTROL: the stand-in exchange sends the 12-field shape with the split; the route is where it is lost if it is lost', async () => {
  guard(); const iv = IVS['1h']; setNow(iv, 13);
  await fetchTakerMap('btc', '1h', 600);
  assert.ok(net.hosts.includes('fapi.binance.com'), 'the route never asked the exchange: this test did not reach the stand-in');
  assert.ok(net.exchangeFieldCounts.length > 0 && net.exchangeFieldCounts.every((k) => k === 12), `the exchange stand-in sent ${net.exchangeFieldCounts.join(',')} fields, expected 12`);
});
test('T6. a taker=1 read that Binance refuses stays refused: no map (never zeros), no 200, and Bybit is never asked', async () => {
  guard(); const iv = IVS['1h']; setNow(iv, 5); net.binanceRefuse = true;
  const taker = await fetchTakerMap('btc', '1h', 600);
  assert.equal(taker, undefined, 'a refused taker read gave a map (zeros or a stand-in), not "no data"');
  assert.ok(!net.hosts.includes('api.bybit.com'), 'a refused taker read went to Bybit, which has no taker split');
  setNow(iv, 6); net.binanceRefuse = true; net.hosts = [];
  const direct = await closedAnswer('1h', 600, '&taker=1');
  assert.notEqual(direct.status, 200, 'the route answered 200 to a taker=1 read that Binance refused');
  assert.ok(!net.hosts.includes('api.bybit.com'), 'the route asked Bybit for a taker=1 read');
});
test('T7. without taker=1 the same read still comes from the shared candle set (6 fields); with taker=1 the full 12', async () => {
  guard(); const iv = IVS['1h']; setNow(iv, 9);
  const plain = await closedAnswer('1h', 600); assert.equal(plain.status, 200); assert.ok(plain.rows.length >= 300, 'the plain read returned too few rows');
  assert.ok(plain.rows.every((r) => r.length === 6), `the plain read is no longer the shared set's 6 fields: ${[...new Set(plain.rows.map((r) => r.length))].join(',')}`);
  const taker = await closedAnswer('1h', 600, '&taker=1'); assert.equal(taker.status, 200); assert.ok(taker.rows.length >= 300);
  assert.ok(taker.rows.every((r) => r.length >= 10), `the taker=1 read lacks the split: ${[...new Set(taker.rows.map((r) => r.length))].join(',')} fields`);
  assert.deepEqual(taker.rows.slice(-50).map((r) => +r[0]), plain.rows.slice(-50).map((r) => +r[0]), 'the two reads end on different candles');
});
