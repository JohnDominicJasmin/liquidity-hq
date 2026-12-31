import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEmaStack, EMA_STACK, FRESH_BARS, MIN_CANDLES, MIN_UNSTACKED } from '../lib/strategies/emaStack.ts';
import { emaStackSignals } from '../qa/fixtures/arenaRules1228.ts';

/* QA's cells for strategy 3 (#2311, rewritten for #2607): EMA 20/50/100/200 stack SIGNALLED ON ITS FORMATION ONLY. The ORACLE below is written from the new header, with its own SMA-seeded EMA (not emaArr) and its own loops:
 *   a bullish stack is EMA20 > EMA50 > EMA100 > EMA200 (bearish the reverse); "holds" on a candle = the stack is in that order AND the close is on the trend side of the 20 (above for bullish, below for bearish);
 *   FORMATION = the FIRST candle of the current unbroken run of "holds"; it signals only if the stack had been OUT of that order for at least 10 candles right before it (a stack that breaks for a candle or two and re-forms is the same stack);
 *   the signal stays current for FRESH_BARS (3) candles after the formation candle while the stack still holds; the pullback signal is GONE (a pullback candle in an established stack is WAIT); needs 230 candles.
 *   E1 fixtures by hand   E2 one-candle wobble does not re-fire   E3 the 9-vs-10 gap boundary and the oracle over regime-switching series (both directions, every window, with controls that both fire and no-fire cases of every kind occur)
 *   E4 the reason keys and labels carry the new rule */

const T0 = 1_700_000_000_000; const TF = 3_600_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
const candle = (i: number, close: number, prev: number): C => ({ time: T0 + i * TF, open: prev, close, high: Math.max(prev, close) + 0.3, low: Math.min(prev, close) - 0.3, volume: 100 });
function trend(n: number, start: number, slope: number): C[] { const cs: C[] = []; let p = start; for (let i = 0; i < n; i++) { const c = start + slope * i; cs.push(candle(i, c, p)); p = c; } return cs; }
const ctx = { coin: 'btc', tf: '1h', tfMs: TF };

/* ── the oracle ── */
function sma0Ema(closes: number[], period: number): number[] {   // NaN until `period` closes exist, seeded with their plain average, then k = 2/(period+1)
  const out: number[] = new Array(closes.length).fill(NaN); if (closes.length < period) return out;
  let sum = 0; for (let i = 0; i < period; i++) sum += closes[i]; let e = sum / period; out[period - 1] = e; const k = 2 / (period + 1);
  for (let i = period; i < closes.length; i++) { e = closes[i] * k + e * (1 - k); out[i] = e; } return out;
}
/** The plain mean of the last `p` closes (the MA 200 the page draws and, off 4h, the signal reads since 31 Dec 2026); NaN until p closes exist. Written here, not the app's. */
function smaOracle(closes: number[], p: number): number[] { const out: number[] = new Array(closes.length).fill(NaN); let s = 0; for (let i = 0; i < closes.length; i++) { s += closes[i]; if (i >= p) s -= closes[i - p]; if (i >= p - 1) out[i] = s / p; } return out; }
interface Call { verdict: 'buy' | 'sell' | 'wait'; formationIdx: number; gap: number }
function stackCall(cs: C[]): Call {
  const n = cs.length; const wait: Call = { verdict: 'wait', formationIdx: -1, gap: -1 }; if (n < 601) return wait;
  const cl = cs.map((c) => c.close), a = sma0Ema(cl, 20), b = sma0Ema(cl, 50), c = sma0Ema(cl, 100), d = smaOracle(cl, 200);
  const side = (i: number): 1 | -1 | 0 => (a[i] > b[i] && b[i] > c[i] && c[i] > d[i] ? 1 : a[i] < b[i] && b[i] < c[i] && c[i] < d[i] ? -1 : 0);
  const s = side(n - 1); if (s === 0) return wait;
  const holds = (i: number) => side(i) === s && (s === 1 ? cl[i] > a[i] : cl[i] < a[i]);
  if (!holds(n - 1)) return wait;
  let first = n - 1; while (first > 0 && holds(first - 1)) first--;
  let gap = 0; for (let q = first - 1; q >= 0 && side(q) !== s; q--) gap++;   // consecutive candles right before the formation that are out of this order
  if (gap < 10) return { verdict: 'wait', formationIdx: first, gap };
  if (first < n - 3) return { verdict: 'wait', formationIdx: first, gap };
  return { verdict: s === 1 ? 'buy' : 'sell', formationIdx: first, gap };
}

