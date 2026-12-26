/* X1 (#3591, row 186, owner 2026-12-25): THE ARENA'S OPEN INTEREST FOLLOWS THE CHART'S TIMEFRAME. Expectations are PM's table and asserts on #3591 (O1, O2), written as literals; nothing is read back from the code under test.
 *   A  per timeframe: the sample size, the count and the tolerance PM set (1m shows the 5m change and says 5m)
 *   B  readOIWindow on fixed samples: the request it sends, the figure it returns, and the window label under it; a complete series gives the figure, a series that does not span the window gives the short-window state, never a shorter window under the label
 *   C  the proxy route (run for real, stand-in network) refuses period=2d and intervalTime=2h with 400 before any upstream call, and still serves the listed periods
 *   D  O2 (source pin, the hook needs React): a failed read keeps a last good figure only while it is under five minutes old
 * WHAT IT CANNOT PROVE: real venue answers for every period; the screen (the runner spec draws it); D is a source pin, not a run of the hook. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const realFetch = globalThis.fetch;
const urls: string[] = [];
let plan: (u: string) => Response | null = () => null;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  urls.push(url);
  const r = plan(url);
  if (!r) throw new Error(`stand-in network has no answer for ${url}`);
  return r;
}) as typeof fetch;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const { readOIWindow, oiWindowFor } = await import('../lib/useOIWindow.ts');
const MIN = 60_000, H = 60 * MIN, D = 24 * H;

/* A. PM's table (O1 on #3591): timeframe -> [sample, count, tolerance ms, label] */
const TABLE: Record<string, [string, number, number, string]> = {
  '1m': ['5m', 2, MIN, '5m'], '5m': ['5m', 2, MIN, '5m'], '15m': ['5m', 4, 2.5 * MIN, '15m'], '30m': ['5m', 7, 5 * MIN, '30m'], '1h': ['5m', 13, 5 * MIN, '1h'],
  '2h': ['15m', 9, 15 * MIN, '2h'], '4h': ['30m', 9, 30 * MIN, '4h'], '1d': ['1h', 25, H, '1d'], '1w': ['4h', 43, 4 * H, '1w'], '1M': ['1d', 31, D, '1M'],
};
for (const [tf, [period, samples, tol, label]] of Object.entries(TABLE)) {
  test(`A ${tf}: samples of ${period}, ${samples} of them, tolerance ${tol / MIN} min, label ${label}`, () => {
    const w = oiWindowFor(tf);
    assert.equal(w.period, period); assert.equal(w.samples, samples); assert.equal(w.toleranceMs, tol); assert.equal(w.label, label);
  });
}
test('A. an unknown timeframe falls back to the 1 hour window, it never throws', () => { assert.equal(oiWindowFor('3d').label, '1h'); });

/* B. fixed samples. Binance is oldest first, with the USD value so the price can be read; the newest sample is `ageMs` old. */
const STEP: Record<string, number> = { '5m': 5 * MIN, '15m': 15 * MIN, '30m': 30 * MIN, '1h': H, '4h': 4 * H, '1d': D };
function binance(period: string, count: number, ageMs = 0, skipOldest = 0) {
  const now = Date.now(); const out: Array<{ sumOpenInterest: string; sumOpenInterestValue: string; timestamp: number }> = [];
  for (let i = 0; i < count; i++) {
    const k = count - 1 - i;                                    // 0 is the newest
    if (k >= count - skipOldest) continue;                      // the oldest `skipOldest` samples are missing
    const oi = 1000 + (count - k) * 10, price = 50_000 + (count - k) * 100;
    out.push({ sumOpenInterest: String(oi), sumOpenInterestValue: String(oi * price), timestamp: now - ageMs - k * STEP[period] });
  }
  return out;
}
const firstLast = (a: Array<{ sumOpenInterest: string; sumOpenInterestValue: string }>) => {
  const f = a[0], l = a[a.length - 1]; const pf = Number(f.sumOpenInterestValue) / Number(f.sumOpenInterest), pl = Number(l.sumOpenInterestValue) / Number(l.sumOpenInterest);
  return { oiPct: (Number(l.sumOpenInterest) / Number(f.sumOpenInterest) - 1) * 100, pricePct: (pl / pf - 1) * 100 };
};
const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

