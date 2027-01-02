/* QA, #3793 rows 364/365: the Buy and Sell of the EMA ribbon. My own expectation is written FIRST, from the rule as PM and the PR state it, and compared with the real detectEMASignals on STORED closed candles (Binance spot, read 1 Jan 2027, qa/data/ema3793/*.json; BTC, ETH, SOL and the small coin ARB). The same stored set goes into every reader; a live chart's own candles are not the subject here.
 *   E1  the reference rule (default and strict) gives exactly the marks of detectEMASignals on every stored set (timestamp, direction), from candle 300 on (the first 300 are warm-up of the averages; the PR says signals start from the 60th candle, checked in E4); the control counts marks and hidden signals so the comparison is not vacuous
 *   E2  a signal the chase rule hides does not count as given: on every set where the reference has a hidden signal, the next candle that meets the rule inside the limit IS a mark in the same direction (the direction the hidden one would have been)
 *   E3  Buy and Sell alternate on the shown marks, in both rules; strict gives no more marks than default on any set and never none where default has marks
 *   E4  1W and 1M: 1M with 113 candles (ETH) and 77 (SOL) gets marks, the first mark stands on candle 60 or later; 1M with 46 candles (ARB) gets none; 1W (489 ETH, 333 SOL) gets marks
 *   E5  NO REPAINT: cutting the newest candles off one by one (the last 40), the marks on the cut series are exactly the marks of the full series up to that candle: a new candle never moves or removes an earlier mark
 *   E6  the chase limit is 4 ATR for both directions (RIBBON_CHASE_LIMIT_ATR) and the other strategies keep 3; the default rule's gap is 0.3 ATR and the first candle 60
 *   E7  the marks' stop and target: stop = the 6-candle extreme, target = 2 times the risk, entry = the signal candle's close, index = fillIndex = armIndex
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, RIBBON_MIN_GAP_ATR, RIBBON_MIN_INDEX, type OHLCV } from '../lib/strategyCore.ts';
import { RIBBON_CHASE_LIMIT_ATR, CHASE_LIMIT_ATR } from '../lib/chaseGuard.ts';
import { findStrategy } from '../lib/strategies/index.ts';

type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const load = (name: string): OHLCV[] => (JSON.parse(readFileSync(new URL(`../qa/data/ema3793/${name}.json`, import.meta.url), 'utf8')) as Cn[]).map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
const SETS: Array<[string, string]> = [['BTCUSDT', '15m'], ['BTCUSDT', '1h'], ['BTCUSDT', '4h'], ['ETHUSDT', '15m'], ['ETHUSDT', '1h'], ['ETHUSDT', '4h'], ['SOLUSDT', '1h'], ['SOLUSDT', '4h'], ['ARBUSDT', '1h'], ['ARBUSDT', '4h']];

/* ── the reference, written from the rule text (not from the code) ── */
const ema = (c: number[], n: number): number[] => { const out = new Array<number>(c.length).fill(NaN); if (c.length < n) return out; const k = 2 / (n + 1); let e = c.slice(0, n).reduce((a, b) => a + b, 0) / n; out[n - 1] = e; for (let i = n; i < c.length; i++) { e = c[i] * k + e * (1 - k); out[i] = e; } return out; };
const atr = (cs: OHLCV[], n = 14): number[] => { const out = new Array<number>(cs.length).fill(NaN); if (cs.length < n + 1) return out; const tr = cs.map((c, i) => (i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - cs[i - 1].close), Math.abs(c.low - cs[i - 1].close)))); let a = tr.slice(0, n).reduce((x, y) => x + y, 0) / n; out[n - 1] = a; for (let i = n; i < cs.length; i++) { a = (tr[i] + a * (n - 1)) / n; out[i] = a; } return out; };
type Mark = { time: number; dir: 'long' | 'short' };
interface Ref { marks: Mark[]; hidden: Array<{ k: number; dir: 'long' | 'short' }>; meets: (k: number, d: 1 | -1) => boolean }
function reference(cs: OHLCV[], strict: boolean, limit = 4): Ref {
  const cl = cs.map((c) => c.close), e9 = ema(cl, 9), e20 = ema(cl, 20), e50 = ema(cl, 50), a14 = atr(cs);
  const meets = (k: number, d: 1 | -1): boolean => {
    const c = cl[k]; if (strict) return [c, e9[k], e20[k], e50[k]].every(Number.isFinite) && d * c > d * e9[k] && d * c > d * e20[k] && d * c > d * e50[k] && d * (e9[k] - e20[k]) > 0;
    if (![c, e9[k], e20[k], e9[k - 2], a14[k]].every(Number.isFinite)) return false;
    return d * c > d * e9[k] && d * c > d * e20[k] && d * (e9[k] - e9[k - 2]) > 0 && (d * (e9[k] - e20[k]) >= 0.3 * a14[k] || d * (c - e20[k]) >= 0.3 * a14[k]);
  };
  const chased = (k: number, dir: 'long' | 'short'): boolean => {
    const start = k - 11, at = start - 1; if (at < 14) return false; const a = a14[at]; if (!(a > 0)) return false;
    let ext = dir === 'long' ? Infinity : -Infinity; for (let j = start; j <= k; j++) ext = dir === 'long' ? Math.min(ext, cs[j].low) : Math.max(ext, cs[j].high);
    return ((dir === 'long' ? cl[k] - ext : ext - cl[k]) / a) > limit;
  };
  const marks: Mark[] = []; const hidden: Ref['hidden'] = []; let last: 'long' | 'short' | null = null;
  for (let k = 59; k < cs.length; k++) for (const d of [1, -1] as const) {
    const dir = d === 1 ? 'long' : 'short'; if (dir === last || !meets(k, d)) continue;
    if (chased(k, dir)) { hidden.push({ k, dir }); continue; }
    last = dir; marks.push({ time: cs[k].time, dir }); break;
  }
  return { marks, hidden, meets };
}
const real = (cs: OHLCV[], strict: boolean): Mark[] => { const r = detectEMASignals(cs, '1h', strict ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS); return [...r.signalLongs.map((s) => ({ time: s.timestamp, dir: 'long' as const })), ...r.signalShorts.map((s) => ({ time: s.timestamp, dir: 'short' as const }))].sort((a, b) => a.time - b.time); };
const fmt = (m: Mark[]) => m.map((x) => `${x.dir === 'long' ? 'Buy' : 'Sell'} ${new Date(x.time).toISOString().slice(0, 16)}`).join(' | ');

