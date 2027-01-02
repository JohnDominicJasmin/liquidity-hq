/* QA, #3659 (no chased signal, more of the strategy's own past marks). Pure cells; nothing is sent, nothing is fetched.
 *   C1  the ribbon (MOVED 1 Jan 2027 for #3793, row 364: the limit is 4 ATR for Buys and Sells, and a hidden signal is NOT counted as given, so the marks are no longer "the old marks minus the chased ones"): with the rule on, no drawn mark is a chased one, the marks alternate, and the chase-off series does hold chased signals, on fixed 5m, 15m, 1h and 4h series;
 *       "chased" is worked out here from the rule's words (12-candle extreme to the signal's close, in ATR(14) taken before the run, more than 4), not by calling the app's check; the exact marks are pinned in emaSignals3793.test.mts and emaSignalOracle.test.mts
 *   C2  the boundary: exactly at the limit is kept, just above is dropped, for 3 ATR (ribbon and strategies) and 4 ATR (liq_sweep_mss, bb_squeeze, ny_open_breakout), Buy and Sell
 *   C3  no later data: changing a candle after the signal never changes its move
 *   C4  no old signal comes back: a call that lives several candles, newest chased, answers WAIT chased on each of them; VWAP's "ended" call of a chased Buy gives the plain wait reason
 *   P1  pastSignals (MOVED 1 Jan 2027 for #3797): every raw signal is kept, newest first, the current call's own candle left out; a run of one direction is ONE mark on its FIRST candle (alternateMarks), the cap of 60 counts those shown marks (runs), and a walk stopped early leaves out its oldest run
 *   P2  each cut-off is read on the `window` candles that end at it
 *   P3  stops when cancelled; onSlice is called with more marks and an older workedFrom each time
 *   P4  the cache: a second run with one more candle calls the detector only for the new cut-off and the cut-offs whose window starts at the first candle
 *   P5  history flag: told only to a cut-off whose window starts at the first loaded candle
 *   P6  slices: about 12 ms of work, at least one cut-off even when one takes longer
 *   T1  Telegram: no older signal after a newer one seen (inside three candles or not), the seen mark stays; a new signal is still queued
 *   T2  Telegram: the push key holds the signal's own timestamp (two different signals of one direction are two keys, the same signal one key)
 *   T3  Telegram: the owed path still sends an already-seen signal to the owed chats only
 * EDGE (PM 2026-12-27, stays as the app has it): the app treats the move as unmeasurable, so the signal is KEPT, when the candle just before the 12-candle run is index 13 or lower (ATR(14) first exists at index 13, the app asks for 14); one signal position (candle 25 of a series) sits on that edge. Kept is the safe side; the oracles here use the app's 14.
 * NOT here (needs the live page): that the marks do not shrink at a candle close, that a coin, timeframe or strategy switch starts clean, the freeze with a slowed processor: browser spec. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { closedCandles } from '../lib/ribbonCandles.ts';
import { detectEMASignals, type OHLCV } from '../lib/strategyCore.ts';
import { chaseMoveAtr, isChased, CHASE_LIMIT_ATR, RIBBON_CHASE_LIMIT_ATR, ribbonChaseLimit } from '../lib/chaseGuard.ts';
import { chaseChecked, strategyChaseLimit, withChaseGuard, STRATEGY_CHASE_LIMIT } from '../lib/strategies/chaseGate.ts';
import { STRATEGIES } from '../lib/strategies/index.ts';
import { pastSignals, PAST_MARKS_CAP, type PastSignal, type PastSignalCache } from '../lib/strategies/chartDrawings.ts';
import { alternateMarks } from '../lib/strategyAlternate.ts';
import type { StrategyDef, StrategyResult } from '../lib/strategies/types.ts';

/* ───────────── series ───────────── */
const TF_MS: Record<string, number> = { '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 };
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A random walk in regimes (drift up, drift down, flat) with now and then a run of strong candles, so some crosses are confirmed after a run and some are not. */
function series(seed: number, tfMs: number, n = 1500): OHLCV[] {
  const r = rng(seed); const out: OHLCV[] = []; let price = 1000; let drift = 0; let left = 0; let burst = 0;
  for (let i = 0; i < n; i++) {
    if (left <= 0) { const u = r(); drift = u < 0.33 ? 0.0012 : u < 0.66 ? -0.0012 : 0; left = 30 + Math.floor(r() * 90); }
    if (burst <= 0 && r() < 0.012) burst = 5 + Math.floor(r() * 6);
    const b = burst > 0 ? (drift >= 0 ? 0.012 : -0.012) : 0; if (burst > 0) burst--; left--;
    const open = price; const move = drift + b + (r() - 0.5) * 0.006; const close = Math.max(1, open * (1 + move));
    const hi = Math.max(open, close) * (1 + r() * 0.003); const lo = Math.min(open, close) * (1 - r() * 0.003);
    out.push({ time: 1_700_000_000_000 + i * tfMs, open, high: hi, low: lo, close, volume: 1 + r() * 10 }); price = close;
  }
  return out;
}
/** The rule as its words say it, written separately from the app's code: ATR(14) (Wilder, first value the mean of the first 14 true ranges) AT the candle just before the 12-candle window; move from the window's extreme to the signal close. */
function moveRef(c: OHLCV[], k: number, dir: 'long' | 'short'): number | null {
  const atrAt = k - 12; if (atrAt < 14) return null;
  const tr: number[] = []; for (let i = 0; i <= atrAt; i++) tr.push(i === 0 ? c[0].high - c[0].low : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
  let a = 0; for (let i = 0; i < 14; i++) a += tr[i]; a /= 14; for (let i = 14; i <= atrAt; i++) a = (a * 13 + tr[i]) / 14;
  let ext = dir === 'long' ? Infinity : -Infinity; for (let j = k - 11; j <= k; j++) ext = dir === 'long' ? Math.min(ext, c[j].low) : Math.max(ext, c[j].high);
  return (dir === 'long' ? c[k].close - ext : ext - c[k].close) / a;
}
const keyOf = (s: { dir: string; timestamp: number; index: number; pending: boolean }) => `${s.dir}:${s.timestamp}:${s.index}:${s.pending}`;

test('C1. the ribbon: no drawn mark is a chased one (more than 4 ATR), the marks alternate, and the chase-off series holds chased signals, on 5m, 15m, 1h and 4h', () => {
  assert.equal(CHASE_LIMIT_ATR, 3); assert.equal(RIBBON_CHASE_LIMIT_ATR, 4); for (const tf of Object.keys(TF_MS)) assert.equal(ribbonChaseLimit(tf), 4, `the ribbon's limit on ${tf}`);
  const seen = { chased: 0, kept: 0, perTf: {} as Record<string, number> };
  for (const tf of Object.keys(TF_MS)) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const c = series(seed * 97 + tf.length, TF_MS[tf]);
      const old = detectEMASignals(c, tf, undefined, Infinity); const now = detectEMASignals(c, tf);
      const drawn = [...now.signalLongs.map((s) => ({ s, d: 'long' as const })), ...now.signalShorts.map((s) => ({ s, d: 'short' as const }))].sort((x, y) => x.s.index - y.s.index);
      for (const { s, d } of drawn) { const m = moveRef(c, s.index, d); assert.ok(!(m != null && m > 4), `${tf} seed ${seed}: a chased ${d} mark is drawn at ${s.index} (${m} ATR)`); }
      for (let i = 1; i < drawn.length; i++) assert.notEqual(drawn[i].d, drawn[i - 1].d, `${tf} seed ${seed}: two ${drawn[i].d} marks in a row at ${drawn[i].s.index}`);
      const chasedOld = [...old.signalLongs.map((s) => moveRef(c, s.index, 'long')), ...old.signalShorts.map((s) => moveRef(c, s.index, 'short'))].filter((m) => m != null && m > 4).length;
      seen.chased += chasedOld; seen.kept += drawn.length; seen.perTf[tf] = (seen.perTf[tf] ?? 0) + chasedOld;
    }
  }
  assert.ok(seen.kept > 20, `CONTROL: the series hold kept marks (${seen.kept})`);
  for (const tf of Object.keys(TF_MS)) assert.ok((seen.perTf[tf] ?? 0) > 0, `CONTROL: the ${tf} series hold at least one chased signal, or the cell proves nothing`);
});

