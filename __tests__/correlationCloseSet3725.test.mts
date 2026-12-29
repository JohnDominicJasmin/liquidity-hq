/* QA: #3725 "the Correlation page reads every coin in one request and keeps each range for the visit": the unit asserts of its "How to test" (1 to 4) and the route cells of PM's review (b, c, e). The real lib/closeSet.ts and the real
 * app/api/market/close-set/route.ts, with fetch stood in (every request recorded) and, for the route, the clock of Date mocked. The hook cells (a, d, f, 6) are in correlationHook3725.test.mts.
 *   U1  loadCloseSet: per coin Binance spot or futures first (by binanceKlineSource), Bybit linear when Binance refuses or sends nothing; a coin with no Binance symbol reads Bybit only; rows are [open time, close] and sorted by time (Bybit sends newest first)
 *   U2  one coin that never answers: the answer comes at the deadline with the other 49 coins and that coin in `missing`; a late answer does not enter the answer (CLOSE_SET_DEADLINE_MS is 4,000)
 *   U3  closeSetExpiresAt / closeSetRemainingMs: complete 1h 300,000, 4h 900,000; any coin missing 30,000; never past the close of the candle the read started in (a read 2 min before the hour: 120,000)
 *   U4  the same numbers: a 24h range cut from the 169 set equals a direct 25-candle read; Bybit rows (newest first, sorted) give the same returns as the same candles from Binance
 *   R1  (b) the Cache-Control of a complete 1h set 4 min old says at most 60 s, and never past its candle's close
 *   R2  (c) a read that starts 2 s before the hour and ends after it gets `ts` before the hour and expires at the hour (it is read again after the hour)
 *   R3  (e) a coin that answers after the deadline is not in the answer, our own request is not aborted (no failed call counted at the exchange guard), and the stored answer is the one given
 *   R4  the route answers 400 for a shape the page does not use (it is a fan-out of 50 upstream reads)
 *   P1  the route is in the polled-routes list of closedCandleAndPolledCache B3 (sends the polled header)
 * NOT PROVEN HERE: the real exchanges, the browser time on live (PM judges it), the page on screen. */
