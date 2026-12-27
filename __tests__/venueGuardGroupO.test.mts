/* QA, group O (exchange data). Stub tests: the exchanges are stood in; nothing is sent. The breaker rules (O1) are pinned in __tests__/exchangeBreakerPersist.test.mts M6b, M7, M8, M9.
 *   O2  OKX candles of 6 hours, 12 hours, a day, a week and a month are asked for as the UTC bars (6Hutc, 12Hutc, 1Dutc, 1Wutc, 1Mutc), so they open at 00:00 UTC (OKX's own 1D opens at 16:00 UTC); the hour bars up to 4H keep their names
 *   O3  the open-interest fallback asks Bybit for the period it was asked for (it always asked for 5min)
 *   O4  30 requests a minute from one address to coinbase-price, macro, forex/jpy and funding are all answered (the limit was 20)
 *   O5  a switch of the order flow source (Binance to the Bybit fallback) does not leave a divergence from snapshots of two sources
 * O5 is a source-shape check (the sweep lives in a component); a correct fix with a different shape needs its line adjusted. NOT unit-testable: the real OKX bar boundaries and the live feeds. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { register } from 'node:module';
import { NextRequest } from 'next/server';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let i = m!.index + m![0].length - 1, d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};

const okxUrls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.host.endsWith('okx.com')) { okxUrls.push(url.toString()); return new Response(JSON.stringify({ code: '0', data: [] }), { status: 200, headers: { 'content-type': 'application/json' } }); }
  if (url.host === 'supabase.invalid') return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  return new Response(JSON.stringify({}), { status: 500, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });

/* ───────────── O2 ───────────── */
const okx = await import('../lib/okx.ts');
test('O2a. the OKX bars for 6 hours, 12 hours, a day, a week and a month are the UTC bars; 1h, 2h and 4h keep their names', () => {
  const want: Record<string, string> = { '6h': '6Hutc', '12h': '12Hutc', '1d': '1Dutc', '1w': '1Wutc', '1M': '1Mutc', '1h': '1H', '2h': '2H', '4h': '4H', '15m': '15m' };
  const got = Object.fromEntries(Object.keys(want).map((k) => [k, okx.okxBarForBinanceInterval(k)]));
  assert.deepEqual(got, want);
});
test('O2b. the query builder accepts the UTC bars, and the closed-bar length is known for the ones with a fixed length', () => {
  for (const bar of ['6Hutc', '12Hutc', '1Dutc', '1Wutc', '1Mutc']) assert.equal(okx.okxCandlesParams('BTC-USDT-SWAP', bar, 100).get('bar'), bar);
  assert.equal(okx.okxBarToMs('6Hutc'), 21_600_000); assert.equal(okx.okxBarToMs('12Hutc'), 43_200_000); assert.equal(okx.okxBarToMs('1Dutc'), 86_400_000);
  assert.equal(okx.okxBarToMs('1Wutc'), null); assert.equal(okx.okxBarToMs('1Mutc'), null);
});
test('O2c. with Bybit and Binance failing, the daily candles are asked of OKX as 1Dutc', async () => {
  const { fetchRibbonCandles } = await import('../lib/ribbonCandles.ts');
  okxUrls.length = 0;
  await fetchRibbonCandles('btc', '1d', Date.now(), 300);
  assert.ok(okxUrls.length >= 1, 'CONTROL: OKX was never asked');
  assert.equal(new URL(okxUrls[0]).searchParams.get('bar'), '1Dutc', `OKX was asked for bar=${new URL(okxUrls[0]).searchParams.get('bar')} (it opens at 16:00 UTC)`);
});