/* ───────────── boundary ───────────── */
/** Flat candles: every true range is exactly 2, so ATR(14) is exactly 2 and the numbers below are exact in binary. The signal candle is index 40; `lowAt35` / `highAt35` set the window's extreme. */
function flat(n = 60): OHLCV[] { return Array.from({ length: n }, (_, i) => ({ time: i * 60_000, open: 100, high: 101, low: 99, close: 100, volume: 1 })); }
const buyOverlay = () => ({ levels: [{ price: 100, role: 'confirm' as const, fromTs: 0, labelKey: 'STRAT_OV_ENTRY' as never }, { price: 98, role: 'invalid' as const, fromTs: 0, labelKey: 'STRAT_OV_STOP' as never }, { price: 104, role: 'confirm' as const, fromTs: 0, labelKey: 'STRAT_OV_TARGET' as never }, { price: 99, role: 'watch' as const, fromTs: 0, labelKey: 'STRAT_OV_CHANNEL_BOTTOM' as never }], zones: [], lines: [], marker: { ts: 40 * 60_000, dir: 'long' as const } });
const callAt = (dir: 'long' | 'short', i: number): StrategyResult => ({ verdict: dir === 'long' ? 'buy' : 'sell', signalTimestamp: i * 60_000, signalDir: dir, params: { x: 1 }, overlay: { ...buyOverlay(), marker: { ts: i * 60_000, dir } } });

