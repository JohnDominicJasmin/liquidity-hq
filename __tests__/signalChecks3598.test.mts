/* #3598 (#1413 part 2a): THE ARENA SIGNAL AS A COMBINATION. Expectations are PM's decisions written in the file's own header and the PR's list, as literals; the REAL lib/signalChecks.ts runs.
 *   A  the count and the word: two thirds or more of the checks with a reading agree = most_agree; one third or fewer = most_disagree; between = split; no reading at all = no_reading
 *   B  macro and news only say careful and never change the count; null and neutral readings never count as agreeing
 *   C  the AI read counts only for its own context key
 *   D  THE ONE THAT WOULD HAVE CAUGHT THE BUG: with a strategy picked (every one of the 16, either direction), a ticked indicator that disagrees changes the result, and one that agrees can change it back
 *   E  reversal strategies are flagged and still count every check
 *   F  the helpers: trendLean, indicatorLeans, vwapLean, fundingLean, liquidityLean, aiReadContextKey, signalValidity */
import test from 'node:test';
import assert from 'node:assert/strict';
import { combineSignalChecks, REVERSAL_STRATEGIES, trendLean, indicatorLeans, vwapLean, fundingLean, liquidityLean, aiReadContextKey, signalValidity, type Dir, type Lean } from '../lib/signalChecks.ts';

const H = 3_600_000;
const series = (n: number, f: (i: number) => number, t0 = Date.UTC(2026, 11, 1), step = H) => Array.from({ length: n }, (_, i) => { const c = f(i); return { time: t0 + i * step, open: c, high: c * 1.001, low: c * 0.999, close: c, volume: 10 }; });
const STRATS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];

test('A. the count and the word', () => {
  const r = (dir: Dir, ...leans: Lean[]) => combineSignalChecks({ dir, trend: leans[0], vwap: leans[1], funding: leans[2], liquidity: leans[3] });
  assert.equal(r('long', 'long', 'long', 'long').agreement, 'most_agree'); assert.equal(r('long', 'long', 'long', 'long').agree, 3);
  const two = r('long', 'long', 'long', 'short'); assert.equal(two.agreement, 'most_agree', 'two of three agree is most_agree'); assert.deepEqual([two.agree, two.against, two.counted], [2, 1, 3]);
  const one = r('long', 'long', 'short', 'short'); assert.equal(one.agreement, 'most_disagree', 'one of three agrees is most_disagree'); assert.deepEqual([one.agree, one.against], [1, 2]);
  assert.equal(r('long', 'long', 'long', 'short', 'short' as never).agreement, 'split', 'two against two is split');
  assert.equal(r('long').agreement, 'no_reading'); assert.equal(r('long').counted, 0);
  assert.equal(r('short', 'short', 'short', 'short').agreement, 'most_agree', 'the same for a Sell');
});
test('A2. the edges of the shares: 2 of 3 and 1 of 3 are the lines, 3 of 5 and 2 of 5 are split', () => {
  const mk = (agree: number, against: number) => combineSignalChecks({ dir: 'long', indicators: [...Array(agree).fill({ id: 'SMA', lean: 'long' }), ...Array(against).fill({ id: 'BOLL', lean: 'short' })].slice(0, 4) });
  assert.equal(mk(2, 1).agreement, 'most_agree'); assert.equal(mk(1, 2).agreement, 'most_disagree'); assert.equal(mk(3, 2 - 2).agreement, 'most_agree'); assert.equal(mk(2, 2).agreement, 'split');
  const five = combineSignalChecks({ dir: 'long', trend: 'long', vwap: 'long', funding: 'long', liquidity: 'short', aiRead: { lean: 'short', contextKey: 'k' }, contextKey: 'k' });
  assert.deepEqual([five.agree, five.against, five.agreement], [3, 2, 'split'], '3 of 5 is 60 percent: split, not most_agree');
  const five2 = combineSignalChecks({ dir: 'long', trend: 'long', vwap: 'long', funding: 'short', liquidity: 'short', aiRead: { lean: 'short', contextKey: 'k' }, contextKey: 'k' });
  assert.deepEqual([five2.agree, five2.against, five2.agreement], [2, 3, 'split'], '2 of 5 is 40 percent: split, not most_disagree');
});
test('B. macro and news only say careful; null and neutral never count as agreeing', () => {
  const base = { dir: 'long' as Dir, trend: 'long' as Lean, vwap: 'short' as Lean };
  const plain = combineSignalChecks(base); const cautious = combineSignalChecks({ ...base, macroCareful: true, newsCareful: true });
  assert.equal(plain.careful, false); assert.equal(cautious.careful, true);
  assert.deepEqual([cautious.agreement, cautious.agree, cautious.against, cautious.counted], [plain.agreement, plain.agree, plain.against, plain.counted], 'careful changed the count or the word');
  assert.equal(cautious.checks.find((c) => c.id === 'macro')!.verdict, 'careful');
  const none = combineSignalChecks({ dir: 'long', trend: 'neutral', vwap: null, funding: undefined, liquidity: 'neutral' });
  assert.deepEqual([none.agree, none.against, none.counted, none.agreement], [0, 0, 0, 'no_reading']);
});
test('C. the AI read counts only for its own context', () => {
  const v = (ai: { lean: Lean; contextKey: string } | null, key?: string) => combineSignalChecks({ dir: 'long', aiRead: ai, contextKey: key }).checks.find((c) => c.id === 'aiRead')!.verdict;
  assert.equal(v({ lean: 'long', contextKey: 'a' }, 'b'), 'none', 'a read made for another context voted'); assert.equal(v({ lean: 'long', contextKey: 'a' }, 'a'), 'agrees'); assert.equal(v({ lean: 'short', contextKey: 'a' }, 'a'), 'against');
  assert.equal(v({ lean: 'long', contextKey: 'a' }, undefined), 'none', 'no context for this signal: the read is not counted'); assert.equal(v(null, 'a'), 'none'); assert.equal(v({ lean: 'neutral', contextKey: 'a' }, 'a'), 'none');
});
for (const id of STRATS) for (const dir of ['long', 'short'] as Dir[]) test(`D. ${id} ${dir}: a ticked indicator that disagrees changes the result; one that agrees changes it back`, () => {
  const opp: Dir = dir === 'long' ? 'short' : 'long';
  const without = combineSignalChecks({ dir, strategyId: id, trend: dir, vwap: dir, funding: opp });                                   // 2 agree, 1 against
  const withAgainst = combineSignalChecks({ dir, strategyId: id, trend: dir, vwap: dir, funding: opp, indicators: [{ id: 'SMA', lean: opp }] });   // 2 agree, 2 against
  assert.equal(without.agreement, 'most_agree'); assert.equal(withAgainst.agreement, 'split', `ticking an indicator that disagrees did not change the result for ${id}`);
  assert.deepEqual([withAgainst.agree, withAgainst.against], [2, 2]); assert.ok(withAgainst.checks.some((c) => c.id === 'SMA' && c.verdict === 'against'));
  const swung = combineSignalChecks({ dir, strategyId: id, trend: dir, vwap: opp, funding: opp, indicators: [{ id: 'MACD', lean: dir }, { id: 'BOLL', lean: dir }] });
  assert.equal(swung.agreement, 'split'); assert.deepEqual([swung.agree, swung.against], [3, 2].map((x) => x) as never); // 3 agree (trend, MACD, BOLL), 2 against: 60 percent, split
});
test('E. reversal strategies are flagged, and every check still counts for them', () => {
  assert.deepEqual([...REVERSAL_STRATEGIES].sort(), ['liq_sweep_mss', 'range_bounce', 'rsi_divergence', 'session_sweep', 'supply_demand']);
  for (const id of STRATS) assert.equal(combineSignalChecks({ dir: 'long', strategyId: id }).againstTrendByDesign, REVERSAL_STRATEGIES.has(id), id);
  assert.equal(combineSignalChecks({ dir: 'long', strategyId: null }).againstTrendByDesign, false); assert.equal(combineSignalChecks({ dir: 'long' }).againstTrendByDesign, false);
  const rev = combineSignalChecks({ dir: 'long', strategyId: 'range_bounce', trend: 'short', vwap: 'short' }); assert.equal(rev.agreement, 'most_disagree', 'a reversal strategy is NOT given a pass: its checks count');
});

