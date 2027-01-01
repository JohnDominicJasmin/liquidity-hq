import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEmaStack, EMA_STACK, MIN_CANDLES } from '../lib/strategies/emaStack.ts';
import { ema, atrAt } from '../qa/fixtures/arenaRules1228.ts';

/* QA's cells for strategy 3, the EMA 9/20/50/100 + MA 200 strategy. MOVED 1 Jan 2027 for #3793 (row 364): the strategy reads the ribbon's rule, one function on every timeframe. The old formation / break / pull-back cells are gone with the rule they pinned.
 * WRITTEN FROM THE RULE'S WORDS (the PR and PM): a Buy on the last closed candle is a close above the EMA 9 and the EMA 20, with the EMA 9 higher than two candles before, and either the EMA 9 or the close at least 0.3 ATR(14) above the EMA 20 (a Sell the mirror); the stop is the lowest low of the last 6 candles (a Sell: the highest high); it needs 60 candles. The EMA 50, 100 and the MA 200 are drawn and do not decide.
 * The chase limit and the alternation are not in this function (they are the chase gate's and the chart's, pinned in emaSignals3793.test.mts on stored candles).
 *   E1 constants, too few candles, a steady trend, a flat market   E3 the oracle over regime-switching series   E4 no pull-back flag and the texts name the rule */

const T0 = 1_700_000_000_000; const TF = 3_600_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
const candle = (i: number, close: number, prev: number): C => ({ time: T0 + i * TF, open: prev, close, high: Math.max(prev, close) + 0.3, low: Math.min(prev, close) - 0.3, volume: 100 });
function trend(n: number, start: number, slope: number): C[] { const cs: C[] = []; let p = start; for (let i = 0; i < n; i++) { const c = start + slope * i; cs.push(candle(i, c, p)); p = c; } return cs; }
const ctx = { coin: 'btc', tf: '1h', tfMs: TF };

/* ── the oracle, from the rule's words ── */
function oracle(cs: C[]): { verdict: 'buy' | 'sell' | 'wait'; stop: number } {
  const n = cs.length; const wait = { verdict: 'wait' as const, stop: NaN }; if (n < 60) return wait;
  const cl = cs.map((c) => c.close), e9 = ema(cl, 9), e20 = ema(cl, 20), k = n - 1, a = atrAt(cs as never, k);
  for (const d of [1, -1] as const) {
    if (!(d * cl[k] > d * e9[k] && d * cl[k] > d * e20[k] && d * (e9[k] - e9[k - 2]) > 0)) continue;
    if (!(d * (e9[k] - e20[k]) >= 0.3 * a || d * (cl[k] - e20[k]) >= 0.3 * a)) continue;
    let ext = d === 1 ? Infinity : -Infinity; for (let j = k - 5; j <= k; j++) ext = d === 1 ? Math.min(ext, cs[j].low) : Math.max(ext, cs[j].high);
    return { verdict: d === 1 ? 'buy' : 'sell', stop: ext };
  }
  return wait;
}