test('C2. the boundary: exactly at the limit is kept, just above is dropped (3 and 4 ATR, Buy and Sell)', () => {
  const buyLow = (low: number) => { const c = flat(); c[35] = { ...c[35], low }; return c; };
  const sellHigh = (high: number) => { const c = flat(); c[35] = { ...c[35], high }; return c; };
  for (const [limit, lowAtLimit, highAtLimit] of [[3, 94, 106], [4, 92, 108]] as const) {
    const eps = 0.01;
    for (const dir of ['long', 'short'] as const) {
      const at = dir === 'long' ? buyLow(lowAtLimit) : sellHigh(highAtLimit); const above = dir === 'long' ? buyLow(lowAtLimit - eps) : sellHigh(highAtLimit + eps);
      assert.equal(chaseMoveAtr(at, 40, dir), limit, `${dir}: the move at the limit reads exactly ${limit}`);
      assert.equal(isChased(at, 40, dir, limit), false, `${dir} ${limit} ATR: exactly at the limit is KEPT`);
      assert.equal(isChased(above, 40, dir, limit), true, `${dir} ${limit} ATR: just above the limit is dropped`);
    }
  }
  /* the limits per strategy, through the registry's own wrapper */
  const four = ['liq_sweep_mss', 'bb_squeeze', 'ny_open_breakout', 'ema_stack'];   /* 1 Jan 2027 (#3793): the EMA stack takes the ribbon's 4 ATR */
  assert.deepEqual(Object.keys(STRATEGY_CHASE_LIMIT).sort(), [...four].sort()); for (const id of four) assert.equal(strategyChaseLimit(id), 4, id);
  for (const s of STRATEGIES) if (!four.includes(s.id)) assert.equal(strategyChaseLimit(s.id), 3, `${s.id} keeps 3`);
  for (const id of ['range_bounce', ...four]) {   /* range_bounce stands for the strategies that keep the 12-candle gate (the gate-free five are below) */
    const lim = strategyChaseLimit(id); const lowAt = 100 - 2 * lim - 0; const def = { id } as Pick<StrategyDef, 'id'>;
    const cAt = buyLow(lowAt), cAbove = buyLow(lowAt - 0.01);
    const kept = chaseChecked(def, callAt('long', 40), cAt); assert.equal(kept.verdict, 'buy', `${id}: a call exactly at its limit (${lim} ATR) is kept`); assert.equal(kept.params.chased, undefined);
    const gone = chaseChecked(def, callAt('long', 40), cAbove); assert.equal(gone.verdict, 'wait', `${id}: a call just above its limit becomes a wait`); assert.equal(gone.params.chased, true);
    assert.equal(gone.overlay?.marker, null, `${id}: no marker on a skipped call`);
    assert.deepEqual(gone.overlay?.levels.map((l) => l.labelKey), ['STRAT_OV_CHANNEL_BOTTOM'], `${id}: the entry/stop/target levels are taken off, what was being watched stays`); assert.equal(gone.overlay?.levels[0].role, 'watch');
    assert.equal(gone.signalTimestamp, null); assert.equal(gone.signalDir, null);
  }
  /* a Sell mirrors it */
  const sAt = sellHigh(106), sAbove = sellHigh(106.01);
  assert.equal(chaseChecked({ id: 'range_bounce' }, callAt('short', 40), sAt).verdict, 'sell'); assert.equal(chaseChecked({ id: 'range_bounce' }, callAt('short', 40), sAbove).verdict, 'wait');
  /* THE GATE-FREE FIVE (PM, 28 Dec), written out here and NOT read from the app: a sixth added by mistake turns this red. They are never measured from the 12-candle extreme: a call far beyond what the gate allows is kept; every other strategy still has the gate. */
  const GATE_FREE = ['ema_cross', 'sr_flip', 'fvg'];   /* 1 Jan 2027 (#3793): the EMA stack left this list: it has the gate at the ribbon's 4 ATR */   /* 28 Dec (PM, after the 2026 table): the new CVD rule is out, today's cvd_absorption keeps its 12-candle chase gate; the gate-free four are the stack, the cross, the S/R flip and the gap */
  for (const id of GATE_FREE) { assert.equal(chaseChecked({ id }, callAt('long', 40), buyLow(100 - 2 * 3 - 4)).verdict, 'buy', `${id}: no 12-candle gate, a long run before the call keeps it`); assert.equal(chaseChecked({ id }, callAt('short', 40), sellHigh(106 + 4)).verdict, 'sell', `${id}: the Sell too`); }
  for (const s of STRATEGIES) if (!GATE_FREE.includes(s.id)) { const lim = strategyChaseLimit(s.id); assert.equal(chaseChecked({ id: s.id }, callAt('long', 40), buyLow(100 - 2 * lim - 0.01)).verdict, 'wait', `${s.id}: keeps the 12-candle gate`); }
  /* too little history to measure: kept */
  assert.equal(chaseMoveAtr(flat(20), 19, 'long'), null); assert.equal(isChased(flat(20), 19, 'long', 3), false, 'too little history: the signal is kept');
  assert.equal(isChased(buyLow(80), 40, 'long', Infinity), false, 'an infinite limit turns the rule off');
});

