import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';

/* QA, row 376 follow-up (PM, 2 Jan 2027, seen on the dev site): AFTER A STAND-IN READ THE MARKS, THE BOX AND THE TOP ROW ARE THE FIRST VENUE'S, NOT THE STAND-IN'S. The REAL hook (lib/useStrategySignal.ts) runs in the hooks runtime with a fake clock and a fake klines route with TWO PRICE PATHS (the first venue's and the stand-in's, the stand-in's answer carrying
 * X-Data-Source: bybit-fallback). The pair of paths is FOUND in the test, with the app's own pastSignals + alternateMarks: the first venue's newest shown signal differs from the stand-in's, and the stand-in shows a mark the first venue does not. The hook keeps its answers per candle (pastCache in the effect, ALT_ANSWERS and
 * sessionStorage lhq_alt_v1) and none of them names the venue: what the hook held from the stand-in's candles must not survive the first venue's. What is compared is what is DRAWN: result.overlay.history and lastSignal, never only what the detector was handed (row 376 H2 did that and missed it).
 *   W13 a stand-in first, the first venue at 45 s: when the walk is done the drawn history equals pastSignals + alternation on the first venue's candles alone, no mark that exists only on the stand-in's candles is left, lastSignal has the direction and time of the newest mark
 *   W14 the same, then the next candle closes: still the first venue alone
 *   W15 a remount with the same memory (module and sessionStorage) after a stand-in read, the first venue answering now: lastSignal and the drawn history are the first venue's
 *   W18 the stand-in read's walk is held back (the fake clock jumps 46 s before it has done a slice) until the first venue's read has started: then released; at the end the drawn marks, lastSignal and the tab's memory (lhq_alt_v2:) are the first venue's alone
 *   W19 the tab's memory: a stand-in read stores nothing under lhq_alt_v2: and reads nothing from it; a first-venue read stores its answer there; lhq_alt_v1: is never written
 *   W17e the server's memories carry the venue: sharedRawCache(strategy, coin, timeframe, venue) keeps one series per venue; the fire log's walk and the AI read's repeat key pass the venue
 *   W20 the first venue at opening (marks A); the next candle's first read is a stand-in; 45 s later the first venue answers again: after the third read (a) the drawn marks and lastSignal are the first venue's alone, none only on the stand-in; (b) the tab's memory lhq_alt_v2: holds the first venue's answers, nothing from the stand-in; (c) the page never goes back to loading or to an empty chart in between; (d) the detector calls of each read are printed, not limited
 *   W21 three stand-in reads in one candle, then the next candle's first read is the first venue: the drawn marks and lastSignal are the first venue's alone
 * ALT_ANSWERS (the hook's memory) lives in the module: every scenario starts on ANOTHER DAY, so its candle keys are its own and a later scenario never reads an earlier one's answer (no fresh module needed).
 *   W16 CONTROL: with the first venue answering, the read at the next candle calls the detector for a small part of what the first read did (the memory of the walk still works) */