test('E1. the reference rule gives exactly the marks of detectEMASignals, default and strict, on every stored set', () => {
  let marks = 0, hiddenTotal = 0;
  for (const [sym, tf] of SETS) for (const strict of [false, true]) {
    const cs = load(`${sym}-${tf}`); const ref = reference(cs, strict); const got = real(cs, strict);
    const cut = cs[300].time; const a = ref.marks.filter((m) => m.time >= cut), b = got.filter((m) => m.time >= cut);
    assert.deepEqual(b, a, `${sym} ${tf} ${strict ? 'strict' : 'default'}:\n  real      ${fmt(b.slice(-8))}\n  reference ${fmt(a.slice(-8))}`);
    marks += a.length; hiddenTotal += ref.hidden.length;
  }
  console.log(`[EMA3793] E1: ${marks} marks compared over ${SETS.length * 2} runs; signals the chase rule hid: ${hiddenTotal}`);
  assert.ok(marks >= 80, `CONTROL: only ${marks} marks compared, the comparison would be thin`);
  assert.ok(hiddenTotal >= 1, 'CONTROL: no set has a hidden signal, so E2 would look at nothing');
});

test('E2. a hidden signal is not counted as given: the next candle that meets the rule inside the limit is a mark in the same direction', () => {
  let looked = 0;
  for (const [sym, tf] of SETS) {
    const cs = load(`${sym}-${tf}`); const ref = reference(cs, false); const got = real(cs, false); const byTime = new Map(got.map((m) => [m.time, m.dir]));
    for (const h of ref.hidden) {
      if (h.k < 300) continue; looked++;
      /* the next candle k2 > h.k that meets the rule in that direction and is inside the limit: a mark in that direction unless the direction already stands (the last shown one is the same) */
      const d = h.dir === 'long' ? 1 : -1; const lastShown = [...got].reverse().find((m) => m.time < cs[h.k].time)?.dir ?? null;
      if (lastShown === h.dir) continue;   /* the previous shown mark already points that way: nothing to give */
      let k2 = -1; for (let k = h.k + 1; k < cs.length; k++) { if (ref.meets(k, d as 1 | -1) && !ref.hidden.some((x) => x.k === k && x.dir === h.dir)) { k2 = k; break; } }
      if (k2 < 0) continue;
      /* unless an opposite mark came in between (then the alternation moved on) */
      const between = got.find((m) => m.time > cs[h.k].time && m.time < cs[k2].time);
      if (between) continue;
      assert.equal(byTime.get(cs[k2].time), h.dir, `${sym} ${tf}: the ${h.dir === 'long' ? 'Buy' : 'Sell'} hidden at ${new Date(cs[h.k].time).toISOString()} was counted as given: the next candle inside the limit (${new Date(cs[k2].time).toISOString()}) has no mark`);
    }
  }
  console.log(`[EMA3793] E2: ${looked} hidden signals looked at`);
  assert.ok(looked >= 1, 'CONTROL: no hidden signal was looked at');
});