test('C3. no later data: changing a candle after the signal never changes its move', () => {
  const c = series(11, TF_MS['1h'], 400); const r = rng(5);
  for (let i = 40; i < 380; i += 7) for (const dir of ['long', 'short'] as const) {
    const before = chaseMoveAtr(c, i, dir); const d = c.map((x, j) => j > i ? { ...x, high: x.high * (1 + r()), low: x.low * (1 - r() * 0.5), close: x.close * (0.5 + r()) } : x);
    assert.equal(chaseMoveAtr(d, i, dir), before, `index ${i} ${dir}`);
  }
});

test('C4. no old signal comes back: a chased newest call answers wait on every candle it lives, and VWAP "ended" of a chased Buy gives the plain reason', () => {
  const base = flat(60); base[35] = { ...base[35], low: 90 };   // a Buy on candle 40 after a 5 ATR run: chased
  const lived = (i: number) => base.slice(0, i + 1);
  const def = withChaseGuard({ id: 'range_bounce', detect: (c: readonly OHLCV[]) => (c.length > 40 ? callAt('long', 40) : { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {} }), reasonKeyFor: () => null } as unknown as StrategyDef);
  for (let i = 40; i < 46; i++) { const r = def.detect(lived(i), {} as never); assert.equal(r.verdict, 'wait', `candle ${i}: the chased call is still a wait`); assert.equal(r.params.chased, true, `candle ${i}`); assert.equal(def.reasonKeyFor?.(r), 'STRAT_WAIT_CHASED'); }
  const ok = flat(60); const defOk = withChaseGuard({ id: 'range_bounce', detect: () => callAt('long', 40), reasonKeyFor: () => null } as unknown as StrategyDef);
  assert.equal(defOk.detect(ok, {} as never).verdict, 'buy', 'CONTROL: the same call, not chased, stays a Buy');
  /* VWAP's ended call */
  const ended = (): StrategyResult => ({ verdict: 'wait', signalTimestamp: null, signalDir: null, params: { endedBuy: true, endedAt: 40 * 60_000, other: 7 } });
  const chasedSeries = flat(60); chasedSeries[35] = { ...chasedSeries[35], low: 90 };
  const stripped = chaseChecked({ id: 'vwap_reclaim' }, ended(), chasedSeries); assert.deepEqual(stripped.params, { other: 7 }, 'a chased Buy that "ended" gives the plain wait reason');
  const kept = chaseChecked({ id: 'vwap_reclaim' }, ended(), flat(60)); assert.deepEqual(kept.params, { endedBuy: true, endedAt: 40 * 60_000, other: 7 }, 'CONTROL: an ended call that was not chased keeps its words');
  assert.equal(def.reasonKeyFor?.({ ...WAITR, params: {} } as StrategyResult), null, 'CONTROL: a plain wait has no chased reason');
});
const WAITR = { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {} };

