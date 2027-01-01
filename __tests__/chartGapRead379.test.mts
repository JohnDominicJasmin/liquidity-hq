import test, { after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

/* QA, #3808 (row 379): THE CHART'S MISSED CANDLES ARE READ AGAIN WHEN THE FIRST READ FAILS. The REAL backfillGap of components/KLineProChart.tsx (the block from "const backfillGap = async (" to its closing "};") is cut out of the source and run with a stand-in fetch and a fake clock (Date, setTimeout);
 * BTC 5m, the newest streamed candle 5 candles back. WRITTEN RULES (PM / the PR): the non-Bybit read has three tries, at once, +500 ms and +1500 ms, each within GAP_ATTEMPT_TIMEOUT_MS (4 s) and all within 12 s of the whole backfill, and none after a coin or timeframe switch; the live frames stay held until the last try ends and are applied newest last.
 *   G1  a 502, then a good answer: two tries, the missed candles are handed to the chart     G2  three 502: three tries, no throw, the held live frames are applied, newest last
 *   G3  a good answer at once: one try                                                        G4  cancelled after the first try: no further try, nothing drawn (the held frames belong to the old chart and are dropped)
 *   G5  every try hangs: each try's signal aborts at 4 s, the whole read at 12 s; the tries start at 0, 4.5 s and 10 s, and the function ends at 12 s
 * The deadlineSignal given to the block is a stand-in built on the fake clock, and it records the limits it was asked for (12 000 once, the attempt limit per try). */
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { barsFrom, TF_MS } = await import('../lib/candles.ts');
const TFMS = 300_000; const NOW_OPEN = Math.floor(Date.UTC(2027, 0, 3, 12, 2, 0) / TFMS) * TFMS;
mock.timers.enable({ apis: ['Date', 'setTimeout'], now: NOW_OPEN + 120_000 });
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const settle = async (rounds = 10) => { for (let i = 0; i < rounds; i++) await new Promise<void>((r) => setImmediate(r)); };
const pump = async (ms: number) => { for (let t = 0; t < ms; t += 50) { mock.timers.tick(50); await settle(3); } };
const attemptMs = Number((/const GAP_ATTEMPT_TIMEOUT_MS = ([\d_]+);/.exec(SRC)?.[1] ?? '0').replace(/_/g, ''));
function cut(): string {
  const a = SRC.indexOf('            const backfillGap = async ('); assert.ok(a >= 0, 'the page has no backfillGap');
  const b = SRC.indexOf('\n            };\n', a); assert.ok(b > a, 'CONTROL: the end of backfillGap was not found'); return SRC.slice(a, b + '\n            };'.length);
}
type Frame = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
type Mode = 'ok' | '502' | 'hang';
function scene(modes: Mode[]) {
  const t0 = Date.now(); const fetches: Array<{ at: number; url: string }> = []; const aborts: number[] = []; const asked: number[] = []; const drawn: Frame[] = [];
  const rows = Array.from({ length: 6 }, (_, i) => { const t = NOW_OPEN - (5 - i) * TFMS; return [t, '100', '101', '99', '100.5', '5']; });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const n = fetches.length; fetches.push({ at: Date.now() - t0, url: String(input instanceof Request ? input.url : input) }); const mode = modes[Math.min(n, modes.length - 1)];
    if (mode === 'hang') return new Promise<Response>((_, rej) => { const s = init?.signal; const end = () => { aborts.push(Date.now() - t0); rej(new DOMException('aborted', 'AbortError')); }; if (s?.aborted) end(); else s?.addEventListener('abort', end, { once: true }); });
    if (mode === '502') return new Response('bad gateway', { status: 502 });
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const ctx = {
    chartRef: { current: { getDataList: () => [] as Array<{ timestamp: number }> } }, lastBarTsRef: { current: NOW_OPEN - 5 * TFMS }, lastCloseRef: { current: 0 }, histSourceRef: { current: 'binance-futures' }, tf: '5m', TF_MS,
    deadlineSignal: (ms: number) => { asked.push(ms); const c = new AbortController(); setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), ms); return c.signal; }, GAP_ATTEMPT_TIMEOUT_MS: attemptMs,
    fetchBybitKlinesRetry: async () => null, setHistoryViaServerBybitFallback: () => {}, barsFrom, toUnitOf: (b: Frame) => b, bnSym: 'BTCUSDT', bybitSym: 'BTCUSDT', upsertEmaBar: () => {},
  };
  const js = strip(cut());
  const make = new Function('ctx', `const { chartRef, lastBarTsRef, lastCloseRef, histSourceRef, tf, TF_MS, deadlineSignal, GAP_ATTEMPT_TIMEOUT_MS, fetchBybitKlinesRetry, setHistoryViaServerBybitFallback, barsFrom, toUnitOf, bnSym, bybitSym, upsertEmaBar } = ctx; let cancelled = false; let backfilling = false; let held = [];\n${js}\nreturn { backfillGap, cancel: () => { cancelled = true; }, hold: (b) => { held.push(b); } };`) as (c: typeof ctx) => { backfillGap: (sym: string, interval: string, cb: (b: Frame) => void) => Promise<void>; cancel: () => void; hold: (b: Frame) => void };
  const api = make(ctx); const cb = (b: Frame) => { drawn.push(b); };
  return { api, cb, fetches, aborts, asked, drawn, rows, t0 };
}
const live = (i: number): Frame => ({ timestamp: NOW_OPEN + i * TFMS, open: 1, high: 2, low: 0.5, close: 1.5, volume: 1 });
const finish = async (p: Promise<unknown>, max = 20_000) => { let done = false; let err: unknown = null; void p.then(() => { done = true; }, (e) => { done = true; err = e; }); await settle(); let w = 0; while (!done && w < max) { await pump(50); w += 50; } assert.ok(done, `backfillGap did not end within ${max} ms of fake time`); return { err, at: w }; };
beforeEach(() => { assert.equal(attemptMs, 4000, 'CONTROL: GAP_ATTEMPT_TIMEOUT_MS is 4 s as the PR says'); });

