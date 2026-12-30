/* QA: PR #3452 (#3407): about 30% of alert passes skipped Bybit because its rate limit (a 200 carrying retCode 10006 / 10018) paused the guard for a few seconds. Now a call waits out a named pause and asks again, a candle read still refused is served from OKX, and the pass says what happened.
 * THE REAL CODE RUNS: bybitGet, fetchOkxCandlesAsBybit and fetchBybitCandles are cut OUT of app/api/telegram/alert/route.ts and run with the real OKX parser; only the network (exchangeFetch), the guard's pause and the clock are stand-ins, so a wait of 8 s is recorded, not sat out.
 *   B1 (a) a call refused by a rate limit inside a 200 is asked again after the wait and then served: rescued 1, retried 1
 *   B2 (b) a short pause (2 s) is waited out: the wait is the pause plus 100..600 ms; a long one (10 min, a real breaker) is NOT waited for and the candle read goes to OKX at once
 *   B3 (c) the waits stop at the cap: 8 s a wait, twice, 60 s a pass
 *   B4 (d) OKX serves the candles oldest-first with the forming bar last, no skip counted, the fallback counted
 *   B5 (e) both venues refused: exactly one skip and no candles; (f) a 1000PEPEUSDT symbol is never sent to OKX; (g) a 403 is not retried
 *   B6 (h) the health note: empty when Bybit never refused; names the kinds and counts otherwise; (i) the lock-skip log line
 * WHAT THIS CANNOT PROVE: that Bybit's refusals stop in production (the health row of the next passes will say), or the whole pass. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { okxCandlesParams, parseOkxCandles, OKX_MAX_LIMIT } from '../lib/okx.ts';
import { symbolDenominationFactor, OKX_SYMS } from '../lib/coins.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const route = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = route.indexOf('const passBybit = '); const to = route.indexOf('/* ── Bybit klines helper', route.indexOf('async function fetchBybitCandles('));
assert.ok(from > 0 && to > from, 'CONTROL: the Bybit retry code was not found in the alert route');
const body = stripTypeScriptTypes(route.slice(from, to));

type Ex = (url: string | URL, init?: RequestInit) => Promise<Response>;
const T0 = 1_700_000_000_000;   /* the fixed moment every caller of one pass waits at (row 294: they wait at the same time, so a SUM of their pauses is not real time) */
function world(o: { exchangeFetch: Ex; coolingUntil?: (now: number) => number | null }) {
  const sleeps: number[] = []; const counters = { bybitKlineCalls: 0 }; const clock = { now: () => T0 };
  const noteSkip = (c: Record<string, number>, s: string) => { c[s] = (c[s] ?? 0) + 1; };
  const api = new Function('exchangeFetch', 'exchangeCoolingDown', 'okxCandlesParams', 'parseOkxCandles', 'OKX_SYMS', 'OKX_MAX_LIMIT', 'symbolDenominationFactor', 'runCounters', 'noteSkip', 'setTimeout', 'Date', `${body}\nreturn { bybitGet, fetchOkxCandlesAsBybit, fetchBybitCandles, passBybit };`)(
    o.exchangeFetch, () => { const u = o.coolingUntil?.(T0) ?? null; return u === null ? null : { until: u }; }, okxCandlesParams, parseOkxCandles, OKX_SYMS, OKX_MAX_LIMIT, symbolDenominationFactor, counters, noteSkip,
    (fn: () => void, ms: number) => { sleeps.push(ms); fn(); return 0; }, clock,
  ) as { bybitGet: (u: string, o: RequestInit) => Promise<{ res: Response | null; kind: string | null }>; fetchOkxCandlesAsBybit: (s: string, i: string, l: number) => Promise<Array<{ t: number; c: number }>>; fetchBybitCandles: (symbol: string, interval: string, limit: number, skips?: Record<string, number>) => Promise<Array<{ t: number; o: number; c: number }>>; passBybit: { refused: Record<string, number>; retried: number; rescued: number; fallbackOkx: number; sleptMs: number; startedAt: number; wakeUntil: number; wakeQueued: number } };
  return { ...api, sleeps };
}
const LIMIT = JSON.stringify({ retCode: 10006, retMsg: 'Too many visits', result: {} });
const GOOD = JSON.stringify({ retCode: 0, result: { list: [['1700000900000', '101', '102', '100', '101.5', '5', '500'], ['1700000000000', '100', '101', '99', '100.5', '4', '400']] } });
const okxBody = JSON.stringify({ code: '0', data: [['1700000900000', '101', '102', '100', '101.5', '5', '5', '500', '0'], ['1700000000000', '100', '101', '99', '100.5', '4', '4', '400', '1'], ['1699999100000', '99', '100', '98', '99.5', '3', '3', '300', '1']] });
const URL_B = 'https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=15&limit=3';
const j = (text: string, status = 200) => new Response(text, { status });
const isOkx = (u: string | URL) => String(u).includes('okx.com');