/* ───────────── pastSignals ───────────── */
const candlesN = (n: number, tf = '1h'): OHLCV[] => Array.from({ length: n }, (_, i) => ({ time: 1_700_000_000_000 + i * TF_MS[tf], open: 100, high: 101, low: 99, close: 100, volume: 1 }));
const fake = (detect: (c: readonly OHLCV[], ctx: Record<string, unknown>) => PastSignal | null, minCandles = 20): StrategyDef => ({
  id: 'fake', minCandles, needsLive: false,
  detect: (c: readonly OHLCV[], ctx: unknown) => { const s = detect(c, ctx as Record<string, unknown>); return s ? { verdict: s.dir === 'long' ? 'buy' : 'sell', signalTimestamp: s.ts, signalDir: s.dir, params: {} } : { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {} }; },
}) as unknown as StrategyDef;
const spin = (ms: number) => { const t = performance.now(); while (performance.now() - t < ms) { /* busy */ } };
const CTX = { coin: 'btc', tf: '1h', tfMs: 3_600_000 } as never;

test('P1. every raw signal is kept, newest first; a run is one mark on its FIRST candle; the cap counts shown marks; the current call\'s candle is left out', async () => {
  const c = candlesN(500); const idxOf = (ts: number) => c.findIndex((x) => x.time === ts); assert.equal(PAST_MARKS_CAP, 60);
  /* a run of one direction: the walk keeps every raw signal, the alternation shows ONE mark, on the first candle any cut-off can name (index 19, the strategy's minimum) */
  const every = fake((w) => ({ ts: w[w.length - 1].time, dir: 'long' }));
  const out = await pastSignals(every, c, CTX, { window: 300 });
  assert.ok(out.length > 400, `every raw signal is kept (${out.length})`); const idx = out.map((s) => idxOf(s.ts)); for (let i = 1; i < idx.length; i++) assert.ok(idx[i] < idx[i - 1], 'newest first');
  assert.ok(!out.some((s) => s.ts === c[c.length - 1].time), "the current call's own candle is not a past mark"); assert.equal(idx[0], c.length - 2, 'the newest raw signal is the candle before the current one');
  const one = alternateMarks(out, idxOf); assert.equal(one.length, 1, 'a run of one direction is ONE mark'); assert.equal(idxOf(one[0].ts), 19, 'on its FIRST candle, not the newest');
  /* the mark does not move when a candle is added */
  const c2 = [...c, ...candlesN(501).slice(500)]; const out2 = await pastSignals(every, c2, CTX, { window: 300 }); const one2 = alternateMarks(out2, (ts) => c2.findIndex((x) => x.time === ts)); assert.deepEqual(one2.map((m) => m.ts), one.map((m) => m.ts), 'one more candle moved the mark');
  /* one direction each candle: every candle is its own run, the cap counts them (60), and the oldest run of a walk that stopped early is left out */
  const at = (w: readonly OHLCV[]) => Math.round((w[w.length - 1].time - 1_700_000_000_000) / 3_600_000);   /* the candle's own index: a window of 300 has the same length at every cut-off */
  const flip = fake((w) => ({ ts: w[w.length - 1].time, dir: at(w) % 2 ? 'long' : 'short' }));
  const out3 = await pastSignals(flip, c, CTX, { window: 300 }); const m3 = alternateMarks(out3, idxOf);
  assert.equal(m3.length, PAST_MARKS_CAP, `the cap is 60 shown marks (got ${m3.length})`); assert.equal(idxOf(m3[0].ts), c.length - 2); for (let i = 1; i < m3.length; i++) assert.ok(m3[i - 1].dir !== m3[i].dir && idxOf(m3[i - 1].ts) - idxOf(m3[i].ts) === 1, 'alternating, candle by candle');
  /* RUNS OF THREE: run starts are at index 19, 22, 25 ...; with the cap the walk stops early and every shown mark is a true first candle, never the cut edge of a run */
  const blocks = fake((w) => { const k = at(w); return { ts: w[w.length - 1].time, dir: Math.floor((k - 19) / 3) % 2 ? 'long' : 'short' }; });
  const out4 = await pastSignals(blocks, c, CTX, { window: 300 }); const m4 = alternateMarks(out4, idxOf);
  assert.equal(m4.length, PAST_MARKS_CAP, 'the cap counts runs'); for (const m of m4) assert.equal((idxOf(m.ts) - 19) % 3, 0, `a mark at candle ${idxOf(m.ts)} is not the first candle of its run`);
  assert.ok(idxOf(m4[m4.length - 1].ts) > 19, 'CONTROL: the walk stopped early (the oldest shown mark is not the very first candle)');
});

