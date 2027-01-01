/* THE APP AGAINST THE BUILD ORDER'S WORDS (QA, 28 Dec): for EMA 20/50/100/200, Golden / death cross and CVD absorption, each hand-made case (qa/fixtures/arenaRulesCases1228.ts, proven by arenaRuleFixtures1228.test.mts) is given to the app's own detector; at the LAST candle it must answer what the words say: a Buy or a Sell with the stop the words give, or no signal. Every case also runs mirrored (a Sell).
 * RED until the rules are built; written from the words, not from the app's code. Exactly-on-the-edge values are not compared by equality (see the cases file). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findStrategy } from '../lib/strategies/index.ts';
import { buyCases, mirrored, type Case } from '../qa/fixtures/arenaRulesCases1228.ts';

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
function ask(c: Case) {
  const def = findStrategy(c.rule)!; const candles = c.candles.map((x) => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume ?? 1000 }));
  const taker = new Map(c.candles.filter((x) => x.takerBuy != null).map((x) => [x.time, { buy: x.takerBuy!, sell: x.takerSell! }] as const));
  return def.detect(candles, { coin: 'btc', tf: '1h', tfMs: 3_600_000, ...(c.rule === 'cvd_absorption' ? { taker } : {}) } as never);
}
/* 28 Dec (PM, after the 2026 table): the new CVD rule is NOT in #3684 (today's rule stays, with the alternation); its cases (qa/fixtures/arenaRulesCases1228.ts cvdCases, proven against my oracle by arenaRuleFixtures1228) are not asked of the app here. If the new rule comes back, add cvdCases() to this loop. */
/* 1 Jan 2027 (row 364, #3793): the EMA stack no longer has the break / pull-back rule these hand-made cases were written for; it reads the ribbon's rule, pinned on stored candles in emaSignals3793 (E1, E8). Its cases are not asked of the app here; the cross and CVD cases stay. */
for (const base of buyCases().filter((b) => b.rule !== 'ema_stack')) for (const c of [base, mirrored(base)]) test(`app ${c.id}: ${c.what}`, () => {
  const r = ask(c); const last = c.candles[c.candles.length - 1].time;
  if (c.expect) {
    assert.equal(r.verdict, c.expect.dir > 0 ? 'buy' : 'sell', `${c.id}: the app says ${r.verdict}`);
    assert.equal(r.signalTimestamp, last, `${c.id}: the signal is not on the last candle`);
    const stop = (r.params as Record<string, number | boolean>).stop as number | undefined;   /* every call carries its stop as params.stop (tradeCall; the stack, which draws a wrong-if line instead of a box, too) */ assert.ok(stop != null && near(stop, c.expect.stop), `${c.id}: stop ${stop} vs ${c.expect.stop}`);
  } else assert.equal(r.verdict, 'wait', `${c.id}: the app says ${r.verdict} where the words give no signal`);
});
