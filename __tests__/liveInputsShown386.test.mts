import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { mount, flush } from './_hooksRuntime.mts';

/* ROW 386 (PM, 2 Jan 2027): A STRATEGY WHOSE INPUT IS LIVE (funding_oi_squeeze) HAS NO EARLIER READING. The page used to put today's funding and open interest on EVERY past candle (lib/useStrategySignal.ts ctxAt), so the walk back invented an earlier signal of the same side and hid the real one as "Same direction as the last signal". The signal log does the opposite on purpose (app/api/strategies/track/route.ts: each one counts as shown).
 * The REAL hook useStrategySignal, the REAL liveInputs fetchers (funding history, open interest), the detector and the alternation, over the recorded BTC 1h candles of qa/fixtures/btc-klines-2026-12-25, a fake clock and a fake exchange:
 *   A  inputs extreme (live funding +0.15 % against a 90-day history near 0.01 %, open interest in the top of its own changes) and the trigger on the NEWEST closed candle, while older candles hold the same kind of break: the call is SHOWN (a Sell or a Buy), not a wait
 *   B  inputs extreme and NO trigger now, while older candles hold a break: a wait, and NO "last signal" is named (no earlier reading exists)
 *   C  CONTROL: for every strategy that does not read live inputs, the verdict, the last signal and the marks over the recorded candles are the same before and after the fix: one digest over all of them, pinned below
 * Red on the code before the fix (A: a wait; B: a last signal is named), green after it. C is green on both. */
