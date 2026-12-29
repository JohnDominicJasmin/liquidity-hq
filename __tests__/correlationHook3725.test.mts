/* QA: #3725, the hook cells of PM's review (a, d, f) and step 6 of "How to test". The REAL lib/useCorrelationReturns.ts runs in the small hooks runtime (__tests__/_hooksRuntime.mts) with fetch stood in and the clock of Date mocked.
 *   H1  (a) the batch request fails and Binance refuses: 24h has all 50 coins (Bybit rows, sent newest first, sorted by time), and their returns equal those of a direct 25-candle read of the same candles
 *   H2  (d) a held set whose every coin is more than one candle behind: the page shows the reading line (loading, nothing in done, no rets), not "failed" (allFailed false)
 *   H3  (f) a held set read at 12:58 and shown at 13:05 with the refresh failing: the newest return ends on the 11:00 candle (the 12:00 candle is not counted as closed at its 12:58 price)
 *   H4  step 6: on the second open of a range the rows are on screen before any request settles, and readAt is the held set's own read time
 * NOT PROVEN HERE: the page on screen, the real exchanges, the browser time. */
import test, { mock, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';

/* a module instance per test (the query string): the sets already read in this visit are kept in the module, and each test needs its own */
const load = async (n: string) => ((await import(`../lib/useCorrelationReturns.ts?t=${n}`)) as typeof import('../lib/useCorrelationReturns.ts')).useCorrelationReturns;
const { COINS, BINANCE_SYMS, BYBIT_SYMS } = await import('../lib/coins.ts');
const { closedByTime, timedReturns } = await import('../lib/correlationMath.ts');

const H = 3_600_000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const seed = (id: string) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0);
/** oldest-first candles of one coin, the last one OPEN at `lastOpen` (the forming one when the clock is inside it) */
const candles = (id: string, limit: number, lastOpen: number, ms: number = H) => Array.from({ length: limit }, (_, i) => { const t = lastOpen - (limit - 1 - i) * ms; return [t, 100 + (seed(id) % 50) + Math.sin(t / ms / 3 + seed(id)) * 5] as [number, number]; });
const symOf: Record<string, string> = {}; for (const c of COINS) { const b = (BINANCE_SYMS as Record<string, string>)[c], y = (BYBIT_SYMS as Record<string, string>)[c]; if (b) symOf[b] = c; if (y) symOf[y] = c; }

