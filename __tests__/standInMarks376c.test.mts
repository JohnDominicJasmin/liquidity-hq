import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mount, flush } from './_hooksRuntime.mts';

/* QA, row 376 follow-up W22 and W23 (PM, 2 Jan 2027). Same hook runtime and the app's own walk as standInMarks376.
 *   W22 ONLY BTC'S SET IS A STAND-IN: supply_demand (needsBtc) on ETH 1h; ETH's candles always come from the first venue, BTC's come from the stand-in (X-Data-Source: bybit-fallback) for the first 20 s on another price path.
 *       (a) the second read comes at about 45 s although ETH itself was never a stand-in; (b) nothing is stored under lhq_alt_v2: by the first read; (c) after the walk the drawn marks are those the app's own walk gives on the two first-venue sets (ETH and BTC), none that exist only with the stand-in BTC.
 *       The BTC price path is FOUND so that at least one ETH mark differs between the two BTC paths (else the case proves nothing; a bounded search, and the miss is written down).
 *   W23 A NEWER READ FAILS WHILE THE OLDER WALK STILL RUNS: the first venue answers at opening and its walk is held back; the next candle's read answers 502; the one after it (45 s later) is good.
 *       (a) the call stays on screen the whole time, never loading, never empty, with its age (staleSince) after the failure; (b) no mark that was drawn is taken away; (c) after the good read the drawn marks are the first venue's alone and lastSignal is there again; the time until lastSignal is printed.
 * ALT_ANSWERS (the hook's memory) lives in the module: every scenario starts on ANOTHER DAY. */
