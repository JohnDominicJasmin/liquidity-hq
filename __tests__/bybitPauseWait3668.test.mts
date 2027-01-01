/* QA, #3668 (row 232, PM's choice B): a read that only Bybit can serve waits out Bybit's short pause instead of answering 502. The REAL guard, cache, helper and the two real routes (GET of app/api/market/klines and app/api/proxy) run over a stubbed Bybit with real timers; nothing is sent to any exchange. A pause costs about five real seconds, so the route cells take 5 to 8 s each.
 *   P1  a Bybit answer {"retCode":10006} (HTTP 200) opens the guard's 5 s pause; the next call is a 429; bybitShortPauseEnd names the pause's end; waitOutBybitPause resolves true after that end plus 100 to 600 ms and the waiter count is back to 0
 *   P2  an abort during the wait resolves false at once, clears the timer, the count is back to 0; an already-aborted signal is false with no wait
 *   P3  BYBIT_PAUSE_WAITERS_MAX (60) already waiting: false at once
 *   P4  a Bybit 429 without Retry-After (a stop of minutes, a ban): no short pause, nothing waits; a 502 is not a pause; another exchange's 429 is not one
 *   P5  cached() with failTtlMs 30,000: a failure carrying holdUntil = now + 400 is held 400 ms, not 30 s; without holdUntil the full hold stays; withPauseHold marks a refusal from the pause with its end
 *   R1  klines route, source=bybit, latest-N, no stored answer, Bybit pausing: the request waits and answers 200 with the second read (two Bybit calls, 4.5 to 8 s)
 *   R2  with closed=1, or a range (end=): 502 at once (no wait), as before
 *   R3  Bybit pausing again on the second read: 502 and no third read
 *   R4  two requests for one key in the pause share one read after it
 *   R5  a real ban (a stop of minutes): 502 at once, no wait
 *   X1  proxy route: recent-trade (Bybit only) waits and answers 200; a second pause is 502; a retCode 10006 body inside a 200 is never cached as data
 *   S1  the readers' budgets: nothing that reads these routes gives a request less than 7 s (source read of the named constants)
 * WHAT THIS CANNOT PROVE: the chart on a phone in those seconds ("Loading ..." from the first open, no strategy lines before candles): browser cells with a Bybit-pause stand-in; and a real Bybit answer. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { exchangeFetch, exchangeCoolingDown, _resetExchangeGuard, _setExchangeBreakerStore } from '../lib/exchangeGuard.ts';
import { bybitShortPauseEnd, waitOutBybitPause, bybitPauseWaiting, withPauseHold, BYBIT_PAUSE_WAITERS_MAX, BYBIT_PAUSE_WAIT_MAX_MS } from '../lib/bybitPauseWait.ts';
import { cached } from '../lib/apiCache.ts';

new Response('');
const realFetch = globalThis.fetch; const savedRuntime = process.env.NEXT_RUNTIME;
type Plan = (url: string, n: number) => { status?: number; body: unknown; delay?: number; headers?: Record<string, string> };
let plan: Plan = () => ({ body: {} }); let calls: Array<{ at: number; url: string }> = []; let seq = 0;
globalThis.fetch = (async (input: string | URL | Request) => { const url = String(input); calls.push({ at: Date.now(), url }); const p = plan(url, ++seq); if (p.delay) await new Promise((r) => setTimeout(r, p.delay)); return new Response(JSON.stringify(p.body), { status: p.status ?? 200, headers: { 'content-type': 'application/json', ...(p.headers ?? {}) } }); }) as typeof fetch;
beforeEach(() => { process.env.NEXT_RUNTIME = 'nodejs'; _setExchangeBreakerStore(null); _resetExchangeGuard(); calls = []; seq = 0; plan = () => ({ body: {} }); (globalThis as { __lhqBybitPauseWaiting?: number }).__lhqBybitPauseWaiting = 0; });
after(() => { if (savedRuntime === undefined) delete process.env.NEXT_RUNTIME; else process.env.NEXT_RUNTIME = savedRuntime; globalThis.fetch = realFetch; _resetExchangeGuard(); _setExchangeBreakerStore(undefined); });

const BYBIT = 'https://api.bybit.com/v5/market/kline?symbol=BTCUSDT&interval=60&limit=5';
const LIMIT_200 = { retCode: 10006, retMsg: 'Too many visits. Exceeded the API Rate Limit.', result: {}, retExtInfo: {}, time: 0 };
const rows = (n: number, ivMs = 900_000) => { const cur = Math.floor(Date.now() / ivMs) * ivMs; return Array.from({ length: n }, (_, k) => [String(cur - k * ivMs), '100', '101', '99', '100.5', '10', '1000']); };
const KLINE_OK = () => ({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: '1000PEPEUSDT', list: rows(60) }, retExtInfo: {}, time: Date.now() });
const bybitCalls = () => calls.filter((c) => /api\.bybit\.com/.test(c.url));
let ipn = 0; const ip = () => `203.0.113.${(++ipn % 250) + 1}`;
const klines = (qs: string, headers: Record<string, string> = {}) => new NextRequest(`http://localhost/api/market/klines?${qs}`, { headers: { 'x-forwarded-for': ip(), ...headers } });
/** Bybit pauses on its first answer (a retCode 10006 inside a 200), then answers normally */
const pauseFirstThenOk = (okBody: () => unknown): Plan => (url, n) => (/api\.bybit\.com/.test(url) ? (n === 1 ? { body: LIMIT_200 } : { body: okBody(), delay: 10 }) : { body: {} });
async function openPause(): Promise<unknown> { plan = () => ({ body: LIMIT_200 }); await exchangeFetch(BYBIT).catch(() => undefined); try { await exchangeFetch(BYBIT); } catch (e) { return e; } throw new Error('the guard did not pause'); }