test('P2. each cut-off is read on the `window` candles that end at it', async () => {
  const c = candlesN(500); const calls: Array<{ len: number; last: number; first: number }> = [];
  await pastSignals(fake((w) => { calls.push({ len: w.length, last: w[w.length - 1].time, first: w[0].time }); return null; }, 50), c, CTX, { window: 300 });
  assert.ok(calls.length > 100); for (const x of calls) { const k = c.findIndex((y) => y.time === x.last); assert.equal(x.len, Math.min(300, k + 1), `cut-off ${k}`); assert.equal(x.first, c[Math.max(0, k + 1 - 300)].time); }
  const ks = calls.map((x) => c.findIndex((y) => y.time === x.last)); assert.equal(Math.max(...ks), c.length - 2, 'starts at the candle before the current one'); assert.equal(Math.min(...ks), 49, 'stops where the strategy has its minimum candles');
});

test('P3. cancelled: it stops; onSlice gets more marks and an older workedFrom each time', async () => {
  const c = candlesN(300); let calls = 0; let slices = 0; const seen: Array<{ n: number; from: number }> = [];
  const slow = fake((w) => { calls++; spin(5); return calls % 5 === 0 ? { ts: w[w.length - 1].time, dir: calls % 10 === 0 ? 'long' : 'short' } : null; }, 30);
  const out = await pastSignals(slow, c, CTX, { window: 300, onSlice: (found, from) => { slices++; seen.push({ n: found.length, from }); } });
  assert.ok(slices >= 2, `more than one slice (${slices})`); for (let i = 1; i < seen.length; i++) { assert.ok(seen[i].n >= seen[i - 1].n, 'marks never fewer'); assert.ok(seen[i].from < seen[i - 1].from, 'workedFrom moves back'); }
  assert.ok(out.length > 0);
  let c2 = 0; let cancel = false; let s2 = 0;
  const out2 = await pastSignals(fake(() => { c2++; spin(5); return null; }, 30), c, CTX, { window: 300, isCancelled: () => cancel, onSlice: () => { s2++; cancel = true; } });
  assert.equal(s2, 1, 'no slice after the cancel'); assert.ok(c2 < 40, `it stopped after one slice (${c2} cut-offs of ${300 - 31})`); assert.deepEqual(out2, []);
});

test('P4. the cache: one more candle costs the new cut-off and the cut-offs whose window starts at the first candle', async () => {
  const c = candlesN(500); const cache: PastSignalCache = new Map(); let n1 = 0; let n2 = 0;
  await pastSignals(fake(() => { n1++; return null; }, 50), c, CTX, { window: 300, cache });
  const c2 = [...c, ...candlesN(501).slice(500)];
  await pastSignals(fake(() => { n2++; return null; }, 50), c2, CTX, { window: 300, cache });
  const floor = 49; let uncacheable = 0; for (let k = floor; k <= c2.length - 2; k++) if (Math.max(0, k + 1 - 300) === 0) uncacheable++;
  assert.equal(n1, c.length - 2 - floor + 1, 'the first run works every cut-off out');
  assert.equal(n2, uncacheable + 1, `the second run: ${uncacheable} cut-offs that start at the first candle (not cacheable) + the new cut-off, got ${n2}`);
  /* a cached answer that held a mark is drawn again from the cache */
  const withMark = new Map<number, PastSignal | null>([[c[400].time, { ts: c[400].time, dir: 'short' }]]);
  const r = await pastSignals(fake(() => null, 50), c, CTX, { window: 300, cache: withMark }); assert.deepEqual(r, [{ ts: c[400].time, dir: 'short' }], 'a cached mark comes back without the detector');
});