const B0 = Date.UTC(2027, 0, 3, 8, 0, 0);
const IV = 3_600_000;
const store = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } } as Storage;
const ctl = { btcStandIn: (_s: number) => false, ethPh: 0.9, btcFirst: 0, btcStand: 1.3, reads: [] as number[], t0: 0, w22: false, status: (_n: number) => 200, mainSym: () => 'BTCUSDT' };
let readNo = 0;
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } });
const px = (i: number, ph: number) => 100 + 9 * Math.sin(i / 21 + ph) + 5 * Math.sin(i / 6.3 + 1.7 * ph) + 0.8 * Math.sin(i * 1.9);
const candle = (t: number, ph: number) => { const i = Math.round(t / IV); const o = px(i - 1, ph), c = px(i, ph); return { time: t, open: o, high: Math.max(o, c) + 0.6, low: Math.min(o, c) - 0.6, close: c, volume: 10 + (i % 5) }; };
const series = (limit: number, ph: number, now: number) => { const last = Math.floor(now / IV) * IV, n = Math.min(limit, 1500); return Array.from({ length: n }, (_, k) => candle(last - (n - 1 - k) * IV, ph)); };
/* W22 paths (PM, lib/strategies/supplyDemand.ts btcSide): BTC is used only by its last close against its own EMA 50, so BTC's first venue is a STEADY RISE (side +1: every ETH Buy allowed, every Sell blocked) and the stand-in a STEADY FALL (side -1: only Sells). ETH's path is recorded candles (qa/data/sweep3794), shifted to the test's day. */
const REC = JSON.parse(readFileSync(new URL('../qa/data/sweep3794/BTCUSDT-1h-binance-futures.json', import.meta.url), 'utf8')) as Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }>;
const btcTrend = (limit: number, dir: 1 | -1, now: number) => { const last = Math.floor(now / IV) * IV, n = Math.min(limit, 1500); return Array.from({ length: n }, (_, k) => { const i = -(n - 1 - k); const o = 1000 + dir * 0.1 * i, c = o + dir * 0.1; return { time: last + i * IV, open: o, high: Math.max(o, c) + 0.05, low: Math.min(o, c) - 0.05, close: c, volume: 10 }; }); };
const ethRec = (limit: number, now: number) => { const last = Math.floor(now / IV) * IV, n = Math.min(limit, REC.length); return REC.slice(REC.length - n).map((r, k) => ({ time: last - (n - 1 - k) * IV, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume })); };
const realSetTimeout = globalThis.setTimeout;
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B0 + 600_000 });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input instanceof Request ? input.url : input), 'http://fake.local');
  const sym = u.searchParams.get('symbol');
  if (u.pathname === '/api/market/klines' && u.searchParams.get('source') === 'binance-futures' && (sym === 'BTCUSDT' || sym === 'ETHUSDT') && u.searchParams.get('interval') === '1h' && u.searchParams.get('closed') === '1') {
    const el = Math.round((Date.now() - ctl.t0) / 1000);
    if (sym === ctl.mainSym()) { ctl.reads.push(el); readNo += 1; }
    const st = ctl.status(readNo); if (st !== 200) return json({ error: 'bad gateway' }, st);
    const si = sym === 'BTCUSDT' && ctl.btcStandIn(el); const ph = sym === 'ETHUSDT' ? ctl.ethPh : si ? ctl.btcStand : ctl.btcFirst;
    const lim = Number(u.searchParams.get('limit') ?? 300); const src = ctl.w22 ? (sym === 'ETHUSDT' ? ethRec(lim, Date.now()) : btcTrend(lim, si ? -1 : 1, Date.now())) : series(lim, ph, Date.now()); const rows = src.map((c) => [c.time, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), c.time + IV - 1, '1000', 5, '5', '500', '0']);
    return json(rows, 200, si ? { 'X-Data-Source': 'bybit-fallback' } : {});
  }
  return json({}, 404);
}) as typeof fetch;
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const { findStrategy } = await import('../lib/strategies/index.ts');
const { candlesWanted, historyEnds } = await import('../lib/strategies/types.ts');
const { pastSignals, PAST_MARKS_CANDLES } = await import('../lib/strategies/chartDrawings.ts');
const { alternateMarks, ALTERNATE_LOOKBACK } = await import('../lib/strategyAlternate.ts');
const { CLOSE_SKEW_MS, dropForming } = await import('../lib/candles.ts');
const NO_A: readonly number[] = [];
type Mark = { ts: number; dir: 'long' | 'short' };
const key = (m: Mark) => `${m.dir}:${m.ts}`;
/** the marks the app gives on ETH's candles with a BTC path, newest first (pastSignals with btcCandles, then the alternation), as the hook works them out */
async function oracle(strategy: string, coin: 'btc' | 'eth', ethPh: number, btcPh: number, now: number): Promise<Mark[]> {
  const mocked = globalThis.setTimeout; globalThis.setTimeout = realSetTimeout;
  try {
    const def = findStrategy(strategy)!; const wanted = candlesWanted(def, IV, now); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
    const main = dropForming(series(fetchN, coin === 'eth' ? ethPh : btcPh, now), IV, now - CLOSE_SKEW_MS); const btc = coin === 'eth' ? dropForming(series(Math.max(300, fetchN), btcPh, now), IV, now - CLOSE_SKEW_MS) : undefined;
    const hc = historyEnds(main.length, fetchN); const cx = { coin, tf: '1h', tfMs: IV, historyComplete: hc, btcCandles: btc } as never; const idx = new Map(main.map((c, i) => [c.time, i] as const));
    const all = await pastSignals(def, main, cx, { window: wanted, historyComplete: hc });
    return alternateMarks(all.map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => idx.get(ts) ?? -1).slice().sort((a, b) => b.ts - a.ts);
  } finally { globalThis.setTimeout = mocked; }
}
/** the marks the app gives on ETH's recorded candles with BTC rising (dir 1) or falling (-1) */
async function oracle22(dir: 1 | -1, now: number): Promise<Mark[]> {
  const mocked = globalThis.setTimeout; globalThis.setTimeout = realSetTimeout;
  try {
    const def = findStrategy('supply_demand')!; const wanted = candlesWanted(def, IV, now); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
    const main = dropForming(ethRec(fetchN, now), IV, now - CLOSE_SKEW_MS); const btc = dropForming(btcTrend(Math.max(300, fetchN), dir, now), IV, now - CLOSE_SKEW_MS);
    const hc = historyEnds(main.length, fetchN); const cx = { coin: 'eth', tf: '1h', tfMs: IV, historyComplete: hc, btcCandles: btc } as never; const idx = new Map(main.map((c, i) => [c.time, i] as const));
    const all = await pastSignals(def, main, cx, { window: wanted, historyComplete: hc });
    return alternateMarks(all.map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => idx.get(ts) ?? -1).slice().sort((a, b) => b.ts - a.ts);
  } finally { globalThis.setTimeout = mocked; }
}
const TICK = 20;
type St = { loading?: boolean; error?: boolean; staleSince?: number; result?: { verdict?: string; overlay?: { history?: Mark[] } } | null; lastSignal?: { dir: 'long' | 'short'; ts: number | null } };
async function runFor(h: { current: unknown }, ms: number, sink: { loading: number; empty: number; seen: number }) { for (let s = 0; s < ms; s += TICK) { mock.timers.tick(TICK); await flush(4); const c = h.current as St; if (c.result) sink.seen++; else if (sink.seen > 0) sink.empty++; if (sink.seen > 0 && c.loading) sink.loading++; } }
async function coarse(ms: number, step = 5000) { for (let s = 0; s < ms; s += step) { mock.timers.tick(step); await flush(6); } }
const drawn = (h: { current: unknown }) => (((h.current as St).result?.overlay?.history ?? []).map((m) => ({ ts: m.ts, dir: m.dir })) as Mark[]).sort((a, b) => b.ts - a.ts);
let day = 100;
const startOf = () => { day += 1; const base = B0 + day * 86_400_000; mock.timers.setTime(base + 600_000); ctl.t0 = Date.now(); ctl.reads = []; readNo = 0; ctl.status = () => 200; ctl.w22 = false; return base; };
const storedV2 = () => [...store.keys()].filter((k) => k.startsWith('lhq_alt_v2:'));