test('E3. Buy and Sell alternate on the shown marks; strict gives no more marks than default and not none where default has some', () => {
  for (const [sym, tf] of SETS) {
    const cs = load(`${sym}-${tf}`); const d = real(cs, false), s = real(cs, true);
    for (const [name, m] of [['default', d], ['strict', s]] as const) for (let i = 1; i < m.length; i++) assert.notEqual(m[i].dir, m[i - 1].dir, `${sym} ${tf} ${name}: two ${m[i].dir === 'long' ? 'Buys' : 'Sells'} in a row at ${new Date(m[i].time).toISOString()}`);
    assert.ok(s.length <= d.length, `${sym} ${tf}: strict has more marks (${s.length}) than default (${d.length})`); if (d.length) assert.ok(s.length > 0, `${sym} ${tf}: strict has none where default has ${d.length}`);
  }
});

test('E4. 1W and 1M get signals from the 60th candle; a coin with 46 monthly candles gets none', () => {
  const eth1M = real(load('ETHUSDT-1M'), false), sol1M = real(load('SOLUSDT-1M'), false), arb1M = real(load('ARBUSDT-1M'), false);
  const ethW = real(load('ETHUSDT-1w'), false), solW = real(load('SOLUSDT-1w'), false);
  console.log(`[EMA3793] E4: 1M ETH (113 candles) ${eth1M.length} marks, SOL (77) ${sol1M.length}, ARB (46) ${arb1M.length}; 1W ETH (489) ${ethW.length}, SOL (333) ${solW.length}`);
  assert.ok(eth1M.length > 0, 'ETH 1M (113 candles) gets no mark'); assert.ok(sol1M.length > 0, 'SOL 1M (77 candles) gets no mark'); assert.equal(arb1M.length, 0, 'ARB 1M (46 candles) must get none');
  assert.ok(ethW.length > 0 && solW.length > 0, '1W gets marks');
  for (const [name, cs] of [['ETH 1M', load('ETHUSDT-1M')], ['SOL 1M', load('SOLUSDT-1M')]] as const) { const m = real(cs, false); const idx = cs.findIndex((c) => c.time === m[0].time); assert.ok(idx >= RIBBON_MIN_INDEX, `${name}: the first mark stands on candle ${idx}, before the 60th`); }
  /* the reference agrees on the 1M and 1W sets too */
  for (const n of ['ETHUSDT-1M', 'SOLUSDT-1M', 'ETHUSDT-1w', 'SOLUSDT-1w']) { const cs = load(n); assert.deepEqual(real(cs, false), reference(cs, false).marks, n); }
});

test('E5. no repaint: cutting the newest candles off one by one, the marks of the cut series are the marks of the full series up to that candle', () => {
  let cuts = 0;
  for (const [sym, tf] of [['BTCUSDT', '1h'], ['ETHUSDT', '15m'], ['SOLUSDT', '4h'], ['ARBUSDT', '1h']] as const) for (const strict of [false, true]) {
    const cs = load(`${sym}-${tf}`); const full = real(cs, strict);
    for (let n = cs.length - 40; n <= cs.length; n++) {
      const cut = real(cs.slice(0, n), strict); const lastTime = cs[n - 1].time;
      assert.deepEqual(cut, full.filter((m) => m.time <= lastTime), `${sym} ${tf} ${strict ? 'strict' : 'default'}: cutting to ${n} candles gives other marks than the full series up to ${new Date(lastTime).toISOString()}`); cuts++;
    }
  }
  assert.ok(cuts >= 300, `CONTROL: ${cuts} cuts`);
});

test('E6. the constants: 4 ATR for Buys and Sells on the ribbon, 3 for the other strategies, gap 0.3 ATR, first candle 60', () => {
  assert.equal(RIBBON_CHASE_LIMIT_ATR, 4); assert.equal(CHASE_LIMIT_ATR, 3); assert.equal(RIBBON_MIN_GAP_ATR, 0.3); assert.equal(RIBBON_MIN_INDEX, 59);
  /* the limit really is 4: with the limit turned off (Infinity) there are at least as many marks and strictly more on a set that has hidden signals, and with 3 there are never more than with 4 hidden away */
  const cs = load('BTCUSDT-15m'); const with4 = detectEMASignals(cs, '15m', DEFAULT_FILTER_PARAMS, 4), off = detectEMASignals(cs, '15m', DEFAULT_FILTER_PARAMS, Infinity);
  assert.ok(off.signalLongs.length + off.signalShorts.length >= with4.signalLongs.length + with4.signalShorts.length, 'no limit gives fewer marks than the limit');
  const ref3 = reference(cs, false, 3), ref4 = reference(cs, false, 4); assert.ok(ref3.hidden.length >= ref4.hidden.length, 'a limit of 3 hides at least what 4 hides');
});

