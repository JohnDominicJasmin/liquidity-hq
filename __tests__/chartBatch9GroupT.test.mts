import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { arenaPriceUnit } from '../lib/coins.ts';
import { computeSqueezeScore } from '../lib/marketStore.ts';
import { computeSRLevels } from '../lib/srLevels.ts';
import { isTimeout, findAdded, readPriceAlerts, editTook } from '../lib/writeCheck.ts';
import { deadlineSignal } from '../lib/deadlineSignal.ts';
/* #3778 row 310: the Arena alert code cut out below now calls these (a time-out is checked against the server's list); the cut-out text is run in the global scope, so they are put there */
Object.assign(globalThis, { isTimeout, findAdded, readPriceAlerts, editTook, deadlineSignal });

/* BATCH 9, GROUP T (PM / Dev's list): the stub cells. The REAL stretches of components/KLineProChart.tsx (K) and app/(main)/arena/page.tsx (A) are cut out of the source and run against recorders, so each cell prints what the code DOES, red on dev; a planted
 * fix turns each green. A stretch that cannot be cut out or that uses a name not injected here stops with CONTROL "re-point" (it is neither red nor green): then the cell is re-pointed at the fixed code, the expectation does not change.
 *   T1b cancelling a tool that is still being drawn removes only that unfinished overlay (by its id), never the lines already drawn      T2 the squeeze / flush readout is the SELECTED coin's (enough, dir, score >= 30), not any coin in the scanner
 *   T5 a failed load that keeps old candles which are behind now schedules the retry and shows the existing notice      T7 the live socket follows the history: futures history gets fstream.binance.com, spot history stream.binance.com
 *   T9 a newly closed candle recomputes the support and resistance levels      T10 a Draw Structure answer that arrives after the coin or the timeframe changed is dropped      T11 a drag across the price also sends the matching direction
 *   T12 a timeframe with no countdown clears the countdown      T13 every drawing tool of the toolbar has an overlay behind it, the Rect one with two points and the chart's own colours
 *   T6x the PEPE alert: chartAlerts and the form's hint are in the chart's price (stored x unit), the save divides, the drag divides and sends the matching direction */
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const K = src('components/KLineProChart.tsx'), A = src('app/(main)/arena/page.tsx');
const cut = (s: string, from: string | RegExp, to: string, what: string, includeTo = true): string => {
  const a = typeof from === 'string' ? s.indexOf(from) : s.search(from); assert.ok(a >= 0, `CONTROL re-point: ${what}: start not found`);
  const z = s.indexOf(to, a + 1); assert.ok(z > a, `CONTROL re-point: ${what}: end not found`); return s.slice(a, includeTo ? z + to.length : z);
};
const compile = (body: string, params: string[]): ((...a: unknown[]) => Promise<unknown>) => new Function(`${stripTypeScriptTypes(`async function _x(${params.join(', ')}) {${body}\n}`)}\nreturn _x;`)() as never;
const guarded = async <T,>(f: () => Promise<T> | T): Promise<T> => { try { return await f(); } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: the cut-out stretch uses ${e.message}`); throw e; } };
const tick = () => new Promise<void>((r) => setImmediate(r));

/** a chart that records, with klinecharts' filter semantics */
function fakeChart(initial: Array<{ name: string; groupId: string }> = []) {
  let n = 0; const overlays: Array<{ id: string; name: string; groupId: string; opts?: Record<string, unknown> }> = initial.map((o) => ({ ...o, id: `o${n++}` })); const calls: string[] = [];
  return { overlays, calls,
    createOverlay(o: { name: string; groupId?: string }) { const id = `o${n++}`; overlays.push({ id, name: o.name, groupId: o.groupId ?? '', opts: o as never }); calls.push(`create ${o.name}`); return id; },
    removeOverlay(f?: { name?: string; id?: string; groupId?: string }) { calls.push(`remove ${f ? JSON.stringify(f) : '(everything)'}`); for (let i = overlays.length - 1; i >= 0; i--) { const o = overlays[i]; if (!f || (f.id && o.id === f.id) || (f.name && o.name === f.name) || (f.groupId && o.groupId === f.groupId)) overlays.splice(i, 1); } },
    getOverlays(f?: { groupId?: string }) { return overlays.filter((o) => !f?.groupId || o.groupId === f.groupId); },
    getDataList() { return [] as unknown[]; } };
}

/* ── T1b ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T1b. cancelling a tool still being drawn removes only the unfinished overlay, by its own id', async () => {
  const body = cut(K, 'const handleTool = (toolId: string) => {', '\n  };\n', 'handleTool'); const inner = body.slice('const handleTool = (toolId: string) => {'.length).replace(/\n  \};\n$/, '');
  const c = fakeChart([{ name: 'horizontalStraightLine', groupId: 'user_drawing' }]);            // a line drawn earlier (or restored from storage)
  let active: string | null = null; const ids = { current: [] as string[] };
  const handleTool = compile(`${inner}`, ['chartRef', 'activeTool', 'setActiveTool', 'coinRef', 'DRAWING_GROUP', 'drawingsSwapRef', 'saveDrawings', 'userDrawOverlayIds', 'toolId']);
  const pick = () => guarded(() => handleTool({ current: c }, active, (v: string | null) => { active = v; }, { current: 'btc' }, 'user_drawing', { current: false }, () => undefined, ids, 'horizontalStraightLine'));
  await pick();                                              // starts a line (not finished)
  await pick();                                              // the same button again: cancel it
  console.log(`[B9-T1b] after start and cancel: ${c.overlays.map((o) => `${o.name}@${o.groupId}`).join(', ') || 'nothing'}; calls: ${c.calls.join(' | ')}`);
  assert.equal(c.overlays.filter((o) => o.name === 'horizontalStraightLine' && o.groupId === 'user_drawing' && !o.opts).length, 1, 'cancelling a line being drawn removed a line that was already there');
  assert.ok(c.calls.some((x) => x.startsWith('remove') && x.includes('"id"')), `the cancel must remove the unfinished overlay by its own id (calls: ${c.calls.join(' | ')})`);
  assert.ok(!c.calls.some((x) => x.startsWith('remove') && x.includes('"name"')), 'the cancel removed overlays by name');
});

/* ── T2 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
const coin = (o: Record<string, unknown> = {}) => ({ price: 100, longRatio: 0.5, shortRatio: 0.5, takerBuyRatio: 0.5, fundingRate: 0, ...o });
const SHORT_SQ = coin({ longRatio: 0.3, shortRatio: 0.7, takerBuyRatio: 0.7 }), LONG_LIQ = coin({ longRatio: 0.7, shortRatio: 0.3, takerBuyRatio: 0.3 });
const sqRows = (m: Record<string, unknown>) => Object.entries(m).map(([c, d]) => ({ c, sq: computeSqueezeScore(d as never) }));
async function readout(selected: string, coins: Record<string, unknown>) {
  const counts = cut(A, /const sqzCount\s+=/, ';\n  /* SEARCH AND CATEGORY', 'sqzCount and flushCount', false).replace(/;\n\s*\/\*[\s\S]*$/, ';');
  const known = cut(A, 'const sqzKnown = ', ';', 'sqzKnown');
  const f = compile(`${counts}\n${known}\nreturn { sqzCount, flushCount, sqzKnown };`, ['scannerRows', 'selectedCoin', 'store', 'coinD', 'computeSqueezeScore', 'd']);
  return guarded(() => f(sqRows(coins), selected, { coins }, coins[selected], computeSqueezeScore, coins[selected])) as Promise<{ sqzCount: number; flushCount: number; sqzKnown: boolean }>;
}
test('T2. the squeeze and flush readout is the selected coin\'s, not any coin in the scanner', async () => {
  assert.equal(computeSqueezeScore(SHORT_SQ as never).dir, 'SHORT_SQ', 'CONTROL: the short-squeeze fixture reads SHORT_SQ'); assert.equal(computeSqueezeScore(LONG_LIQ as never).dir, 'LONG_LIQ', 'CONTROL: the flush fixture reads LONG_LIQ');
  const quiet = await readout('btc', { btc: coin(), eth: SHORT_SQ, sol: LONG_LIQ });
  console.log(`[B9-T2] BTC balanced, ETH short squeeze, SOL flush: building ${quiet.sqzCount}, flush ${quiet.flushCount}, known ${quiet.sqzKnown}`);
  assert.deepEqual([quiet.sqzCount, quiet.flushCount], [0, 0], 'another coin\'s squeeze or flush showed as the selected coin\'s');
  const own = await readout('btc', { btc: SHORT_SQ, eth: LONG_LIQ });
  assert.deepEqual([own.sqzCount, own.flushCount], [1, 0], 'the selected coin\'s own squeeze is not shown (CONTROL)');
  const unknown = await readout('btc', { eth: SHORT_SQ });                                       // the selected coin has no data at all
  assert.equal(unknown.sqzKnown, false, 'the chip says it knows when only another coin has data');
});

/* ── T5 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T5. a failed load that keeps old candles which are behind now schedules the retry and shows the notice', async () => {
  const body = cut(K, 'const keepLastGood = (): boolean => {', '\n          };\n', 'keepLastGood'); const inner = body.slice('const keepLastGood = (): boolean => {'.length).replace(/\n          \};\n$/, '');
  const IV = 900_000; const now = Math.floor(Date.now() / IV) * IV + 60_000;
  const run = async (lastBarOpen: number) => {
    const failed: boolean[] = []; const delivered: unknown[] = [];
    const f = compile(inner, ['lastGoodRef', 'loadKey', 'deliveredGenRef', 'myGen', 'callback', 'markHistoryFailed', 'tf', 'TF_MS', 'period', 'periodMs', 'CLOSE_SKEW_MS', 'coin', 'histSourceRef']);   /* RE-ANCHORED for #3646: keepLastGood also restores the source of the candles it keeps */
    const kept = await guarded(() => f({ current: { key: 'k', bars: [{ timestamp: lastBarOpen, open: 1, high: 1, low: 1, close: 1, volume: 1 }] } }, 'k', { current: 0 }, 1, (b: unknown) => delivered.push(b), (v: boolean) => failed.push(v), '15m', { '15m': IV }, { span: 15, type: 'minute' }, IV, 3000, 'btc', { current: 'bybit' }));
    return { kept, failed, delivered: delivered.length };
  };
  const behind = await run(now - 8 * IV); const current = await run(Math.floor(now / IV) * IV);
  console.log(`[B9-T5] kept bars 8 candles behind: kept ${behind.kept}, history failed marked ${JSON.stringify(behind.failed)}; kept bars current: ${JSON.stringify(current.failed)}`);
  assert.equal(behind.kept, true, 'CONTROL: the old candles are still kept on screen');
  assert.ok(behind.failed.includes(true), 'the kept candles are 8 candles behind now, but no retry was scheduled and no notice was shown (markHistoryFailed was never called with true)');
  assert.ok(!current.failed.includes(true), 'a kept set that is current must not raise the notice');
});

/* ── T7 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T7. the live socket follows the history: futures history uses fstream.binance.com, spot history stream.binance.com', async () => {
  const at = K.search(/binance\.com:9443\/ws\/\$\{bnSym/); assert.ok(at > 0, 'CONTROL re-point: the Binance socket line was not found');
  const start = K.lastIndexOf('const connect = () => {', at); const end = K.indexOf('lastMsgAt = Date.now();', at); assert.ok(start > 0 && end > at, 'CONTROL re-point: the connect stretch was not found');
  const seg = K.slice(start, end + 'lastMsgAt = Date.now();'.length) + '\n};\nconnect();';
  const urls = async (source: 'binance' | 'binance-futures') => { const seen: string[] = []; class W { constructor(u: string) { seen.push(u); } } const f = compile(`let live: unknown, lastMsgAt = 0; let cancelled = false;\n${seg}\nreturn seen;`, ['bnSym', 'iv', 'histSourceRef', 'WebSocket', 'seen']); await guarded(() => f('BTCUSDT', '15m', { current: source }, W, seen)); return seen; };
  const spot = await urls('binance'), fut = await urls('binance-futures');
  console.log(`[B9-T7] spot history -> ${spot[0]}; futures history -> ${fut[0]}`);
  assert.match(spot[0] ?? '', /^wss:\/\/stream\.binance\.com/, 'CONTROL: spot history keeps the spot stream');
  assert.match(fut[0] ?? '', /^wss:\/\/fstream\.binance\.com/, `the history came from Binance futures but the live socket is ${fut[0]}`);
});

/* ── T9 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T9. a newly closed candle recomputes the support and resistance levels (a forming-candle update does not)', async () => {
  const open = 'const upsertEmaBar = useCallback((bar: { timestamp: number; close: number }) => {'; const a = K.indexOf(open), z = K.indexOf('  }, [syncEmaRibbon]);', a); assert.ok(a > 0 && z > a, 'CONTROL re-point: upsertEmaBar not found');
  const IV = 3_600_000; const T0 = Date.UTC(2026, 11, 20); const bars = Array.from({ length: 120 }, (_, i) => { const c = 100 + 6 * Math.sin(i / 5); return { timestamp: T0 + i * IV, open: c, high: c + 1.2, low: c - 1.2, close: c, volume: 10 }; });
  const sr: unknown[] = []; const calls = { n: 0 };
  const f = compile(`${K.slice(a + open.length, z)}\n`, ['bar', 'emaBarsRef', 'paSetRef', 'srSetRef', 'detectStructureSignals', 'computeSRLevels', 'PA_MAX', 'lastCloseRef', 'syncEmaRibbon', 'CLOSE_SKEW_MS', 'TF_MS', 'tf', 'dropFormingBy', 'coinRef']);
  const env = (b: typeof bars) => [{ current: b }, { current: () => undefined }, { current: (v: unknown) => { calls.n++; sr.push(v); } }, () => [], computeSRLevels, 6, { current: 0 }, () => undefined, 3000, { '1h': IV }, '1h', (x: unknown[]) => x, { current: 'btc' }];
  const held = [...bars]; const forming = { ...bars[bars.length - 1], close: 104 };
  await guarded(() => f(forming, ...env(held)));
  assert.equal(calls.n, 0, 'a forming-candle update recomputed the levels');
  const next = { timestamp: bars[bars.length - 1].timestamp + IV, open: 104, high: 105, low: 103, close: 104, volume: 10 };
  await guarded(() => f(next, ...env(held)));
  const want = computeSRLevels(bars as never, bars[bars.length - 1].close);
  console.log(`[B9-T9] after a new candle opened: levels recomputed ${calls.n} time(s); expected ${want.length} level(s) from the closed candles`);
  assert.equal(calls.n, 1, 'a newly closed candle did not recompute the support and resistance levels');
  assert.deepEqual(sr[0], want, 'the recomputed levels are not those of the closed candles');
});

/* ── T10 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T10. a Draw Structure answer that arrives after the coin or the timeframe changed is dropped', async () => {
  const head = 'const requestStructures = useCallback(async () => {'; const a = K.indexOf(head), z = K.indexOf('\n  }, [tf, tl, dsLoading, clearProposals, shapeName]);', a); assert.ok(a > 0 && z > a, 'CONTROL re-point: requestStructures not found');
  const inner = K.slice(a + head.length, z);
  /* the answer is { shapes: DrawnShape[], tooFew, coin, tf }, every point { timestamp, price } (lib/drawStructure.ts); the shape is drawn as ONE 'patternShape' overlay, locked, in the proposals group */
  const shape = { kind: 'double_top', dir: 'bearish', variant: null, finished: false, path: [{ timestamp: 1, price: 2 }, { timestamp: 2, price: 1.5 }], lines: [{ role: 'neckline', a: { timestamp: 1, price: 1 }, b: { timestamp: 2, price: 1 } }], levels: [], touches: 3 };
  const NAMES = ['chartRef', 'dsLoading', 'setDsError', 'setDsNone', 'setDsTooFew', 'setDsLoading', 'setDsClicked', 'setDsMenuOpen', 'setPhoneLegend', 'setPhoneMenu', 'phoneMenuNow', 'getAuthToken', 'tl', 'coinRef', 'tf', 'tfRef', 'deadlineSignal', 'fetch', 'reportShownHttp', 'clearProposals', 'proposalIds', 'setProposals', 'shapeName', 'COIN_DEC', 'PROPOSAL_GROUP', 'currencyPrefix', 'fmtDistinctPx', 'fmtPx', 'srTagsOf', 'patternLevelWordWByChart', 'levelRoomRef', 'containerRef', 'PATTERN_LEVEL_GAP', 'PATTERN_DASH', 'PATTERN_DASH_NARROW'];
  const scenario = async (change: 'none' | 'coin' | 'tf') => {
    const c = fakeChart(); const coinRef = { current: 'btc' }; const tfRef = { current: '15m' }; let release: (r: unknown) => void = () => undefined;
    const fetchStub = () => new Promise((res) => { release = res; });
    const f = compile(inner, NAMES);
    const chart = { ...c, getDataList: () => [{ timestamp: 1, open: 1, high: 2, low: 0.5, close: 1.5 }, { timestamp: 2, open: 1.5, high: 2, low: 1, close: 1.4 }] };
    const V: Record<string, unknown> = { chartRef: { current: chart }, dsLoading: false, setDsError: () => undefined, setDsNone: () => undefined, setDsTooFew: () => undefined, setDsLoading: () => undefined, setDsClicked: () => undefined, setDsMenuOpen: () => undefined, setPhoneLegend: () => undefined, setPhoneMenu: () => undefined, phoneMenuNow: { current: null }, getAuthToken: async () => 'tok', tl: (k: string) => k, coinRef, tf: '15m', tfRef, deadlineSignal: () => undefined, fetch: fetchStub, reportShownHttp: () => undefined, clearProposals: () => undefined, proposalIds: { current: [] }, setProposals: () => undefined, shapeName: () => 'Double top', COIN_DEC: { btc: 2, eth: 2 }, PROPOSAL_GROUP: 'structure_proposals', currencyPrefix: () => '$', fmtDistinctPx: (n: number[]) => n.map(String), fmtPx: (n: number) => String(n), srTagsOf: () => [], patternLevelWordWByChart: new WeakMap(), levelRoomRef: { current: null }, containerRef: { current: { clientWidth: 800 } }, PATTERN_LEVEL_GAP: 4, PATTERN_DASH: 30, PATTERN_DASH_NARROW: 16 };
    const done = guarded(() => f(...NAMES.map((n) => V[n])));
    await tick(); await tick();
    if (change === 'coin') coinRef.current = 'eth'; if (change === 'tf') { tfRef.current = '1h'; }
    release({ ok: true, status: 200, json: async () => ({ shapes: [shape], tooFew: false, coin: 'btc', tf: '15m' }) });
    await done; return c.overlays.filter((o) => o.groupId === 'structure_proposals');
  };
  const same = await scenario('none'), coinChanged = await scenario('coin'), tfChanged = await scenario('tf');
  console.log(`[B9-T10] shape overlays drawn: nothing changed ${same.length}; coin changed ${coinChanged.length}; timeframe changed ${tfChanged.length}`);
  assert.equal(same.length, 1, 'CONTROL: with nothing changed the answer is drawn as one shape overlay');
  assert.equal(same[0].name, 'patternShape', 'the shape is drawn as a patternShape overlay'); assert.equal((same[0].opts as { lock?: boolean }).lock, true, 'the shape overlay is locked');
  assert.equal(coinChanged.length, 0, 'an answer for the previous coin was drawn on the new coin');
  assert.equal(tfChanged.length, 0, 'an answer for the previous timeframe was drawn on the new timeframe');
});

/* ── T11 and T6x: the alert handlers of the Arena page ─────────────────────────────────────────────────────────────────── */
async function dragAlert(o: { coin: string; price: number; target: number; direction: 'above' | 'below'; newChartPrice: number }) {
  const head = 'async function handleAlertMove(id: string, newPrice: number) {'; const a = A.indexOf(head), z = A.indexOf('\n  }\n', a); assert.ok(a > 0 && z > a, 'CONTROL re-point: handleAlertMove not found');
  const inner = A.slice(a + head.length, z); const unit = arenaPriceUnit(o.coin);
  const patches: Array<Record<string, unknown>> = []; let state = [{ id: 'a1', target_price: o.target * unit, direction: o.direction }] as Array<Record<string, unknown>>;
  const f = compile(inner, ['id', 'newPrice', 'chartAlerts', 'setChartAlerts', 'getAuthToken', 'fetch', 'selectedCoin', 'store', 'alertNowPrice', 'arenaPriceUnit']);
  await guarded(() => f('a1', o.newChartPrice, state, (u: unknown) => { state = typeof u === 'function' ? (u as (p: typeof state) => typeof state)(state) : (u as typeof state); }, async () => 'tok',
    async (_u: string, init: { body: string }) => { patches.push(JSON.parse(init.body)); return { ok: true }; }, o.coin, { coins: { [o.coin]: { price: o.price } } }, o.price, arenaPriceUnit));
  return { patch: patches[0], state };
}
test('T11. a drag across the price also sends the matching direction', async () => {
  const across = await dragAlert({ coin: 'btc', price: 100, target: 110, direction: 'above', newChartPrice: 90 });
  console.log(`[B9-T11] BTC alert above 110 dragged to 90 (price 100): sent ${JSON.stringify(across.patch)}`);
  assert.equal(across.patch?.direction, 'below', 'the alert was dragged below the price but its direction stayed "above"');
  const within = await dragAlert({ coin: 'btc', price: 100, target: 110, direction: 'above', newChartPrice: 120 });
  assert.ok(within.patch?.direction === undefined || within.patch.direction === 'above', 'a drag that stays above the price must not flip the direction');
});
test('T6x. the PEPE alert: the drag sends the per-token price and the matching direction, and the line state stays in the chart\'s price', async () => {
  const perToken = 0.0000038; const chartPrice = perToken * 1000;
  const r = await dragAlert({ coin: 'pepe', price: perToken, target: perToken * 1.02, direction: 'above', newChartPrice: chartPrice * 0.98 });
  console.log(`[B9-T6x] PEPE drag to ${chartPrice * 0.98}: sent ${JSON.stringify(r.patch)}; state ${JSON.stringify(r.state)}`);
  assert.ok(Math.abs(Number(r.patch?.target_price) - perToken * 0.98) < 1e-12, `the drag must send the per-token price (${perToken * 0.98}), it sent ${r.patch?.target_price}`);
  assert.equal(r.patch?.direction, 'below', 'the drag across the price did not send the matching direction');
  assert.ok(Math.abs(Number(r.state[0].target_price) - chartPrice * 0.98) < 1e-9, 'the line state must stay in the chart\'s price');
});
test('T6x. the PEPE alert: the saved alert is sent per token and kept in the chart\'s price; stored alerts and the form\'s hint are shown in the chart\'s price', async () => {
  const head = 'async function saveArenaAlert() {'; const a = A.indexOf(head), z = A.indexOf('\n  }\n', a); assert.ok(a > 0 && z > a, 'CONTROL re-point: saveArenaAlert not found');
  const inner = A.slice(a + head.length, z); const posts: Array<Record<string, unknown>> = []; let state: Array<Record<string, unknown>> = [];
  const f = compile(inner, ['alertPrice', 'user', 'alertCoinCovered', 'setAlertSaving', 'setAlertError', 'getAuthToken', 'fetch', 'selectedCoin', 'alertDir', 'alertLabel', 'chartAlertsCoinRef', 'setChartAlerts', 'arenaPriceUnit', 't', 'track', 'alertPriceDraft', 'alertLabelDraft', 'setAlertSuccess', 'setAlertFormOpen', 'alertUnreachable', 'alertErrorText', 'window', 'CustomEvent', 'setTimeout', 'chartAlerts', 'shownCoinRef']);   /* 2 Jan 2027: the save handler reads shownCoinRef (the coin on screen when the answer comes) */
  await guarded(() => f('0.0038', { id: 'u' }, true, () => undefined, () => undefined, async () => 'tok', async (_u: string, init: { body: string }) => { posts.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ alert: { id: 'a1' } }) }; }, 'pepe', 'above', '', { current: null },
    (u: unknown) => { state = typeof u === 'function' ? (u as (p: typeof state) => typeof state)(state) : (u as typeof state); }, arenaPriceUnit, (k: string) => k, { alertCreated: () => undefined }, { clear: () => undefined }, { clear: () => undefined }, () => undefined, () => undefined, { current: false }, () => '', { dispatchEvent: () => true }, class { type: string; constructor(type: string) { this.type = type; } }, () => 0, [], { current: 'pepe' }));
  console.log(`[B9-T6x] saved: sent ${JSON.stringify(posts[0])}; chartAlerts ${JSON.stringify(state)}`);
  assert.ok(Math.abs(Number(posts[0]?.target_price) - 0.0000038) < 1e-15, `the typed chart price 0.0038 must be sent per token (0.0000038), it sent ${posts[0]?.target_price}`);
  assert.ok(Math.abs(Number(state[0]?.target_price) - 0.0038) < 1e-12, 'the new alert line must be kept in the chart\'s price (0.0038)');
  /* loaded alerts: the page keeps what the server stores (per token) and hands the chart its own price */
  const m = /setChartAlerts\((alerts\.filter\([^;]*\))\);/.exec(A); assert.ok(m, 'CONTROL re-point: the chart alerts load line was not found');
  const shown = (new Function('alerts', 'selectedCoin', 'arenaPriceUnit', `return (${m![1]});`) as (...x: unknown[]) => Array<{ target_price: number }>)([{ id: 'a1', coin: 'pepe', target_price: 0.0000038, direction: 'above' }], 'pepe', arenaPriceUnit);
  console.log(`[B9-T6x] loaded alert stored 0.0000038 -> handed to the chart as ${shown[0]?.target_price}`);
  assert.ok(Math.abs(shown[0].target_price - 0.0038) < 1e-12, 'a stored per-token alert must reach the chart in the chart\'s price (x1000 for PEPE)');
  /* the form's hint (the placeholder and the "now" line) */
  const hintLines = cut(A, 'const alertNowPrice = ', 'const [alertDir', 'the alert hint', false);
  const hint = compile(`${hintLines}\nreturn alertNowText;`, ['store', 'selectedCoin', 'arenaPriceUnit']);
  const text = await guarded(() => hint({ coins: { pepe: { price: 0.0000038 } } }, 'pepe', arenaPriceUnit));
  console.log(`[B9-T6x] the form's hint for PEPE at 0.0000038 per token reads ${text}`);
  assert.equal(text, '0.0038', 'the form must hint the chart\'s price (0.0038), not the per-token price');
});