type Row = [number, string, string, string, string, string, number];
const REC = JSON.parse(readFileSync(new URL('../qa/fixtures/btc-klines-2026-12-25/btcusdt-1h.json', import.meta.url), 'utf8')) as Row[];
const IV = 3_600_000, NOW = Date.UTC(2027, 0, 3, 8, 10, 0); const LIVE = 0.0015;
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: NOW });
const realFetch = globalThis.fetch; const realSetTimeout = globalThis.setTimeout;
const store = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; } } as Storage;
const ctl = { k: 0, shift: 0, reads: 0 };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const served = () => { ctl.shift = Math.floor(Date.now() / IV) * IV - IV - REC[ctl.k][0]; return REC.slice(0, ctl.k + 2).map((r) => [r[0] + ctl.shift, r[1], r[2], r[3], r[4], r[5], r[6] + ctl.shift]); };
const H8 = 8 * 3_600_000;
const histRows = (start: number, end: number) => { const out = []; for (let t = Math.ceil(start / H8) * H8; t <= end; t += H8) out.push({ symbol: 'BTCUSDT', fundingTime: t, fundingRate: (0.0001 + 0.00008 * Math.sin(t / H8 / 4)).toFixed(8), markPrice: '47000' }); return out; };
const oiRows = (limit: number) => { const end = Math.floor(Date.now() / IV) * IV; const n = Math.min(limit, 500); return Array.from({ length: n }, (_, i) => { const back = n - 1 - i; return { symbol: 'BTCUSDT', sumOpenInterest: String(Math.round(1_000_000 * (1 + 0.004 * Math.sin(i / 3)) * (back < 6 ? 1 + 0.06 * (6 - back) : 1))), sumOpenInterestValue: '1', timestamp: end - back * IV }; }); };
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input instanceof Request ? input.url : input), 'http://fake.local'); const q = u.searchParams;
  if (u.pathname === '/api/proxy') { const t = q.get('type'); if (t === 'funding-rate-1') return json(histRows(Number(q.get('startTime')), Number(q.get('endTime')))); if (t === 'oi-hist') return json(oiRows(Number(q.get('limit') ?? 500))); return json({}, 502); }
  if (u.pathname === '/api/market/klines' && q.get('symbol') === 'BTCUSDT' && ['1h', '60'].includes(q.get('interval') ?? '')) { const lim = Number(q.get('limit') ?? 1000); if (q.get('taker') !== '1') ctl.reads++; const rows = served(); return json((q.get('taker') === '1' ? rows.map((r, i) => { const share = 0.35 + 0.3 * Math.sin(i / 3); return [r[0], r[1], r[2], r[3], r[4], r[5], r[6], String(+r[5] * +r[4]), 100, String(+r[5] * share), String(+r[5] * +r[4] * share), '0']; }) : rows).slice(-lim)); }
  return json({}, 404);
}) as typeof fetch;
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const { findStrategy, STRATEGIES } = await import('../lib/strategies/index.ts');
const { candlesWanted, historyEnds } = await import('../lib/strategies/types.ts');
const { fetchFundingHistory, fundingClassRelative, fetchOiRelative } = await import('../lib/strategies/liveInputs.ts');
const { ALTERNATE_LOOKBACK } = await import('../lib/strategyAlternate.ts');
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
type St = { result?: { verdict?: string; signalDir?: string | null; overlay?: { history?: Array<{ ts: number; dir: string }> } } | null; lastSignal?: { dir: string; ts: number | null }; loading?: boolean };
async function runHook(id: string, k: number, live: number | null, pre?: () => void) {
  mock.timers.setTime(NOW); ctl.k = k; store.clear(); pre?.();   /* every read starts on the same fake clock: the candle times, and so the digest, do not drift with the tests before it */ const h = mount(() => useStrategySignal('btc', '1h', id, undefined, live)); let ticks = 0;
  try { for (ticks = 0; ticks < 4000; ticks++) { mock.timers.tick(20); await flush(4); const c = h.current as St; if (c.result && ticks > 1500) break; } return h.current as St; } finally { h.unmount(); }
}
/** the live context the page builds, on the SAME fake answers; live values on every candle = what the code before the fix does to past candles */
async function ctxAllLive(rate: number) { const note = {}; const history = await fetchFundingHistory('btc', undefined, Date.now(), note); const oi = await fetchOiRelative('btc', '1h', IV, undefined, note); const fc = fundingClassRelative(rate, history, Date.now()); return { ...(fc ?? {}), oiChange6Pct: oi?.oiChange6Pct ?? null, oiExtreme: oi?.oiExtreme ?? null }; }
function rawAt(def: NonNullable<ReturnType<typeof findStrategy>>, k: number, live: Record<string, unknown>) { const wanted = candlesWanted(def, IV, Date.now()); const all = cands(REC.slice(0, k + 1)); const closed = all.slice(-wanted); return def.detect(closed, { coin: 'btc', tf: '1h', tfMs: IV, historyComplete: historyEnds(all.length, wanted) && all.length <= wanted, btcCandles: undefined, ...live } as never); }
let cellA: number | null = null, cellA2: number | null = null, cellB: number | null = null, cellD: number | null = null;
test('setup. a candle for A (a Sell break on the newest candle, older Sell breaks), A2 (a Buy break, older Buy breaks, funding negative), B (no break now, older breaks) and D (a break that stands two reads)', async () => {
  const def = findStrategy('funding_oi_squeeze')!; const livePos = await ctxAllLive(LIVE), liveNeg = await ctxAllLive(-LIVE);
  assert.equal((livePos as { fundingClass?: string }).fundingClass, 'longs_heavy', 'CONTROL: the fake history makes +0.15 % extreme'); assert.equal((liveNeg as { fundingClass?: string }).fundingClass, 'shorts_heavy', 'CONTROL: and -0.15 % extreme'); assert.equal((livePos as { oiExtreme?: boolean }).oiExtreme, true, 'CONTROL: open interest is extreme');
  for (let k = REC.length - 4; k >= REC.length - 300 && (cellA === null || cellA2 === null || cellB === null || cellD === null); k--) {
    const r = rawAt(def, k, livePos), r2 = rawAt(def, k, liveNeg); const early = (live: Record<string, unknown>) => { const o: Array<string | null | undefined> = []; for (let j = 1; j <= Math.min(ALTERNATE_LOOKBACK, 80); j++) { const e = rawAt(def, k - j, live); if (e.verdict !== 'wait') o.push(e.signalDir); } return o; };
    const e1 = early(livePos), e2 = early(liveNeg);
    if (cellA === null && r.verdict !== 'wait' && r.signalDir === 'short' && r.signalTimestamp === REC[k][0] && e1.includes('short')) cellA = k;
    if (cellA2 === null && r2.verdict !== 'wait' && r2.signalDir === 'long' && r2.signalTimestamp === REC[k][0] && e2.includes('long')) cellA2 = k;
    if (cellB === null && r.verdict === 'wait' && e1.length > 0) cellB = k;
    if (cellD === null && r.verdict !== 'wait' && r.signalTimestamp === REC[k][0]) { const n1 = rawAt(def, k + 1, livePos), n2 = rawAt(def, k + 2, livePos); if (n1.verdict !== 'wait' && n1.signalTimestamp === REC[k][0] && n2.verdict === 'wait') cellD = k; }   /* the break on candle k still stands one candle later (the detector reads the newest two) and is gone on the third */
  }
  console.log(`[386] cell A k ${cellA}, A2 k ${cellA2}, B k ${cellB}, D k ${cellD}`); assert.ok(cellA !== null && cellA2 !== null && cellB !== null && cellD !== null, 'CONTROL: the recordings hold a candle for A, A2, B and D');
});
test('A. inputs extreme and a break on the newest closed candle, older breaks of the same side: the call is SHOWN', { timeout: 900_000 }, async () => {
  const s = await runHook('funding_oi_squeeze', cellA!, LIVE); console.log(`[386] A: verdict ${s.result?.verdict}, last signal ${JSON.stringify(s.lastSignal ?? null)}`);
  assert.ok(s.result, 'the hook answered'); assert.notEqual(s.result!.verdict, 'wait', 'a break on the newest candle with extreme inputs is a Sell or a Buy, not "Same direction as the last signal"');
});
test('A2. the BUY side: live funding -0.15 % (shorts heavy), a break upward on the newest closed candle, older Buy breaks: the call is SHOWN', { timeout: 900_000 }, async () => {
  const s = await runHook('funding_oi_squeeze', cellA2!, -LIVE); console.log(`[386] A2: verdict ${s.result?.verdict}, last signal ${JSON.stringify(s.lastSignal ?? null)}`); assert.ok(s.result, 'the hook answered'); assert.equal(s.result!.verdict, 'buy', 'a Buy is shown');
});
test('E. the OPEN TAB: the tab already holds {"shown":false} for this candle (what a customer has after the deploy): the call is still SHOWN', { timeout: 900_000 }, async () => {
  const key = 'lhq_alt_v2:btc|1h|funding_oi_squeeze|' + (Math.floor(NOW / IV) * IV - IV); const s = await runHook('funding_oi_squeeze', cellA!, LIVE, () => store.set(key, JSON.stringify({ shown: false }))); console.log(`[386] E: verdict ${s.result?.verdict}, stored key ${key}`);
  assert.ok(s.result, 'the hook answered'); assert.notEqual(s.result!.verdict, 'wait', 'the kept answer of the old code does not hide the call');
});
test('B. inputs extreme and no break now, older breaks: a wait, and no last signal is named', { timeout: 900_000 }, async () => {
  const s = await runHook('funding_oi_squeeze', cellB!, LIVE); console.log(`[386] B: verdict ${s.result?.verdict}, last signal ${JSON.stringify(s.lastSignal ?? null)}`);
  assert.ok(s.result, 'the hook answered'); assert.equal(s.result!.verdict, 'wait'); assert.equal(s.lastSignal, undefined, 'no earlier reading exists for a live input: no last signal is named');
});
test('D. TWO CANDLES IN A ROW, one mount: the signal stands on the newest closed candle; one hour later the next candle arrives and it still stands (no last signal invented); on the third candle it is a wait with no last signal named', { timeout: 900_000 }, async () => {
  mock.timers.setTime(NOW); ctl.k = cellD!; store.clear(); const h = mount(() => useStrategySignal('btc', '1h', 'funding_oi_squeeze', undefined, LIVE));
  const read = async (first: boolean) => { for (let t = 0; t < 4000; t++) { mock.timers.tick(20); await flush(4); const c = h.current as St; if (c.result && t > (first ? 1500 : 2500)) return c; } return h.current as St; };
  try {
    const s1 = await read(true); assert.ok(s1.result, 'the first read answered'); const v1 = s1.result!.verdict; console.log(`[386] D read 1: verdict ${v1}, last signal ${JSON.stringify(s1.lastSignal ?? null)}`); assert.notEqual(v1, 'wait', 'the first read shows the signal');
    const n1 = ctl.reads; ctl.k = cellD! + 1; mock.timers.tick(3_600_000); const s2 = await read(false); assert.ok(ctl.reads > n1, 'a second read of the klines really happened (' + n1 + ' then ' + ctl.reads + ')'); assert.ok(s2.result, 'the second read answered'); console.log(`[386] D read 2 (one candle later): verdict ${s2.result!.verdict}, last signal ${JSON.stringify(s2.lastSignal ?? null)}`);
    assert.equal(s2.result!.verdict, v1, 'the signal still stands one candle later'); assert.equal(s2.lastSignal, undefined, 'no last signal is invented');
    const n2 = ctl.reads; ctl.k = cellD! + 2; mock.timers.tick(3_600_000); const s3 = await read(false); assert.ok(ctl.reads > n2, 'a third read of the klines really happened (' + n2 + ' then ' + ctl.reads + ')'); assert.ok(s3.result, 'the third read answered'); console.log(`[386] D read 3: verdict ${s3.result!.verdict}, last signal ${JSON.stringify(s3.lastSignal ?? null)}`);
    assert.equal(s3.result!.verdict, 'wait', 'on the third candle the signal is gone'); assert.equal(s3.lastSignal, undefined, 'no last signal is named (no earlier reading exists)');
  } finally { h.unmount(); }
});
const BASELINE_DIGEST = 'e1067faaf7038b9e9e3e943c8aab49a0b026261d' as string;   /* PM's run of C alone with the clock set back before every cell, on 85800fd43 AND on 3b2ffb15e: identical, 112 cells of 14 strategies */
test('C. CONTROL: the strategies that do not read live inputs give the same verdicts, last signals and marks before and after the fix', { timeout: 1_500_000 }, async () => {
  const ids = STRATEGIES.filter((d) => d.id !== 'funding_oi_squeeze').map((d) => d.id);   /* the taker strategy answers from the fake klines with taker columns; supply_demand on BTC itself needs no second set */ const lines: string[] = [];
  for (const id of ids) for (const back of [0, 1, 2, 7, 13, 29, 60, 121]) { mock.timers.setTime(NOW); const k = REC.length - 3 - back; const s = await runHook(id, k, null); lines.push(`${id}@${k}:${s.result?.verdict}:${s.lastSignal ? s.lastSignal.dir + '@' + s.lastSignal.ts : '-'}:${(s.result?.overlay?.history ?? []).map((m) => m.dir[0] + m.ts).join(',')}`); }
  const real = lines.filter((l) => !/:undefined:/.test(l)); console.log(`[386] C compares ${lines.length} cells of ${ids.length} strategies; ${real.length} real cells (ny_open_breakout answers nothing on 1h: ${lines.length - real.length} cells not counted)`);
  assert.ok(real.length >= 100 && ids.length >= 13, 'CONTROL: the comparison is not empty (' + real.length + ' real cells, ' + ids.length + ' strategies)'); const digest = createHash('sha1').update(lines.join('\n')).digest('hex'); console.log(`[386] C digest over ${lines.length} cells of ${ids.length} strategies: ${digest}`);
  console.log('[386] C lines of cvd_absorption and supply_demand: ' + lines.filter((l) => /^(cvd_absorption|supply_demand)@/.test(l)).map((l) => l.slice(0, 160)).join(' || '));
  assert.ok(BASELINE_DIGEST.length === 40, 'the baseline digest is pinned in this file (40 hex): without it C proves nothing'); assert.equal(digest, BASELINE_DIGEST, 'the verdicts, last signals and marks of the strategies without live inputs changed');
});