test('P1. a retCode 10006 inside a 200 opens the 5 s pause; the next call is a 429; the helper names the pause\'s end and waits for it plus 100 to 600 ms', { timeout: 30_000 }, async () => {
  const err = await openPause(); assert.equal((err as { status?: number }).status, 429, 'the next call is refused by the guard');
  const end = bybitShortPauseEnd(err); assert.ok(end != null, 'a short pause is named'); const left = end! - Date.now(); assert.ok(left > 3_500 && left <= BYBIT_PAUSE_WAIT_MAX_MS, `about 5 s left (${left} ms)`);
  const t0 = Date.now(); const ok = await waitOutBybitPause(err); const waited = Date.now() - t0; assert.equal(ok, true); assert.ok(waited >= left + 90 && waited <= left + 800, `waited ${waited} ms for a pause with ${left} ms left plus 100 to 600 ms`); assert.equal(bybitPauseWaiting(), 0, 'the waiter count is back to 0');
  assert.equal(exchangeCoolingDown('bybit'), null, 'the pause is over after the wait');
});

test('P2. an abort during the wait is false at once with the timer cleared; an already-aborted signal is false with no wait', { timeout: 30_000 }, async () => {
  const err = await openPause(); const ac = new AbortController(); const t0 = Date.now(); const p = waitOutBybitPause(err, ac.signal); assert.equal(bybitPauseWaiting(), 1, 'one waiter'); setTimeout(() => ac.abort(), 150);
  assert.equal(await p, false); assert.ok(Date.now() - t0 < 1_000, 'returned at once'); assert.equal(bybitPauseWaiting(), 0, 'the count is back to 0');
  const gone = new AbortController(); gone.abort(); const t1 = Date.now(); assert.equal(await waitOutBybitPause(err, gone.signal), false); assert.ok(Date.now() - t1 < 100); assert.equal(bybitPauseWaiting(), 0);
});

test('P3. the waiter cap: with BYBIT_PAUSE_WAITERS_MAX already waiting the answer is false at once', { timeout: 30_000 }, async () => {
  assert.equal(BYBIT_PAUSE_WAITERS_MAX, 60); const err = await openPause(); (globalThis as { __lhqBybitPauseWaiting?: number }).__lhqBybitPauseWaiting = BYBIT_PAUSE_WAITERS_MAX;
  const t0 = Date.now(); assert.equal(await waitOutBybitPause(err), false); assert.ok(Date.now() - t0 < 100, 'no wait'); assert.equal(bybitPauseWaiting(), BYBIT_PAUSE_WAITERS_MAX, 'the count is untouched');
});

test('P4. no short pause behind these: a ban (a stop of minutes), a 502, another exchange\'s 429', { timeout: 30_000 }, async () => {
  plan = () => ({ status: 429, body: { retMsg: 'banned' } }); await exchangeFetch(BYBIT).catch(() => undefined); let ban: unknown; try { await exchangeFetch(BYBIT); } catch (e) { ban = e; }
  assert.equal((ban as { status?: number }).status, 429); assert.equal(bybitShortPauseEnd(ban), null, 'a stop of minutes is a ban: not waited for'); const t0 = Date.now(); assert.equal(await waitOutBybitPause(ban), false); assert.ok(Date.now() - t0 < 100);
  assert.equal(bybitShortPauseEnd({ status: 502 }), null); assert.equal(bybitShortPauseEnd(new Error('x')), null); assert.equal(bybitShortPauseEnd(null), null);
  _resetExchangeGuard(); assert.equal(bybitShortPauseEnd({ status: 429 }), null, 'a 429 while Bybit is not cooling down is not a pause');
});