test('P5. history flag: told only to a cut-off whose window starts at the first loaded candle', async () => {
  const c = candlesN(500); const seen: Array<{ k: number; flag: unknown }> = [];
  const probe = (flagIn: boolean) => pastSignals(fake((w, ctx) => { seen.push({ k: c.findIndex((y) => y.time === w[w.length - 1].time), flag: ctx.historyComplete }); return null; }, 50), c, CTX, { window: 300, historyComplete: flagIn });
  await probe(true); const withTrue = seen.splice(0); await probe(false); const withFalse = seen.splice(0);
  for (const x of withTrue) assert.equal(x.flag, x.k + 1 <= 300, `cut-off ${x.k}: flag ${String(x.flag)}`);
  for (const x of withFalse) assert.equal(x.flag, false, `cut-off ${x.k} with an incomplete history`);
  assert.ok(withTrue.some((x) => x.flag === true) && withTrue.some((x) => x.flag === false), 'CONTROL: both kinds of cut-off exist');
});

test('P6. slices: about 12 ms of work, and at least one cut-off even when one takes longer', async () => {
  const perSlice = async (cost: number, n: number) => { let calls = 0; const marks: number[] = []; await pastSignals(fake(() => { calls++; spin(cost); return null; }, 30), candlesN(n), CTX, { window: 300, onSlice: () => marks.push(calls) }); return marks.map((m, i) => m - (marks[i - 1] ?? 0)); };
  const slow = await perSlice(30, 40); assert.ok(slow.length >= 5); for (const k of slow) assert.equal(k, 1, 'a cut-off that takes 30 ms is a slice of its own');
  const quick = await perSlice(3, 120); const body = quick.slice(0, -1); assert.ok(body.length >= 5);
  for (const k of body) { assert.ok(k >= 2, `a slice holds ${k} cut-offs of 3 ms`); assert.ok(k <= 8, `a slice holds ${k} cut-offs of 3 ms: about 12 ms of work`); }
});