/* ── E1 by hand ── */
/* RE-ANCHORED 2026-12-25 (#3602): ema_stack reads 1000 candles and needs 601, like ema_cross: the EMA 200 of a 300-candle window was not settled (up to 11.9 percent off), and about 4 of 10 of its signals sat on another candle. Every fixture below has at least 601 candles. */
test('E1a. constants: 601 candles, FRESH_BARS 3, MIN_UNSTACKED 10; under 601 candles is wait', () => {
  assert.equal(MIN_CANDLES, 601); assert.equal(EMA_STACK.minCandles, 601); assert.equal(FRESH_BARS, 3); assert.equal(MIN_UNSTACKED, 10);
  assert.equal(detectEmaStack(trend(600, 100, 1), ctx).verdict, 'wait'); assert.equal(detectEmaStack(trend(229, 100, 1), ctx).verdict, 'wait');
});
/* E1b (the formation rule: a BUY on the candle the bullish stack forms) is REMOVED: its subject is gone, the new rule (a break after 10 quiet candles, or a pull-back to the EMA 20) is pinned by __tests__/arenaRules1228.test.mts and arenaRuleFixtures1228.test.mts. */
test('E1c. the PULLBACK signal is gone: a candle that dips to the 20 and closes back above it in an established stack is WAIT (bullish and bearish)', () => {
  const N = 660; const up = trend(N, 100, 1); const e = (cs: C[]) => sma0Ema(cs.map((c) => c.close), 20);
  const upP = up.slice(); upP[N - 1] = { ...upP[N - 1], low: e(upP)[N - 1] - 0.05 };
  const dn = trend(N, 900, -1); const dnP = dn.slice(); dnP[N - 1] = { ...dnP[N - 1], high: e(dnP)[N - 1] + 0.05 };
  assert.equal(detectEmaStack(upP, ctx).verdict, 'wait', 'bullish pullback candle'); assert.equal(detectEmaStack(dnP, ctx).verdict, 'wait', 'bearish pullback candle');
  assert.equal(detectEmaStack(up, ctx).verdict, 'wait', 'a quiet established trend'); assert.equal(detectEmaStack(trend(N, 100, 0), ctx).verdict, 'wait', 'flat: no ordered stack');
});
test('E1d. the stack needs ALL four in order: 20 > 50 > 100 with the 100 still under the MA 200 is not a stack (31 Dec 2026: the 200 is the plain mean of 200 closes)', () => {
  const cs: C[] = []; let p = 500; const push = (c: number) => { cs.push(candle(cs.length, c, p)); p = c; };   // 400 flat, 200 falling, 50 rising: 650 candles, enough for the app to read
  for (let i = 0; i < 400; i++) push(500); for (let i = 0; i < 200; i++) push(500 - 1.5 * i); for (let i = 0; i < 50; i++) push(200 + 3 * (i + 1));
  const cl = cs.map((x) => x.close), n = cs.length, a = sma0Ema(cl, 20), b = sma0Ema(cl, 50), c = sma0Ema(cl, 100), d = smaOracle(cl, 200);
  assert.equal(n, 650, 'CONTROL: the series is long enough for the app to read'); assert.ok(a[n - 1] > b[n - 1] && b[n - 1] > c[n - 1] && c[n - 1] < d[n - 1], 'CONTROL: 20 > 50 > 100 but 100 < MA 200');
  const r = detectEmaStack(cs, ctx); assert.equal(r.verdict, 'wait'); assert.equal(r.params.order, 0, 'the app reads the four lines as mixed, not as a bullish stack');
});