test('P5. cached(): a failure with holdUntil is held until then; without it the full hold stays; withPauseHold marks a refusal from the pause with its end', { timeout: 30_000 }, async () => {
  let n = 0; const k1 = `t3668:hold:${Date.now()}`; const fail = () => { n++; const e = new Error('refused') as Error & { holdUntil?: number }; e.holdUntil = Date.now() + 400; throw e; };
  await assert.rejects(() => cached(k1, 60_000, fail, { failTtlMs: 30_000 } as never)); await assert.rejects(() => cached(k1, 60_000, fail, { failTtlMs: 30_000 } as never)); assert.equal(n, 1, 'held inside the 400 ms');
  await new Promise((r) => setTimeout(r, 450)); await assert.rejects(() => cached(k1, 60_000, fail, { failTtlMs: 30_000 } as never)); assert.equal(n, 2, 'read again after the hold ended (not 30 s later)');
  let m = 0; const k2 = `t3668:nohold:${Date.now()}`; const plain = () => { m++; throw new Error('refused'); };
  await assert.rejects(() => cached(k2, 60_000, plain, { failTtlMs: 30_000 } as never)); await new Promise((r) => setTimeout(r, 450)); await assert.rejects(() => cached(k2, 60_000, plain, { failTtlMs: 30_000 } as never)); assert.equal(m, 1, 'without holdUntil the full 30 s hold stays');
  const err = await openPause(); const marked = await withPauseHold(async () => { throw err; })().catch((e) => e as { holdUntil?: number }); assert.equal(marked.holdUntil, bybitShortPauseEnd(err), 'the refusal carries the pause\'s end');
});

test('R1. klines, source=bybit, latest-N, Bybit pausing: the request waits out the pause and answers 200 from its second read', { timeout: 40_000 }, async () => {
  const { GET } = await import('../app/api/market/klines/route.ts'); plan = pauseFirstThenOk(KLINE_OK);
  const t0 = Date.now(); const res = await GET(klines('source=bybit&symbol=1000PEPEUSDT&interval=15&limit=60')); const took = Date.now() - t0;
  assert.equal(res.status, 200, `answered ${res.status} after ${took} ms (before this change: 502)`); const body = await res.json() as unknown; assert.ok(Array.isArray(body) ? body.length > 10 : JSON.stringify(body).length > 200, 'candles came back');
  assert.equal(bybitCalls().length, 2, 'one refused read and one read after the wait'); assert.ok(took >= 4_500 && took <= 9_000, `waited the pause out: ${took} ms`); assert.equal(bybitPauseWaiting(), 0);
});

test('R2. the same read with closed=1, or a range: 502 at once, no wait', { timeout: 40_000 }, async () => {
  const { GET } = await import('../app/api/market/klines/route.ts');
  for (const qs of ['source=bybit&symbol=ADAUSDT&interval=15&limit=60&closed=1', `source=bybit&symbol=ADAUSDT&interval=15&limit=60&end=${Date.now()}`]) {
    _resetExchangeGuard(); calls = []; seq = 0; plan = pauseFirstThenOk(KLINE_OK); const t0 = Date.now(); const res = await GET(klines(qs)); const took = Date.now() - t0;
    assert.equal(res.status, 502, `${qs}: still a 502`); assert.ok(took < 2_000, `${qs}: answered at once (${took} ms)`); assert.equal(bybitCalls().length, 1, `${qs}: no second read`);
  }
});

test('R3. Bybit pausing again on the second read: 502 and no third read', { timeout: 40_000 }, async () => {
  const { GET } = await import('../app/api/market/klines/route.ts'); plan = (url) => (/api\.bybit\.com/.test(url) ? { body: LIMIT_200 } : { body: {} });
  const t0 = Date.now(); const res = await GET(klines('source=bybit&symbol=SOLUSDT&interval=15&limit=60')); const took = Date.now() - t0;
  assert.equal(res.status, 502); assert.equal(bybitCalls().length, 2, 'the first read and the one after the wait, never a third'); assert.ok(took >= 4_500 && took <= 10_000, `${took} ms`);
});