const B0 = Date.UTC(2027, 0, 3, 8, 0, 0);   // a 1h boundary; every test starts a day later, so the per-candle memories of one cannot reach the next
const IV = 3_600_000;
const store = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } } as Storage;
const ctl = { standIn: (_s: number) => false, phase: { first: 0, stand: 1.3 }, reads: [] as number[], t0: 0 };
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } });
const px = (i: number, ph: number) => 100 + 9 * Math.sin(i / 21 + ph) + 5 * Math.sin(i / 6.3 + 1.7 * ph) + 0.8 * Math.sin(i * 1.9);
const candle = (t: number, ph: number) => { const i = Math.round(t / IV); const o = px(i - 1, ph), c = px(i, ph); return { time: t, open: o, high: Math.max(o, c) + 0.6, low: Math.min(o, c) - 0.6, close: c, volume: 10 + (i % 5) }; };
const series = (limit: number, ph: number, now: number) => { const last = Math.floor(now / IV) * IV, n = Math.min(limit, 1500); return Array.from({ length: n }, (_, k) => candle(last - (n - 1 - k) * IV, ph)); };
const realSetTimeout = globalThis.setTimeout;   // the oracle runs the app's own walk, which gives the thread back with setTimeout: it needs the real one
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B0 + 600_000 });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input instanceof Request ? input.url : input), 'http://fake.local');
  if (u.pathname === '/api/market/klines' && u.searchParams.get('source') === 'binance-futures' && u.searchParams.get('symbol') === 'BTCUSDT' && u.searchParams.get('interval') === '1h' && u.searchParams.get('closed') === '1') {
    const el = Math.round((Date.now() - ctl.t0) / 1000); ctl.reads.push(el); const si = ctl.standIn(el);
    const rows = series(Number(u.searchParams.get('limit') ?? 300), si ? ctl.phase.stand : ctl.phase.first, Date.now()).map((c) => [c.time, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), c.time + IV - 1, '1000', 5, '5', '500', '0']);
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
/** the marks the app gives on a venue's candles ALONE (pastSignals, then the alternation), newest first, as the hook works them out */
async function oracle(ph: number, now: number): Promise<Mark[]> {
  const mocked = globalThis.setTimeout; globalThis.setTimeout = realSetTimeout; try { return await oracleInner(ph, now); } finally { globalThis.setTimeout = mocked; }
}
async function oracleInner(ph: number, now: number): Promise<Mark[]> {
  const def = findStrategy('ema_stack')!; const wanted = candlesWanted(def, IV, now); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
  const loaded = dropForming(series(fetchN, ph, now), IV, now - CLOSE_SKEW_MS); const cx = { coin: 'btc', tf: '1h', tfMs: IV, historyComplete: historyEnds(loaded.length, fetchN) } as never;
  const all = await pastSignals(def, loaded, cx, { window: wanted, historyComplete: historyEnds(loaded.length, fetchN) }); const idx = new Map(loaded.map((c, i) => [c.time, i] as const));
  return alternateMarks(all.map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => idx.get(ts) ?? -1).slice().sort((a, b) => b.ts - a.ts);
}
const key = (m: Mark) => `${m.dir}:${m.ts}`;
/** two price paths whose newest shown mark differs and where the stand-in has a mark the first venue has not */
async function findPair(now: number) {
  for (let n = 0; n < 8; n++) { const first = 0.4 * n, stand = first + 1.3 + 0.17 * n; const a = await oracle(first, now), b = await oracle(stand, now); const aKeys = new Set(a.map(key));
    if (a.length >= 3 && b.length >= 3 && key(a[0]) !== key(b[0]) && b.some((m) => !aKeys.has(key(m)))) return { first, stand, a, b }; }
  throw new Error('no pair of price paths with a different newest shown mark was found in 8 tries');
}
const TICK = 20;
async function runFor(h: { current: unknown }, ms: number, sink: { loading: number; empty: number }) { for (let s = 0; s < ms; s += TICK) { mock.timers.tick(TICK); await flush(4); const c = h.current as { loading: boolean; result: unknown }; if (s > 3000) { if (c.loading) sink.loading++; if (!c.result) sink.empty++; } } }
async function coarse(h: { current: unknown }, ms: number, step = 5000) { for (let s = 0; s < ms; s += step) { mock.timers.tick(step); await flush(6); void h; } }
type St = { result?: { verdict?: string; signalDir?: string | null; signalTimestamp?: number | null; overlay?: { history?: Mark[] } } | null; lastSignal?: { dir: 'long' | 'short'; ts: number | null } };
/** the call the detector gives on the FIRST venue's candles alone, at the newest closed candle */
function callOnFirst(ph: number, now: number) { const def = findStrategy('ema_stack')!; const closed = dropForming(series(1500, ph, now), IV, now - CLOSE_SKEW_MS); const r = def.detect(closed.slice(-candlesWanted(def, IV, now)), { coin: 'btc', tf: '1h', tfMs: IV, historyComplete: false } as never); return { verdict: r.verdict, dir: r.signalDir ?? null, ts: r.signalTimestamp ?? null }; }
const drawn = (h: { current: unknown }) => (((h.current as St).result?.overlay?.history ?? []).map((m) => ({ ts: m.ts, dir: m.dir })) as Mark[]).sort((a, b) => b.ts - a.ts);
/** the drawn marks against the first venue alone: the same set over the range the page worked, none that exists only on the stand-in, and lastSignal = the newest mark */
function compare(what: string, h: { current: unknown }, first: Mark[], stand: Mark[]) {
  const d = drawn(h); assert.ok(d.length > 0, `${what}: no mark is drawn`); const oldest = Math.min(...d.map((m) => m.ts)); const want = first.filter((m) => m.ts >= oldest);
  const dk = new Set(d.map(key)), wk = new Set(want.map(key)), fk = new Set(first.map(key)); const onlyStand = stand.filter((m) => !fk.has(key(m)) && dk.has(key(m))).map(key);
  assert.deepEqual(onlyStand, [], `${what}: marks that exist only on the stand-in's candles are still drawn`);
  const extra = [...dk].filter((k) => !wk.has(k)), missing = [...wk].filter((k) => !dk.has(k)); assert.deepEqual({ extra: extra.slice(0, 3), missing: missing.slice(0, 3) }, { extra: [], missing: [] }, `${what}: the drawn marks differ from the first venue's alone (first difference above; ${d.length} drawn, ${want.length} expected)`);
  const res = (h.current as St).result; const ls = (h.current as St).lastSignal; console.log(`[W376] ${what}: the screen's verdict is ${res?.verdict}, lastSignal ${ls ? ls.dir + '@' + ls.ts : 'none'}`);
  if (res?.verdict === 'wait') { assert.ok(ls, `${what}: the call is a wait and there is no lastSignal`); assert.equal(ls.dir, d[0].dir, `${what}: the top row's direction ${ls.dir} is not the newest mark's ${d[0].dir}`); assert.equal(ls.ts, d[0].ts, `${what}: the top row's time ${ls.ts} is not the newest mark's ${d[0].ts}`); }
  else { const c = callOnFirst(ctl.phase.first, Date.now()); assert.equal(ls, undefined, `${what}: a call is on screen and a lastSignal too`); assert.equal(res?.signalDir ?? null, c.dir, `${what}: the call's direction is not the first venue's own`); assert.equal(res?.signalTimestamp ?? null, c.ts, `${what}: the call's signal time is not the first venue's own`); }
}
let day = 0;
const startOf = () => { day += 1; store.clear();   /* the tab's memory is this test's own; the module's ALT_ANSWERS are kept apart by the day */ const base = B0 + day * 86_400_000; mock.timers.setTime(base + 600_000); ctl.t0 = Date.now(); ctl.reads = []; return base; };

