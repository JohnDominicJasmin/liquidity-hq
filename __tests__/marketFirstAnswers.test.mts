/* QA: fix/market-first-answers-stay-warm (PM 2026-12-24, from the quiet-hour table #1263: the RSI table 6.3 s and the premium index 5.8 s for the first request after a quiet stretch). Expected values come from Dev's written rules:
 *   S1  the slow RSI group is cachedRefresh('market-rsi:slow', 15 min, 10 min): a table 16 to 25 minutes old is answered AT ONCE with its true age and ONE background refresh runs (single flight); older than 25 minutes is a cold fill (awaited)
 *   S2  the fast group keeps 3 minutes + 60 s; the partial-failure guard uses each group's own window (a refresh that mostly failed does not replace a servable table)
 *   P1  /api/proxy?type=premium-index (swrMs 4 min): held 61 s to 5 min: answered at once, x-data-stale 1, x-data-age-ms = the TRUE age (now minus the fetch time), one background refresh; under 60 s: no stale headers; over 5 min: cold; a failed refresh keeps the old entry until it ages out; no other type has swrMs
 *   W1  warmMarketReads(): production only; calls warmRsiSlow() and ONE GET of http://127.0.0.1:${PORT||3000}/api/proxy?type=premium-index with a 15 s timeout; never throws, never awaited
 *   W2  warmRsiSlow(): a slow table younger than 15 minutes costs no request; 15 to 25 minutes old refreshes in the background; an empty cache fills; the fast group is never touched
 *   I1  the market ingest route calls warmMarketReads inside a try, AFTER the last feed, not awaited, and answers 200 whatever it does
 *   M1  planted defects (end of file): by hand only (QA_MUTATIONS=1), about 90 s; the unit job skips it
 *
 * TWO THINGS THIS FILE CANNOT SEE FROM OUTSIDE (accepted by PM 2026-12-25):
 *   1. The partial-refresh guard's OWN window (marketRsi staleWindow: 60 s for the fast group, 10 minutes for the slow one): with the window forced to 60 s for both groups every probe here stays green, because the stand-in's mostly-failing answer does not reach the guard branch. The slow window itself is pinned by S1 (16 to 25 minutes old answered at once) and the keep-the-last-table rule by S2.
 *   2. "The 15-minute hold is also set after a GOOD slow refresh": unobservable, the slow table's TTL is 15 minutes, the same as the hold, so by the time a table is old enough to refresh the hold has ended too.
 *
 * THE PROCESS MUST END: a refresh left asleep in the exchange guard (frozen clock) kept node alive and cancelled the unit job on 2026-12-25; see the timer release at the top and drain()/quietLoop() below. */
import test, { mock, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import ts from 'typescript';
import { isMarketHost, marketStandIn } from './_marketStandIn.mts';

/* THE PROCESS MUST BE ABLE TO END (CI hang 2026-12-25: the unit job sat 19 minutes and was cancelled). A background refresh that was still running when the last test ended keeps sleeping on real timers while the clock is frozen, and a pending timer keeps node alive. Every timer made here is remembered; when the tests are over they are all let go (unref) and so is every later one, so a refresh left over cannot hold the process. */
const realSetTimeout = globalThis.setTimeout; let testsOver = false; const liveTimers = new Set<ReturnType<typeof setTimeout>>();
globalThis.setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) => { const h = realSetTimeout(fn, ms, ...rest); if (testsOver) h.unref(); else liveTimers.add(h); return h; }) as typeof setTimeout;

