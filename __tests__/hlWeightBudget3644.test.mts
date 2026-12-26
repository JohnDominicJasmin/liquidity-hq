/* QA, #3644 row 204 (the guard): Hyperliquid requests keep to a weight budget. The REAL guard runs over a stubbed fetch, on the running-server path (NEXT_RUNTIME=nodejs), with a clock that can be moved forward (real time keeps running, so a wait ends for real).
 *   G1 hlWeightOf: allMids / clearinghouseState 2, metaAndAssetCtxs / vaultDetails 20, an unknown type 20, a non-string or unreadable body 20; candleSnapshot 1h for 60 hours 21; 5,000 candles 104; no times 104; an end at or before the start 104
 *   G2 300 weight passes in a minute; the next request is refused with 429 at once when the weight would not leave inside 15 s (never a hang); once the oldest weight is about to leave it WAITS and then passes
 *   G3 candle snapshots stop at 200 while an allMids (price backup) and a market snapshot still pass
 *   G4 a request that fits passes at once even while 8 candle reads wait; the 9th waiting candle read is refused at once; 8 waiting candle reads do not refuse an allMids that has to wait
 *   G5 a waiting request holds no slot (inFlight 0 while 8 wait); the counts return to zero after
 *   G6 the guard's stats show the weight of the last minute (hlWeightLastMin)
 *   G7 the three new messages are expected slow-downs (not sent as errors)
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeFetch, _resetExchangeGuard, _setExchangeBreakerStore, _exchangeGuardStats, hlWeightOf, HL_WEIGHT_BUDGET_PER_MIN, HL_CANDLE_WEIGHT_MAX_PER_MIN } from '../lib/exchangeGuard.ts';
import { isExpectedUpstreamRefusal } from '../lib/monitoring.ts';

const URL_HL = 'https://api.hyperliquid.xyz/info';
new Response('');
const realFetch = globalThis.fetch, realNow = Date.now.bind(Date);
let sent: unknown[] = [];
globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { sent.push(init?.body); return new Response('[]', { status: 200 }); }) as typeof fetch;
let skew = 0; Date.now = () => realNow() + skew;
const savedRuntime = process.env.NEXT_RUNTIME;
beforeEach(() => { process.env.NEXT_RUNTIME = 'nodejs'; skew = 0; sent = []; _setExchangeBreakerStore(null); _resetExchangeGuard(); });
after(() => { Date.now = realNow; globalThis.fetch = realFetch; if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const body = (o: unknown) => JSON.stringify(o);
const mids = () => body({ type: 'allMids' });
const meta = () => body({ type: 'metaAndAssetCtxs' });                                               // weight 20
const candle = (n = 5) => body({ type: 'candleSnapshot', req: { coin: 'BTC', interval: '1m', startTime: 1_000_000, endTime: 1_000_000 + n * 60_000 } });   // 20 + ceil(n / 60)
const hl = (b: string) => exchangeFetch(URL_HL, { method: 'POST', body: b });
const outcome = (p: Promise<Response>) => p.then(() => 'ok', (e: Error & { status?: number }) => `${e.status ?? '?'}:${e.message}`);
const hlStats = () => (_exchangeGuardStats() as Record<string, { inFlight: number; waiting: number; hlWeightLastMin: number }>).hyperliquid;

test('G1. the weight of each request', () => {
  assert.equal(hlWeightOf(mids()), 2); assert.equal(hlWeightOf(body({ type: 'clearinghouseState', user: '0x0' })), 2); assert.equal(hlWeightOf(meta()), 20); assert.equal(hlWeightOf(body({ type: 'vaultDetails' })), 20); assert.equal(hlWeightOf(body({ type: 'somethingNew' })), 20);
  assert.equal(hlWeightOf(undefined), 20, 'no body'); assert.equal(hlWeightOf('{not json'), 20, 'unreadable'); assert.equal(hlWeightOf(body({})), 20, 'no type');
  const win = (iv: string, st: unknown, en: unknown) => body({ type: 'candleSnapshot', req: { coin: 'BTC', interval: iv, startTime: st, endTime: en } });
  assert.equal(hlWeightOf(win('1h', 0, 60 * 3_600_000)), 21, '60 hours of 1h'); assert.equal(hlWeightOf(win('1m', 0, 5000 * 60_000)), 104, '5,000 candles'); assert.equal(hlWeightOf(win('1m', 0, 9_999_999 * 60_000)), 104, 'more than 5,000 counts as 5,000');
  assert.equal(hlWeightOf(body({ type: 'candleSnapshot', req: { coin: 'BTC', interval: '1m' } })), 104, 'no times: the heaviest'); assert.equal(hlWeightOf(win('1m', 500, 500)), 104, 'end at the start'); assert.equal(hlWeightOf(win('1m', 900, 500)), 104, 'end before the start'); assert.equal(hlWeightOf(win('7x', 0, 1000)), 104, 'an interval that cannot be read');
});

test('G2. 300 passes, the next is refused at once when the weight stays, and waits when it is about to leave', { timeout: 30_000 }, async () => {
  assert.equal(HL_WEIGHT_BUDGET_PER_MIN, 300);
  for (let i = 0; i < 15; i++) assert.equal(await outcome(hl(meta())), 'ok', `request ${i + 1} of 15 (20 each) must pass`);
  assert.equal(hlStats().hlWeightLastMin, 300);
  const t0 = realNow(); const r = await outcome(hl(meta())); const took = realNow() - t0;
  assert.match(r, /^429:hyperliquid: weight budget spent this minute \(300 of 300\)/, 'the 16th: refused'); assert.ok(took < 1_000, `refused in ${took} ms (must be at once, never a hang)`);
  skew = 59_500;   // the oldest weight leaves in about half a second
  const t1 = realNow(); const w = await outcome(hl(meta())); const waited = realNow() - t1;
  assert.equal(w, 'ok', 'the request that can be served inside 15 s waits and then passes'); assert.ok(waited >= 300 && waited < 5_000, `it waited ${waited} ms`);
  assert.equal(sent.length, 16, 'fifteen, then the one that waited; the refused one never left');
});

test('G3. candle snapshots stop at 200 and the price backup still passes', async () => {
  assert.equal(HL_CANDLE_WEIGHT_MAX_PER_MIN, 200);
  for (let i = 0; i < 9; i++) assert.equal(await outcome(hl(candle(5))), 'ok');   // 21 each: 189
  assert.equal(hlStats().hlWeightLastMin, 189);
  assert.match(await outcome(hl(candle(5))), /^429:hyperliquid: weight budget spent/, 'the 10th candle read (189 + 21 > 200) is refused');
  for (let i = 0; i < 5; i++) assert.equal(await outcome(hl(mids())), 'ok', 'the price backup keeps its share');
  assert.equal(await outcome(hl(meta())), 'ok', 'the market snapshot keeps its share'); assert.equal(hlStats().hlWeightLastMin, 189 + 10 + 20);
});

test('G4. a request that fits passes while 8 wait; the 9th waiting candle read is refused at once; waiting candle reads do not refuse an allMids', { timeout: 30_000 }, async () => {
  for (let i = 0; i < 14; i++) await hl(meta());   // 280 used, 20 left
  assert.equal(hlStats().hlWeightLastMin, 280); skew = 59_500;   // the oldest leaves in about half a second, so a waiter waits and then goes
  const heavy = body({ type: 'candleSnapshot', req: { coin: 'BTC', interval: '1m', startTime: 1_000_000, endTime: 1_000_000 + 5000 * 60_000 } });   // 104: does not fit in the 20 left
  const waiting = Array.from({ length: 8 }, () => outcome(hl(heavy)));
  await new Promise((r) => setTimeout(r, 50));
  const t0 = realNow(); const fits = await outcome(hl(mids())); const tFit = realNow() - t0;
  assert.equal(fits, 'ok', 'a request that fits (2 of the 20 left) passes'); assert.ok(tFit < 400, `it passed in ${tFit} ms: it did not wait behind the 8`);
  const t1 = realNow(); const ninth = await outcome(hl(heavy)); const t9 = realNow() - t1;
  assert.match(ninth, /^429:hyperliquid: too many requests waiting for weight/, 'the 9th waiting candle read'); assert.ok(t9 < 400, `refused in ${t9} ms`);
  const other = outcome(hl(meta()));   // weight 20 still fits in the 18 left? no: it has to wait, in the OTHER count
  assert.doesNotMatch(await other, /too many requests waiting/, 'a waiting candle queue never takes the places of the others');
  const done = await Promise.all(waiting); assert.ok(done.every((d) => d === 'ok' || /^429:hyperliquid: weight budget spent/.test(d)), `the waiters end in a pass or a plain refusal: ${done.join(' | ')}`);
});

test('G5. a request waiting for weight holds no slot', { timeout: 30_000 }, async () => {
  for (let i = 0; i < 15; i++) await hl(meta());
  skew = 59_500; const waiters = Array.from({ length: 6 }, () => outcome(hl(meta())));
  await new Promise((r) => setTimeout(r, 60));
  const s = hlStats(); assert.equal(s.inFlight, 0, `${s.inFlight} slots held while 6 requests wait for weight`);
  await Promise.all(waiters); const after2 = hlStats(); assert.equal(after2.inFlight, 0); assert.equal(after2.waiting, 0);
});

test('G6. the stats show the weight of the last minute', async () => {
  await hl(mids()); await hl(meta()); assert.equal(hlStats().hlWeightLastMin, 22); skew = 61_000; assert.equal(hlStats().hlWeightLastMin >= 0, true);
  const stats = _exchangeGuardStats(realNow() + 61_000) as Record<string, { hlWeightLastMin: number | null }>; assert.equal(stats.hyperliquid.hlWeightLastMin, 0, 'a minute later nothing is counted'); assert.equal(stats.bybit.hlWeightLastMin, null, 'null (not absent) for the other exchanges');
});

test('G7. the budget, waiting-cap and visitor-share refusals are expected slow-downs, not errors', () => {
  const ev = (msg: string) => ({ exception: { values: [{ type: 'HttpStatusError', value: msg }] } });
  for (const m of ['hyperliquid: weight budget spent this minute (300 of 300)', 'hyperliquid: too many requests waiting for weight', "hyperliquid: this visitor's weight share is spent"]) assert.equal(isExpectedUpstreamRefusal(ev(m)), true, m);
  assert.equal(isExpectedUpstreamRefusal({ exception: { values: [{ type: 'Error', value: 'hyperliquid: something broke' }] } }), false, 'an ordinary fault still goes through');
  assert.equal(isExpectedUpstreamRefusal({ exception: { values: [{ type: 'Error', value: 'bybit: weight budget spent this minute' }] } }), false, 'only Hyperliquid has this message');
});