test('W13. a stand-in first, the first venue at 45 s: when the walk is done the drawn marks and the top row are the first venue\'s alone', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = (s) => s < 20;
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try { await runFor(h, 30_000, sink); const stand = drawn(h); assert.ok(stand.length > 0, 'CONTROL: the stand-in read drew no mark'); await runFor(h, 90_000, sink); assert.equal(ctl.reads.length >= 2 && ctl.reads[1] >= 44, true, `CONTROL: the first venue was read at 45 s (reads ${ctl.reads.join(', ')})`);
    await coarse(h, 20_000, 1000); compare('W13', h, pair.a, pair.b); } finally { h.unmount(); }
});
test('W14. the same, then the next candle closes: still the first venue alone', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = (s) => s < 20;
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try { await runFor(h, 120_000, sink); await coarse(h, 2_880_000, 2_000); await runFor(h, 260_000, sink); const now = Date.now(); const next = await oracle(pair.first, now); const nextStand = await oracle(pair.stand, now);
    assert.ok(ctl.reads.some((r) => r >= 3000), `CONTROL: the hook read again at the candle close (reads ${ctl.reads.join(', ')})`); compare('W14', h, next, nextStand); } finally { h.unmount(); }
});
test('W15. a remount with the same memory after a stand-in read, the first venue answering now: the drawn marks and lastSignal are the first venue\'s', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = () => true;
  const h1 = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try { await runFor(h1, 40_000, sink); assert.ok(drawn(h1).length > 0, 'CONTROL: the stand-in read drew no mark'); } finally { h1.unmount(); }
  assert.equal([...store.keys()].filter((k) => k.startsWith('lhq_alt_v')).length, 0, 'a stand-in read left answers in the tab\'s memory (nothing may be stored from a stand-in)');
  ctl.standIn = () => false; ctl.t0 = Date.now(); ctl.reads = [];
  const h2 = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null));
  try { await runFor(h2, 60_000, sink); compare('W15', h2, pair.a, pair.b); } finally { h2.unmount(); }
});
test('W16. CONTROL: with the first venue answering, a later read does not walk the whole history again: the next candle\'s read calls the detector for a small part of what the first read did (the memory still works)', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = () => false;
  const def = findStrategy('ema_stack')!; const orig = def.detect; let calls = 0; (def as { detect: unknown }).detect = (a: unknown, b: unknown) => { calls++; return (orig as (x: unknown, y: unknown) => unknown).call(def, a, b); };
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try { await runFor(h, 100_000, sink); const first = calls; await coarse(h, 2_890_000, 2_000); const before = calls; await runFor(h, 130_000, sink); const next = calls - before;
    assert.ok(ctl.reads.some((r) => r >= 3000), `CONTROL: the hook read again at the candle close (reads ${ctl.reads.join(', ')})`); assert.ok(first > 500, `CONTROL: the first read walked (${first} detector calls)`);
    console.log(`[W376] W16 detector calls: the first read ${first}, the read at the next candle ${next}`); assert.ok(next < first * 0.8, `the read at the next candle walked the whole history again: ${next} detector calls after the first read's ${first}`); } finally { h.unmount(); (def as { detect: unknown }).detect = orig; }
});
test('W18. the stand-in read\'s walk is held back until the first venue\'s read has finished, then released: marks, lastSignal and the tab\'s memory are the first venue\'s alone', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = (s) => s < 20;
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try {
    await flush(6); mock.timers.tick(5); await flush(6);   /* the stand-in read is in, its walk has done at most a slice */
    mock.timers.tick(46_000); await flush(12);              /* the clock jumps: the 45 s re-read starts (the first venue answers) before the old walk has run */
    await runFor(h, 90_000, sink); await coarse(h, 20_000, 1000);
    assert.ok(ctl.reads.length >= 2 && ctl.reads[1] >= 44, `CONTROL: the first venue was read at 45 s (reads ${ctl.reads.join(', ')})`);
    compare('W18', h, pair.a, pair.b);
    const v2 = [...store.entries()].filter(([k]) => k.startsWith('lhq_alt_v2:')), v1 = [...store.keys()].filter((k) => k.startsWith('lhq_alt_v1:')); assert.equal(v1.length, 0, 'lhq_alt_v1: was written');
    const newestKey = String(Math.floor((base + 600_000) / IV) * IV - IV); for (const [k, raw] of v2.filter(([k]) => k.includes(newestKey))) { const e = JSON.parse(raw) as { last?: { dir: string; ts: number | null } | null }; if (e.last) assert.equal(e.last.dir, pair.a[0].dir, `the tab's memory ${k} holds a direction that is not the first venue's`); }
  } finally { h.unmount(); }
});
test('W19. the tab\'s memory: a stand-in read stores nothing under lhq_alt_v2: and reads nothing from it; a first-venue read stores its answer there; lhq_alt_v1: is never written', { timeout: 600_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; const sink = { loading: 0, empty: 0 };
  ctl.standIn = () => true; let h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null));
  try { await runFor(h, 30_000, sink); assert.ok(drawn(h).length > 0, 'CONTROL: the stand-in read drew marks'); } finally { h.unmount(); }
  assert.equal([...store.keys()].filter((k) => k.startsWith('lhq_alt_v2:')).length, 0, 'a stand-in read stored an answer under lhq_alt_v2:');
  store.clear(); const base2 = startOf(); const pair2 = await findPair(base2 + 600_000); ctl.phase = { first: pair2.first, stand: pair2.stand }; ctl.standIn = () => false;
  h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null));
  try { await runFor(h, 40_000, sink); } finally { h.unmount(); }
  assert.ok([...store.keys()].filter((k) => k.startsWith('lhq_alt_v2:')).length >= 1, 'a first-venue read stored nothing under lhq_alt_v2: (CONTROL: the memory is not switched off)'); assert.equal([...store.keys()].filter((k) => k.startsWith('lhq_alt_v1:')).length, 0, 'lhq_alt_v1: was written');
});
test('W17e. the server\'s memories carry the venue: one series per venue; the fire log\'s walk and the AI read\'s repeat key pass it', { timeout: 600_000 }, async () => {
  const alt = await import('../lib/strategyAlternate.ts') as unknown as { sharedRawCache: (id: string, coin: string, tf: string, venue?: string) => Map<number, unknown> };
  const a = alt.sharedRawCache('ema_stack', 'btc', '1h', 'binance-futures'); a.set(7, { ts: 7, dir: 'long' }); const b = alt.sharedRawCache('ema_stack', 'btc', '1h', 'bybit');
  assert.equal(b.has(7), false, 'a Bybit series sees a Binance futures answer: the shared raw cache has no venue'); assert.equal(alt.sharedRawCache('ema_stack', 'btc', '1h', 'binance-futures').has(7), true, 'CONTROL: the Binance series keeps its answer'); a.clear();
  const { readFileSync } = await import('node:fs'); const src = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rel of ['app/api/strategies/track/route.ts', 'lib/arenaStrategyServer.ts']) { const cs = [...src(rel).matchAll(/sharedRawCache\(([^;]*?)\)/g)].map((m) => m[1]); assert.ok(cs.length >= 1, `CONTROL: ${rel} calls sharedRawCache`); for (const c of cs) assert.ok(c.split(',').length >= 4, `${rel}: sharedRawCache(${c.slice(0, 60)}) has no venue argument`); }
  const keys = [...src('lib/arenaStrategyServer.ts').matchAll(/const key = `([^`]*)`/g)].map((m) => m[1]); assert.ok(keys.length >= 1, 'CONTROL: the repeat cache key was found'); assert.ok(keys.some((k) => /\$\{venue\}/.test(k)), `the AI read's repeat cache key does not carry the venue: ${keys.join(' | ')}`);
});
test('W20. the first venue at opening, a stand-in at the next candle, the first venue 45 s later: drawn marks, lastSignal and the tab\'s memory are the first venue\'s alone, never loading, never empty', { timeout: 900_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = (s) => s >= 3000 && s < 3030;
  const def = findStrategy('ema_stack')!; const orig = def.detect; let calls = 0; (def as { detect: unknown }).detect = (a: unknown, b: unknown) => { calls++; return (orig as (x: unknown, y: unknown) => unknown).call(def, a, b); };
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 }; const marks: number[] = [];
  try {
    await runFor(h, 100_000, sink); marks.push(calls); await coarse(h, 2_880_000, 2_000); const c1 = calls; await runFor(h, 40_000, sink); marks.push(calls - c1); const c2 = calls; await runFor(h, 70_000, sink); marks.push(calls - c2);
    console.log(`[W376] W20 detector calls: the opening read ${marks[0]}, the stand-in read of the next candle ${marks[1]}, the third read (first venue again) ${marks[2]}; reads at ${ctl.reads.join(', ')} s`);
    assert.ok(ctl.reads.length >= 3 && ctl.reads.slice(-2).every((r) => r >= 3000), `CONTROL: the stand-in read and the first venue's read followed the close (reads ${ctl.reads.join(', ')})`);
    const now = Date.now(); const first = await oracle(pair.first, now), stand = await oracle(pair.stand, now); compare('W20 (a)', h, first, stand);
    const v1 = [...store.keys()].filter((k) => k.startsWith('lhq_alt_v1:')); assert.equal(v1.length, 0, 'lhq_alt_v1: was written');
    const newest = Math.floor(now / IV) * IV - IV; const v2 = [...store.entries()].filter(([k]) => k.startsWith('lhq_alt_v2:')); const forNew = v2.filter(([k]) => k.includes(String(newest)));
    for (const [k, raw] of forNew) { const e = JSON.parse(raw) as { last?: { dir: string; ts: number | null } | null }; if (e.last) assert.equal(e.last.dir, first[0].dir, `W20 (b): the tab's memory ${k} holds a direction that is not the first venue's`); }
    assert.ok(v2.length >= 1, 'CONTROL: the first venue\'s reads stored answers in the tab\'s memory');
    assert.equal(sink.loading, 0, `W20 (c): the page went back to loading ${sink.loading} time(s)`); assert.equal(sink.empty, 0, `W20 (c): the chart was empty ${sink.empty} time(s)`);
  } finally { h.unmount(); (def as { detect: unknown }).detect = orig; }
});
test('W21. three stand-in reads in one candle, then the next candle\'s first read is the first venue: the drawn marks and lastSignal are the first venue\'s alone', { timeout: 900_000 }, async () => {
  const base = startOf(); const pair = await findPair(base + 600_000); ctl.phase = { first: pair.first, stand: pair.stand }; ctl.standIn = (s) => s < 3000;
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const sink = { loading: 0, empty: 0 };
  try { await runFor(h, 140_000, sink); await coarse(h, 2_860_000, 2_000); await runFor(h, 130_000, sink);
    assert.ok(ctl.reads.filter((r) => r < 3000).length >= 4 && ctl.reads.some((r) => r >= 3000), `CONTROL: several stand-in reads, then a read after the close (reads ${ctl.reads.join(', ')})`);
    const now = Date.now(); compare('W21', h, await oracle(pair.first, now), await oracle(pair.stand, now)); } finally { h.unmount(); }
});
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