import test, { mock, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true }; return n(s, c); }`));

const { loadCloseSet, CLOSE_SET_SHAPES, CLOSE_SET_DEADLINE_MS, CLOSE_SET_FULL_TTL_MS, CLOSE_SET_INCOMPLETE_TTL_MS, closeSetExpiresAt, closeSetRemainingMs } = await import('../lib/closeSet.ts');
const { COINS, BINANCE_SYMS, BYBIT_SYMS, binanceKlineSource } = await import('../lib/coins.ts');
const { closedByTime, timedReturns, pearsonByTime } = await import('../lib/correlationMath.ts');
const { _resetExchangeGuard, _exchangeGuardStats } = await import('../lib/exchangeGuard.ts');
const { NextRequest } = await import('next/server');
const { GET } = await import('../app/api/market/close-set/route.ts');

const H = 3_600_000;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/* the candles of one coin: oldest first, closes that depend on the coin and the candle (so a wrong pairing would show) */
const T_END = Date.UTC(2026, 11, 29, 12, 0, 0);
const seed = (id: string) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0);
const candles = (id: string, interval: '1h' | '4h', limit: number, end = T_END) => { const ms = interval === '1h' ? H : 4 * H; return Array.from({ length: limit }, (_, i) => { const t = end - (limit - i) * ms; return [t, 100 + (seed(id) % 50) + Math.sin(t / ms / 3 + seed(id)) * 5]; }); };

type Hit = { host: string; symbol: string; interval: string; limit: number; signal?: AbortSignal };
interface Net { hits: Hit[]; binance: 'ok' | 'refuse' | 'empty'; hold: Set<string>; releases: Array<() => void>; clockTick?: () => void; }
const net: Net = { hits: [], binance: 'ok', hold: new Set(), releases: [] };
const symOf: Record<string, string> = {}; for (const c of COINS) { const b = (BINANCE_SYMS as Record<string, string>)[c], y = (BYBIT_SYMS as Record<string, string>)[c]; if (b) symOf[b] = c; if (y) symOf[y] = c; }
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input instanceof Request ? input.url : input)); const symbol = u.searchParams.get('symbol') ?? ''; const interval = (u.searchParams.get('interval') ?? '') as string; const limit = Number(u.searchParams.get('limit'));
  if (!['api.binance.com', 'fapi.binance.com', 'api.bybit.com'].includes(u.host)) throw new Error(`a request left for ${u.host}`);
  net.hits.push({ host: u.host, symbol, interval, limit, signal: init?.signal ?? undefined }); net.clockTick?.(); net.clockTick = undefined;
  const id = symOf[symbol]; const iv = (interval === '60' || interval === '1h') ? '1h' : '4h'; const rows = candles(id, iv, limit);
  const answer = () => {
    if (u.host === 'api.bybit.com') return json(200, { result: { list: [...rows].reverse().map((r) => [String(r[0]), '1', '2', '0.5', String(r[1]), '10', '10']) } });
    if (net.binance === 'refuse') return json(451, { msg: 'refused' }); if (net.binance === 'empty') return json(200, []);
    return json(200, rows.map((r) => [r[0], '1', '2', '0.5', String(r[1]), '10']));
  };
  if (net.hold.has(symbol)) return new Promise<Response>((res) => { net.releases.push(() => res(answer())); });
  return answer();
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
beforeEach(() => { net.hits = []; net.binance = 'ok'; net.hold = new Set(); net.releases = []; net.clockTick = undefined; _resetExchangeGuard(); });
const fetchFn = ((url: string, init?: { signal?: AbortSignal }) => globalThis.fetch(url, init as RequestInit)) as never;

/* ── U1 ── */
test('U1. per coin: Binance (spot or futures by its own source) first, Bybit linear after a refusal or an empty answer; a coin with no Binance symbol reads Bybit only; rows [time, close], oldest first', async () => {
  const set = await loadCloseSet('1h', 169, fetchFn);
  assert.equal(Object.keys(set.coins).length, COINS.length, 'every coin answered'); assert.deepEqual(set.missing, []);
  for (const id of COINS) {
    const bn = (BINANCE_SYMS as Record<string, string>)[id], by = (BYBIT_SYMS as Record<string, string>)[id];
    const mine = net.hits.filter((h) => symOf[h.symbol] === id);
    if (bn) { const first = mine[0]; assert.ok(first, `${id}: no request`); assert.equal(first.host, binanceKlineSource(id) === 'binance' ? 'api.binance.com' : 'fapi.binance.com', `${id}: the first read is not its own Binance source`); assert.equal(mine.length, 1, `${id}: Bybit was asked although Binance answered`); }
    else { assert.ok(by, `${id}: no symbol on either venue`); assert.deepEqual(mine.map((h) => h.host), ['api.bybit.com'], `${id}: no Binance symbol, Bybit only`); }
    const rows = set.coins[id]; assert.ok(rows.length === 169 && rows.every((r) => r.length === 2 && Number.isFinite(r[0]) && Number.isFinite(r[1])), `${id}: rows are not [time, close]`); assert.ok(rows.every((r, i) => i === 0 || r[0] > rows[i - 1][0]), `${id}: not sorted by time`);
  }
  net.hits = []; net.binance = 'refuse'; const refused = await loadCloseSet('1h', 169, fetchFn);
  for (const id of COINS) { const mine = net.hits.filter((h) => symOf[h.symbol] === id); if ((BINANCE_SYMS as Record<string, string>)[id]) assert.deepEqual(mine.map((h) => h.host === 'api.bybit.com' ? 'bybit' : 'binance'), ['binance', 'bybit'], `${id}: Binance refused: Bybit is next`); }
  const s1 = set.coins.btc, s2 = refused.coins.btc; assert.deepEqual(s2, s1, 'btc: the Bybit rows (sent newest first, sorted by time) are the same candles as the Binance rows');
  net.hits = []; net.binance = 'empty'; const empty = await loadCloseSet('4h', 181, fetchFn); assert.equal(Object.keys(empty.coins).length, COINS.length, 'an empty Binance answer falls to Bybit'); assert.ok(net.hits.some((h) => h.host === 'api.bybit.com' && h.interval === '240'), 'the 4h Bybit interval is 240');
});

/* ── U2 ── */
test('U2. one coin that never answers: the answer comes at the deadline with the other coins; the late coin is named in missing and does not enter later', async () => {
  assert.equal(CLOSE_SET_DEADLINE_MS, 4_000); const slow = 'eth'; net.hold = new Set([(BINANCE_SYMS as Record<string, string>)[slow]]);
  const t0 = Date.now(); const set = await loadCloseSet('1h', 169, fetchFn, 200); const took = Date.now() - t0;
  assert.ok(took >= 180 && took < 2_000, `the answer took ${took} ms, the deadline was 200 ms`);
  assert.equal(Object.keys(set.coins).length, COINS.length - 1); assert.deepEqual(set.missing, [slow]); assert.equal(slow in set.coins, false);
  for (const r of net.releases) r(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(slow in set.coins, false, 'a late answer entered the set that was already given'); assert.deepEqual(set.missing, [slow]);
});

/* ── U3 ── */
test('U3. how long an answer is served', () => {
  const at1h = Date.UTC(2026, 11, 29, 12, 10, 0), at4h = Date.UTC(2026, 11, 29, 8, 0, 5), before = Date.UTC(2026, 11, 29, 11, 58, 0);
  assert.equal(CLOSE_SET_FULL_TTL_MS['1h'], 300_000); assert.equal(CLOSE_SET_FULL_TTL_MS['4h'], 900_000); assert.equal(CLOSE_SET_INCOMPLETE_TTL_MS, 30_000);
  assert.equal(closeSetExpiresAt({ missing: [], ts: at1h }, '1h') - at1h, 300_000); assert.equal(closeSetExpiresAt({ missing: [], ts: at4h }, '4h') - at4h, 900_000);
  assert.equal(closeSetExpiresAt({ missing: ['eth'], ts: at1h }, '1h') - at1h, 30_000); assert.equal(closeSetExpiresAt({ missing: ['eth'], ts: at4h }, '4h') - at4h, 30_000);
  assert.equal(closeSetExpiresAt({ missing: [], ts: before }, '1h') - before, 120_000, 'a complete read 2 min before the hour is not served past the hour');
  assert.equal(closeSetExpiresAt({ missing: [], ts: Date.UTC(2026, 11, 29, 11, 59, 58) }, '1h'), Date.UTC(2026, 11, 29, 12, 0, 0));
  assert.equal(closeSetRemainingMs({ missing: [], ts: Date.UTC(2026, 11, 29, 12, 0, 5) }, '1h', Date.UTC(2026, 11, 29, 12, 4, 5)), 60_000, 'a 4-minute-old set has 1 minute left, not 5');
  assert.equal(closeSetRemainingMs({ missing: [], ts: at1h }, '1h', at1h + 10 * 60_000), 0, 'never below 0');
  assert.deepEqual(CLOSE_SET_SHAPES.map((s) => `${s.interval}:${s.limit}`), ['1h:169', '4h:181']);
});

/* ── U4 ── */
test('U4. the same numbers: 24h cut from the 169 set is a 25-candle read; Bybit rows give the same returns as Binance rows', () => {
  const ms = H; const at = T_END + 120_000;
  const toRet = (rows: Array<[number, number]>, limit: number) => timedReturns(closedByTime(rows.slice(-limit).map(([t, c]) => ({ t, c })), ms, at), ms);
  const a = candles('btc', '1h', 169) as Array<[number, number]>, b = candles('eth', '1h', 169) as Array<[number, number]>;
  const direct = (id: string) => candles(id, '1h', 25) as Array<[number, number]>;
  for (const id of ['btc', 'eth']) assert.deepEqual(toRet(id === 'btc' ? a : b, 25), toRet(direct(id), 25), `${id}: 24h cut from 169 is not the 25-candle read`);
  assert.equal(pearsonByTime(toRet(a, 25), toRet(b, 25)), pearsonByTime(toRet(direct('btc'), 25), toRet(direct('eth'), 25)), 'the pair value differs');
  const newestFirst = [...a].reverse(); const sorted = [...newestFirst].sort((x, y) => x[0] - y[0]); assert.deepEqual(toRet(sorted, 25), toRet(a, 25), 'Bybit order, sorted by time, is not the Binance series');
  assert.notDeepEqual(toRet(newestFirst, 25), toRet(a, 25), 'CONTROL: without the sort the newest-first rows would give other returns');
});

/* ── R1 to R4: the route ── */
const get = (interval: string, limit: number) => GET(new NextRequest(`http://localhost/api/market/close-set?interval=${interval}&limit=${limit}`, { headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}` } }));
const maxAge = (res: Response) => Number(/s-maxage=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? NaN);