/* ───────────── O3 ───────────── */
test('O3. the open-interest fallback asks Bybit for the period it was asked for', () => {
  const src = read('app/api/proxy/route.ts');
  const body = cut(src, /'oi-hist':\s*\{ url:[\s\S]*?buildUrl: \(req\) => \{/);
  const fnText = body.slice(body.indexOf('buildUrl: (req) => {') + 'buildUrl: '.length);
  const build = new Function(`${strip(`const f = ${fnText};`)}\nreturn f;`)() as (req: { nextUrl: { searchParams: URLSearchParams } }) => string | null;
  const url = (period: string) => build({ nextUrl: { searchParams: new URLSearchParams({ symbol: 'BTCUSDT', period, limit: '13' }) } });
  const want: Record<string, string> = { '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1h', '4h': '4h', '1d': '1d' };
  const wrong: string[] = [];
  for (const [period, bybit] of Object.entries(want)) { const u = url(period); if (!u || new URL(u).searchParams.get('intervalTime') !== bybit) wrong.push(`${period}: asked ${u ? new URL(u).searchParams.get('intervalTime') : 'nothing'}, wanted ${bybit}`); }
  const odd = url('2h'); if (odd && new URL(odd).searchParams.get('intervalTime') === '5min') wrong.push('2h (no Bybit period): answered with 5min data');
  assert.deepEqual(wrong, []);
});

/* ───────────── O4 ───────────── */
test('O4. 30 requests a minute from one address to coinbase-price, macro, forex/jpy and funding are all answered', async () => {
  const routes: [string, string][] = [['coinbase-price', '../app/api/coinbase-price/route.ts'], ['macro', '../app/api/macro/route.ts'], ['forex/jpy', '../app/api/forex/jpy/route.ts'], ['funding', '../app/api/funding/route.ts']];
  const refused: string[] = [];
  for (const [name, file] of routes) {
    const { GET } = await import(file) as { GET: (r: NextRequest) => Promise<Response> };
    const ip = `10.7.${name.length}.9`; let n429 = 0;
    for (let i = 0; i < 30; i += 1) { const r = await GET(new NextRequest(`http://localhost/api/${name}`, { headers: { 'x-forwarded-for': ip } })); if (r.status === 429) n429 += 1; }
    if (n429 > 0) refused.push(`${name}: ${n429} of 30 refused with 429`);
  }
  assert.deepEqual(refused, []);
});

/* ───────────── O5 ───────────── */
test('O5. the CVD window is never mixed across order flow sources: the browser no longer sums trades; the reading comes from one venue\'s candles and a mixed or Bybit window is unknown', async () => {
  /* RE-WRITTEN for #3657 (row 225, CVD is one rule). The old cell pinned that the BROWSER's five-snapshot window of the last 200 trades was not filled from Binance and the Bybit fallback at once. That window is gone: MarketProvider no longer works out a CVD from trades. The same guarantee now sits in the rule: one read is the candles of ONE exchange (Binance futures 15-minute candles, which carry the taker split), and a window in which any row lacks the split (Bybit's rows have none) is UNKNOWN, never a number made from the rows that have it. */
  const src = read('components/MarketProvider.tsx');
  assert.ok(!src.includes('cvdSnapsRef'), 'the browser still keeps a window of CVD snapshots');
  assert.ok(!/cvdDivergence\s*[:=][^;\n]*(agg-trades|recent-trade|cvdSnaps)/.test(src), 'the browser still works a CVD divergence out of trades');
  const { takerWindow, cvdReadings } = await import('../lib/cvdRule.ts');
  const binance = (n: number) => Array.from({ length: n }, (_, i) => [i * 900_000, i === 0 ? '100' : '101', '0', '0', '101', '0', 0, '100', 0, '0', '40']);   // Binance-shaped: quote volume [7] and taker buy quote [10]
  const bybit = (n: number) => Array.from({ length: n }, (_, i) => [String(i * 900_000), '101', '101', '101', '101', '1', '100']);    // Bybit-shaped: no taker split
  assert.notEqual(takerWindow(binance(5), 4), null, 'CONTROL: a Binance window is a reading'); assert.equal(takerWindow(binance(4), 4), null, 'the newest row is the forming one and is not part of the window: 4 rows hold only 3 closed candles');
  assert.equal(takerWindow(bybit(5), 4), null, 'a Bybit window has no taker split: unknown, not zero');
  const mixed = [...bybit(1), ...binance(4)];
  assert.equal(takerWindow(mixed, 4), null, 'a window in which one row came from the fallback is unknown, not summed from the rows that have the split');
  assert.deepEqual(cvdReadings(bybit(49)), { cvd: null, cvdDivergence: null, sellers12h: null }, 'a Bybit-fallback read gives no CVD at all');
});