test('R4. two requests for one key in the pause share one read after it', { timeout: 40_000 }, async () => {
  const { GET } = await import('../app/api/market/klines/route.ts'); plan = pauseFirstThenOk(KLINE_OK);
  const [a, b] = await Promise.all([GET(klines('source=bybit&symbol=XRPUSDT&interval=15&limit=60')), (async () => { await new Promise((r) => setTimeout(r, 300)); return GET(klines('source=bybit&symbol=XRPUSDT&interval=15&limit=60')); })()]);
  assert.equal(a.status, 200); assert.equal(b.status, 200, 'the second request, asked during the pause, is answered too'); assert.equal(bybitCalls().length, 2, 'one refused read and ONE read after the pause for both');
});

test('R5. a real ban (a stop of minutes): 502 at once, no wait', { timeout: 40_000 }, async () => {
  const { GET } = await import('../app/api/market/klines/route.ts'); plan = (url) => (/api\.bybit\.com/.test(url) ? { status: 429, body: { retMsg: 'banned' } } : { body: {} });
  const t0 = Date.now(); const res = await GET(klines('source=bybit&symbol=DOGEUSDT&interval=15&limit=60')); assert.equal(res.status, 502); assert.ok(Date.now() - t0 < 3_000, `a ban is not waited for (${Date.now() - t0} ms)`);
});

test('X1. proxy: recent-trade (Bybit only) waits and answers 200; a second pause is 502; a retCode 10006 inside a 200 is not data', { timeout: 60_000 }, async () => {
  const { GET } = await import('../app/api/proxy/route.ts'); const px = (qs: string) => new NextRequest(`http://localhost/api/proxy?${qs}`, { headers: { 'x-forwarded-for': ip() } });
  const OKT = () => ({ retCode: 0, retMsg: 'OK', result: { category: 'linear', list: [{ execId: '1', symbol: 'BTCUSDT', price: '100', size: '1', side: 'Buy', time: String(Date.now()), isBlockTrade: false }] }, retExtInfo: {}, time: Date.now() });
  plan = pauseFirstThenOk(OKT); let t0 = Date.now(); let res = await GET(px('type=recent-trade&symbol=BTCUSDT')); assert.equal(res.status, 200, `recent-trade answered ${res.status} after ${Date.now() - t0} ms`); assert.ok(Date.now() - t0 >= 4_500, 'it waited the pause out'); assert.equal(bybitCalls().length, 2);
  const txt = await res.text(); assert.ok(!/"retCode":\s*10006/.test(txt), 'the answer is data, not the refusal body');
  _resetExchangeGuard(); calls = []; seq = 0; plan = (url) => (/api\.bybit\.com/.test(url) ? { body: LIMIT_200 } : { body: {} }); t0 = Date.now(); res = await GET(px('type=recent-trade&symbol=ETHUSDT')); assert.equal(res.status, 502, 'pausing again on the second read: 502'); assert.equal(bybitCalls().length, 2, 'no third read');
  _resetExchangeGuard(); calls = []; seq = 0; plan = (url) => (/api\.bybit\.com/.test(url) ? { body: LIMIT_200 } : { body: {} }); await GET(px('type=recent-trade&symbol=SOLUSDT')).catch(() => undefined);
  plan = (url) => (/api\.bybit\.com/.test(url) ? { body: OKT() } : { body: {} }); _resetExchangeGuard(); const again = await GET(px('type=recent-trade&symbol=SOLUSDT')); assert.equal(again.status, 200, 'the earlier refusal body was not cached as data: the next read gets the real answer');
});

test('S1. no reader of these routes gives a request less than about 7 s (the PR\'s table, as the named constants in the source)', () => {
  const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const chart = read('components/KLineProChart.tsx'); const m = /deadlineSignal\((\d[\d_]*)\)/g; const budgets = [...chart.matchAll(m)].map((x) => Number(x[1].replace(/_/g, ''))); assert.ok(budgets.length >= 1 && budgets.every((b) => b >= 7_000), `the chart's own literal deadlines ${JSON.stringify(budgets)} are all 7 s or more (1 Jan 2027, #3794: one is 10 s now; the empty chart's 6 s first-page budget is the named constant BYBIT_FIRST_PAGE_BUDGET_MS, a hand-over to the next venue and not a failed read)`);
  assert.ok(BYBIT_PAUSE_WAIT_MAX_MS <= 6_000, 'the longest wait is 6 s, so even with jitter it fits inside 7 s'); const helper = read('lib/bybitPauseWait.ts'); assert.match(helper, /const JITTER_MIN_MS = 100, JITTER_SPAN_MS = 500;/, 'jitter 100 to 600 ms');
});
