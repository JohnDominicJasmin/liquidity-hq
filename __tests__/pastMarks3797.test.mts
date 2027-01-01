/* QA, #3797 (PM's fault on the dev site, 1 Jan 2027): a strategy's past marks stood 1 to 3 candles AFTER the signal and moved when a candle closed. The REAL modules run: findStrategy('ema_stack').detect (the registered, chase-gated detector), pastSignals (lib/strategies/chartDrawings.ts), alternateMarks and isShown (lib/strategyAlternate.ts), on stored BTC 1h candles (qa/data/ema3793, read 1 Jan 2027).
 * THE RULE, written from PM's words and the alert's: the mark of a run of one direction stands on the FIRST candle of the run, the candle the alert and the signal log name; every candle is a cut-off; a run breaks at a signal of the other direction (or a gap over 500 candles); at most 60 runs are shown.
 *   M1  every mark the chart draws equals the first signal of its run, direction and candle, found here by running the detector at EVERY cut-off and alternating (the reference is this file's own loop, not pastSignals)
 *   M2  one candle added at a time, 30 times: no mark already drawn moves or disappears (only the oldest may leave when newer runs push it past the cap), and a new mark appears only on the candle that just closed
 *   M3  the marks equal what the alert and the signal log would name: each of the newest marks is a SHOWN signal (isShown) on its own candle
 *   M4  the marks reach back over the loaded candles, not over the newest 60 raw signals: the oldest mark is older than the 60th newest raw signal
 *   M5  a walk that stops early (cancel) leaves out its oldest run: no mark whose first candle was not reached is shown
 * CONTROL: with the old gap rule (a mark within 3 candles of a newer one of the same direction is left out) M1 and M2 are red (qa plant). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

import type { OHLCV } from '../lib/strategyCore.ts';
const { findStrategy } = await import('../lib/strategies/index.ts');
const { pastSignals, PAST_MARKS_CAP } = await import('../lib/strategies/chartDrawings.ts');
const { alternateMarks, isShown } = await import('../lib/strategyAlternate.ts');

type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const ALL = (JSON.parse(readFileSync(new URL('../qa/data/ema3793/BTCUSDT-1h.json', import.meta.url), 'utf8')) as Cn[]).map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })) as OHLCV[];
const BASE = 500, EXTRA = 30; const SERIES = ALL.slice(-(BASE + EXTRA));            // 530 candles: 500 first, then one at a time
const def = findStrategy('ema_stack')!; const CTX = { coin: 'btc', tf: '1h', tfMs: 3_600_000 } as never; const LOOKBACK = 500;
type Mark = { ts: number; dir: 'long' | 'short' };

/** the reference: the detector at every cut-off (the last candle is the current call, left out), duplicates once, then the first candle of every run, newest 60 runs, newest first */
function reference(cs: readonly OHLCV[]): Mark[] {
  const idx = new Map(cs.map((c, i) => [c.time, i] as const)); const raw: Array<Mark & { i: number }> = []; const seen = new Set<string>();
  for (let k = def.minCandles - 1; k <= cs.length - 2; k++) {
    const r = def.detect(cs.slice(0, k + 1), CTX); if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
    const id = `${r.signalDir}:${r.signalTimestamp}`; if (seen.has(id)) continue; seen.add(id);
    const i = idx.get(r.signalTimestamp); if (i == null || r.signalTimestamp === cs[cs.length - 1].time) continue; raw.push({ ts: r.signalTimestamp, dir: r.signalDir, i });
  }
  raw.sort((a, b) => a.i - b.i); const firsts: Mark[] = []; let prev: (Mark & { i: number }) | null = null;
  for (const m of raw) { if (!prev || prev.dir !== m.dir || m.i - prev.i > LOOKBACK) firsts.push({ ts: m.ts, dir: m.dir }); prev = m; }
  return firsts.reverse().slice(0, PAST_MARKS_CAP);
}
async function drawn(cs: readonly OHLCV[], opts: { isCancelled?: () => boolean; onSlice?: () => void } = {}): Promise<Mark[]> {
  const idx = new Map(cs.map((c, i) => [c.time, i] as const));
  const raw = await pastSignals(def, cs, CTX, { isCancelled: opts.isCancelled, onSlice: opts.onSlice }); return alternateMarks(raw, (ts) => idx.get(ts) ?? -1).map((m) => ({ ts: m.ts, dir: m.dir }));
}
const key = (m: Mark) => `${m.dir}:${m.ts}`; const fmt = (a: Mark[]) => a.slice(0, 6).map((m) => `${m.dir === 'long' ? 'Buy' : 'Sell'} ${new Date(m.ts).toISOString().slice(5, 16)}`).join(' | ');

test('M1. every mark the chart draws is the first signal of its run, direction and candle', async () => {
  const want = reference(SERIES.slice(0, BASE)), got = await drawn(SERIES.slice(0, BASE));
  assert.ok(want.length >= 10, `CONTROL: only ${want.length} runs in the reference, the case proves little`);
  assert.deepEqual(got.map(key), want.map(key), `the drawn marks differ from the first candle of each run:\n  drawn  ${fmt(got)}\n  wanted ${fmt(want)}`);
});