test('B1 (a) a rate limit inside a 200 is waited out and the second ask is served', async () => {
  let n = 0; const w = world({ exchangeFetch: async () => (++n === 1 ? j(LIMIT) : j(GOOD)), coolingUntil: (now) => now + 2_000 });
  const { res, kind } = await w.bybitGet(URL_B, {});
  assert.ok(res && kind === null, 'the second ask was not served'); assert.equal(await res!.text(), GOOD, 'the body was changed');
  { const { refused, retried, rescued, fallbackOkx, wakeQueued } = w.passBybit; assert.deepEqual({ refused, retried, rescued, fallbackOkx, wakeQueued }, { refused: { 'rate-limit-in-200': 1 }, retried: 1, rescued: 1, fallbackOkx: 0, wakeQueued: 1 }); } assert.equal(n, 2);   /* BC1 (#3764): the counters also hold startedAt, wakeUntil and wakeQueued */
});

test('B2 (b) a short pause is waited out (pause + 100..600 ms); a long breaker is not waited for and goes to OKX', async () => {
  let n = 0; const w = world({ exchangeFetch: async () => (++n === 1 ? j(LIMIT) : j(GOOD)), coolingUntil: (now) => now + 2_000 });
  await w.bybitGet(URL_B, {}); assert.equal(w.sleeps.length, 1); assert.ok(w.sleeps[0] >= 2_050 && w.sleeps[0] <= 2_700, `waited ${w.sleeps[0]} ms for a 2 s pause`);
  const calls: string[] = []; const w2 = world({ exchangeFetch: async (u) => { calls.push(String(u)); return isOkx(u) ? j(okxBody) : j(LIMIT); }, coolingUntil: (now) => now + 600_000 });
  const candles = await w2.fetchBybitCandles('BTCUSDT', '15', 3, {});
  assert.equal(w2.sleeps.length, 0, 'a 10-minute breaker was waited for'); assert.ok(candles.length > 0, 'OKX did not serve the read'); assert.equal(w2.passBybit.fallbackOkx, 1);
});

test('B3 (c) the waits stop at 8 s a wait, twice, and 20 s of real time after the pass began (BC1: no longer a 60 s sum)', async () => {
  const always = world({ exchangeFetch: async () => j(LIMIT), coolingUntil: (now) => now + 5_000 });
  const r = await always.bybitGet(URL_B, {}); assert.equal(r.res, null); assert.equal(always.sleeps.length, 2, 'asked more or fewer than twice again'); assert.ok(always.sleeps.every((s) => s <= 8_000 + 600));
  const tooLong = world({ exchangeFetch: async () => j(LIMIT), coolingUntil: (now) => now + 9_000 }); await tooLong.bybitGet(URL_B, {}); assert.equal(tooLong.sleeps.length, 0, 'a 9 s pause (over the 8 s cap) was waited for');
  const sum = world({ exchangeFetch: async () => j(LIMIT), coolingUntil: (now) => now + 7_000 }); sum.passBybit.sleptMs = 55_000; await sum.bybitGet(URL_B, {}); assert.equal(sum.sleeps.length, 2, 'the old 60 s SUM still stops a wait (it is only a note now)');
  const late = world({ exchangeFetch: async () => j(LIMIT), coolingUntil: (now) => now + 5_000 }); late.passBybit.startedAt = T0 - 16_000; const lr = await late.bybitGet(URL_B, {}); assert.equal(late.sleeps.length, 0, 'a call waited although its wait ends past 20 s after the pass began'); assert.equal(lr.res, null);
  const early = world({ exchangeFetch: async () => j(LIMIT), coolingUntil: (now) => now + 5_000 }); early.passBybit.startedAt = T0 - 8_000; await early.bybitGet(URL_B, {}); assert.ok(early.sleeps.length >= 1, 'a call 8 s into the pass did not wait for a 5 s pause');
});

test('B4 (d) OKX serves the same candles oldest-first, the forming bar last, no skip, the fallback counted', async () => {
  const w = world({ exchangeFetch: async (u) => (isOkx(u) ? j(okxBody) : j(LIMIT)), coolingUntil: (now) => now + 600_000 });
  const skips: Record<string, number> = {}; const c = await w.fetchBybitCandles('BTCUSDT', '15', 3, skips);
  assert.equal(c.length, 3); assert.deepEqual(c.map((x) => x.t), [...c.map((x) => x.t)].sort((a, b) => a - b), 'not oldest-first'); assert.equal(c[2].c, 101.5, 'the forming bar is not last'); assert.equal(c[0].c, 99.5);
  assert.deepEqual(skips, {}, 'a skip was counted although OKX served the read'); assert.equal(w.passBybit.fallbackOkx, 1);
  const good = world({ exchangeFetch: async () => j(GOOD) }); const g = await good.fetchBybitCandles('BTCUSDT', '15', 2, {}); assert.deepEqual(g.map((x) => x.c), [100.5, 101.5], 'a normal Bybit answer must come back oldest-first and unchanged'); assert.equal(good.passBybit.fallbackOkx, 0);
});