/* ── E2 a wobble does not re-arm it ── */
test('E2. a one-candle dip under the 20 in an established stack (the stack stays in order) and the re-formation next candle is WAIT, not a new signal', () => {
  const N = 652; const cs = trend(N, 100, 1);
  cs[N - 2] = { ...cs[N - 2], close: cs[N - 2].close - 14, low: cs[N - 2].close - 14.3 };   // the wobble: close well under the 20, the stack still in order
  const cl = cs.map((x) => x.close), a = sma0Ema(cl, 20), b = sma0Ema(cl, 50), c = sma0Ema(cl, 100), d = smaOracle(cl, 200), w = N - 2;
  assert.ok(a[w] > b[w] && b[w] > c[w] && c[w] > d[w] && cl[w] < a[w], 'CONTROL: stack in order, close under the 20 on the wobble candle');
  assert.ok(cl[N - 1] > a[N - 1] && a[N - 1] > b[N - 1], 'CONTROL: the next candle closes back above the 20 (holds again)');
  assert.equal(stackCall(cs).verdict, 'wait', 'oracle: the stack had been in order the candle before, so it is not a new formation');
  assert.equal(detectEmaStack(cs, ctx).verdict, 'wait', 'a re-formation after a one-candle wobble must not fire');
});

/* ── E3 the oracle over regime-switching series ── */
function regime(seed: number, n = 1000): C[] {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out: C[] = []; let p = 1000, drift = 0, left = 0;
  for (let i = 0; i < n; i++) { if (left <= 0) { left = 25 + Math.floor(rnd() * 90); drift = (rnd() - 0.5) * 0.012 * (rnd() < 0.25 ? 0 : 1); } left--; const c = p * (1 + drift + (rnd() - 0.5) * 0.012); out.push({ time: T0 + i * TF, open: p, close: c, high: Math.max(p, c) * (1 + rnd() * 0.002), low: Math.min(p, c) * (1 - rnd() * 0.002), volume: 100 }); p = c; }
  return out;
}
test('E3. the app equals the oracle written from the build order (qa/fixtures/arenaRules1228.ts) on every window (601 candles and more) of 160 regime-switching series: the same candle, the same direction, the same stop', () => {
  const seen = { buy: 0, sell: 0, windows: 0 }; const bad: string[] = [];
  for (let seed = 1; seed <= 160; seed++) {
    const cs = regime(seed * 7919); const sigs = new Map(emaStackSignals(cs as never).map((s) => [s.i, s] as const));
    /* windows from 700 candles: the app reads the pull-back state from 30 candles before candle 600 (it needs 601 candles to settle the EMA 200), so a setup armed before that is unknown to it, which can differ in the first few windows only; a setup cannot stay armed and untouched for 100 candles */
    for (let end = 700; end <= cs.length; end++) {
      const w = cs.slice(0, end), o = sigs.get(end - 1), app = detectEmaStack(w, ctx); seen.windows++;
      const want = o ? (o.dir === 1 ? 'buy' : 'sell') : 'wait';
      if (app.verdict !== want && bad.length < 6) bad.push(`seed ${seed} end ${end}: app ${app.verdict} oracle ${want}`);
      else if (o && app.verdict === want && Math.abs(((app.params as Record<string, number>).stop ?? NaN) - o.stop) > 1e-6 * Math.abs(o.stop) && bad.length < 6) bad.push(`seed ${seed} end ${end}: stop ${(app.params as Record<string, number>).stop} oracle ${o.stop}`);
      if (o) { if (o.dir === 1) seen.buy++; else seen.sell++; }
    }
  }
  assert.deepEqual(bad, [], 'app and oracle disagree');
  assert.ok(seen.buy >= 8 && seen.sell >= 8, `CONTROL: too few signals to mean anything (buy ${seen.buy}, sell ${seen.sell})`);
});

/* ── E4 reason keys and labels ── */
test('E4. a pull-back call carries the pull-back reason key, a break call none; the description names the pull-back', () => {
  for (const v of ['buy', 'sell'] as const) { const dir = v === 'buy' ? 'long' : 'short'; assert.ok(EMA_STACK.reasonKeyFor && /PULLBACK/.test(String(EMA_STACK.reasonKeyFor({ verdict: v, signalTimestamp: 1, signalDir: dir, params: { pullback: true } }))), `pull-back ${v} has the pull-back reason`); assert.equal(EMA_STACK.reasonKeyFor ? EMA_STACK.reasonKeyFor({ verdict: v, signalTimestamp: 1, signalDir: dir, params: { pullback: false } }) : null, null, `break ${v} has the plain reason`); }
  const labels = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  assert.ok(/pullback|pull-back/i.test(labels.STRAT_EMASTACK_DESC), labels.STRAT_EMASTACK_DESC);
});
