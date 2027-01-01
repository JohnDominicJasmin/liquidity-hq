import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* QA, #3804 (row 376): THE CHART AND THE STRATEGY READ ONE VENUE. The REAL lib/ribbonCandles.ts, lib/candleMarket.ts and lib/exchangeGuard.ts run with a FAKE CLOCK (Date and setTimeout) and the exchanges stood in (fetch); every upstream request is recorded with the fake time it was made at, counted from the candle's start.
 * WRITTEN RULES (PM, 2 Jan 2027, measured on 1m closes of six coins: Bybit shows the new bar 0.8 to 1.7 s after the close, Binance futures 2.1 to 7.1 s; the PR's words):
 *   a visitor's FIRST read of a candle waits until 5 s after the candle's start; if the first venue (Binance futures) answers without the new bar it is asked again at 7 s and at 9 s, then the second venue answers; a refusal goes to the second venue AT ONCE, no further try; a job's read is never delayed;
 *   a stand-in set (the second venue's) is served 40 s, then the first venue is asked once again; never in the first 60 s of an hour; a refusal keeps the stand-in another 40 s; only for a coin Binance futures lists.
 *   W7  new bar at 4 s: one read (5 s); at 6 s: two (5 s, 7 s); at 8 s: three (5 s, 7 s, 9 s); each time the first venue's set, the second venue never asked (1m, 15m, 1h)     W8  no new bar at 9 s: the second venue answers, the chart is not empty
 *   W10 CONTROL: a refused first venue goes to the second at once (the same instant), one Binance request, none of W7's tries      W6  a job's read at +1 s answers at once (no wait) and reads the first venue
 *   W5  CONTROL: a coin Binance does not list (PEPE) makes no extra request: answered at once from Bybit, never a Binance request, no re-ask after the hold
 *   W1  first venue refused once for a visitor: the set is the second venue's; the next read a minute later gets the FIRST venue's set although the candle has not closed (1h and 4h); no re-ask in the first 60 s of the hour
 *   W2  first venue keeps refusing: every read is answered (no empty chart) from the stand-in, and the first venue is asked no more often than once per hold (40 s) however many visitors read
 *   W9  a job holds the short set, the visitor has a long stand-in: after the re-ask the visitor gets the LONG set of the first venue, never the short one
 * WHAT THIS CANNOT PROVE: the browser (standInReadAgain376.test.mts runs the hooks), the real exchanges. */
process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const B = Date.UTC(2027, 0, 2, 8, 0, 0);   // a boundary of every timeframe below (a multiple of 4 h)
const TFMS: Record<string, number> = { '1m': 60_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 };
type Mode = 'ok' | '429';
const w = { binance: 'ok' as Mode, bybit: 'ok' as Mode, rollAt: 0 as number, tf: '1h', calls: [] as Array<{ host: string; at: number; symbol: string; limit: number }> };
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const bucket = () => Math.floor(Date.now() / TFMS[w.tf]) * TFMS[w.tf];
/** the candles a venue sends: up to and including the forming bar when it has rolled over, else up to the bar that has just closed (still its forming bar) */
function rows(base: number, limit: number, rolled: boolean): number[][] {
  const tf = TFMS[w.tf], last = rolled ? bucket() : bucket() - tf, n = Math.min(limit, 1500);
  return Array.from({ length: n }, (_, i) => { const t = last - (n - 1 - i) * tf; const p = base + ((t / tf) % 13); return [t, p, p + 2, p - 2, p + 1, 10]; });
}
mock.timers.enable({ apis: ['Date', 'setTimeout'], now: B + 1_000 });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    const limit = Number(url.searchParams.get('limit') ?? 0);
    w.calls.push({ host: url.host, at: Date.now() - B, symbol: url.searchParams.get('symbol') ?? url.searchParams.get('instId') ?? '', limit });
    const mode = url.host === 'fapi.binance.com' ? w.binance : url.host === 'api.bybit.com' ? w.bybit : 'ok';
    if (mode === '429') return json(429, { code: -1003, retCode: 10006, msg: 'rate limit' }, { 'retry-after': '1' });
    if (url.host === 'fapi.binance.com') return json(200, rows(100, limit, Date.now() - B >= w.rollAt));
    if (url.host === 'api.bybit.com') return json(200, { result: { list: [...rows(200, limit, true)].reverse().map((r) => r.map(String).concat(['1200'])) } });
    return json(200, { code: '0', data: [...rows(300, limit, true)].filter((r) => r[0] < bucket()).reverse().map((r) => [String(r[0]), String(r[1]), String(r[2]), String(r[3]), String(r[4]), '10', '10', '1200', '1']) });
  }
  if (url.host === 'stand-in.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;
const standIn = globalThis.fetch;

const { getClosedCandles, clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
void exchangeFetch;
const bn = () => w.calls.filter((c) => c.host === 'fapi.binance.com'), by = () => w.calls.filter((c) => c.host === 'api.bybit.com');
const at = (l: Array<{ at: number }>) => l.map((c) => c.at);
const settle = async (rounds = 14) => { for (let i = 0; i < rounds; i++) await new Promise<void>((r) => setImmediate(r)); };
/** move the fake clock on by `ms` in 100 ms steps, letting every pending promise settle after each step */
const advance = async (ms: number) => { for (let t = 0; t < ms; t += 100) { mock.timers.tick(100); await settle(); } };
/** start a read and move the clock until it answers (at most `max` ms); the answer and the fake time it came at */
async function readUntil(args: Parameters<typeof getClosedCandles>[0], max = 20_000) {
  let out: Awaited<ReturnType<typeof getClosedCandles>> | undefined, done = false; const p = getClosedCandles(args).then((v) => { out = v; done = true; });
  await settle(); let waited = 0; while (!done && waited < max) { await advance(100); waited += 100; }
  assert.ok(done, `the read did not answer within ${max} ms of fake time`); await p; return { set: out, at: Date.now() - B };
}
const visitor = (coin: string, tf: string, limit = 300) => ({ coin, tf: tf as never, limit, nowMs: Date.now(), caller: 'visitor' as const });
beforeEach(() => { w.binance = 'ok'; w.bybit = 'ok'; w.rollAt = 0; w.tf = '1h'; w.calls = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); mock.timers.setTime(B + 1_000); assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed: this run would reach the real network'); });
const near = (a: number, b: number, tol = 400) => Math.abs(a - b) <= tol;

for (const tf of ['1m', '15m', '1h']) for (const [roll, reads] of [[4_000, [5_000]], [6_000, [5_000, 7_000]], [8_000, [5_000, 7_000, 9_000]]] as const) {
  test(`W7 (${tf}). the first venue shows the new bar at ${roll / 1000} s: ${reads.length} read(s) at ${reads.map((r) => r / 1000).join(', ')} s, the first venue's set, the second venue never asked`, async () => {
    w.tf = tf; w.rollAt = roll; const r = await readUntil(visitor('btc', tf));
    assert.ok(r.set, 'no set'); assert.equal(r.set.venue, 'binance-futures', `the answer came from ${r.set.venue}`);
    assert.equal(bn().length, reads.length, `Binance futures was asked ${bn().length} times (${at(bn()).join(', ')} ms), expected ${reads.length}`);
    reads.forEach((want, i) => assert.ok(near(bn()[i].at, want), `read ${i + 1} at ${bn()[i].at} ms after the candle's start, expected about ${want}`));
    assert.equal(by().length, 0, 'the second venue was asked although the first one answered with the new bar');
    assert.equal(r.set.candles[r.set.candles.length - 1].time, B - TFMS[tf], 'the set does not end on the candle that has just closed'); assert.ok(r.set.candles.length >= 200, `only ${r.set.candles.length} candles`);
  });
}
test('W8. the first venue has not rolled over after the second try either (9 s): the second venue answers, the set is not empty', async () => {
  w.rollAt = 10_000_000; const r = await readUntil(visitor('btc', '1h'));
  assert.ok(r.set && r.set.venue === 'bybit', `the answer came from ${r.set?.venue}`); assert.deepEqual(at(bn()).map((a) => Math.round(a / 1000)), [5, 7, 9], `Binance reads at ${at(bn()).join(', ')} ms`); assert.equal(by().length, 1, `Bybit was asked ${by().length} times`);
  assert.ok(near(by()[0].at, 9_000), `Bybit was asked at ${by()[0].at} ms, expected right after the third Binance read`); assert.equal(r.set.candles[r.set.candles.length - 1].time, B - TFMS['1h']); assert.ok(r.set.candles.length >= 200);
});
test('W10. CONTROL: a refused first venue goes to the second at once: one Binance request, Bybit at the same instant, none of the second tries', async () => {
  w.binance = '429'; const r = await readUntil(visitor('btc', '1h'));
  assert.ok(r.set && r.set.venue === 'bybit', `the answer came from ${r.set?.venue}`); assert.equal(bn().length, 1, `Binance was asked ${bn().length} times after a refusal`); assert.equal(by().length, 1);
  assert.ok(near(bn()[0].at, 5_000) && near(by()[0].at, bn()[0].at, 250), `Binance at ${bn()[0].at} ms, Bybit at ${by()[0].at} ms: the refusal must not be waited out`);
});
test('W6. a job\'s read at +1 s is never delayed: it answers before the clock moves, from the first venue', async () => {
  let done = false; const p = getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: Date.now(), caller: 'job' }).then((v) => { done = true; return v; });
  await settle(); assert.equal(done, true, 'the job\'s read waited for the clock: it is delayed'); const set = await p;
  assert.ok(set && set.venue === 'binance-futures'); assert.deepEqual(at(bn()), [1_000], `Binance read at ${at(bn()).join(', ')} ms`); assert.equal(by().length, 0);
});
test('W5. CONTROL: a coin Binance does not list (PEPE) makes no extra request: answered at once from Bybit, Binance never asked, nothing re-asked after the hold', async () => {
  let done = false; const p = getClosedCandles(visitor('pepe', '1h')).then((v) => { done = true; return v; });
  await settle(); assert.equal(done, true, 'a Bybit-first coin was made to wait'); const set = await p; assert.ok(set && set.venue === 'bybit'); assert.equal(bn().length, 0, 'Binance was asked for a coin it does not list'); assert.equal(by().length, 1);
  await advance(120_000); const again = await getClosedCandles(visitor('pepe', '1h')); assert.ok(again && again.venue === 'bybit'); assert.equal(w.calls.length, 1, `an extra request after the hold: ${w.calls.map((c) => c.host).join(', ')}`);
});
for (const tf of ['1h', '4h']) {
  test(`W1 (${tf}). first venue refused once: the stand-in is the second venue's; a read a minute later gets the first venue's set although the candle has not closed; none in the first 60 s of the hour`, async () => {
    w.tf = tf; mock.timers.setTime(B + 6_000); w.binance = '429';
    const first = await getClosedCandles(visitor('btc', tf)); assert.ok(first && first.venue === 'bybit', `the first answer came from ${first?.venue}`); assert.equal(bn().length, 1);
    w.binance = 'ok'; await advance(40_000);   // +46 s: the hold (40 s) is over, but it is the hour's first minute
    const during = await getClosedCandles(visitor('btc', tf)); assert.equal(during?.venue, 'bybit', 'the stand-in was replaced in the first 60 s of the hour'); assert.equal(bn().length, 1, 'the first venue was asked again in the hour\'s first minute');
    await advance(20_000);   // +66 s
    const after = await getClosedCandles(visitor('btc', tf)); assert.ok(after && after.venue === 'binance-futures', `a minute later the set is still ${after?.venue}`); assert.equal(bn().length, 2, `Binance was asked ${bn().length} times`);
    assert.equal(after.candles[after.candles.length - 1].time, B - TFMS[tf], 'the first venue\'s set does not end on the candle that closed');
    const next = await getClosedCandles(visitor('btc', tf)); assert.equal(next?.venue, 'binance-futures'); assert.equal(bn().length, 2, 'the answered re-ask was not kept: another read went upstream');
  });
}
test('W2. the first venue keeps refusing: every read is answered from the stand-in (never empty) and the first venue is asked no oftener than once per hold (40 s)', async () => {
  mock.timers.setTime(B + 6_000); w.binance = '429'; const seen: string[] = [];
  for (let s = 0; s < 190; s += 5) { const r = await getClosedCandles(visitor('btc', '1h')); seen.push(`${r?.venue}:${r?.candles.length ?? 0}`); assert.ok(r && r.candles.length >= 200, `at +${s} s the read was empty`); await advance(5_000); }
  assert.ok(seen.every((x) => x.startsWith('bybit:')), `a read was answered by another venue: ${[...new Set(seen)].join(', ')}`);
  const t = at(bn()); assert.ok(t.length >= 3, `the first venue was asked ${t.length} times in 190 s (${t.join(', ')}): it is never asked again`);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 39_000, `the first venue was asked at ${t[i - 1]} and ${t[i]} ms: less than the hold apart`);
  const perMinute = Math.max(...[0, 1, 2].map((m) => t.filter((x) => x >= 6_000 + m * 60_000 && x < 6_000 + (m + 1) * 60_000).length)); console.log(`[W376] W2: Binance tries at ${t.join(', ')} ms; most in one minute ${perMinute}`);
});
test('W9. a job holds the short set, the visitor has a long stand-in: after the re-ask the visitor gets the LONG set of the first venue, never the short one', async () => {
  mock.timers.setTime(B + 6_000); w.binance = '429';
  const stand = await getClosedCandles(visitor('btc', '1h', 1200)); assert.ok(stand && stand.venue === 'bybit' && stand.candles.length > 900, `the long stand-in has ${stand?.candles.length} candles from ${stand?.venue}`);
  w.binance = 'ok'; await advance(12_000);   /* the guard keeps Binance stopped for a few seconds after the refusal */
  const job = await getClosedCandles({ coin: 'btc', tf: '1h', limit: 300, nowMs: Date.now(), caller: 'job' }); assert.ok(job && job.venue === 'binance-futures'); const shortN = job.candles.length; assert.ok(shortN < 600, `CONTROL: the job's set is long (${shortN})`);
  await advance(66_000);
  const got = await getClosedCandles(visitor('btc', '1h', 1200)); assert.ok(got, 'no set'); assert.equal(got.venue, 'binance-futures', `the visitor got ${got.venue}`); assert.ok(got.candles.length > 900 && got.candles.length > shortN + 300, `the visitor got the short set: ${got.candles.length} candles (the job's is ${shortN})`);
});