test('B5 (e) both refused = one skip and []; (f) 1000PEPEUSDT is never sent to OKX; (g) a 403 is not retried', async () => {
  const w = world({ exchangeFetch: async (u) => (isOkx(u) ? j('{"code":"50011"}', 429) : j(LIMIT)), coolingUntil: (now) => now + 600_000 });
  const skips: Record<string, number> = {}; assert.deepEqual(await w.fetchBybitCandles('BTCUSDT', '15', 3, skips), []); assert.deepEqual(skips, { bybit: 1 }, 'both refused must be exactly one skip');
  const urls: string[] = []; const p = world({ exchangeFetch: async (u) => { urls.push(String(u)); return j(LIMIT); }, coolingUntil: (now) => now + 600_000 });
  const ps: Record<string, number> = {}; assert.deepEqual(await p.fetchBybitCandles('1000PEPEUSDT', '15', 3, ps), []); assert.ok(!urls.some(isOkx), 'a numeric-prefix symbol was sent to OKX'); assert.deepEqual(ps, { bybit: 1 });
  for (const sym of ['1000BONKUSDT', 'NOSUCHCOINUSDT']) assert.deepEqual(await p.fetchOkxCandlesAsBybit(sym, '15', 3), [], `${sym} must not be tried on OKX`);
  let calls = 0; const f = world({ exchangeFetch: async () => (calls++, j('forbidden', 403)), coolingUntil: (now) => now + 2_000 });
  const r = await f.bybitGet(URL_B, {}); assert.equal(r.res, null); assert.equal(r.kind, 'http-403'); assert.equal(calls, 1, 'a 403 was retried'); assert.equal(f.sleeps.length, 0);
});