test('R1. (b) the Cache-Control of a complete 1h set 4 min old says at most 60 s and never past its candle\'s close', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 14, 0, 5) });
  try {
    const first = await get('1h', 169); assert.equal(first.status, 200); const hitsAfterFirst = net.hits.length; assert.ok(hitsAfterFirst >= COINS.length, 'the first read asked for every coin');
    const body = await first.json() as { ts: number; missing: string[] }; assert.deepEqual(body.missing, []); assert.equal(body.ts, Date.UTC(2026, 11, 29, 14, 0, 5), 'ts is the start of the read');
    assert.ok(maxAge(first) <= 300 && maxAge(first) > 0, `a fresh complete 1h set says ${maxAge(first)} s`);
    mock.timers.setTime(Date.UTC(2026, 11, 29, 14, 4, 5)); const later = await get('1h', 169);
    assert.equal(net.hits.length, hitsAfterFirst, 'the held set was read again inside its window'); assert.ok(maxAge(later) <= 60, `a 4-minute-old set says ${maxAge(later)} s (at most 60)`); assert.equal(maxAge(later), 60);
    mock.timers.setTime(Date.UTC(2026, 11, 29, 14, 59, 59)); const closeToHour = await get('1h', 169); assert.ok(net.hits.length > hitsAfterFirst, 'an expired set (5 min) must be read again');
    assert.ok(maxAge(closeToHour) <= 1, `a set read 1 s before the hour says ${maxAge(closeToHour)} s: it must not be served past the hour`);
  } finally { mock.timers.reset(); }
});