test('G1. a 502, then a good answer: two tries (the second 500 ms later), the missed candles are handed to the chart', async () => {
  const s = scene(['502', 'ok']); const r = await finish(s.api.backfillGap('BTCUSDT', '5m', s.cb)); assert.equal(r.err, null, 'backfillGap threw');
  assert.equal(s.fetches.length, 2, `tries: ${s.fetches.map((f) => f.at).join(', ')} ms`); assert.ok(s.fetches[0].at <= 100 && Math.abs(s.fetches[1].at - 500) <= 150, `the tries came at ${s.fetches.map((f) => f.at).join(', ')} ms (0 and 500 expected)`); assert.match(s.fetches[0].url, /source=binance-futures.*limit=500/);
  assert.deepEqual(s.drawn.map((b) => b.timestamp), s.rows.map((x) => Number(x[0])), 'the chart was not handed the missed candles, oldest first');
});
test('G2. three 502: three tries (0, 500, 2000 ms), no throw, the held live frames are applied, newest last', async () => {
  const s = scene(['502']); const p = s.api.backfillGap('BTCUSDT', '5m', s.cb); await settle(); s.api.hold(live(2)); s.api.hold(live(1)); const r = await finish(p);
  assert.equal(r.err, null, 'backfillGap threw after three refusals'); assert.equal(s.fetches.length, 3, `tries: ${s.fetches.map((f) => f.at).join(', ')} ms`);
  assert.ok(s.fetches[0].at <= 100 && Math.abs(s.fetches[1].at - 500) <= 150 && Math.abs(s.fetches[2].at - 2000) <= 200, `the tries came at ${s.fetches.map((f) => f.at).join(', ')} ms (0, 500 and 2000 expected)`);
  assert.deepEqual(s.drawn.map((b) => b.timestamp), [NOW_OPEN + TFMS, NOW_OPEN + 2 * TFMS], 'the held frames were not applied, oldest first, newest last (and no missed candle was invented)');
});
test('G3. a good answer at once: one try', async () => {
  const s = scene(['ok']); const r = await finish(s.api.backfillGap('BTCUSDT', '5m', s.cb)); assert.equal(r.err, null); assert.equal(s.fetches.length, 1, `tries: ${s.fetches.length}`); assert.equal(s.drawn.length, 6, 'the six candles from the last streamed one on');
});
test('G4. cancelled (a coin or timeframe switch) after the first try: no further try, nothing drawn', async () => {
  const s = scene(['502', 'ok']); const p = s.api.backfillGap('BTCUSDT', '5m', s.cb); await settle(); s.api.hold(live(1)); await pump(100); assert.equal(s.fetches.length, 1, 'CONTROL: the first try is in and the second is waiting'); s.api.cancel(); const r = await finish(p);
  assert.equal(r.err, null); assert.equal(s.fetches.length, 1, `a try followed the switch (tries at ${s.fetches.map((f) => f.at).join(', ')} ms)`); assert.deepEqual(s.drawn, [], 'candles of the old chart were drawn after the switch');
});
test('G5. every try hangs: each try ends at 4 s, the whole read at 12 s (tries at 0, 4.5 s and 10 s)', async () => {
  const s = scene(['hang']); const r = await finish(s.api.backfillGap('BTCUSDT', '5m', s.cb), 30_000); assert.equal(r.err, null, 'backfillGap threw when every try timed out');
  assert.equal(s.fetches.length, 3, `tries at ${s.fetches.map((f) => f.at).join(', ')} ms`); const near = (a: number, b: number) => Math.abs(a - b) <= 150;
  assert.ok(near(s.fetches[0].at, 0) && near(s.fetches[1].at, 4500) && near(s.fetches[2].at, 10_000), `the tries started at ${s.fetches.map((f) => f.at).join(', ')} ms (0, 4500 and 10000 expected)`);
  assert.ok(s.aborts.length === 3 && near(s.aborts[0], 4000) && near(s.aborts[1], 8500) && near(s.aborts[2], 12_000), `the tries' signals aborted at ${s.aborts.join(', ')} ms (4000, 8500 and 12000 expected: each try 4 s, the last cut by the 12 s of the whole)`);
  assert.ok(near(r.at, 12_000), `the function ended ${r.at} ms after it began (12000 expected)`); assert.equal(s.asked.filter((x) => x === 12_000).length, 1, `the whole read's limit asked ${s.asked.join(', ')}`); assert.equal(s.asked.filter((x) => x === attemptMs).length, 3, 'each try has its own attempt limit');
});