const world = { mode: 'batch' as 'batch' | 'no-batch-no-binance' | 'down' | 'hold', lastOpen: Date.UTC(2026, 11, 29, 12, 0, 0), readTs: Date.UTC(2026, 11, 29, 12, 58, 0), calls: [] as string[] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input instanceof Request ? input.url : input), 'http://localhost'); const url = u.pathname + u.search; world.calls.push(url);
  if (world.mode === 'down') throw new Error('network down');
  if (world.mode === 'hold') return new Promise<Response>(() => undefined);
  const limit = Number(u.searchParams.get('limit')); const iv = u.searchParams.get('interval'); const ms = iv === '4h' || iv === '240' ? 4 * H : H;
  if (u.pathname === '/api/market/close-set') { if (world.mode === 'no-batch-no-binance') return json(500, { error: 'down' }); const coins: Record<string, [number, number][]> = {}; for (const id of COINS) coins[id] = candles(id, limit, world.lastOpen, ms); return json(200, { interval: u.searchParams.get('interval'), limit, coins, missing: [], ts: world.readTs }); }
  if (u.pathname === '/api/market/klines') {
    const id = symOf[u.searchParams.get('symbol') ?? '']; const source = u.searchParams.get('source');
    if (source === 'bybit') return json(200, { result: { list: [...candles(id, limit, world.lastOpen, ms)].reverse().map((r) => [String(r[0]), '1', '2', '0.5', String(r[1]), '10', '10']) } });
    return json(451, { error: 'refused' });
  }
  throw new Error(`unexpected request ${url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
beforeEach(() => { mock.timers.reset(); world.calls = []; world.mode = 'batch'; });
const settle = async (h: { current: { loading: boolean } }, rounds = 60) => { for (let i = 0; i < rounds && h.current.loading; i++) { await flush(2); await new Promise((r) => setTimeout(r, 5)); } };

test('H1. (a) the batch fails and Binance refuses: 24h has every coin from Bybit rows (sorted) and the numbers of a direct 25-candle read', async () => {
  const useCorrelationReturns = await load('h1');
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 12, 30, 0) }); world.lastOpen = Date.UTC(2026, 11, 29, 12, 0, 0); world.mode = 'no-batch-no-binance';
  const h = mount(() => useCorrelationReturns('24h'));
  try {
    await settle(h); assert.equal(h.current.loading, false, 'the read did not finish'); assert.equal(Object.keys(h.current.rets).length, COINS.length, `coins with returns: ${Object.keys(h.current.rets).length}`);
    assert.ok(world.calls.some((c) => c.startsWith('/api/market/close-set')), 'the batch was tried first'); assert.ok(world.calls.some((c) => c.includes('source=bybit')), 'Bybit rows were read');
    const at = Date.UTC(2026, 11, 29, 12, 30, 0);
    for (const id of COINS) { const direct = timedReturns(closedByTime(candles(id, 25, world.lastOpen).map(([t, c]) => ({ t, c })), H, at), H); assert.deepEqual(h.current.rets[id], direct, `${id}: 24h is not the direct 25-candle read`); }
  } finally { h.unmount(); mock.timers.reset(); }
});

test('H2. (d) a held set with every coin more than one candle behind: the reading line, not "failed"', async () => {
  const useCorrelationReturns = await load('h2');
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 12, 30, 0) }); world.lastOpen = Date.UTC(2026, 11, 29, 12, 0, 0); world.readTs = Date.UTC(2026, 11, 29, 12, 30, 0);
  const first = mount(() => useCorrelationReturns('30d'));
  try { await settle(first); assert.equal(first.current.loading, false); assert.ok(Object.keys(first.current.rets).length > 40, 'the first read filled the page'); } finally { first.unmount(); }
  mock.timers.setTime(Date.UTC(2026, 11, 29, 20, 30, 0)); world.mode = 'hold';   /* 8 hours later: every coin of the held 4h set is more than one candle behind; the new read never answers */
  const second = mount(() => useCorrelationReturns('30d'));
  try {
    await flush(4);
    assert.equal(second.current.loading, true, 'the reading line must show'); assert.equal(second.current.done.size, 0, 'nothing is done yet'); assert.equal(second.current.allFailed, false, 'the page said "failed" for a read that has not answered'); assert.equal(Object.keys(second.current.rets).length, 0, 'an old held set was shown as current');
  } finally { second.unmount(); mock.timers.reset(); }
});

test('H3. (f) a set read at 12:58 and shown at 13:05 with a failing refresh: the newest return ends on the 11:00 candle', async () => {
  const useCorrelationReturns = await load('h3');
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 12, 58, 0) }); world.lastOpen = Date.UTC(2026, 11, 29, 12, 0, 0); world.readTs = Date.UTC(2026, 11, 29, 12, 58, 0);
  const first = mount(() => useCorrelationReturns('7d'));
  try { await settle(first); assert.equal(first.current.loading, false); const ts = first.current.rets.btc?.ts ?? []; assert.equal(ts[ts.length - 1], Date.UTC(2026, 11, 29, 11, 0, 0), 'at 12:58 the newest return ends on the 11:00 candle'); } finally { first.unmount(); }
  mock.timers.setTime(Date.UTC(2026, 11, 29, 13, 5, 0)); world.mode = 'down';
  const second = mount(() => useCorrelationReturns('7d'));
  try {
    await flush(6); const ts = second.current.rets.btc?.ts ?? []; assert.ok(ts.length > 0, 'the held set was not shown');
    assert.equal(ts[ts.length - 1], Date.UTC(2026, 11, 29, 11, 0, 0), 'the 12:00 candle was counted as closed at its 12:58 price');
    await settle(second, 20); const ts2 = second.current.rets.btc?.ts ?? []; assert.equal(ts2[ts2.length - 1], Date.UTC(2026, 11, 29, 11, 0, 0), 'after the failed refresh the newest return moved');
  } finally { second.unmount(); mock.timers.reset(); }
});

test('H4. step 6: the second open of a range shows its rows before any request settles, and readAt is the held set\'s read time', async () => {
  const useCorrelationReturns = await load('h4');
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 12, 30, 0) }); world.lastOpen = Date.UTC(2026, 11, 29, 12, 0, 0); world.readTs = Date.UTC(2026, 11, 29, 12, 29, 41);
  const first = mount(() => useCorrelationReturns('24h'));
  try { await settle(first); assert.equal(first.current.loading, false); assert.equal(first.current.readAt, world.readTs, 'readAt is the server\'s read time of the batch'); } finally { first.unmount(); }
  mock.timers.setTime(Date.UTC(2026, 11, 29, 12, 33, 0)); world.mode = 'hold'; world.calls = [];
  const second = mount(() => useCorrelationReturns('24h'));
  try {
    await flush(4);
    assert.ok(Object.keys(second.current.rets).length > 40, `rows on screen before any request settles: ${Object.keys(second.current.rets).length}`); assert.equal(second.current.loading, false);
    assert.equal(second.current.readAt, Date.UTC(2026, 11, 29, 12, 29, 41), 'readAt must be when the held candles were read, not the time of the click (12:33)'); assert.ok(world.calls.length > 0, 'the range is read again behind the rows');
  } finally { second.unmount(); mock.timers.reset(); }
});