test('R2. (c) a read that starts 2 s before the hour and ends after it gets ts before the hour and expires at the hour', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 16, 59, 58) });
  try {
    net.clockTick = () => mock.timers.setTime(Date.UTC(2026, 11, 29, 17, 0, 2));   /* the first upstream request is answered after the hour */
    const r = await get('1h', 169); const body = await r.json() as { ts: number }; assert.equal(body.ts, Date.UTC(2026, 11, 29, 16, 59, 58), 'ts must be the start of the read, before the hour');
    assert.equal(maxAge(r), 0, 'a set read before the hour and answered after it must not be served');
    const before = net.hits.length; mock.timers.setTime(Date.UTC(2026, 11, 29, 17, 0, 3)); const again = await get('1h', 169);
    assert.ok(net.hits.length > before, 'after the hour the set is read again'); assert.equal((await again.json() as { ts: number }).ts, Date.UTC(2026, 11, 29, 17, 0, 3));
  } finally { mock.timers.reset(); }
});

test('R3. (e) a coin that answers after the deadline: not in the answer, our own request not aborted, no failed call at the guard, the held answer unchanged', { timeout: 30_000 }, async () => {
  const slowId = 'sol'; const slowSym = (BINANCE_SYMS as Record<string, string>)[slowId]; net.hold = new Set([slowSym]);
  const before = JSON.stringify(_exchangeGuardStats());
  const res = await get('4h', 181); const body = await res.json() as { coins: Record<string, unknown>; missing: string[] };
  assert.deepEqual(body.missing, [slowId], 'the slow coin is named in missing'); assert.equal(slowId in body.coins, false); assert.equal(Object.keys(body.coins).length, COINS.length - 1);
  const slowHit = net.hits.find((h) => h.symbol === slowSym)!; assert.ok(slowHit, 'the slow coin was asked'); assert.equal(slowHit.signal?.aborted ?? false, false, 'our own deadline aborted the request (the guard would count a failed call)');
  assert.ok(maxAge(res) <= 30, `an incomplete answer says ${maxAge(res)} s (at most 30)`);
  for (const r of net.releases) r(); await new Promise((r) => setTimeout(r, 80));
  const stats = _exchangeGuardStats() as Record<string, { refused: number; trips: number; open: boolean }>; const prev = JSON.parse(before) as typeof stats;
  for (const ex of ['binance', 'bybit']) { assert.equal(stats[ex].open, false, `${ex}: the guard opened its breaker`); assert.equal(stats[ex].trips, prev[ex].trips, `${ex}: a trip was counted`); assert.equal(stats[ex].refused, prev[ex].refused, `${ex}: a refusal was counted`); }
  const hitsBefore = net.hits.length; const again = await get('4h', 181); const b2 = await again.json() as { missing: string[] }; assert.deepEqual(b2.missing, [slowId], 'the held answer is the one given: the late coin did not enter it'); assert.equal(net.hits.length, hitsBefore, 'the held answer was served (inside its 30 s)');
});

test('R4. a shape the page does not use is refused (each shape is a fan-out of 50 upstream reads)', async () => {
  for (const [i, l] of [['1h', 168], ['15m', 169], ['1h', 1000], ['4h', 169], ['', 0]] as const) { const r = await get(i, l); assert.equal(r.status, 400, `${i}:${l} answered ${r.status}`); }
  assert.equal(net.hits.length, 0, 'an upstream read was made for a refused shape');
});

/* ── P1 ── */
test('P1. the route is in the polled-routes list of closedCandleAndPolledCache B3 and sends the polled header', () => {
  const list = read('__tests__/closedCandleAndPolledCache.test.mts'); assert.match(list, /'app\/api\/market\/close-set\/route\.ts'/, 'POLLED_ROUTES does not list the close-set route');
  assert.match(read('app/api/market/close-set/route.ts'), /polledCacheControl\(/, 'the route does not send the polled header');
});