test('W22. only BTC\'s set is a stand-in (supply_demand on ETH): the re-read comes at 45 s, the first read stores nothing, the drawn marks are the app\'s own walk on the two first-venue sets', { timeout: 900_000 }, async () => {
  const base = startOf(); const now = base + 600_000; ctl.w22 = true;
  const a = await oracle22(1, now), b = await oracle22(-1, now); const ak = new Set(a.map(key)), bk = new Set(b.map(key)); const pair = { a, b }; const tried = 1;
  assert.ok(a.some((m) => m.dir === 'long'), 'CONTROL: with BTC rising the walk gives at least one Buy on ETH\'s recorded candles'); assert.ok(b.some((m) => m.dir === 'short'), 'CONTROL: with BTC falling the walk gives at least one Sell'); assert.ok(b.some((m) => !ak.has(key(m))) || a.some((m) => !bk.has(key(m))), 'CONTROL: the two BTC paths give different ETH mark sets (else the cell proves nothing)');
  ctl.btcStandIn = (s) => s < 20; ctl.mainSym = () => 'ETHUSDT';
  const h = mount(() => useStrategySignal('eth', '1h', 'supply_demand', NO_A, null)); const sink = { loading: 0, empty: 0, seen: 0 };
  try {
    await runFor(h, 30_000, sink); assert.equal(storedV2().length, 0, 'W22 (b): the first read (BTC\'s set a stand-in) stored an answer in the tab\'s memory');
    await runFor(h, 90_000, sink); await coarse(60_000, 1000);
    console.log(`[W376] W22 reads of ETH at ${ctl.reads.join(', ')} s; BTC path pair found in ${tried} tries (first-venue ETH marks ${pair.a.length}, with the stand-in BTC ${pair.b.length}); verdict ${(h.current as St).result?.verdict}`);
    assert.ok(ctl.reads.length >= 2 && ctl.reads[1] >= 44 && ctl.reads[1] <= 60, `W22 (a): the second read did not come at about 45 s although BTC's set was a stand-in (reads ${ctl.reads.join(', ')})`);
    const d = drawn(h); assert.ok(d.length > 0, 'W22 (c): no mark is drawn'); const oldest = Math.min(...d.map((m) => m.ts)); const want = pair.a.filter((m) => m.ts >= oldest); const dk = new Set(d.map(key)), wk = new Set(want.map(key)), ak = new Set(pair.a.map(key));
    const onlyStand = pair.b.filter((m) => !ak.has(key(m)) && dk.has(key(m))).map(key); assert.deepEqual(onlyStand, [], 'W22 (c): marks that exist only with the stand-in BTC are still drawn');
    const extra = [...dk].filter((k) => !wk.has(k)), missing = [...wk].filter((k) => !dk.has(k)); assert.deepEqual({ extra: extra.slice(0, 3), missing: missing.slice(0, 3) }, { extra: [], missing: [] }, `W22 (c): the drawn marks differ from the app's walk on the two first-venue sets (${d.length} drawn, ${want.length} expected)`);
    assert.ok(storedV2().length >= 1, 'CONTROL: the first venue\'s read stored answers in the tab\'s memory');
  } finally { h.unmount(); ctl.mainSym = () => 'BTCUSDT'; ctl.w22 = false; }
});