/* ── E1 by hand ── */
test('E1a. constants: 60 candles; under 60 candles is wait, 60 is enough', () => {
  assert.equal(MIN_CANDLES, 60); assert.equal(EMA_STACK.minCandles, 60);
  assert.equal(detectEmaStack(trend(59, 100, 1), ctx).verdict, 'wait', '59 candles'); assert.equal(detectEmaStack(trend(20, 100, 1), ctx).verdict, 'wait', '20 candles');
  assert.equal(detectEmaStack(trend(60, 100, 1), ctx).verdict, 'buy', '60 candles of a steady climb are enough for a Buy');
});
test('E1c. there is no pull-back signal: a steady climb gives a Buy and a steady fall a Sell, neither carries a pull-back flag, a flat market waits', () => {
  const up = detectEmaStack(trend(300, 100, 1), ctx), dn = detectEmaStack(trend(300, 900, -1), ctx), flat = detectEmaStack(trend(300, 100, 0), ctx);
  assert.equal(up.verdict, 'buy'); assert.equal(dn.verdict, 'sell'); assert.equal(flat.verdict, 'wait', 'flat: the close is not beyond the lines');
  for (const r of [up, dn]) { assert.ok(!('pullback' in r.params), 'a call carries a pull-back flag'); assert.equal(r.params.lineSet, 3); }
  assert.equal((up.params as Record<string, number>).stop, oracle(trend(300, 100, 1)).stop, 'the stop is the 6-candle low'); assert.equal((dn.params as Record<string, number>).stop, oracle(trend(300, 900, -1)).stop, 'the stop is the 6-candle high');
});
test('E1d. the slow lines do not decide: with the EMA 20 > 50 > 100 and the 100 still under the MA 200 (a mixed stack) the same candle is still a Buy; the call is the same as on a series with the four in order', () => {
  const cs: C[] = []; let p = 500; const push = (c: number) => { cs.push(candle(cs.length, c, p)); p = c; };   // 400 flat, 200 falling, 50 rising: 650 candles
  for (let i = 0; i < 400; i++) push(500); for (let i = 0; i < 200; i++) push(500 - 1.5 * i); for (let i = 0; i < 50; i++) push(200 + 3 * (i + 1));
  const cl = cs.map((x) => x.close), n = cs.length, a = ema(cl, 20), b = ema(cl, 50), c = ema(cl, 100); let s = 0; for (let i = n - 200; i < n; i++) s += cl[i]; const d = s / 200;
  assert.ok(a[n - 1] > b[n - 1] && b[n - 1] > c[n - 1] && c[n - 1] < d, 'CONTROL: 20 > 50 > 100 but 100 < MA 200 (a mixed stack)');
  const r = detectEmaStack(cs, ctx); assert.equal(r.verdict, 'buy', 'the slow lines must not hold the signal back'); assert.equal(oracle(cs).verdict, 'buy', 'CONTROL: the words give a Buy here');
  assert.equal(detectEmaStack(trend(650, 100, 1), ctx).verdict, 'buy', 'the four in order: the same Buy');
});

/* ── E3 the oracle over regime-switching series ── */
function regime(seed: number, n = 1000): C[] {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: C[] = []; let p = 1000, drift = 0, left = 0;
  for (let i = 0; i < n; i++) { if (left <= 0) { left = 25 + Math.floor(rnd() * 90); drift = (rnd() - 0.5) * 0.012 * (rnd() < 0.25 ? 0 : 1); } left--; const c = p * (1 + drift + (rnd() - 0.5) * 0.012); out.push({ time: T0 + i * TF, open: p, close: c, high: Math.max(p, c) * (1 + rnd() * 0.002), low: Math.min(p, c) * (1 - rnd() * 0.002), volume: 100 }); p = c; }
  return out;
}
test('E3. the app equals the oracle written from the rule on every window (60 candles and more) of 40 regime-switching series: the same verdict and the same stop', () => {
  const seen = { buy: 0, sell: 0, wait: 0 }; const bad: string[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const cs = regime(seed * 7919);
    for (let end = 60; end <= cs.length; end += 1) {
      const w = cs.slice(0, end), o = oracle(w), app = detectEmaStack(w, ctx); seen[o.verdict]++;
      if (app.verdict !== o.verdict && bad.length < 6) bad.push(`seed ${seed} end ${end}: app ${app.verdict} oracle ${o.verdict}`);
      else if (o.verdict !== 'wait' && Math.abs(((app.params as Record<string, number>).stop ?? NaN) - o.stop) > 1e-6 * Math.abs(o.stop) && bad.length < 6) bad.push(`seed ${seed} end ${end}: stop ${(app.params as Record<string, number>).stop} oracle ${o.stop}`);
    }
  }
  assert.deepEqual(bad, [], 'app and oracle disagree');
  assert.ok(seen.buy >= 200 && seen.sell >= 200 && seen.wait >= 200, `CONTROL: too few of one kind to mean anything (buy ${seen.buy}, sell ${seen.sell}, wait ${seen.wait})`);
});

/* ── E4 reason keys and labels ── */
test('E4. no call carries a pull-back reason key; the description names the rule (EMA 9 and 20) and not a pull-back', () => {
  for (const v of ['buy', 'sell'] as const) { const dir = v === 'buy' ? 'long' : 'short'; const key = EMA_STACK.reasonKeyFor ? EMA_STACK.reasonKeyFor({ verdict: v, signalTimestamp: 1, signalDir: dir, params: { pullback: true } } as never) : null; assert.ok(key == null || !/PULLBACK/.test(String(key)), `${v}: a pull-back reason key ${String(key)}`); }
  const labels = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  assert.ok(/EMA 9/.test(labels.STRAT_EMASTACK_DESC) && /EMA 20/.test(labels.STRAT_EMASTACK_DESC), labels.STRAT_EMASTACK_DESC); assert.ok(!/pullback|pull-back/i.test(labels.STRAT_EMASTACK_DESC), labels.STRAT_EMASTACK_DESC);
});
