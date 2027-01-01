/* QA, row 349 (the alert pass): what Dev's fifth commit does to app/api/telegram/alert/route.ts and lib/alertTally.ts. The route's own lines are CUT OUT of it and run over stand-ins (the pattern of alertsScanGroupA and alertSourceOnFire3719); the clock is Node's mocked setTimeout and Date. Numbers are written out (6 s = 6_000).
 *   T1 formatAlertTally: `candles=bnf:3,bybit:1` after recipients; T2 left out when nothing was read (undefined, {} or all 0); T3 its place: after skipped=, before why=
 *   V1 noteCandleVenue / candleVenueCounts (the route's own code): bnf / bybit / okx / none, ONE entry per coin and timeframe (two scans reading the same set count once), all four keys present
 *   V2 resetRunCounters clears the venue map; V3 both scans note the venue right after the read, with the SAME readAt they passed to fetchRibbonCandles; the [alert] line is given candleVenueCounts()
 *   O1 whales and open interest start first; RSI and rapid move start when both have settled, not before, and not twice
 *   O2 a whale read that never answers: RSI and rapid move start at 6 s, not at 5.999 s; the cap is 6_000
 *   O3 whales and open interest refused (both reject): RSI and rapid move still start at once
 *   O4 every other check starts at once, and checkPriceAlerts is handed the pass's skip counts (6th argument)
 *   O5 the list keeps its order (the ms line's names stay in place); O6 a late answer after the cap does not start RSI twice
 *   W1 a candle read lost on both venues is counted (skipped=wick:1) and the coin stays on the live-price rule; a read that came back, or no counts handed in, counts nothing
 * No total time is pinned. Each cell is proven by a planted fault (qa plant batch). */
import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { formatAlertTally } from '../lib/alertTally.ts';
import { closedCandles } from '../lib/ribbonCandles.ts';
import { STRICT_FILTER_PARAMS, DEFAULT_FILTER_PARAMS } from '../lib/strategyCore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ROUTE = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const scopeOf = (stubs: Record<string, unknown>) => new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
});
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
/** The text of the route from `from` up to (not including) `to`; both must be there once. */
const between = (from: string, to: string): string => {
  const a = ROUTE.indexOf(from); assert.ok(a >= 0, `not found in the route: ${from}`); assert.equal(ROUTE.indexOf(from, a + 1), -1, `found twice in the route: ${from}`);
  const b = ROUTE.indexOf(to, a + from.length); assert.ok(b > a, `not found after it: ${to}`);
  return ROUTE.slice(a, b);
};
const withoutComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

/* ── T: the line ── */
const RUN = { fired: ['ema_1h', 'structure_4h'], queued: 2, eligible: 2, sent: 1, failed: 0, recipients: 3 };
const BASE = '[alert] fired=2 (ema_1h,structure_4h) queued=2 eligible=2 sent=1 failed=0 recipients=3';
test('T1. the line carries where the candles came from', () => {
  assert.equal(formatAlertTally({ ...RUN, candles: { bnf: 3, bybit: 1, okx: 0, none: 0 } }), `${BASE} candles=bnf:3,bybit:1`);
  assert.equal(formatAlertTally({ ...RUN, candles: { bnf: 0, bybit: 0, okx: 2, none: 1 } }), `${BASE} candles=okx:2,none:1`, 'a count of 0 is left out, the others keep their order');
});
test('T2. left out when nothing was read', () => {
  assert.equal(formatAlertTally(RUN), BASE); assert.equal(formatAlertTally({ ...RUN, candles: {} }), BASE); assert.equal(formatAlertTally({ ...RUN, candles: { bnf: 0, bybit: 0, okx: 0, none: 0 } }), BASE, 'all 0: no `candles=` and no trailing space');
});
test('T3. its place: after skipped, before why', () => {
  assert.equal(formatAlertTally({ ...RUN, failed: 1, failReasons: ['telegram 403'], skipped: { wick: 1, bybit: 2 }, candles: { bnf: 2, none: 1 } }),
    `[alert] fired=2 (ema_1h,structure_4h) queued=2 eligible=2 sent=1 failed=1 recipients=3 skipped=wick:1,bybit:2 candles=bnf:2,none:1 why=telegram 403`);
});