/* W23 lets the first read's walk run one slice (tick 5 ms); W23b lets it run none (the clock jumps at once), so the last-signal walk has not answered either when the next read starts */
for (const [name, firstTick] of [['W23', 5], ['W23b', 0]] as const) test(`${name}. a newer read fails while the older walk still runs: the call stays with its age, never loading, never empty, no mark taken away; after the good read the marks are complete and lastSignal is back`, { timeout: 900_000 }, async () => {
  const base = startOf(); const pairFor = async () => { for (let n = 0; n < 8; n++) { const first = 0.4 * n; const a = await oracle('ema_stack', 'btc', 0, first, base + 600_000); if (a.length >= 3) return { first, a }; } throw new Error('no price path with three marks in 8 tries'); };
  const pair = await pairFor(); ctl.btcFirst = pair.first; ctl.btcStandIn = () => false; ctl.status = (n) => (n === 2 ? 502 : 200);
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0, seen: 0 }; const seenMarks = new Set<string>(); let removed = 0, lastSigAt: number | null = null, failAt: number | null = null;
  const sample = () => { const c = h.current as St; for (const m of drawn(h)) seenMarks.add(key(m)); const now = new Set(drawn(h).map(key)); for (const k of seenMarks) if (!now.has(k)) removed++; if (c.lastSignal && lastSigAt === null) lastSigAt = Math.round((Date.now() - ctl.t0) / 1000); if (c.staleSince !== undefined && failAt === null) failAt = Math.round((Date.now() - ctl.t0) / 1000); };
  try {
    await flush(6); if (firstTick) mock.timers.tick(firstTick); await flush(6); sample(); const before = drawn(h).length;   /* the first read is in, its walk has done at most a slice */
    mock.timers.tick(3_000_000); await flush(12);                                                    /* the clock jumps to the close: the next read starts before the old walk has run */
    for (let s = 0; s < 150_000; s += TICK) { mock.timers.tick(TICK); await flush(4); const c = h.current as St; if (c.result) sink.seen++; else if (sink.seen > 0) sink.empty++; if (sink.seen > 0 && c.loading) sink.loading++; sample(); }
    await coarse(30_000, 1000); sample();
    console.log(`[W376] ${name} reads at ${ctl.reads.join(', ')} s; marks drawn before the jump ${before}; staleSince first seen at ${failAt} s; lastSignal first seen at ${lastSigAt} s (the good read came at ${ctl.reads[2]} s); verdict ${(h.current as St).result?.verdict}`);
    assert.ok(ctl.reads.length >= 3 && ctl.reads[2] - ctl.reads[1] >= 44, `CONTROL: the second read failed (502) and the third came about 45 s after it (reads ${ctl.reads.join(', ')})`);
    assert.ok(failAt !== null, 'W23 (a): after the failed read the call carried no age (staleSince)');
    assert.equal(sink.loading, 0, `W23 (a): the page went back to loading ${sink.loading} time(s)`); assert.equal(sink.empty, 0, `W23 (a): the call was gone ${sink.empty} time(s)`);
    assert.equal(removed, 0, `W23 (b): ${removed} sample(s) had a drawn mark taken away`);
    const d = drawn(h); assert.ok(d.length > 0, 'W23 (c): no mark is drawn after the good read'); const now = Date.now(); const first = await oracle('ema_stack', 'btc', 0, pair.first, now); const oldest = Math.min(...d.map((m) => m.ts)); const want = first.filter((m) => m.ts >= oldest);
    const dk = new Set(d.map(key)), wk = new Set(want.map(key)); const extra = [...dk].filter((k) => !wk.has(k)), missing = [...wk].filter((k) => !dk.has(k)); assert.deepEqual({ extra: extra.slice(0, 3), missing: missing.slice(0, 3) }, { extra: [], missing: [] }, 'W23 (c): the drawn marks are not complete after the good read');
    const res = (h.current as St).result; if (res?.verdict === 'wait') assert.ok((h.current as St).lastSignal, 'W23 (c): lastSignal is not back after the good read'); else assert.equal((h.current as St).lastSignal, undefined, 'W23 (c): a call is on screen and a lastSignal too');
  } finally { h.unmount(); }
});
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
