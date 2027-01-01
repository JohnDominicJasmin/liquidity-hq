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
const net = { hosts: [] as string[], exchangeFieldCounts: [] as number[] };
let ip = 0;
let GET: (req: NextRequest) => Promise<Response>;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const raw = input instanceof Request ? input.url : String(input);
  await new Promise((r) => setImmediate(r));
  if (raw.startsWith('/api/')) return GET(new NextRequest(`https://qa.invalid${raw}`, { headers: { 'cf-connecting-ip': `198.51.100.${(ip++ % 250) + 1}-${ip}` } }));   // the page's own origin: the real route
  const url = new URL(raw); net.hosts.push(url.host);
  if (url.host === 'fapi.binance.com' && /\/klines$/.test(url.pathname)) {
    const iv = IVS[url.searchParams.get('interval') ?? ''] ?? 3_600_000; const rows = venueRows(iv, Math.min(1500, Number(url.searchParams.get('limit') ?? 500)));
    net.exchangeFieldCounts.push(rows[0].length); return Response.json(rows);
  }
  return new Response('[]', { status: 200 });
}) as typeof fetch;
const standIn = globalThis.fetch;
({ GET } = await import('../app/api/market/klines/route.ts'));
const { fetchTakerMap } = await import('../lib/strategies/liveInputs.ts');
const { detectCvdAbsorption } = await import('../lib/strategies/cvdAbsorption.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts'); const { _resetExchangeGuard } = await import('../lib/exchangeGuard.ts');
afterEach(() => { _resetApiHealthQueue(); _resetExchangeGuard(); net.hosts = []; net.exchangeFieldCounts = []; });
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const setNow = (iv: number) => mock.timers.setTime(Math.floor(BOUNDARY / iv) * iv + iv + 30_000);   // 30 s after a boundary of this timeframe
const guard = () => assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed: this run would reach the real network');
const closedAnswer = async (tf: string, limit: number) => { const r = await GET(new NextRequest(`https://qa.invalid/api/market/klines?source=binance-futures&symbol=BTCUSDT&interval=${tf}&limit=${limit}&closed=1`, { headers: { 'cf-connecting-ip': `198.51.100.${(ip++ % 250) + 1}-${ip}` } })); return { status: r.status, rows: (await r.json()) as (string | number)[][] }; };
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
    const missing = candles.filter((c) => !taker.has(c.time)).length; assert.equal(missing, 0, `${missing} of ${candles.length} closed candles have no taker entry`);
    for (const c of candles) {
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
  guard(); const iv = IVS['1h']; setNow(iv);
  await fetchTakerMap('btc', '1h', 600);
  assert.ok(net.hosts.includes('fapi.binance.com'), 'the route never asked the exchange: this test did not reach the stand-in');
  assert.ok(net.exchangeFieldCounts.length > 0 && net.exchangeFieldCounts.every((k) => k === 12), `the exchange stand-in sent ${net.exchangeFieldCounts.join(',')} fields, expected 12`);
});