test('M2. one candle added at a time, 30 times: no mark already drawn moves or disappears, and a new mark stands only on the candle that just closed', async () => {
  let prev = await drawn(SERIES.slice(0, BASE)); let moved = 0, checked = 0;
  for (let j = 1; j <= EXTRA; j++) {
    const cs = SERIES.slice(0, BASE + j), cur = await drawn(cs); const now = new Set(cur.map(key)); const oldestNow = Math.min(...cur.map((m) => m.ts));
    for (const m of prev) { if (m.ts < oldestNow) continue; checked++; if (!now.has(key(m))) { moved++; assert.fail(`step ${j}: the mark ${fmt([m])} moved or disappeared when the candle of ${new Date(cs[cs.length - 1].time).toISOString().slice(0, 16)} was added`); } }
    const before = new Set(prev.map(key)); const lastClosed = cs[cs.length - 2].time;
    for (const m of cur) if (!before.has(key(m))) assert.ok(m.ts === lastClosed, `step ${j}: a new mark ${fmt([m])} stands on an older candle than the one that just closed`);
    prev = cur;
  }
  assert.equal(moved, 0); assert.ok(checked >= 100, `CONTROL: only ${checked} marks were compared across the 30 steps`);
  /* a run that grows one candle at a time (a detector that answers 'Buy' on every candle): its ONE mark stays on the run's first candle, whatever the length */
  const synth = Array.from({ length: 80 }, (_, i) => ({ time: 1_700_000_000_000 + i * 3_600_000, open: 100, high: 101, low: 99, close: 100, volume: 1 })) as OHLCV[];
  const run = { id: 'fake', minCandles: 20, needsLive: false, detect: (c: readonly OHLCV[]) => ({ verdict: 'buy', signalTimestamp: c[c.length - 1].time, signalDir: 'long', params: {} }) } as never;
  const firstTs: number[] = [];
  for (let n = 40; n <= 70; n++) { const cs = synth.slice(0, n); const marks = alternateMarks(await pastSignals(run, cs, CTX, {}), (ts) => cs.findIndex((c) => c.time === ts)); assert.equal(marks.length, 1, `n=${n}: a run is one mark`); firstTs.push(marks[0].ts); }
  assert.equal(new Set(firstTs).size, 1, `the mark of a growing run moved: ${[...new Set(firstTs)].map((t) => synth.findIndex((c) => c.time === t)).join(', ')}`);
});

test('M3. the newest marks are what the alert and the signal log would name: each is a shown signal on its own candle', async () => {
  const cs = SERIES.slice(0, BASE); const got = await drawn(cs); const idx = new Map(cs.map((c, i) => [c.time, i] as const)); let n = 0;
  for (const m of got.slice(0, 8)) {
    const i = idx.get(m.ts)!; const shown = await isShown(def, cs.slice(0, i + 1), { ts: m.ts, dir: m.dir }, { window: 1000, ctxAt: () => CTX }); n++;
    assert.equal(shown, true, `the mark ${fmt([m])} is not what the alert and the signal log name (isShown says no)`);
  }
  assert.ok(n >= 5, 'CONTROL: too few marks checked');
});

test('M4. the marks reach back over the loaded candles, not over the newest 60 raw signals', async () => {
  const cs = SERIES.slice(0, BASE); const idx = new Map(cs.map((c, i) => [c.time, i] as const)); const rawTs: number[] = [];
  for (let k = def.minCandles - 1; k <= cs.length - 2; k++) { const r = def.detect(cs.slice(0, k + 1), CTX); if (r.verdict !== 'wait' && r.signalTimestamp != null) rawTs.push(r.signalTimestamp); }
  const uniq = [...new Set(rawTs)].sort((a, b) => b - a); assert.ok(uniq.length > 60, `CONTROL: only ${uniq.length} raw signals, the 60-raw-signals cap would not show`);
  const got = await drawn(cs); const oldest = Math.min(...got.map((m) => m.ts));
  assert.ok(oldest < uniq[59], `the oldest mark (${new Date(oldest).toISOString().slice(0, 16)}) is not older than the 60th newest raw signal (${new Date(uniq[59]).toISOString().slice(0, 16)}): the marks still stop at 60 raw signals`); void idx;
});

test('M5. a walk that stops early leaves out its oldest run: every shown mark is the first candle of its run', async () => {
  const cs = SERIES.slice(0, BASE); const full = new Set(reference(cs).map(key)); let slices = 0;
  const got = await drawn(cs, { onSlice: () => { slices++; }, isCancelled: () => slices >= 5 });   // stopped after five slices of work, far from the first candle
  assert.ok(got.length >= 1, 'CONTROL: nothing was drawn before the stop'); assert.ok(got.length < full.size, `CONTROL: the stopped walk drew as many marks (${got.length}) as the full one (${full.size})`);
  for (const m of got) assert.ok(full.has(key(m)), `a mark ${fmt([m])} of the stopped walk is not the first candle of its run`);
});
