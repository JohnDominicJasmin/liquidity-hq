/* NO CHASING FOR SUPPORT / RESISTANCE FLIP AND FAIR VALUE GAP, AND VWAP RECLAIM KEEPS ITS GATE (QA, 28 Dec; written from the build order's words, not from the app's code).
 *   S/R flip and Fair value gap: a call is hidden ONLY when the signal candle's close is more than 1 ATR (Wilder, taken at the signal candle, its own range inside it) beyond the line it trades: the flipped level; the gap's top edge for a Buy, its bottom edge for a Sell. Exactly 1.0 is kept. The 12-candle limit no longer applies to them.
 *   VWAP reclaim: unchanged, it keeps today's 12-candle gate: a reclaim that closes more than the limit from the 12-candle extreme is still hidden (one test proves it).
 * Each case is built so that, besides the new rule, the OLD gate (measured by QA's own oracle of the old rule, chasedByRule) would have hidden it: so a green result means the new rule is what keeps the call. Edges use the limit less / plus a millionth. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findStrategy } from '../lib/strategies/index.ts';
import { detectVwapReclaim } from '../lib/strategies/vwapReclaim.ts';
import { flipFixture, fvgFixture } from '../qa/fixtures/strategyFixtures.ts';
import { chasedByRule } from '../qa/fixtures/strategyFixtures2.ts';
import { atrAt, type C as Cd } from '../qa/fixtures/arenaRules1228.ts';

type Bar = { time: number; open: number; high: number; low: number; close: number };
const EPS = 1e-6;
const solve = (f: (x: number) => number, lo: number, hi: number): number => { for (let k = 0; k < 220; k++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
const asOhlcv = (c: Bar[]) => c.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: 1000 }));
const ask = (id: string, c: Bar[], tfMs: number) => findStrategy(id)!.detect(asOhlcv(c), { coin: 'btc', tf: tfMs === 3_600_000 ? '1h' : tfMs === 900_000 ? '15m' : '4h', tfMs } as never);
const FOUR_H = 4 * 3_600_000;

/** a last candle whose close is `ratio` ATR (Wilder, at that candle) beyond `line`, in direction d (1 = above, -1 = below); the candle's wick on the line's side stays */
function withLastClose(base: Bar[], d: 1 | -1, line: number, ratio: number): Bar[] {
  const mk = (x: number): Bar[] => { const c = base.map((b) => ({ ...b })); const l = c[c.length - 1]; l.close = x; if (d === 1) l.high = Math.max(l.open, x) + 30; else l.low = Math.min(l.open, x) - 30; return c; };
  const f = (x: number) => { const c = mk(x); return (d * (x - line)) / atrAt(c as Cd[], c.length - 1) - ratio; };
  return mk(d === 1 ? solve(f, line + 1, line + 60_000) : solve((x) => -f(x), line - 60_000, line - 1));
}
const levelOf = (side: 'resistance' | 'support') => flipFixture(side, true).level;

for (const side of ['resistance', 'support'] as const) {
  const d: 1 | -1 = side === 'resistance' ? 1 : -1, word = d === 1 ? 'buy' : 'sell', dir = d === 1 ? 'BUY' : 'SELL';
  const base = (): Bar[] => flipFixture(side, true).candles; const L = levelOf(side);
  test(`S/R flip ${word}: a retest closing just inside 1 ATR beyond the flipped level is kept, although the old 12-candle gate would hide it`, () => {
    const c = withLastClose(base(), d, L, 1 - EPS); const r = ask('sr_flip', c, FOUR_H);
    assert.equal(chasedByRule(c as never, c.length - 1, dir), true, 'CONTROL: the old gate must hide this case, or it proves nothing');
    assert.equal(r.verdict, word, `the call is hidden at ${(1 - EPS).toFixed(6)} ATR beyond the level`); assert.equal(r.signalTimestamp, c[c.length - 1].time);
  });
  test(`S/R flip ${word}: a retest closing more than 1 ATR beyond the flipped level is hidden`, () => {
    const c = withLastClose(base(), d, L, 1 + EPS); const r = ask('sr_flip', c, FOUR_H);
    assert.equal(r.verdict, 'wait', 'the call stands at just over 1 ATR beyond the level');
  });
}