register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
     if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
     return next(specifier, context);
   }`));
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
mock.timers.enable({ apis: ['Date'], now: T0 });
const tick = (ms: number) => mock.timers.tick(ms);
const MIN = 60_000;
process.env.CRON_SECRET = 'qa-cron-secret-mk';
delete process.env.NEXT_PUBLIC_APP_ENV;
const { NextRequest } = await import('next/server');
const cache = await import('../lib/apiCache.ts');
const cronAuth = await import('../lib/cronAuth.ts');
const guard = await import('../lib/exchangeGuard.ts');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const real = (ms: number) => new Promise((r) => setTimeout(r, ms));
mock.method(console, 'log', () => {}); mock.method(console, 'warn', () => {}); mock.method(console, 'error', () => {});

/* ═════════════ the world ═════════════ */
const world = {
  market: 'ok' as 'ok' | 'down' | 'banned' | 'mostly', mostlyN: 0, opens: [] as Array<() => void>, slowCalls: 0, fastCalls: 0, proxyCalls: 0, pv: 1, proxyMode: 'ok' as 'ok' | 'down', warmCalls: [] as Array<{ url: string; signal: unknown; cache: unknown }>,
  warmMode: 'ok' as 'ok' | 'throwsSync' | 'never', gate: { fast: null as null | Promise<void>, slow: null as null | Promise<void>, proxy: null as null | Promise<void> }, stray: [] as string[],
};
const closeGate = (k: 'fast' | 'slow' | 'proxy') => { let open!: () => void; world.gate[k] = new Promise<void>((r) => { open = () => { world.gate[k] = null; r(); }; }); world.opens.push(open); return open; };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (world.warmMode === 'throwsSync' && new URL(String(input instanceof Request ? input.url : input)).hostname === '127.0.0.1') throw new TypeError('sync fetch failure');
  const req = input instanceof Request ? input : new Request(String(input), init); const url = new URL(req.url);
  if (url.hostname === '127.0.0.1') { world.warmCalls.push({ url: req.url, signal: init?.signal, cache: init?.cache }); if (world.warmMode === 'never') await new Promise(() => {}); return json(200, []); }
  await new Promise((r) => setImmediate(r));
  if (isMarketHost(url.host)) {
    if (url.pathname === '/fapi/v1/premiumIndex' && !url.searchParams.get('symbol')) {
      world.proxyCalls++; if (world.gate.proxy) await world.gate.proxy; if (world.proxyMode === 'down') return new Response('down', { status: 500 });
      return json(200, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'].map((symbol) => ({ symbol, markPrice: String(100 * world.pv), indexPrice: '100', estimatedSettlePrice: '100', lastFundingRate: '0.0001', nextFundingTime: 1, interestRate: '0.0001', time: Date.now() })));
    }
    if (url.pathname.endsWith('/klines') || url.pathname.startsWith('/v5/market/kline')) {
      const iv = url.searchParams.get('interval'); const fast = iv === '5m' || iv === '5';
      if (fast) { world.fastCalls++; if (world.gate.fast) await world.gate.fast; } else { world.slowCalls++; if (world.gate.slow) await world.gate.slow; }
      if (world.market === 'down') return new Response('stand-in: exchange down', { status: 500 });
      if (world.market === 'banned') return new Response('stand-in: banned', { status: 418 });
      if (world.market === 'mostly' && (world.mostlyN++ % 10) !== 0) return new Response('stand-in: mostly failing', { status: 500 });   /* one request in ten answers: more than none, under half */
    }
    if (world.proxyMode === 'down' && url.pathname.startsWith('/v5/market/tickers')) return new Response('down', { status: 500 });   /* the route falls back to Bybit when Binance fails: that is a success, so both must be down for a refresh to FAIL */
    const hit = marketStandIn(req, url, {}); if (hit) return hit;
  }
  world.stray.push(url.host); throw new Error(`stray request ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); testsOver = true; for (const h of liveTimers) h.unref(); });
/* WHAT KEPT THE PROCESS ALIVE (CI stall, 2026-12-24): a refresh started in the background with the clock frozen sleeps for ever in lib/exchangeGuard's request window. So every test ends by banning the exchange (418 ends a pool at once), opening every gate and moving the clock for a moment. */
/* until no exchange request came for 600 ms (at most 15 s): a refresh that was asleep in the guard's window (frozen clock) wakes when the guard is reset or the clock jumps, and asks then, so the counters are zeroed only after it has finished */
async function quietLoop() { let last = -1; for (let i = 0; i < 25; i++) { const n = world.slowCalls + world.fastCalls + world.proxyCalls; if (n === last) break; last = n; await withMovingClock(async () => { await real(600); }); } }
/* a refresh left running by the test that just ended must END before the next test starts: otherwise its requests are counted as the next test's (W1 read 92 slow requests it never made) and it can keep node alive. The exchange now answers 418 (the breaker trips and the remaining jobs fail at once), every gate is opened, and we wait until no request came for 600 ms (at most 15 s). */
async function drain() {
  world.market = 'banned'; for (const o of world.opens.splice(0)) o(); world.gate.fast = null; world.gate.slow = null; world.gate.proxy = null; world.warmMode = 'ok';
  tick(3 * 60 * MIN);   /* a refresh asleep in the exchange guard's window (the clock is frozen) wakes now, fails on the 418 and ends, instead of waking during the next test */
  await quietLoop();
}
afterEach(async () => { await drain(); });
async function withMovingClock<T>(fn: () => Promise<T>): Promise<T> { const id = setInterval(() => tick(20), 5); try { return await fn(); } finally { clearInterval(id); } }
const settle = () => real(60);
const pending = async (p: Promise<unknown>, ms = 700): Promise<boolean> => withMovingClock(async () => (await Promise.race([p.then(() => 'done'), real(ms).then(() => 'pending')])) === 'pending');

/* ═════════════ S: the RSI groups ═════════════ */
type Groups = PromiseSettledResult<{ out: Record<string, unknown>; viaFallback: string[] }>[];
type Rsi = { rsiGroups: () => Promise<Groups>; warmRsiSlow: () => void };
let inst = 0; const loadRsi = async (file = 'lib/marketRsi.ts'): Promise<Rsi> => (await import(`../${file}?x=${inst++}`)) as Rsi;
const jump = (ms: number) => tick(ms);
const resetCache = async () => { await withMovingClock(async () => { await real(450); }); guard._resetExchangeGuard(); tick(3 * 60 * MIN); await quietLoop(); world.slowCalls = 0; world.fastCalls = 0; world.market = 'ok'; world.gate.fast = null; world.gate.slow = null; world.stray = []; };

const slowProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  const bad: string[] = []; await resetCache(); const m = await load();
  const t0 = Date.now(); const first = await withMovingClock(() => m.rsiGroups()); const fillSlow = world.slowCalls;
  if (first[1].status !== 'fulfilled' || fillSlow < 50) { bad.push(`the cold fill did not read the slow group (${fillSlow} requests, ${first[1].status})`); return bad; }
  const filledAt = cache.cachedAt('market-rsi:slow') as number;
  /* 20 minutes later: answered at once, ONE refresh (two concurrent callers), the old table's true age */
  jump(20 * MIN - (Date.now() - t0)); world.slowCalls = 0;
  /* the fast group is always cold by now and its requests share the exchange pool with the held slow ones: seed it fresh so only the slow group's behaviour is measured */
  await cache.cached('market-rsi:fast', 3 * MIN, async () => ({ out: {}, viaFallback: [] })); const open = closeGate('slow');
  const a = m.rsiGroups(), b = m.rsiGroups();
  if (await pending(Promise.all([a, b]), 3000)) bad.push(`a slow table 20 minutes old was not answered at once (the gate on the slow requests was closed; slow requests ${world.slowCalls}, fast ${world.fastCalls}, held slow table age ${Math.round((Date.now() - (cache.cachedAt('market-rsi:slow') as number)) / MIN)} min)`);
  if (cache.cachedAt('market-rsi:slow') !== filledAt) bad.push('the held table changed before the refresh finished');
  await settle(); const started = world.slowCalls; open(); await withMovingClock(async () => { await real(900); });
  const total = world.slowCalls; if (total < 50 || total > fillSlow + 8) bad.push(`two concurrent callers 20 minutes in made ${total} slow requests, expected ONE refresh of about ${fillSlow}`); void started;
  const after = cache.cachedAt('market-rsi:slow') as number; if (!(after > filledAt)) bad.push('the background refresh did not replace the table');
  /* 26 minutes since the refresh: a cold fill, awaited */
  jump(26 * MIN); world.slowCalls = 0; const open2 = closeGate('slow'); const c = m.rsiGroups();
  if (!(await pending(c, 3000))) bad.push('a slow table 26 minutes old was answered at once: it must be a cold fill (25 minutes is the limit)');
  open2(); await withMovingClock(async () => { await c; });
  /* 14 minutes: still fresh, no request */
  jump(14 * MIN); world.slowCalls = 0; await m.rsiGroups(); if (world.slowCalls) bad.push(`a slow table 14 minutes old (inside its TTL) made ${world.slowCalls} requests`);
  return bad;
};
const fastProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  const bad: string[] = []; await resetCache(); const m = await load(); await withMovingClock(() => m.rsiGroups());
  jump(3 * MIN + 30_000); world.fastCalls = 0; const open = closeGate('fast'); const a = m.rsiGroups();
  if (await pending(a)) bad.push('a fast table 3.5 minutes old was not answered at once (ttl 3 minutes + 60 s)');
  open(); await withMovingClock(async () => { await a; await real(600); });
  jump(4 * MIN + 30_000); world.fastCalls = 0; const open2 = closeGate('fast'); const b = m.rsiGroups();
  if (!(await pending(b))) bad.push('a fast table 4.5 minutes old was answered at once: past ttl + 60 s it must be a cold fill');
  open2(); await withMovingClock(async () => { await b; });
  return bad;
};
const guardProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  /* the slow table is 20 minutes old (servable up to 25) and its background refresh mostly fails: the old table must stand */
  const bad: string[] = []; await resetCache(); const m = await load(); await withMovingClock(() => m.rsiGroups()); const filledAt = cache.cachedAt('market-rsi:slow') as number;
  jump(20 * MIN); world.market = 'mostly'; world.mostlyN = 0; await withMovingClock(async () => { await m.rsiGroups(); await real(900); });
  { let last = -1; for (let i = 0; i < 40 && world.slowCalls !== last; i++) { last = world.slowCalls; await withMovingClock(async () => { await real(600); }); } }   /* the background refresh ends before the probe judges and before the next test */
  if (cache.cachedAt('market-rsi:slow') !== filledAt) bad.push('a refresh that mostly failed replaced the servable slow table (the guard must use the slow group\'s own 25-minute window)');
  world.market = 'ok'; return bad;
};
const loadReal = () => loadRsi();

test('S1. slow RSI: 16 to 25 minutes old answered at once with ONE background refresh; older is a cold fill; inside the TTL no request', { timeout: 120_000 }, async () => { assert.deepEqual(await slowProbe(loadReal), []); });
test('S2. fast RSI keeps 3 min + 60 s; a mostly failed refresh does not replace a servable slow table', { timeout: 120_000 }, async () => { assert.deepEqual(await fastProbe(loadReal), []); assert.deepEqual(await guardProbe(loadReal), []); });