test('F1. trendLean: stacked up is long, stacked down is short, mixed is neutral, too few candles is null', () => {
  assert.equal(trendLean(series(300, (i) => 100 + i)), 'long'); assert.equal(trendLean(series(300, (i) => 1000 - i)), 'short');
  assert.equal(trendLean(series(300, () => 100)), 'neutral', 'a flat market is not stacked either way'); assert.equal(trendLean(series(199, (i) => 100 + i)), null, 'fewer candles than the longest length (200)');
  assert.equal(trendLean(series(60, (i) => 100 + i), { EMA_RIBBON: { e1: 3, e2: 5, e3: 8, e4: 13 } }), 'long', 'the trader\'s own lengths');
  const s = series(300, (i) => (i < 250 ? 100 + i : 350 - (i - 250) * 3)); assert.equal(trendLean(s, undefined, 240), 'long', 'at an earlier bar, the same series reads long'); assert.equal(trendLean(s, undefined, 249), 'long');
});
test('F2. indicatorLeans: only the ticked ones, in the order SMA, BOLL, SAR, MACD, with the trader\'s lean', () => {
  const up = series(120, (i) => 100 * Math.pow(1.01, i)), down = series(120, (i) => 400 - 0.02 * i * i);
  const all = ['SAR', 'MACD', 'SMA', 'BOLL'];
  assert.deepEqual(indicatorLeans(up, all), [{ id: 'SMA', lean: 'long' }, { id: 'BOLL', lean: 'long' }, { id: 'SAR', lean: 'long' }, { id: 'MACD', lean: 'long' }]);
  assert.deepEqual(indicatorLeans(down, all).map((x) => x.lean), ['short', 'short', 'short', 'short']);
  assert.deepEqual(indicatorLeans(up, ['MACD']), [{ id: 'MACD', lean: 'long' }]); assert.deepEqual(indicatorLeans(up, []), []);
  assert.equal(indicatorLeans(series(5, (i) => 100 + i), ['SMA'])[0].lean, null, 'warm-up: no reading');
});
test('F3. vwapLean: above the UTC day\'s VWAP is long, below is short; none on 1d, and none with one candle in the day', () => {
  const day = Date.UTC(2026, 11, 10); const mk = (closes: number[]) => closes.map((c, i) => ({ time: day + i * H, open: c, high: c + 1, low: c - 1, close: c, volume: 10 }));
  assert.equal(vwapLean(mk([100, 100, 100, 110])), 'long'); assert.equal(vwapLean(mk([100, 100, 100, 90])), 'short');
  assert.equal(vwapLean(mk([100]), 0), null, 'one candle against itself says nothing'); assert.equal(vwapLean(mk([100, 105]), 1, 86_400_000), null, 'no reading on 1d and longer');
  const two = [{ time: day - H, open: 50, high: 51, low: 49, close: 50, volume: 1000 }, ...mk([100, 101])]; assert.equal(vwapLean(two, 1), null, 'yesterday\'s candle is not in today\'s VWAP: today holds one candle at index 1');
});
test('F4. fundingLean: top tenth of 90 days leans short, bottom tenth leans long, fewer than 30 readings is no reading', () => {
  const hist = Array.from({ length: 100 }, (_, i) => i / 10000);
  assert.equal(fundingLean(0.0099 + 0.001, hist), 'short'); assert.equal(fundingLean(-0.001, hist), 'long'); assert.equal(fundingLean(0.005, hist), 'neutral');
  assert.equal(fundingLean(0.005, hist.slice(0, 29)), null); assert.equal(fundingLean(null, hist), null); assert.equal(fundingLean(NaN, hist), null); assert.equal(fundingLean(0.9, hist.concat([NaN, Infinity])), 'short', 'unreadable history values are left out');
});
test('F5. liquidityLean: 1.5 times bigger above leans long, below leans short, otherwise neutral; no reading is null', () => {
  assert.equal(liquidityLean(150, 100), 'long'); assert.equal(liquidityLean(149, 100), 'neutral'); assert.equal(liquidityLean(100, 150), 'short'); assert.equal(liquidityLean(100, 149), 'neutral');
  assert.equal(liquidityLean(null, 100), null); assert.equal(liquidityLean(100, undefined), null); assert.equal(liquidityLean(0, 0), null); assert.equal(liquidityLean(NaN, 1), null);
});
test('F6. aiReadContextKey: the same coin, timeframe, strategy, indicators and settings give one key; any change gives another; the order of the indicators does not matter', () => {
  const b = { coin: 'btc', tf: '1h', strategyId: 'vwap_reclaim', indicators: ['SMA', 'MACD'], params: { SMA: { length: 12 } } };
  assert.equal(aiReadContextKey(b), aiReadContextKey({ ...b, indicators: ['MACD', 'SMA'] }));
  for (const change of [{ coin: 'eth' }, { tf: '4h' }, { strategyId: null }, { strategyId: 'ema_stack' }, { indicators: ['SMA'] }, { params: { SMA: { length: 13 } } }]) assert.notEqual(aiReadContextKey({ ...b, ...change }), aiReadContextKey(b), JSON.stringify(change));
});
test('F7. signalValidity: valid until price touches the stop or the target, or the strategy fires the other way; both touched in one candle is the stop', () => {
  const c = (t: number, lo: number, hi: number) => ({ time: t, open: (lo + hi) / 2, high: hi, low: lo, close: (lo + hi) / 2, volume: 1 });
  const after = [c(1, 99, 103), c(2, 98, 104), c(3, 95, 108)];
  assert.deepEqual(signalValidity({ dir: 'long', stop: 90, target: 110, after }), { state: 'valid' });
  assert.deepEqual(signalValidity({ dir: 'long', stop: 96, target: 110, after }), { state: 'ended', reason: 'stop', at: 3 });
  assert.deepEqual(signalValidity({ dir: 'long', stop: 90, target: 107, after }), { state: 'ended', reason: 'target', at: 3 });
  assert.deepEqual(signalValidity({ dir: 'long', stop: 96, target: 107, after }), { state: 'ended', reason: 'stop', at: 3 }, 'a candle that touches both is read as the stop');
  assert.deepEqual(signalValidity({ dir: 'short', stop: 105, target: 98.5, after }), { state: 'ended', reason: 'target', at: 2 }, 'short: the target is below, the low reaches it');
  assert.deepEqual(signalValidity({ dir: 'short', stop: 103.5, target: 90, after }), { state: 'ended', reason: 'stop', at: 2 });
  assert.deepEqual(signalValidity({ dir: 'long', stop: null, target: null, after }), { state: 'valid' }, 'a missing stop and target cannot end it');
  assert.deepEqual(signalValidity({ dir: 'long', stop: 90, target: 110, after, oppositeAt: 2 }), { state: 'ended', reason: 'opposite', at: 2 }, 'the strategy fired the other way at candle 2');
  assert.deepEqual(signalValidity({ dir: 'long', stop: 90, target: 110, after: [] }), { state: 'valid' });
});