/* ── V: the venue note, the route's own code ── */
const VENUE_BLOCK = strip(`function __mk() {\n${between('const candleVenueThisPass = new Map', 'function resetRunCounters')}\nreturn { noteCandleVenue, candleVenueCounts, candleVenueThisPass };\n}`);
type Venue = { noteCandleVenue: (coin: string, tf: string, nowMs: number) => void; candleVenueCounts: () => Record<string, number>; candleVenueThisPass: Map<string, string> };
const venueWorld = (held: Record<string, string | null>) => run<() => Venue>(`${VENUE_BLOCK}\nreturn __mk;`, scopeOf({ heldCandleVenue: (coin: string, tf: string) => held[`${coin}|${tf}`] ?? null }))();
test('V1. one entry per coin and timeframe; bnf, bybit, okx or none; all four keys', () => {
  const v = venueWorld({ 'btc|15m': 'binance-futures', 'eth|15m': 'bybit', 'sol|1h': 'okx', 'doge|1h': null });
  assert.deepEqual(v.candleVenueCounts(), { bnf: 0, bybit: 0, okx: 0, none: 0 }, 'nothing read: all four keys, all 0');
  v.noteCandleVenue('btc', '15m', 1); v.noteCandleVenue('btc', '15m', 2); v.noteCandleVenue('btc', '15m', 3);
  assert.deepEqual(v.candleVenueCounts(), { bnf: 1, bybit: 0, okx: 0, none: 0 }, 'the EMA scan and the structure scan read one set: it counts once');
  v.noteCandleVenue('eth', '15m', 1); v.noteCandleVenue('sol', '1h', 1); v.noteCandleVenue('doge', '1h', 1); v.noteCandleVenue('xrp', '4h', 1);
  assert.deepEqual(v.candleVenueCounts(), { bnf: 1, bybit: 1, okx: 1, none: 2 }, 'a set nobody holds is none');
  v.noteCandleVenue('btc', '1h', 1); assert.equal(v.candleVenueCounts().none, 3, 'another timeframe of the same coin is another entry');
});
test('V2. a new pass starts with an empty venue map', () => {
  const body = withoutComments(between('function resetRunCounters(): void {', '\n}\n'));
  assert.match(body, /^function resetRunCounters\(\): void \{\s*candleVenueThisPass\.clear\(\);/, 'resetRunCounters does not clear the venue map first');
});
test('V3. both scans note the venue right after the read with the readAt they read at; the line is given the counts', async () => {
  const code = withoutComments(ROUTE);
  for (const fn of ['checkEMASignal', 'checkStructureSignal']) {
    const at = code.indexOf(`async function ${fn}(`); assert.ok(at > 0, `${fn} is gone`);
    const body = code.slice(at, at + 9000);
    /* 1 Jan 2027 (#3794): the EMA scan reads the normal set, one under BASE_SET_LIMIT (498), so its EMAs start as far back as the marks' */
    const readCall = fn === 'checkEMASignal' ? 'fetchRibbonCandles\\(coin, tf, readAt, BASE_SET_LIMIT - 1\\)' : 'fetchRibbonCandles\\(coin, tf, readAt\\)';
    assert.match(body, new RegExp(`const readAt = Date\\.now\\(\\);\\s*const candles = closedCandles\\(await ${readCall}, tf\\);\\s*noteCandleVenue\\(coin, tf, readAt\\);`), `${fn}: the read, then the note with the same readAt`);
  }
  assert.match(code.slice(code.indexOf('console.log(formatAlertTally(')), /^console\.log\(formatAlertTally\(\{[\s\S]{0,900}?candles:\s*candleVenueCounts\(\),/, 'the [alert] line is not given the venue counts');
  /* and the real checkEMASignal: the venue is noted once per coin, after its read, with the time it read at */
  mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  try {
    const log: string[] = []; const fetchedAt: number[] = []; const notedAt: number[] = []; const limits: unknown[] = [];
    const fn = run<(stamp: string, q: unknown[], muted: Set<string>, tf: string) => Promise<string[]>>(`${strip(cutFunction(/async function checkEMASignal\([\s\S]*?\): Promise<string\[\]> \{/))}\nreturn checkEMASignal;`, scopeOf({
      COINS: ['btc', 'eth'], closedCandles, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, BASE_SET_LIMIT: 499,
      fetchRibbonCandles: async (coin: string, _tf: string, readAt: number, limit?: number) => { log.push(`read:${coin}`); fetchedAt.push(readAt); limits.push(limit); mock.timers.tick(5); return []; },
      noteCandleVenue: (coin: string, _tf: string, readAt: number) => { log.push(`note:${coin}`); notedAt.push(readAt); },
    }));
    await fn('stamp', [], new Set(), '1h');
    assert.deepEqual(log, ['read:btc', 'read:eth', 'note:btc', 'note:eth'], `the note comes after the read (${log.join(',')})`);
    assert.deepEqual(fetchedAt, [1_800_000_000_000, 1_800_000_000_005], 'each read is given the time it was made at (the stand-in moves the clock 5 ms per read)');
    assert.deepEqual(notedAt, fetchedAt, 'the note is given the time of the read, not a later one');
    assert.deepEqual(limits, [498, 498], 'the alert pass reads 498 candles: one under the normal set of 499, never the long read');
  } finally { mock.timers.reset(); }
});
/** The function's text from its opening to its closing brace (the same cut as alertSourceOnFire3719). */
function cutFunction(re: RegExp): string {
  const m = re.exec(ROUTE); assert.ok(m, `not found: ${re}`);
  let i = ROUTE.indexOf('{', m.index + m[0].length - 1), d = 0, q = '';
  for (; i < ROUTE.length; i++) {
    const c = ROUTE[i], n = ROUTE[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = ROUTE.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = ROUTE.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return ROUTE.slice(m.index, i + 1);
}

/* ── O: the order of the checks, the route's own lines from `const whalesRun` to the end of the list ── */
const ORDER_BLOCK = strip(`async function __order() {\n${between('const whalesRun = checkWhales(', '].map(timed));')}].map(timed));\nreturn results;\n}`);
const CAP_MS = Number(/const FIRST_READS_MAX_WAIT_MS = ([\d_]+);/.exec(ROUTE)?.[1]?.replace(/_/g, ''));
const defer = <T,>() => { let resolve!: (v: T) => void, reject!: (e: unknown) => void; const p = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; };
const T = 1_800_000_000_000;
function order() {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T });
  const started: Array<{ name: string; at: number; args: unknown[] }> = [];
  const gate = { whales: defer<string>(), oi: defer<string>() };
  const mk = (name: string) => (...args: unknown[]) => { started.push({ name, at: Date.now() - T, args }); return Promise.resolve(name); };
  const skipCounts = { marker: 0 };
  const scope = scopeOf({
    FIRST_READS_MAX_WAIT_MS: CAP_MS, timed: <P,>(p: P) => p,
    stamp: 'stamp', signalQueue: [], skipCounts, prices: {}, recipients: [], thresholdsByUser: new Map(), token: 't', mutedByUser: new Map(), frMap: {}, lsMap: {}, squeezeExtras: {}, proUserIds: new Set(), fullyMutedCoins: new Set(), fullyMutedTfs: new Set(), unusedStructureTfs: new Set(),
    EMA_SIGNAL_TFS: ['15m', '1h'], STRUCTURE_TFS: ['4h'],
    checkWhales: (...a: unknown[]) => { started.push({ name: 'whales', at: Date.now() - T, args: a }); return gate.whales.p; },
    checkOISpike: (...a: unknown[]) => { started.push({ name: 'oi', at: Date.now() - T, args: a }); return gate.oi.p; },
    checkRSI: mk('rsi'), checkRapidMove: mk('rapid'), checkNews: mk('news'), checkFearGreed: mk('fearGreed'), checkDailySummary: mk('daily'), checkCVD: mk('cvd'), checkPriceAlerts: mk('price'),
    checkSentimentExtremes: mk('sentiment'), checkSqueezeAlerts: mk('squeeze'), checkDistribution: mk('distribution'),
    checkEMASignal: (_s: string, _q: unknown, _m: unknown, tf: string) => mk(`ema${tf}`)(), checkStructureSignal: (_s: string, _q: unknown, tf: string) => mk(`structure${tf}`)(),
  });
  const done = run<() => Promise<PromiseSettledResult<string>[]>>(`${ORDER_BLOCK}\nreturn __order;`, scope)();
  const startedAt = (name: string) => started.filter((s) => s.name === name);
  return { started, startedAt, gate, done, skipCounts, scope };
}
afterEach(() => { mock.timers.reset(); });

test('O1. whales and open interest start first; RSI and rapid move start when both have settled, and once', async () => {
  assert.equal(CAP_MS, 6_000, 'the cap');
  const w = order(); await flush();
  assert.deepEqual(w.started.slice(0, 2).map((s) => s.name), ['whales', 'oi'], 'whales and open interest are the first two reads');
  assert.equal(w.startedAt('rsi').length + w.startedAt('rapid').length, 0, 'RSI or rapid move started before whales and open interest settled');
  w.gate.whales.resolve('whales'); await flush(); assert.equal(w.startedAt('rsi').length, 0, 'RSI started with only the whale read settled');
  w.gate.oi.resolve('oi'); await flush();
  assert.equal(w.startedAt('rsi').length, 1); assert.equal(w.startedAt('rapid').length, 1); assert.equal(w.startedAt('rsi')[0].at, 0, 'it did not wait for the cap'); assert.equal(w.startedAt('rapid')[0].at, 0);
  mock.timers.tick(7_000); await flush(); assert.equal(w.startedAt('rsi').length, 1, 'the cap timer started RSI a second time'); assert.equal(w.startedAt('rapid').length, 1);
  await w.done;
});

test('O2. a whale read that never answers: RSI and rapid move start at 6 s, not before', async () => {
  const w = order(); await flush(); w.gate.oi.resolve('oi'); await flush();
  assert.equal(w.startedAt('rsi').length, 0, 'RSI started while the whale read was still open');
  mock.timers.tick(5_999); await flush(); assert.equal(w.startedAt('rsi').length + w.startedAt('rapid').length, 0, 'RSI or rapid move started 1 ms before the cap');
  mock.timers.tick(1); await flush(); assert.equal(w.startedAt('rsi').length, 1, 'RSI did not start at 6 s'); assert.equal(w.startedAt('rapid').length, 1); assert.equal(w.startedAt('rsi')[0].at, 6_000);
  w.gate.whales.resolve('whales'); await flush(); assert.equal(w.startedAt('rsi').length, 1, 'a late whale answer started RSI again');   // O6
  await w.done;
});

test('O3. whales and open interest both refused: RSI and rapid move still start at once', async () => {
  const w = order(); await flush();
  w.gate.whales.reject(new Error('refused')); w.gate.oi.reject(new Error('refused')); await flush();
  assert.equal(w.startedAt('rsi').length, 1, 'RSI waited for the cap after both reads had failed'); assert.equal(w.startedAt('rsi')[0].at, 0); assert.equal(w.startedAt('rapid').length, 1);
  const results = await w.done; assert.equal(results[2].status, 'rejected'); assert.equal(results[6].status, 'rejected'); assert.equal(results[0].status, 'fulfilled', 'one refused read must not fail the others');
});

test('O4. every other check starts at once, and the price alerts are given the pass\'s skip counts', async () => {
  const w = order(); await flush();
  for (const n of ['news', 'fearGreed', 'daily', 'cvd', 'price', 'sentiment', 'squeeze', 'distribution', 'ema15m', 'ema1h', 'structure4h']) { assert.equal(w.startedAt(n).length, 1, `${n} did not start with the checks`); assert.equal(w.startedAt(n)[0].at, 0); }
  assert.equal(w.startedAt('price')[0].args.length, 6, 'checkPriceAlerts is called with six arguments'); assert.equal(w.startedAt('price')[0].args[5], w.skipCounts, 'the sixth argument is the pass\'s skip counts');
  assert.equal(w.startedAt('whales')[0].args[2], w.skipCounts); assert.equal(w.startedAt('oi')[0].args[3], w.skipCounts);
  w.gate.whales.resolve('whales'); w.gate.oi.resolve('oi'); await w.done;
});

test('O5. the list keeps its order, so the ms line\'s names stay in place', async () => {
  const w = order(); await flush(); w.gate.whales.resolve('whales'); w.gate.oi.resolve('oi');
  const results = await w.done;
  assert.deepEqual(results.map((r) => (r.status === 'fulfilled' ? r.value : 'rejected')), ['rsi', 'rapid', 'whales', 'news', 'fearGreed', 'daily', 'oi', 'cvd', 'price', 'sentiment', 'squeeze', 'distribution', 'ema15m', 'ema1h', 'structure4h']);
});

/* ── W: a lost wick read is counted ── */
const WICK = strip(`async function __wick() {\n${between("const cs = await fetchBybitCandles(m.symbol, '1', WICK_LOOKBACK_MIN", 'candlesByCoin.set(coin, cs.filter(')}candlesByCoin.set(coin, cs.filter(c => true).map(c => c));\n}`);
const NOTE_SKIP = strip(cutFunction(/function noteSkip\(counts: SkipCounts, source: string\): void \{/));
async function wick(cs: unknown[], skipCounts: Record<string, number> | undefined) {
  const candlesByCoin = new Map<string, unknown[]>();
  const noteSkip = run<(c: Record<string, number>, s: string) => void>(`${NOTE_SKIP}\nreturn noteSkip;`, scopeOf({}));
  await run<() => Promise<void>>(`${WICK}\nreturn __wick;`, scopeOf({ fetchBybitCandles: async () => cs, m: { symbol: 'BTCUSDT', category: 'linear' }, WICK_LOOKBACK_MIN: 15, skipCounts, noteSkip, candlesByCoin, coin: 'btc' }))();
  return candlesByCoin;
}
test('W1. a lost wick read is counted, the coin stays on the live-price rule; a read that came back counts nothing', async () => {
  const lost: Record<string, number> = {}; const m1 = await wick([], lost);
  assert.deepEqual(lost, { wick: 1 }, 'a candle read lost on both venues was not counted'); assert.deepEqual(m1.get('btc'), [], 'the coin has no candles: it stays on the live-price rule, as before');
  assert.match(formatAlertTally({ ...RUN, skipped: lost }), /recipients=3 skipped=wick:1$/);
  const ok: Record<string, number> = {}; await wick([{ t: 1, h: 2, l: 1 }], ok); assert.deepEqual(ok, {}, 'a read that came back was counted as lost');
  const none = await wick([], undefined); assert.deepEqual(none.get('btc'), [], 'no counts handed in: it must not throw');
});