/* ═════════════ P: the proxy ═════════════ */
type ProxyRoute = { GET: (req: InstanceType<typeof NextRequest>) => Promise<Response> };
const loadProxy = async (file = 'app/api/proxy/route.ts'): Promise<ProxyRoute> => (await import(`../${file}?x=${inst++}`)) as ProxyRoute;
let ip = 1;
const px = async (r: ProxyRoute, type = 'premium-index') => { const res = await r.GET(new NextRequest(`http://x/api/proxy?type=${type}`, { headers: { 'cf-connecting-ip': `203.0.114.${(ip++ % 250) + 1}` } })); let body: unknown = null; try { body = await res.json(); } catch { /* none */ } return { status: res.status, h: (k: string) => res.headers.get(k), body: body as Array<Record<string, unknown>> | null }; };
const mk = (body: Array<Record<string, unknown>> | null) => body?.[0]?.markPrice;
const proxyProbe = async (load: () => Promise<ProxyRoute>): Promise<string[]> => {
  const bad: string[] = []; guard._resetExchangeGuard(); tick(3 * 60 * MIN); world.pv = 1; world.proxyCalls = 0; world.proxyMode = 'ok'; world.gate.proxy = null; const r = await load();
  const t0 = Date.now(); const cold = await px(r);
  if (cold.status !== 200 || mk(cold.body) !== '100') bad.push(`the cold answer was ${cold.status} ${String(mk(cold.body))}`); if (cold.h('x-data-stale')) bad.push('a cold answer carries x-data-stale');
  jump(30_000); const fresh = await px(r); if (fresh.h('x-data-stale') || fresh.h('x-data-age-ms')) bad.push('an answer under 60 s old carries stale headers'); if (world.proxyCalls !== 1) bad.push(`an answer under 60 s old asked the exchange again (${world.proxyCalls} calls)`);
  /* 61 s to 5 minutes: at once, with the TRUE age, one refresh */
  jump(90_000 - 30_000); world.pv = 2; const open = closeGate('proxy'); const age = Date.now() - t0;
  const pa = px(r), pb = px(r);
  if (await pending(Promise.all([pa, pb]))) bad.push('a premium index 90 s old was not answered at once (the exchange was held)');
  open(); const [a, b] = await Promise.all([pa, pb]); await settle();
  if (a.h('x-data-stale') !== '1' || b.h('x-data-stale') !== '1') bad.push('a premium index 90 s old is not marked x-data-stale: 1');
  const ageH = Number(a.h('x-data-age-ms')); if (!Number.isFinite(ageH) || Math.abs(ageH - age) > 2_000) bad.push(`x-data-age-ms ${a.h('x-data-age-ms')} is not the true age ${age} ms (now minus the FETCH time)`);
  if (mk(a.body) !== '100') bad.push('the stale answer is not the body fetched then'); await real(300); if (world.proxyCalls !== 2) bad.push(`two requests 90 s in made ${world.proxyCalls - 1} refreshes, expected one`);
  const fresh2 = await px(r); if (mk(fresh2.body) !== '200' || fresh2.h('x-data-stale')) bad.push('after the refresh the answer is not the new body without stale headers');
  /* a failed refresh keeps the old entry until it ages out */
  jump(90_000); world.proxyMode = 'down'; const calls = world.proxyCalls; const s1 = await px(r); await real(300); const s2 = await px(r);
  if (s1.h('x-data-stale') !== '1' || mk(s1.body) !== '200') bad.push('with the exchange down the held body was not served stale'); if (s2.status !== 200 || mk(s2.body) !== '200') bad.push(`after a failed refresh the held body is no longer served: ${s2.status} ${JSON.stringify(s2.body).slice(0, 120)} stale=${String(s2.h('x-data-stale'))} s1=${s1.status}`);
  if (world.proxyCalls > calls + 2) bad.push(`a failed refresh was retried ${world.proxyCalls - calls} times at once (it must hold off)`);
  /* older than 5 minutes: a cold fetch */
  world.proxyMode = 'ok'; world.pv = 3; jump(6 * MIN); const open3 = closeGate('proxy'); const c = px(r);
  if (!(await pending(c))) bad.push('a premium index over 5 minutes old was answered at once: it must be a cold fetch');
  open3(); const cc = await c; if (mk(cc.body) !== '300' || cc.h('x-data-stale')) bad.push(`the cold fetch did not return the new body: ${cc.status} ${String(mk(cc.body))} stale=${String(cc.h('x-data-stale'))} body=${JSON.stringify(cc.body).slice(0, 160)}`);
  return bad;
};
test('P1. premium-index: fresh under 60 s; 61 s to 5 min at once with the true age and one refresh; a failed refresh keeps the entry; over 5 min cold', { timeout: 60_000 }, async () => { assert.deepEqual(await proxyProbe(() => loadProxy()), []); });
test('P2. no other proxy type has swrMs, and nothing else changed its caching call', () => {
  const src = read('app/api/proxy/route.ts'); const n = [...src.matchAll(/swrMs:\s*4 \* 60_000/g)].length; assert.equal(n, 1, `${n} entries carry swrMs: 4 min, expected exactly premium-index`);
  const line = src.split('\n').find((l) => /swrMs: 4 \* 60_000/.test(l)) ?? ''; assert.match(src.slice(src.indexOf("'premium-index':"), src.indexOf("'premium-index':") + 600), /swrMs: 4 \* 60_000/, 'swrMs is not on the premium-index entry'); void line;
  assert.match(src, /entry\.swrMs \? await cachedRefresh\(cacheKey, entry\.ttlMs, entry\.swrMs, go\) : await cached\(cacheKey, entry\.ttlMs, go\)/, 'an entry without swrMs no longer uses the same cached() call');
  assert.match(src, /const servedStale = heldAt !== null && Date\.now\(\) - heldAt >= entry\.ttlMs;/); assert.match(src, /\.\.\.\(servedStale \? \{ 'x-data-stale': '1', 'x-data-age-ms': String\(Date\.now\(\) - \(heldAt as number\)\) \} : \{\}\)/);
});