/* ───────────── Telegram ───────────── */
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const ROUTE = read('app/api/telegram/alert/route.ts');
const cutFn = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
const scopeOf = (stubs: Record<string, unknown>) => new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
});
const runIn = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
const checkSrc = strip(cutFn(ROUTE, /async function checkEMASignal\([\s\S]*?\): Promise<string\[\]> \{/));
const TG_TF: Record<string, number> = { '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000 };
const tgCandles = (tf: string) => { const ms = TG_TF[tf], open = Math.floor(Date.now() / ms) * ms; return Array.from({ length: 80 }, (_, i) => ({ time: open - (79 - i) * ms, open: 100, high: 101, low: 99, close: 100, volume: 1 })); };
type Sig = { arm: number; fill: number; dir: 'long' | 'short'; price?: number };   // indexes counted from the newest CLOSED candle: 0 = the newest closed
type Entry = { coin: string; dir: string; antiChopMode: boolean; price: number; pushKey?: { key: string; ms: number }; owed?: { key: string; until: number; only?: Set<string> }; onSent?: () => void };
async function tgScan(tf: string, sigs: Sig[], seen: Map<string, number>, owedFor: Set<string> | null = null) {
  const queue: Entry[] = []; const closed = closedCandles(tgCandles(tf), tf as '1h');
  const detect = (c: { time: number }[]) => {
    const mk = (s: Sig) => ({ timestamp: c[c.length - 1 - s.arm].time, index: c.length - 1 - s.fill, fillIndex: c.length - 1 - s.fill, armIndex: c.length - 1 - s.arm, dir: s.dir, entryPrice: s.price ?? 100, sl: 99, tp: 102, pending: false });
    return { signalLongs: sigs.filter((s) => s.dir === 'long').map(mk), signalShorts: sigs.filter((s) => s.dir === 'short').map(mk) };
  };
  const fn = runIn<(stamp: string, q: Entry[], muted: Set<string>, tf: string) => Promise<string[]>>(`${checkSrc}\nreturn checkEMASignal;`, scopeOf({
    COINS: ['btc'], LABELS: { btc: 'BTC' }, fmtSignalPrice: (n: number) => String(n), TF_MS: TG_TF, closedCandles, fetchRibbonCandles: async () => tgCandles(tf), heldCandleVenue: () => 'binance-futures', noteCandleVenue: () => {}, detectEMASignals: detect,
    DEFAULT_FILTER_PARAMS: { id: 'default' }, STRICT_FILTER_PARAMS: { id: 'strict' }, emaSignalLastTs: seen, fullyMutedTfs: new Set<string>(), owedChats: () => owedFor, clearOwedKey: () => {},
  }));
  const wrapped = async () => { /* only the default mode: the strict variant returns the same signals, so run both and keep the default entries */ await fn('stamp', queue, new Set(), tf); };
  await wrapped();
  return { queue: queue.filter((e) => !e.antiChopMode), all: queue, seen, closed };
}
const T_NEW = (tf: string) => closedCandles(tgCandles(tf), tf as '1h').at(-1)!.time;

test('T1. no older signal after a newer one already seen (inside three candles or not); the seen mark stays; a new signal is still queued', async () => {
  for (const tf of ['1h', '15m']) {
    const closed = closedCandles(tgCandles(tf), tf as '1h'); const newer = closed[closed.length - 1].time;
    /* the newest left is an OLDER signal whose confirmation is inside the 3-candle age limit: before the rule it was queued */
    const inside = await tgScan(tf, [{ arm: 2, fill: 0, dir: 'long' }], new Map([[`btc_${tf}_default`, newer]]));
    assert.equal(inside.queue.length, 0, `${tf}: an older signal inside three candles is not sent after a newer one`); assert.equal(inside.seen.get(`btc_${tf}_default`), newer, 'the seen mark stays on the newer signal');
    const outside = await tgScan(tf, [{ arm: 20, fill: 18, dir: 'long' }], new Map([[`btc_${tf}_default`, newer]]));
    assert.equal(outside.queue.length, 0, `${tf}: an older signal outside three candles is not sent`); assert.equal(outside.seen.get(`btc_${tf}_default`), newer, 'the seen mark is NOT pulled back to the older signal');
    /* CONTROLS: nothing seen, or an older mark seen: the same signal is queued once */
    const fresh = await tgScan(tf, [{ arm: 2, fill: 0, dir: 'long' }], new Map()); assert.equal(fresh.queue.length, 1, 'CONTROL: nothing seen yet: queued');
    const olderSeen = await tgScan(tf, [{ arm: 2, fill: 0, dir: 'long' }], new Map([[`btc_${tf}_default`, closed[closed.length - 30].time]])); assert.equal(olderSeen.queue.length, 1, 'CONTROL: an older signal was seen: the newer one is queued');
  }
});

test('T2. the push key holds the signal\'s own timestamp: two signals of one direction are two keys, the same signal one', async () => {
  const a = await tgScan('1h', [{ arm: 2, fill: 0, dir: 'short' }], new Map()); const b = await tgScan('1h', [{ arm: 1, fill: 0, dir: 'short' }], new Map()); const a2 = await tgScan('1h', [{ arm: 2, fill: 0, dir: 'short' }], new Map());
  const closed = a.closed; const ts = closed[closed.length - 1 - 2].time; const ts2 = closed[closed.length - 1 - 1].time;
  assert.equal(a.queue.length, 1); assert.equal(b.queue.length, 1);
  assert.equal(a.queue[0].pushKey?.key, `ema_btc_1h_df_short_${ts}`); assert.equal(b.queue[0].pushKey?.key, `ema_btc_1h_df_short_${ts2}`);
  assert.notEqual(a.queue[0].pushKey?.key, b.queue[0].pushKey?.key, 'two different Sells in a row are two push keys'); assert.equal(a.queue[0].pushKey?.key, a2.queue[0].pushKey?.key, 'the same signal is the same key');
  assert.equal(a.queue[0].pushKey?.ms, 4 * 3_600_000);
});

test('T3. the owed path still sends an already-seen signal, to the owed chats only', async () => {
  const closed = closedCandles(tgCandles('1h'), '1h'); const ts = closed[closed.length - 1 - 1].time;
  const owed = new Set(['chatB']); const r = await tgScan('1h', [{ arm: 1, fill: 0, dir: 'long' }], new Map([['btc_1h_default', ts]]), owed);
  assert.equal(r.queue.length, 1, 'a seen signal with owed chats is queued again'); assert.deepEqual([...(r.queue[0].owed?.only ?? [])], ['chatB'], 'handed to the owed chat alone');
  const none = await tgScan('1h', [{ arm: 1, fill: 0, dir: 'long' }], new Map([['btc_1h_default', ts]]), null); assert.equal(none.queue.length, 0, 'CONTROL: seen and nobody owed: nothing');
});

test('C5. every strategy in the registry is inside the chase guard: a chased result carries the "signal skipped" reason, for all of them', () => {
  assert.ok(STRATEGIES.length >= 10);
  for (const s of STRATEGIES) assert.equal(s.reasonKeyFor?.({ verdict: 'wait', signalTimestamp: null, signalDir: null, params: { chased: true } }), 'STRAT_WAIT_CHASED', `${s.id} is not wrapped by withChaseGuard`);
});