/* ── T12 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T12. a timeframe with no countdown clears the countdown', async () => {
  const body = cut(K, 'const MS: Record<string, number> = {', 'return () => clearInterval(t);', 'the countdown effect');
  const run = async (tf: string) => { const set: string[] = []; const f = compile(body, ['tf', 'setCountdown', 'setInterval', 'clearInterval']); const clean = await guarded(() => f(tf, (v: string) => set.push(v), () => 0, () => undefined)); return { set, clean }; };
  const week = await run('1w'); const ok = await run('15m');
  console.log(`[B9-T12] countdown set for 1w: ${JSON.stringify(week.set)}; for 15m: ${JSON.stringify(ok.set.slice(0, 1))}`);
  assert.ok(ok.set.length > 0 && ok.set[0] !== '', 'CONTROL: 15m has a countdown');
  assert.ok(week.set.includes(''), 'a timeframe with no countdown (1w) left the previous timeframe\'s countdown showing');
});

/* ── T13 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────── */
test('T13. every drawing tool of the toolbar has an overlay behind it, the Rect one with two points and the chart\'s colours', async () => {
  const toolIds = [...cut(K, 'const TOOLS = [', '] as const;', 'TOOLS').matchAll(/id: '([A-Za-z]+)'/g)].map((m) => m[1]);
  /* the overlays klinecharts itself ships: read from the real library (it needs a window to load) */
  const g = globalThis as unknown as Record<string, unknown>; g.window = globalThis; g.document = { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }), font: '' }), style: {}, addEventListener() {} }), addEventListener() {}, documentElement: { style: {} } };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', platform: 'x' }, configurable: true });
  const kc = await import('klinecharts') as unknown as { getSupportedOverlays: () => string[] }; const builtin = kc.getSupportedOverlays();
  const registered = [...K.matchAll(/registerOverlay\(\{\s*name:\s*'([A-Za-z]+)'/g)].map((m) => m[1]);
  const missing = toolIds.filter((id) => !builtin.includes(id) && !registered.includes(id));
  console.log(`[B9-T13] toolbar tools ${toolIds.join(', ')}; without an overlay behind them: ${missing.join(', ') || 'none'}`);
  assert.deepEqual(missing, [], `the toolbar offers tools that draw nothing (no klinecharts overlay and none registered): ${missing.join(', ')}`);
  const reg = K.slice(K.indexOf("name: 'rect'") - 40, K.indexOf("name: 'rect'") + 1500);
  assert.match(reg, /totalStep:\s*3/, 'the Rect overlay is two points (totalStep 3)'); assert.match(reg, /overlayInk/, 'the Rect overlay takes the chart\'s theme colours (overlayInk)'); assert.doesNotMatch(reg.slice(0, 900), /#[0-9a-fA-F]{3,8}\b/, 'the Rect overlay has a hard-coded colour');
});