/* ═════════════ W: the warm-up ═════════════ */
type Warm = { warmMarketReads: () => void };
const loadWarm = async (file = 'lib/marketWarm.ts'): Promise<Warm> => (await import(`../${file}?x=${inst++}`)) as Warm;
const warmProbe = async (load: () => Promise<Warm>): Promise<string[]> => {
  const bad: string[] = [];
  for (const env of ['dev', 'qa', 'staging', undefined] as const) {
    await resetCache(); world.warmCalls = []; if (env === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = env; const before = cache.cachedAt('market-rsi:slow'); const w = await load(); w.warmMarketReads(); await settle();
    if (world.warmCalls.length || world.slowCalls || world.fastCalls) bad.push(`${String(env)}: the warm-up made requests outside production (premium-index ${world.warmCalls.length}, slow ${world.slowCalls}, fast ${world.fastCalls})`); if (cache.cachedAt('market-rsi:slow') !== before) bad.push(`${String(env)}: the warm-up touched the RSI cache`);
  }
  process.env.NEXT_PUBLIC_APP_ENV = 'prod'; process.env.PORT = '4567'; await resetCache(); world.warmCalls = []; world.warmMode = 'ok'; const w = await load();
  let ret: unknown = 1; try { ret = w.warmMarketReads(); } catch { bad.push('warmMarketReads threw'); } if (ret !== undefined) bad.push('warmMarketReads returns a value (it must not be awaited)');
  await withMovingClock(async () => { await real(700); });
  if (world.warmCalls.length !== 1) bad.push(`${world.warmCalls.length} requests to the premium index, expected one`); else {
    const c = world.warmCalls[0]; if (c.url !== 'http://127.0.0.1:4567/api/proxy?type=premium-index') bad.push(`the warm request went to ${c.url}`); if (!(c.signal instanceof AbortSignal)) bad.push('the warm request has no timeout signal'); if (c.cache !== 'no-store') bad.push('the warm request may be cached');
  }
  if (!world.slowCalls) bad.push(`an empty slow table was not filled by the warm-up (slow ${world.slowCalls}, fast ${world.fastCalls}, warm requests ${world.warmCalls.length})`); if (world.fastCalls) bad.push(`the warm-up read the fast group (${world.fastCalls} requests)`);
  delete process.env.PORT; world.warmCalls = []; (await load()).warmMarketReads(); await real(60); if (!world.warmCalls[0]?.url.startsWith('http://127.0.0.1:3000/api/proxy')) bad.push('without PORT the warm request does not go to port 3000');
  world.warmMode = 'throwsSync'; try { (await load()).warmMarketReads(); } catch { bad.push('a synchronous fetch failure escaped warmMarketReads'); }
  world.warmMode = 'never'; const t0 = Date.now(); void t0; try { (await load()).warmMarketReads(); } catch { bad.push('a never-settling fetch broke warmMarketReads'); }
  world.warmMode = 'ok'; delete process.env.NEXT_PUBLIC_APP_ENV; await withMovingClock(async () => { await real(500); });
  return bad;
};
const rsiWarmProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  const bad: string[] = []; await resetCache(); const fastBefore = cache.cachedAt('market-rsi:fast'); const m = await load();
  m.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); if (!world.slowCalls) bad.push('an empty cache was not filled'); if (world.fastCalls) bad.push('the fast group was read'); if (cache.cachedAt('market-rsi:fast') !== fastBefore) bad.push('the fast cache entry was touched');
  const fill = world.slowCalls; world.slowCalls = 0; jump(10 * MIN); m.warmRsiSlow(); await real(300); if (world.slowCalls) bad.push(`a slow table 10 minutes old cost ${world.slowCalls} requests`);
  jump(10 * MIN); m.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); if (world.slowCalls < fill - 8) bad.push(`a slow table 20 minutes old: ${world.slowCalls} requests, expected a refresh of about ${fill}`);
  if (world.fastCalls) bad.push('the refresh read the fast group');
  return bad;
};