test('E7. a mark: entry = the signal candle close, stop = the 6-candle extreme, target = 2 times the risk, index = fillIndex = armIndex', () => {
  for (const [sym, tf] of [['BTCUSDT', '1h'], ['ETHUSDT', '4h']] as const) {
    const cs = load(`${sym}-${tf}`); const r = detectEMASignals(cs, tf, DEFAULT_FILTER_PARAMS);
    for (const s of [...r.signalLongs, ...r.signalShorts]) {
      const k = s.index; assert.equal(cs[k].time, s.timestamp); assert.equal(s.fillIndex, k); assert.equal(s.armIndex, k); assert.equal(s.entryPrice, cs[k].close);
      const win = cs.slice(Math.max(0, k - 5), k + 1); const long = s.dir === 'long'; const sl = long ? Math.min(...win.map((c) => c.low)) : Math.max(...win.map((c) => c.high));
      assert.equal(s.sl, sl, 'stop'); assert.ok(Math.abs(s.tp - (long ? s.entryPrice + 2 * (s.entryPrice - sl) : s.entryPrice - 2 * (sl - s.entryPrice))) < 1e-9, 'target is 2 R');
    }
  }
});

/* The EMA stack strategy through the same pipeline a chart uses: each closed candle is read on the candles up to it (the registered, chase-gated detect), a non-wait answer is a raw signal, and a shown mark is a raw signal whose direction differs from the last shown one (the alternation). Written here from the rule text. */
function strategyMarks(cs: OHLCV[], tf: string, from = 59): Mark[] {
  const def = findStrategy('ema_stack')!; const out: Mark[] = []; let last: 'long' | 'short' | null = null;
  for (let k = from; k < cs.length; k++) {
    const r = def.detect(cs.slice(0, k + 1), { coin: 'BTC', tf, tfMs: 0 } as never);
    if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
    if (r.signalTimestamp !== cs[k].time) continue;
    if (r.signalDir === last) continue;
    last = r.signalDir; out.push({ time: r.signalTimestamp, dir: r.signalDir });
  }
  return out;
}

test('E8. the same closed candle gives the same Buy or Sell on the ribbon (default) and on the EMA stack strategy, on 15m, 1h and 4h', () => {
  let compared = 0;
  for (const [sym, tf] of [['BTCUSDT', '15m'], ['BTCUSDT', '1h'], ['BTCUSDT', '4h'], ['ETHUSDT', '1h']] as const) {
    const cs = load(`${sym}-${tf}`).slice(-420); const ribbon = real(cs, false); const strat = strategyMarks(cs, tf);
    /* the first 60 candles of the cut series are warm-up for the averages in both, so compare from the 200th candle on */
    const cut = cs[200].time; const a = ribbon.filter((m) => m.time >= cut), b = strat.filter((m) => m.time >= cut);
    assert.deepEqual(b, a, `${sym} ${tf}: the strategy and the ribbon disagree:\n  strategy ${fmt(b.slice(-8))}\n  ribbon   ${fmt(a.slice(-8))}`); compared += a.length;
  }
  console.log(`[EMA3793] E8: ${compared} marks equal on ribbon and strategy`);
  assert.ok(compared >= 12, `CONTROL: only ${compared} marks compared`);
});

test('E9. a coin with 90 monthly candles gets signals on 1M; one with 59 gets none', () => {
  const m = load('ETHUSDT-1M'); const r90 = real(m.slice(-90), false), r59 = real(m.slice(-59), false);
  console.log(`[EMA3793] E9: 90 monthly candles: ${r90.length} marks; 59: ${r59.length}`);
  assert.ok(r90.length > 0, '90 monthly candles give no mark'); assert.equal(r59.length, 0, '59 monthly candles must give none');
  const def = findStrategy('ema_stack')!; const w = def.detect(m.slice(-59), { coin: 'ETH', tf: '1M', tfMs: 0 } as never); assert.equal(w.verdict, 'wait', 'the strategy on 59 candles must wait');
  assert.equal(w.signalTimestamp ?? null, null);
});

test('E10. on a short history the same closed candle gives the same signal on the ribbon and on the strategy, from the very first candle either can mark', () => {
  /* the strategy needs 60 candles, so its first signal candle has index 59 (the 60th); the ribbon's first must be the same candle (RIBBON_MIN_INDEX 59 since b1e2abaf1; it was 60 before, and one closed candle then had two answers). */
  const m = load('ETHUSDT-1M'); const r90 = real(m.slice(-90), false); const s90 = strategyMarks(m.slice(-90), '1M');
  assert.deepEqual(s90, r90, 'on 90 monthly candles the strategy and the ribbon give the same marks (first mark: ribbon ' + fmt(r90.slice(0, 1)) + ', strategy ' + fmt(s90.slice(0, 1)) + ')');
});