test('B6 (h) the health note and (i) the lock-skip log line', () => {
  const note = /const bybitPassNote = \(\): string => \{[\s\S]*?\n  \};/.exec(route)?.[0]; assert.ok(note, 'CONTROL: bybitPassNote was not found');
  const run = (p: unknown) => new Function('passBybit', `${stripTypeScriptTypes(note!)}\nreturn bybitPassNote();`)(p) as string;
  assert.equal(run({ refused: {}, retried: 0, rescued: 0, fallbackOkx: 0, sleptMs: 0 }), '', 'a pass Bybit never refused must add nothing');
  assert.equal(run({ refused: { 'rate-limit-in-200': 3, 'http-403': 1 }, retried: 2, rescued: 1, fallbackOkx: 4, sleptMs: 9000 }), '; bybit rate-limit-in-200 x3, http-403 x1, waited 2, rescued 1, used okx 4');
  assert.equal(run({ refused: {}, retried: 0, rescued: 0, fallbackOkx: 2, sleptMs: 0 }), '; bybit ok, waited 0, rescued 0, used okx 2', 'OKX used with no refusal still says so');
  assert.ok(route.includes("console.log(`[alert] skipped: the run that started ${Math.round((Date.now() - alertRunStartedAt) / 1000)} s ago is still in progress`);"), 'the lock-skip log line changed or is gone');
  assert.ok(route.indexOf('[alert] skipped: the run that started') < route.indexOf("note: 'a run is already in progress'"), 'the log must come before the early return');
  assert.ok(/if \(Object\.keys\(passBybit\.refused\)\.length > 0 \|\| passBybit\.fallbackOkx > 0\) console\.log\(`\[alert\] bybit\$\{bybitPassNote\(\)\}`\);/.test(route), 'the pass log line is gone');
  assert.ok(/resetRunCounters\(\): void \{[\s\S]*?passBybit\.refused = \{\}; passBybit\.retried = 0; passBybit\.rescued = 0; passBybit\.fallbackOkx = 0; passBybit\.sleptMs = 0;/.test(route), 'the pass counters are not reset per pass');
});

/* BC1 (#3764), the alert pass waits out a Bybit pause in real time. A fixed clock stands for "at the same moment". */
const once = () => { const seen = new Map<string, number>(); return async (u: string | URL) => { const k = String(u); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n === 1 ? j(LIMIT) : j(GOOD); }; };
const urlN = (i: number) => `https://api.bybit.com/v5/market/kline?category=linear&symbol=COIN${i}USDT&interval=15&limit=3`;
test('B7 (BC1 1) many calls refused at the same moment each wait the pause: none is a skip', async () => {
  const w = world({ exchangeFetch: once(), coolingUntil: (now) => now + 5_000 });
  const out = await Promise.all(Array.from({ length: 48 }, (_, i) => w.bybitGet(urlN(i), {})));
  assert.equal(out.filter((r) => r.res === null).length, 0, 'a refused call was not asked again'); assert.equal(w.passBybit.retried, 48); assert.equal(w.passBybit.rescued, 48); assert.equal(w.sleeps.length, 48); assert.ok(w.sleeps.every((m) => m >= 5_100), 'a call did not wait the whole pause');
});
test('B8 (BC1 2) the restart is in groups: the n-th waiter waits the pause + floor(n / 4) x 300 ms + 100..300 ms', async () => {
  const w = world({ exchangeFetch: once(), coolingUntil: (now) => now + 5_000 });
  await Promise.all(Array.from({ length: 40 }, (_, i) => w.bybitGet(urlN(i), {})));
  w.sleeps.forEach((m, n) => { const extra = m - 5_000 - Math.floor(n / 4) * 300; assert.ok(extra >= 100 && extra < 300, `waiter ${n}: slept ${m} ms, ${extra} ms beyond the group place`); });
  assert.equal(w.sleeps[3] < w.sleeps[4] || w.sleeps[4] - w.sleeps[3] > -200, true); assert.ok(w.sleeps[39] - w.sleeps[0] >= 9 * 300 - 200, 'the last waiter does not start about 9 groups later');
});
test('B9 (BC1 3) no call waits past 20 s after the pass began: it goes to OKX (candles) or is a skip, as before', async () => {
  const w = world({ exchangeFetch: async (u) => (isOkx(u) ? j(okxBody) : j(LIMIT)), coolingUntil: (now) => now + 5_000 }); w.passBybit.startedAt = T0 - 17_000;
  const sk: Record<string, number> = {}; const c = await w.fetchBybitCandles('BTCUSDT', '15', 3, sk); assert.equal(w.sleeps.length, 0, 'it waited'); assert.ok(c.length > 0, 'OKX did not serve it'); assert.equal(w.passBybit.fallbackOkx, 1); assert.deepEqual(sk, {});
  const w2 = world({ exchangeFetch: async (u) => (isOkx(u) ? j('{"code":"50011"}', 429) : j(LIMIT)), coolingUntil: (now) => now + 5_000 }); w2.passBybit.startedAt = T0 - 17_000; const sk2: Record<string, number> = {}; assert.deepEqual(await w2.fetchBybitCandles('BTCUSDT', '15', 3, sk2), []); assert.deepEqual(sk2, { bybit: 1 }, 'one skip, as before');
});
test('B10 (BC1 4) at most 1 + 2 asks per call, and a wait over 8 s is not waited for', async () => {
  let calls = 0; const w = world({ exchangeFetch: async () => (calls++, j(LIMIT)), coolingUntil: (now) => now + 5_000 }); await w.bybitGet(URL_B, {}); assert.equal(calls, 3, 'more or fewer than 1 + 2 asks'); assert.equal(w.sleeps.length, 2);
  let c2 = 0; const w2 = world({ exchangeFetch: async () => (c2++, j(LIMIT)), coolingUntil: (now) => now + 8_001 }); const r2 = await w2.bybitGet(URL_B, {}); assert.equal(c2, 1, 'it asked again after a pause over 8 s'); assert.equal(w2.sleeps.length, 0); assert.equal(r2.res, null);
  let c3 = 0; const w3 = world({ exchangeFetch: async () => (c3++, j(LIMIT)), coolingUntil: (now) => now + 8_000 }); await w3.bybitGet(URL_B, {}); assert.equal(c3, 3, 'a pause of exactly 8 s is not waited for');
});
test('B11 (BC1 5) a new pause (a later until) restarts the group count', async () => {
  let until = T0 + 5_000; const w = world({ exchangeFetch: once(), coolingUntil: () => until });
  await Promise.all(Array.from({ length: 12 }, (_, i) => w.bybitGet(urlN(i), {}))); assert.equal(w.passBybit.wakeQueued, 12);
  until = T0 + 7_500; await w.bybitGet(urlN(100), {}); assert.equal(w.passBybit.wakeQueued, 1, 'a later pause did not restart the count'); const last = w.sleeps[w.sleeps.length - 1]; assert.ok(last >= 7_500 + 100 && last < 7_500 + 300, `the first waiter of the new pause slept ${last} ms`);
  const sameCount = w.passBybit.wakeQueued; until = T0 + 7_900; await w.bybitGet(urlN(101), {}); assert.equal(w.passBybit.wakeQueued, sameCount + 1, 'a pause only 400 ms later restarted the count (it is the same pause)');
});