/* THE HOLD (#3558, review 2026-12-25): after a slow-group refresh that was banned, had no reachable Binance edge or came back under half, the ingest's warm-up skips 15 minutes; a visitor's own request keeps its own rule; a fast-group refresh sets no hold */
const holdProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  const bad: string[] = []; await resetCache(); const m = await load();
  /* (2) every request answers 418: one warm-up starts one refresh; the next ticks inside 15 minutes start none; after 15 minutes one */
  world.market = 'banned'; world.slowCalls = 0; m.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); const first = world.slowCalls; if (first === 0) bad.push('the first warm-up with a banned exchange started no refresh at all');
  for (const [label, ms] of [['2 minutes later', 2 * MIN], ['9 minutes later', 7 * MIN], ['14 minutes later', 5 * MIN]] as const) { jump(ms); world.slowCalls = 0; m.warmRsiSlow(); await withMovingClock(async () => { await real(500); }); if (world.slowCalls) bad.push(`${label}: the warm-up started a refresh inside the 15-minute hold (${world.slowCalls} requests)`); }
  jump(2 * MIN); world.slowCalls = 0; m.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); if (!world.slowCalls) bad.push('16 minutes after the ban the warm-up started no refresh');
  /* (5) a visitor's request during a hold still refreshes on its own rule */
  jump(2 * MIN); world.market = 'banned'; world.slowCalls = 0; m.warmRsiSlow(); await withMovingClock(async () => { await real(700); });   /* a new hold */
  jump(2 * MIN); world.market = 'ok'; world.slowCalls = 0; await withMovingClock(() => m.rsiGroups()); if (!world.slowCalls) bad.push('a visitor\'s request during the hold started no slow refresh (it must follow its own rule)');
  return bad;
};
const holdOkProbe = async (load: () => Promise<Rsi>): Promise<string[]> => {
  const bad: string[] = []; await resetCache(); const m = await load();
  /* (3) with the exchange answering, a table past its 15 minutes is refreshed on the tick: the hold is not applied always */
  world.market = 'ok'; await withMovingClock(() => m.rsiGroups()); jump(16 * MIN); world.slowCalls = 0; m.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); if (!world.slowCalls) bad.push('with the exchange answering, a slow table 16 minutes old was not refreshed on the tick');
  /* (4) the hold is not set by a fast-group refresh: the slow table is fresh, the fast one is cold and banned */
  await resetCache(); const m2 = await load(); world.market = 'ok'; await withMovingClock(() => m2.rsiGroups()); jump(4 * MIN + 30_000); world.market = 'banned'; await withMovingClock(() => m2.rsiGroups());
  jump(11 * MIN); world.market = 'ok'; world.slowCalls = 0; m2.warmRsiSlow(); await withMovingClock(async () => { await real(900); }); if (!world.slowCalls) bad.push('a fast-group refresh that was banned held the slow warm-up (the hold must come from the slow group only)');
  return bad;
};
test('W3. the 15-minute hold after a banned, unreachable or under-half slow refresh: one refresh, none inside 15 minutes, one after; not set by the fast group or by a good run; a visitor still refreshes', { timeout: 120_000 }, async () => { assert.deepEqual(await holdProbe(loadReal), []); assert.deepEqual(await holdOkProbe(loadReal), []); });

test('W1. warmMarketReads: production only, one premium-index request with a timeout, never throws or awaits', { timeout: 120_000 }, async () => { assert.deepEqual(await warmProbe(() => loadWarm()), []); });
test('W2. warmRsiSlow: empty fills, under 15 minutes costs nothing, 15 to 25 minutes refreshes, the fast group is never touched', { timeout: 60_000 }, async () => { assert.deepEqual(await rsiWarmProbe(loadReal), []); });