for (const dirName of ['bull', 'bear'] as const) {
  const d: 1 | -1 = dirName === 'bull' ? 1 : -1, word = d === 1 ? 'buy' : 'sell', dir = d === 1 ? 'BUY' : 'SELL';
  const fx = (): Bar[] => fvgFixture(dirName, true) as Bar[];
  /* the gap [bot, top]: i-2 is candle 25, i is candle 27 of the fixture; a Buy trades the TOP edge (the close above it), a Sell the BOTTOM edge (the close below it) */
  const edge = (): number => { const c = fx(); return d === 1 ? c[27].low : c[27].high; };
  test(`Fair value gap ${word}: a return closing just inside 1 ATR beyond the gap's ${d === 1 ? 'top' : 'bottom'} edge is kept, although the old 12-candle gate would hide it`, () => {
    const c = withLastClose(fx(), d, edge(), 1 - EPS); const r = ask('fvg', c, FOUR_H);
    assert.equal(chasedByRule(c as never, c.length - 1, dir), true, 'CONTROL: the old gate must hide this case, or it proves nothing');
    assert.equal(r.verdict, word, `the call is hidden at ${(1 - EPS).toFixed(6)} ATR beyond the gap edge`);
  });
  test(`Fair value gap ${word}: a return closing more than 1 ATR beyond the gap's ${d === 1 ? 'top' : 'bottom'} edge is hidden`, () => {
    const c = withLastClose(fx(), d, edge(), 1 + EPS); const r = ask('fvg', c, FOUR_H);
    assert.equal(r.verdict, 'wait', 'the call stands at just over 1 ATR beyond the gap edge');
  });
}

/* VWAP reclaim keeps today's gate: a flat day (VWAP about 100), a long wick down inside the last 12 candles, closes just below the VWAP, then a close just above it. The raw detector says Buy (the reclaim happened); the strategy as the page asks it says WAIT because the close is more than the limit from the 12-candle low. Control: the same day without the long wick is a Buy. */
function vwapDay(withWick: boolean): Bar[] {
  const TF = 900_000, t0 = Date.UTC(2026, 11, 15); const out: Bar[] = []; let i = 0;
  const push = (o: number, h: number, l: number, c: number) => out.push({ time: t0 + (i++) * TF, open: o, high: h, low: l, close: c });
  for (let j = 0; j < 30; j++) push(100, 100.6, 99.4, 100);                                    // the day so far: flat, VWAP about 100
  for (let j = 0; j < 4; j++) push(j === 0 ? 100 : 99.85, 99.95, 99.7, 99.85);                // consecutive closes below the VWAP
  if (withWick) push(99.85, 99.9, 93, 99.85); else push(99.85, 99.95, 99.7, 99.85);           // one candle with a very long lower wick (or an ordinary one)
  push(99.85, 100.3, 99.8, 100.2);                                                            // the reclaim: a close above the VWAP
  return out;
}
test('VWAP reclaim keeps its 12-candle gate: a reclaim far from the 12-candle low is still hidden', () => {
  const c = vwapDay(true); const raw = detectVwapReclaim(asOhlcv(c), { coin: 'btc', tf: '15m', tfMs: 900_000, historyComplete: true } as never);
  assert.equal(raw.verdict, 'buy', 'CONTROL: the raw detector must say Buy here (the reclaim happened)');
  assert.equal(chasedByRule(c as never, c.length - 1, 'BUY'), true, 'CONTROL: the old gate hides this case');
  const r = findStrategy('vwap_reclaim')!.detect(asOhlcv(c), { coin: 'btc', tf: '15m', tfMs: 900_000, historyComplete: true } as never);
  assert.equal(r.verdict, 'wait', 'the chased reclaim is shown');
  const calm = vwapDay(false); assert.equal(findStrategy('vwap_reclaim')!.detect(asOhlcv(calm), { coin: 'btc', tf: '15m', tfMs: 900_000, historyComplete: true } as never).verdict, 'buy', 'CONTROL: the same day without the long wick is a Buy');
});
