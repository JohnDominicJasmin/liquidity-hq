import test, { beforeEach, mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* QA, row 376 follow-up W17b (PM, 2 Jan 2027): THE SERVER'S AI READ AFTER A STAND-IN READ ANSWERS AS A FRESH PROCESS. lib/arenaStrategyServer.ts serverStrategyRead (the strategy block of Quick and Deep) keeps the alternation's answers in two process memories, repeatCache (this read's answer) and sharedRawCache (the walk's answers per cut-off);
 * neither named the venue. The REAL serverStrategyRead, ribbonCandles, candleMarket and exchangeGuard run with the exchanges stood in (fetch) and a fake clock (Date). Two price paths are FOUND in the test with the app's own detector and walk: at the second candle the first venue's signal is SHOWN (the signal before it is in the other direction) while on the stand-in's
 * candles it is a REPEAT (the signal before it is in the same direction), and the stand-in has a signal on the first candle too, so its pass fills the process memories.
 *   pass 1 (candle 1): BTC read while Binance futures refuses: the stand-in (Bybit) answers
 *   pass 2 (candle 2): Binance answers; BTC is read again, and ETH (never read before: a fresh process for it, the same first-venue path) is read
 *   W17b  the BTC read of pass 2 equals the ETH read of pass 2 (verdict, reason), and both are the first venue's: a call, not "Same direction as the last signal, so it is not shown again."
 *   W17c  the roles turned: the first venue has the repeat and the stand-in the shown call: pass 2 gives the repeat for BTC and for ETH alike
 * A run on code whose memories carry no venue answers BTC from the stand-in's memory and differs from ETH. */
process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
process.env.CRON_SECRET = 'cron_stand_in_secret';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));
const IV = 3_600_000;
const B = Date.UTC(2027, 0, 5, 8, 0, 0);   // a 1h boundary, candle 2's close is the second pass
const w = { phase: { first: 0, stand: 1.3 }, binanceDown: false, bybitOnly: null as string | null, calls: [] as string[], fires: [] as Array<Record<string, unknown>> };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const px = (i: number, ph: number) => 100 + 9 * Math.sin(i / 21 + ph) + 5 * Math.sin(i / 6.3 + 1.7 * ph) + 0.8 * Math.sin(i * 1.9);
const candle = (t: number, ph: number) => { const i = Math.round(t / IV); const o = px(i - 1, ph), c = px(i, ph); return [t, o, Math.max(o, c) + 0.6, Math.min(o, c) - 0.6, c, 10 + (i % 5)]; };
const TFS: Record<string, number> = { '1m': 60_000, '3m': 180_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000, '1': 60_000, '3': 180_000, '5': 300_000, '15': 900_000, '30': 1_800_000, '60': 3_600_000, '120': 7_200_000, '240': 14_400_000, 'D': 86_400_000 };
const rows = (limit: number, ph: number, iv = IV, planned = true) => { const last = Math.floor(Date.now() / iv) * iv, n = Math.min(limit, 1500); return Array.from({ length: n }, (_, k) => { const t = last - (n - 1 - k) * iv; if (planned && iv === IV) return candle(t, ph); const c = 100 + (Math.round(t / iv) % 2) * 0.2; return [t, c, c + 0.5, c - 0.5, c, 100]; }); };
mock.timers.enable({ apis: ['Date'], now: B });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  if (url.host === 'fapi.binance.com' || url.host === 'api.bybit.com' || url.host === 'www.okx.com') {
    const limit = Number(url.searchParams.get('limit') ?? 0); const sym = url.searchParams.get('symbol') ?? ''; w.calls.push(`${url.host} ${sym}`); const iv = TFS[url.searchParams.get('interval') ?? ''] ?? IV; const planned = sym === 'BTCUSDT' || sym === 'ETHUSDT';
    if (url.host === 'fapi.binance.com') { if (w.binanceDown) return json(500, { code: -1, msg: 'down' }); return json(200, rows(limit, w.phase.first, iv, planned).map((r) => r.map(String).concat(['0', '1000', '5', '5', '500', '0']).map((x, i) => (i === 0 ? Number(x) : x)))); }
    if (url.host === 'api.bybit.com') { if (w.bybitOnly && sym !== w.bybitOnly) return json(500, { retCode: 10001 }); return json(200, { retCode: 0, result: { list: [...rows(limit, w.phase.stand, iv, planned)].reverse().map((r) => r.map(String).concat(['1200'])) } }); }
    return json(200, { code: '0', data: [] });
  }
  if (url.host === 'stand-in.invalid') {
    const p = url.pathname;
    if (p.includes('/rpc/')) return new Response(null, { status: 204 });
    if (p.endsWith('_alert_fires')) {
      if (req.method === 'POST') { const rs = JSON.parse(await req.text()) as Array<Record<string, unknown>>; for (const r of rs) w.fires.push({ id: w.fires.length + 1, ...r }); return new Response(null, { status: 201 }); }
      let rs = [...w.fires]; for (const [k, v] of url.searchParams) { if (['select', 'limit', 'order'].includes(k)) continue; const m = /^(eq|gte)\.(.*)$/.exec(v); if (!m) return json(500, { message: 'the stand-in does not answer this filter' }); rs = rs.filter((r) => (m[1] === 'eq' ? String(r[k]) === m[2] : String(r[k] ?? '') >= m[2])); }
      return json(200, rs.slice(0, Number(url.searchParams.get('limit') ?? rs.length)));
    }
    return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  }
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;
const standInNet = globalThis.fetch;
const { serverStrategyRead } = await import('../lib/arenaStrategyServer.ts');
const { clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { GET: track } = await import('../app/api/strategies/track/route.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const { candlesWanted } = await import('../lib/strategies/types.ts');
const { shownResult } = await import('../lib/strategyAlternate.ts');
const { CLOSE_SKEW_MS, dropForming } = await import('../lib/candles.ts');
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
beforeEach(() => { w.binanceDown = false; w.bybitOnly = null; w.calls = []; w.fires = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
type Cn = { time: number; open: number; high: number; low: number; close: number; volume: number };
const closedAt = (ph: number, now: number): Cn[] => dropForming(rows(1500, ph).map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] })) as Cn[], IV, now - CLOSE_SKEW_MS);
const atTime = <T,>(now: number, f: () => T): T => { const keep = Date.now(); mock.timers.setTime(now); try { return f(); } finally { mock.timers.setTime(keep); } };
/** a pair of paths: at candle 2 the first venue's signal is shown and the stand-in's is a repeat of the same direction; the stand-in has a signal at candle 1 too (its pass fills the memories) */
async function findPair(shownFirst: boolean, base: number) {
  const def = findStrategy('ema_stack')!; const T1 = base - IV + 20_000, T2 = base + 20_000; const wanted = candlesWanted(def, IV, T2); const memo = new Map<string, { c: Cn[]; r: ReturnType<typeof def.detect> }>();
  for (let n = 0; n < 400; n++) for (let m = 0; m < 7; m++) {
    const a = 0.173 * n, b = a + 0.9 + 0.11 * m; const sh = shownFirst ? { first: a, stand: b } : { first: b, stand: a };
    const cxs = (ph: number, now: number) => { const k = ph.toFixed(4) + '|' + now; const hit = memo.get(k); if (hit) return hit; const v = atTime(now, () => { const c = closedAt(ph, now); return { c, r: def.detect(c.slice(-wanted), { coin: 'btc', tf: '1h', tfMs: IV, historyComplete: false } as never) }; }); memo.set(k, v); return v; };
    const f2 = cxs(sh.first, T2), s2 = cxs(sh.stand, T2), s1 = cxs(sh.stand, T1); const f1 = cxs(sh.first, T1);
    const ok = (r: { verdict: string; signalDir?: string | null; signalTimestamp?: number | null }) => r.verdict !== 'wait' && !!r.signalDir && r.signalTimestamp != null;
    if (!ok(f2.r) || !ok(s2.r) || !ok(s1.r) || !ok(f1.r) || f2.r.signalDir !== s2.r.signalDir) continue;
    const walk = (c: Cn[], r: { signalDir?: string | null; signalTimestamp?: number | null }) => shownResult(def, c, { ts: r.signalTimestamp!, dir: r.signalDir as 'long' | 'short' }, { window: wanted, ctxAt: () => ({ coin: 'btc', tf: '1h', tfMs: IV, historyComplete: false }) as never, isCancelled: () => false });
    const fShown = (await walk(f2.c, f2.r)).shown, sShown = (await walk(s2.c, s2.r)).shown;
    if (shownFirst ? fShown && !sShown : !fShown && sShown) return sh;
  }
  throw new Error('no pair of price paths was found (400 x 7 tries)');
}
const readOf = async (coin: string) => { const r = await serverStrategyRead(coin, '1h', 'ema_stack', []); const x = r?.readings[0] as unknown as { verdict?: string; reason?: string; status?: string }; return { status: x?.status, verdict: x?.verdict, reason: x?.reason }; };
for (const [name, shownFirst] of [['W17b', true], ['W17c', false]] as const) test(`${name}. after a stand-in read the server's AI read answers as a fresh process: ${shownFirst ? 'the first venue\'s call is shown' : 'the first venue\'s signal is a repeat'}, on BTC (stand-in before) and ETH (never read before) alike`, { timeout: 600_000 }, async () => {
  assert.equal(globalThis.fetch, standInNet, 'the fetch stand-in is not installed'); const base = B + (shownFirst ? 0 : 1) * 86_400_000;   /* each case on its own day: the process memories under test are keyed by candle, so the second case never reads the first one's answers */
  const pair = await findPair(shownFirst, base); w.phase = pair;
  mock.timers.setTime(base - IV + 20_000); w.binanceDown = true; clearCandleCache(); _resetExchangeGuard();
  const p1 = await readOf('btc'); assert.ok(w.calls.some((c) => c.startsWith('api.bybit.com')), 'CONTROL: pass 1 was answered by the stand-in (Bybit)'); assert.equal(p1.status, 'ok', `pass 1: ${JSON.stringify(p1)}`);
  mock.timers.setTime(base + 20_000); w.binanceDown = false; w.calls = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null);
  const btc = await readOf('btc'), eth = await readOf('eth'); assert.ok(w.calls.some((c) => c.startsWith('fapi.binance.com')), 'CONTROL: pass 2 was answered by the first venue');
  assert.equal(eth.status, 'ok', `the fresh coin: ${JSON.stringify(eth)}`); const repeat = /Same direction as the last signal/.test(eth.reason ?? '');
  assert.equal(repeat, !shownFirst, `CONTROL: on the first venue's candles alone the call is ${shownFirst ? 'shown' : 'a repeat'} (the fresh coin says ${JSON.stringify(eth)})`);
  assert.deepEqual(btc, eth, `after a stand-in read BTC answers ${JSON.stringify(btc)}, a fresh process answers ${JSON.stringify(eth)}`);
});