/* ═════════════ I: the ingest ═════════════ */
const transpile = (src: string) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
function loadIngest(src: string, log: string[], warm: () => unknown) {
  const m: { exports: Record<string, unknown> } = { exports: {} };
  const feed = { key: 'qa-feed', health: 'qa:feed', fetchLive: async () => { log.push('feed'); return { payload: { a: 1 }, source: 'qa', ok: 3, total: 3, stopped: false }; } };
  const mocks: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/cronAuth': cronAuth, '@/lib/apiHealth': { recordApiHealth: async () => { log.push('health'); } },
    '@/lib/marketFeeds': { MARKET_FEEDS: [feed], checkSampling: () => ({ ok: true, detail: 'qa' }) },
    '@/lib/marketSnapshot': { writeSnapshot: async () => { log.push('write'); }, readSnapshotChecked: async () => null, mergeCoverage: (_p: unknown, n: unknown) => ({ payload: n, kept: [] }) },
    '@/lib/dryPowderAnalysis': { ensureDryPowderAnalysis: async () => {} }, '@/lib/dryPowderSeries': { ensureDryPowderNumbers: async () => {} },
    '@/lib/marketWarm': { warmMarketReads: () => { log.push('warm'); return warm(); } },
    '@/lib/hlSweep': { hlSnapshot: () => { log.push('hl'); } },   /* #3556's bands warm start, imported by the same route */
    '@/lib/telegramBotInfo': { refreshStoredBotInfo: () => {} },   /* #3559's daily bot-name refresh, imported by the same route (its own order is pinned in telegramBotNameSurvives I1) */
  };
  new Function('exports', 'module', 'require', transpile(src))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unexpected import: ${id}`); });
  return m.exports as { POST: (req: Request) => Promise<{ status: number }> };
}
const INGEST = read('app/api/market/ingest/route.ts');
const ingestProbe = async (src: string): Promise<string[]> => {
  const bad: string[] = []; const post = (r: ReturnType<typeof loadIngest>) => r.POST(new Request('http://x/api/market/ingest', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET! } }));
  const a: string[] = []; const ra = await post(loadIngest(src, a, () => undefined)); if (ra.status !== 200 || !a.includes('write')) bad.push('the ingest does not answer 200 and write its rows');
  if (a.indexOf('warm') < 0 || a.indexOf('warm') < a.lastIndexOf('feed')) bad.push(`the warm-up is not called AFTER the last feed (${a.join(' > ')})`);
  const b: string[] = []; const rb = await post(loadIngest(src, b, () => { throw new Error('boom'); })); if (rb.status !== 200 || !b.includes('write')) bad.push('a throwing warm-up broke the ingest');
  const c: string[] = []; const rc = await Promise.race([post(loadIngest(src, c, () => new Promise(() => {}))), real(2500).then(() => 'HUNG' as const)]); if (rc === 'HUNG') bad.push('the ingest waited for the warm-up (it must not be awaited)'); else if ((rc as { status: number }).status !== 200 || !c.includes('write')) bad.push('a warm-up that never settles broke the ingest');
  return bad;
};
test('I1. the ingest calls the warm-up inside a try, AFTER the last feed (PM review fix 774a71b92), not awaited, and answers 200', { timeout: 60_000 }, async () => { assert.deepEqual(await ingestProbe(INGEST), []); });

/* ═════════════ M: planted defects ═════════════ */
/* THE PLANTED-DEFECT RUN IS BY HAND (PM 2026-12-25: the unit job has 25 minutes): QA_MUTATIONS=1 node --import ./qa/alias-register.mjs --test --test-name-pattern=M1 __tests__/marketFirstAnswers.test.mts (about 35 s). Without it the test is skipped. */
test('M1. planted defects (Dev\'s list and more): each turns its probe red; the unmodified code passes', { timeout: 1_200_000, skip: process.env.QA_MUTATIONS ? false : 'by hand: QA_MUTATIONS=1' }, async () => {
  const missed: string[] = [];
  const rsiSrc = read('lib/marketRsi.ts'), proxySrc = read('app/api/proxy/route.ts'), warmSrc = read('lib/marketWarm.ts'); const made: string[] = [];
  const mut = (src: string, from: string, to: string, name: string) => { const o = src.replace(from, () => to); if (o === src) missed.push(`DID NOT APPLY: ${name}`); return o; };
  const put = (rel: string, code: string) => { made.push(rel); writeFileSync(new URL(`../${rel}`, import.meta.url), code); return rel; };
  const caught = async (name: string, probe: () => Promise<string[]>) => { let bad: string[]; try { bad = await probe(); } catch (e) { bad = [String(e)]; } if (!bad.length) missed.push(name); };
  try {
    for (const [name, from, to, probes] of [
      ['SLOW_MAX_STALE back to 60 s', 'const SLOW_MAX_STALE = 10 * 60_000;', 'const SLOW_MAX_STALE = 60_000;', [slowProbe, guardProbe]],
      ['the slow group cold-fills at once past 10 minutes (SLOW_MAX_STALE 20 min)', 'const SLOW_MAX_STALE = 10 * 60_000;', 'const SLOW_MAX_STALE = 20 * 60_000;', [slowProbe]],
      /* NOT PINNED, said on #3558: 'the guard uses the fast window for the slow group' (staleWindow always 60 s) leaves guardProbe green; the stand-in's mostly-failing answer does not reach the guard branch. The 25-minute servable window is pinned by S1 (16 to 25 minutes old answered at once) and the partial-refresh keep by S2, but not the guard's own window. */
      ['the fast group gets the slow window', "cachedRefresh('market-rsi:fast', FAST_TTL, STALE_WHILE_REFRESH_MS", "cachedRefresh('market-rsi:fast', FAST_TTL, SLOW_MAX_STALE", [fastProbe]],
      ['no hold after a banned slow refresh', 'if (Date.now() < warmHoldUntil) return; ', '', [holdProbe]],
      /* NOT OBSERVABLE, said on #3558: 'the hold is applied after every slow refresh' (a GOOD refresh sets the 15-minute hold too) cannot be seen from outside: the slow table's TTL is 15 minutes, the same as the hold, so by the time a table is old enough to refresh the hold has ended too. */
      ['a fast-group refresh sets the hold too', 'if (!fast && (banned || ep === null)) warmHoldUntil', 'if (banned || ep === null) warmHoldUntil', [holdOkProbe]],
      ['the hold is 5 minutes', 'const WARM_HOLD_MS = 15 * 60_000;', 'const WARM_HOLD_MS = 5 * 60_000;', [holdProbe]],
      ['the warm-up refreshes the fast group too', "void cachedRefresh('market-rsi:slow', SLOW_TTL, SLOW_MAX_STALE, () => buildGroup(false)).catch(() => { /* the next tick tries again */ });", "void cachedRefresh('market-rsi:fast', FAST_TTL, STALE_WHILE_REFRESH_MS, () => buildGroup(true)).catch(() => {}); void cachedRefresh('market-rsi:slow', SLOW_TTL, SLOW_MAX_STALE, () => buildGroup(false)).catch(() => { /* the next tick tries again */ });", [rsiWarmProbe]],
    ] as const) { const f = put(`lib/.mut-mk-${made.length}.ts`, mut(rsiSrc, from, to, name)); await caught(`rsi ${name}`, async () => { for (const p of probes) { const b = await p(() => loadRsi(f)); if (b.length) return b; } return []; }); }
    for (const [name, from, to] of [
      ['the stale header shows the load time, not the fetch time', "String(Date.now() - (heldAt as number))", "'0'"],
      ['no stale header on a stale answer', "...(servedStale ? { 'x-data-stale': '1', 'x-data-age-ms': String(Date.now() - (heldAt as number)) } : {})", ''],
      ['the premium index has no stale window', 'ttlMs: 60_000, swrMs: 4 * 60_000,', 'ttlMs: 60_000,'],
      ['the stale window is 10 minutes', 'swrMs: 4 * 60_000', 'swrMs: 10 * 60_000'],
    ] as const) { const f = put(`app/api/proxy/.mut-route-${made.length}.ts`, mut(proxySrc, from, to, name)); await caught(`proxy ${name}`, () => proxyProbe(() => loadProxy(f))); }
    for (const [name, from, to] of [
      ['the warm-up runs outside production', "process.env.NEXT_PUBLIC_APP_ENV === 'prod'", 'true'],
      ['the warm-up reads the fast group', 'warmRsiSlow();', 'warmRsiSlow(); void import(\'./marketRsi.ts\').then((m) => m.rsiGroups()).catch(() => {});'],
      ['the warm request has no timeout', 'signal: AbortSignal.timeout(15_000)', 'signal: undefined'],
      ['the warm request goes to the wrong path', 'api/proxy?type=premium-index', 'api/proxy?type=fng'],
    ] as const) { const f = put(`lib/.mut-mw-${made.length}.ts`, mut(warmSrc, from, to, name).replace(/'\.\/marketRsi\.ts'/g, "'./marketRsi.ts'")); await caught(`warm ${name}`, () => warmProbe(() => loadWarm(f))); }
    for (const [name, o] of [
      ['ingest awaits the warm-up', mut(INGEST, 'try { warmMarketReads(); }', 'try { await warmMarketReads(); }', 'ingest awaits')],
      ['warm-up called outside the try', mut(INGEST, "try { warmMarketReads(); } catch { /* the ingest never fails because of the warm-up */ }", 'warmMarketReads();', 'ingest outside')],
      ['warm-up moved before the feeds', mut(INGEST, /\n  \/\* THE SLOW FIRST ANSWERS STAY WARM[^\n]*\n  try \{ warmMarketReads\(\); \} catch[^\n]*\n/.exec(INGEST)?.[0] ?? 'X', '\n', 'ingest before').replace('  const outcomes: FeedOutcome[] = [];', "  try { warmMarketReads(); } catch { /* x */ }\n  const outcomes: FeedOutcome[] = [];")],
    ] as const) await caught(`ingest ${name}`, () => ingestProbe(o));
    writeFileSync('C:/Users/Dominic/AppData/Local/Temp/aud/missed.log', missed.join('\n'));
    assert.deepEqual(missed, [], 'NOT caught: ' + missed.join(' | '));
    /* CONTROLS: the unmodified code passes every probe */
    assert.deepEqual(await slowProbe(loadReal), [], 'CONTROL: slow'); assert.deepEqual(await guardProbe(loadReal), [], 'CONTROL: guard'); assert.deepEqual(await proxyProbe(() => loadProxy()), [], 'CONTROL: proxy');
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
