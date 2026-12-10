/* QA: PR #3096, owner bug 2026-12-10: a picked strategy draws what it reads, also while it is WAITING. The real detect functions run on the synthetic candles of qa/fixtures.
 * WHAT THIS CANNOT PROVE: that the chart paints these overlays (needs a browser), or anything about real market data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectEmaCross } from '../lib/strategies/emaCross.ts';
import { detectEmaStack } from '../lib/strategies/emaStack.ts';
import { detectSrFlip } from '../lib/strategies/srFlip.ts';
import { detectFairValueGap } from '../lib/strategies/fairValueGap.ts';
import { detectSessionSweep } from '../lib/strategies/sessionSweep.ts';
import { detectFundingOiSqueeze } from '../lib/strategies/fundingOiSqueeze.ts';
import { emaSeeded } from '../lib/strategies/shared.ts';
import { crossFixture, flipFixture, fvgFixture, sessionFixture } from '../qa/fixtures/strategyFixtures.ts';
import { squeezeFixture } from '../qa/fixtures/strategyFixtures2.ts';

type R = ReturnType<typeof detectEmaCross>;
const v = <T extends object>(c: readonly T[]) => c.map((x) => ({ volume: 1, ...x }));   // the fixtures carry no volume; the detect functions' candle type does
const ctx = { tfMs: 3_600_000 } as Parameters<typeof detectEmaCross>[1];   // 1h: the session sweep refuses a coarser or missing timeframe
const periods = (r: R) => (r.overlay?.lines ?? []).map((l) => l.labelParams?.n);

test('D1. golden / death cross: both averages are drawn, waiting and on the signal, and they are the averages of the closes', () => {
  for (const where of ['beforeCross', 'atCross'] as const) {
    const c = crossFixture('golden', where); const r = detectEmaCross(v(c), ctx);
    assert.equal(r.verdict, where === 'atCross' ? 'buy' : 'wait', 'CONTROL: the fixture verdict');
    assert.deepEqual(periods(r), ['50', '200'], where);
    const closes = c.map((x) => x.close);
    for (const [i, n] of [[0, 50], [1, 200]] as const) {
      const pts = r.overlay!.lines[i].points, e = emaSeeded(closes, n);
      assert.equal(pts.length, 120, `${where} EMA ${n} length`);
      assert.deepEqual(pts[0], { ts: c[c.length - 120].time, price: e[c.length - 120] }, `${where} EMA ${n} first point`);
      assert.deepEqual(pts[119], { ts: c[c.length - 1].time, price: e[c.length - 1] }, `${where} EMA ${n} last point`);
    }
  }
});

test('D2. EMA stack: all four averages are lines, not one line and three tags', () => {
  const c = crossFixture('golden', 'atCross'); const r = detectEmaStack(v(c), ctx);
  assert.deepEqual(periods(r), ['20', '50', '100', '200']);
  for (const l of r.overlay!.lines) assert.equal(l.points.length, 120, `EMA ${l.labelParams?.n} is only a tag`);
});

test('D3. S/R flip waiting: the watched levels are drawn', () => {
  const { candles } = flipFixture('resistance', false); const r = detectSrFlip(v(candles), ctx);
  assert.equal(r.verdict, 'wait', 'CONTROL');
  const lv = r.overlay?.levels ?? [];
  assert.ok(lv.length >= 1, 'no watched level');
  for (const l of lv) { assert.equal(l.labelKey, 'STRAT_OV_SR_LEVEL'); assert.equal(l.role, 'watch'); assert.ok(Number.isFinite(l.price)); }
  assert.equal(r.overlay!.marker, null, 'a waiting read has an arrow');
});

test('D4. fair value gap waiting: the unfilled gap is drawn; once price has returned it is not offered as pending', () => {
  for (const dir of ['bull', 'bear'] as const) {
    const c = fvgFixture(dir, false); const r = detectFairValueGap(v(c), ctx);
    assert.equal(r.verdict, 'wait', 'CONTROL');
    const z = r.overlay?.zones ?? [];
    assert.equal(z.length, 1, `${dir}: pending zone`);
    assert.equal(z[0].kind, dir === 'bull' ? 'demand' : 'supply');
    assert.ok(z[0].top > z[0].bottom);
    const last = c[c.length - 1];
    assert.ok(dir === 'bull' ? last.low > z[0].top : last.high < z[0].bottom, `${dir}: the drawn gap is one price already came back into`);
  }
});

test('D5. session sweep waiting in the call window: the session high and low are drawn', () => {
  for (const s of ['asia', 'london'] as const) {
    const fx = sessionFixture(s, 'none'); const range = fx.range; let candles = fx.candles;
    /* 12:00 UTC is inside BOTH windows (Asia 08-12, London 12-16), and only the first one is drawn (told to Dev). London is checked at 13:00, where it is alone. */
    if (s === 'london') { const last = candles[candles.length - 1]; candles = [...candles, { ...last, time: last.time + 3_600_000 }]; }
    const r = detectSessionSweep(v(candles), ctx);
    assert.equal(r.verdict, 'wait', 'CONTROL');
    const prices = (r.overlay?.levels ?? []).map((l) => l.price);
    assert.ok(prices.includes(range.high) && prices.includes(range.low), `${s}: ${JSON.stringify(prices)} vs ${JSON.stringify(range)}`);
  }
});

test('D6. funding + OI squeeze, crowded and waiting: the swing a close must break is drawn, on the side against the crowd', () => {
  for (const crowd of ['long', 'short'] as const) {
    const f = squeezeFixture(crowd, 'inside');
    const live = { fundingClass: crowd === 'long' ? 'longs_heavy' : 'shorts_heavy', oiExtreme: true, fundingPct: crowd === 'long' ? 0.05 : -0.05, oiChange6Pct: 8 } as unknown as typeof ctx;
    const r = detectFundingOiSqueeze(v(f.candles), live);
    assert.equal(r.verdict, 'wait', 'CONTROL');
    const lv = r.overlay?.levels ?? [];
    assert.equal(lv.length, 1, `${crowd}: swing level`);
    assert.equal(lv[0].labelKey, 'STRAT_OV_BREAK');
    assert.equal(lv[0].price, crowd === 'long' ? f.swingLow : f.swingHigh, crowd);
  }
});