/* W17: THE FIRE LOG (the track route), two passes in one process. Pass 1 (candle 1): Binance futures refuses, only BTC is answered by the stand-in (Bybit), every other coin fails on both venues (an error of the pass, nothing walked). Pass 2 (candle 2): Binance futures answers for all.
 * BTC has its process memory from the stand-in; ETH never had one (a fresh process for it) and reads the same first-venue path. The rows of the rule ema_stack 1h for BTC equal those for ETH (direction, time, price); with the roles turned too. CONTROL: the first venue's path gives at least one row. */
for (const [name, shownFirst] of [['W17', true], ['W17 (roles turned)', false]] as const) test(`${name}. the fire log after a stand-in pass records as a fresh process does on the first venue alone (BTC after a stand-in pass, ETH fresh)`, { timeout: 600_000 }, async () => {
  const base = B + (shownFirst ? 2 : 3) * 86_400_000; const pair = await findPair(shownFirst, base); w.phase = pair;
  const pass = async (now: number) => { globalThis.fetch = standInNet; mock.timers.setTime(now); clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); const res = await track(new Request('https://app.stand-in.invalid/api/strategies/track', { headers: { 'x-cron-secret': 'cron_stand_in_secret' } })); assert.equal(res.status, 200); const body = await res.json() as { evaluated: number }; return body.evaluated; };
  w.binanceDown = true; w.bybitOnly = 'BTCUSDT'; const e1 = await pass(base - IV + 20_000); assert.ok(e1 >= 1, `CONTROL: pass 1 evaluated ${e1} unit(s)`); const after1 = w.fires.filter((r) => r.rule_key === 'strat_ema_stack_1h' && r.coin === 'btc').length; w.fires = [];   /* the table is empty again (the rows of pass 1 are not what is compared); the process keeps its memory */
  w.binanceDown = false; w.bybitOnly = null; const e2 = await pass(base + 20_000); assert.ok(e2 >= 3, `CONTROL: pass 2 evaluated ${e2} unit(s)`);
  const pick = (coin: string) => w.fires.filter((r) => r.rule_key === 'strat_ema_stack_1h' && r.coin === coin).map((r) => `${r.dir}@${r.fired_at}:${r.price_at_fire}`).sort();
  const btc = pick('btc'), eth = pick('eth'); console.log(`[W376] ${name}: rows BTC ${btc.length} (after pass 1: ${after1}), ETH ${eth.length}`);
  if (shownFirst) assert.ok(eth.length >= 1, 'CONTROL: the first venue\'s path logs no row of this rule on the fresh coin, so the case proves nothing');
  assert.deepEqual(btc, eth, `after a stand-in pass BTC logged ${JSON.stringify(btc)}, a fresh process logs ${JSON.stringify(eth)}`);
});