for (const tf of ['5m', '15m', '1h', '2h', '4h', '1d']) {
  test(`B ${tf}: a complete series gives the figure over exactly that window, under that label, and the request names the sample and the count`, async () => {
    const [period, count] = TABLE[tf]; const series = binance(period, count);
    urls.length = 0; plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
    const r = await readOIWindow('btc', tf);
    assert.equal(r.reason, 'ok'); assert.equal(r.window, TABLE[tf][3]); assert.equal(r.tf, tf);
    const want = firstLast(series); near(r.pct, want.oiPct); near(r.pricePct, want.pricePct);
    assert.ok(urls.some((u) => u.includes('type=oi-hist') && u.includes('symbol=BTCUSDT') && u.includes(`period=${period}`) && u.includes(`limit=${count}`)), `the request was ${urls.join(' ')}`);
  });
}
test('B 1m: asks for the 5 minute change and says 5m (neither venue keeps anything finer)', async () => {
  const series = binance('5m', 2); plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
  const r = await readOIWindow('btc', '1m'); assert.equal(r.window, '5m'); assert.equal(r.reason, 'ok');
});
for (const tf of ['2h', '4h']) {
  test(`B ${tf}: O1: a series with its oldest sample missing (one sample short) gives the short-window state, never a shorter change under the ${tf} label`, async () => {
    const [period, count] = TABLE[tf]; const series = binance(period, count, 0, 1);
    plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
    const r = await readOIWindow('btc', tf);
    assert.equal(r.reason, 'short-window', `${tf}: ${series.length} of ${count} samples spanning ${(series[series.length - 1].timestamp - series[0].timestamp) / MIN} minutes was shown as the ${tf} change (pct ${r.pct})`);
    assert.equal(r.pct, null);
  });
}
test('B 4h: a hole in the MIDDLE of a series that still spans the window is fine (the span is what counts)', async () => {
  const full = binance('30m', 9); const series = full.filter((_, i) => i !== 4);
  plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
  const r = await readOIWindow('btc', '4h'); assert.equal(r.reason, 'ok');
});
test('B 1M: a recently listed coin (5 daily samples) gives the short-window state, never a 4 day change under 1M', async () => {
  const series = binance('1d', 5); plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
  const r = await readOIWindow('btc', '1M'); assert.equal(r.reason, 'short-window'); assert.equal(r.pct, null); assert.equal(r.window, '1M');
});
test('B 1h: the newest sample is far from now (the exchange answered with old data): not the last hour', async () => {
  const series = binance('5m', 13, 0, 0).map((x, i, a) => ({ ...x, timestamp: x.timestamp - 3 * H }));
  plan = (u) => (u.includes('type=oi-hist') ? json(series) : null);
  const r = await readOIWindow('btc', '1h');
  /* the span is right (an hour) but the newest sample is three hours old: PM O1 says the window is measured back from NOW. Reported, not assumed. */
  console.log(`[X1] 1h series whose newest sample is 3 hours old: reason ${r.reason}, pct ${r.pct}`);
  assert.notEqual(r.reason, 'ok', 'a series that ended three hours ago was shown as the change over the last hour');
});
test('B Bybit-only coin: asks Bybit with the matching interval and returns a percentage and no price change', async () => {
  const now = Date.now(); const list = Array.from({ length: 9 }, (_, k) => ({ openInterest: String(1000 + (8 - k) * 10), timestamp: String(now - k * 30 * MIN) })); // newest first
  urls.length = 0; plan = (u) => (u.includes('type=open-interest-1') ? json({ result: { list } }) : null);
  const r = await readOIWindow('xau', '4h');
  assert.ok(urls.some((u) => u.includes('type=open-interest-1') && u.includes('intervalTime=30min') && u.includes('limit=9')), `the request was ${urls.join(' ')}`);
  assert.equal(r.reason, 'ok'); near(r.pct, (1080 / 1000 - 1) * 100); assert.equal(r.pricePct, null, 'a Bybit-only coin has no price change: unknown, never flat');
});
test('B nothing answers: the failed state, no number', async () => {
  plan = () => new Response('down', { status: 502 });
  const r = await readOIWindow('btc', '4h'); assert.equal(r.reason, 'failed'); assert.equal(r.pct, null);
});

/* C. the proxy */
const { NextRequest } = await import('next/server');
const { GET } = await import('../app/api/proxy/route.ts');
let n = 0;
const call = (qs: string) => GET(new NextRequest(`http://localhost/api/proxy?${qs}`, { headers: { 'x-forwarded-for': `10.7.${Math.floor(++n / 250)}.${n % 250}` } }));
for (const [qs, name] of [['type=oi-hist&symbol=BTCUSDT&period=2d&limit=9', 'period=2d'], ['type=oi-hist&symbol=BTCUSDT&period=1w&limit=9', 'period=1w'], ['type=open-interest-1&symbol=BTCUSDT&intervalTime=2h&limit=9', 'intervalTime=2h'], ['type=open-interest-1&symbol=BTCUSDT&intervalTime=1w&limit=9', 'intervalTime=1w']] as const) {
  test(`C the proxy refuses ${name} with 400 and sends nothing upstream`, async () => {
    urls.length = 0; plan = () => json([]);
    const r = await call(qs); assert.equal(r.status, 400); assert.equal(urls.length, 0, `the proxy still asked upstream: ${urls.join(' ')}`);
  });
}
for (const qs of ['type=oi-hist&symbol=BTCUSDT&period=30m&limit=9', 'type=oi-hist&symbol=BTCUSDT&period=1d&limit=31', 'type=open-interest-1&symbol=BTCUSDT&intervalTime=30min&limit=9', 'type=open-interest-1&symbol=BTCUSDT&intervalTime=1d&limit=31']) {
  test(`C the proxy still serves ${qs.split('&').slice(2, 3).join('')} (${qs.split('&')[0].slice(5)})`, async () => {
    urls.length = 0; plan = () => json(qs.includes('open-interest-1') ? { result: { list: [] } } : []);
    const r = await call(qs); assert.equal(r.status, 200, `status ${r.status}`); assert.ok(urls.length >= 1, 'nothing was asked upstream');
  });
}

/* D. O2 */
test('D O2: a failed read keeps a last good figure only while it is under five minutes old (source pin)', () => {
  const src = readFileSync(new URL('../lib/useOIWindow.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /const KEPT_MAX_MS = 5 \* 60_000;/);
  assert.match(src, /if \(good && Date\.now\(\) - good\.at < KEPT_MAX_MS\) \{ setData\(\{ \.\.\.good\.result, loading: false \}\); return; \}/, 'the kept figure is shown after a failure without an age check');
  assert.equal([...src.matchAll(/memory\.get\(/g)].length, 2, 'a third read of the memory would bypass the age check');
});

import { after } from 'node:test';
after(() => { globalThis.fetch = realFetch; });
