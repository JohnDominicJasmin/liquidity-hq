/* QA (1 Jan): the EMA stack's one line set (feature/ema-stack-one-line-set, commit 1): EMA 9, 20, 50, 100 and the simple MA 200 on EVERY timeframe, under one name.
 *   L1  the line table: the same five lines (EMA 9, 20, 50, 100, MA 200) for every timeframe of the picker and for none; the ribbon lengths are 9, 20, 50, 100
 *   L2  the drawn lines on real BTC candles at several cut-offs and timeframes: five lines in order, labels EMA 9/20/50/100 and MA 200, each EMA equals an EMA written here (SMA-seeded), the 200 equals the plain mean of the last 200 closes
 *   L3  no EMA 200 is drawn on any timeframe; the old 4h-only constant and the 4h name are gone from code and labels
 *   L4  one name on every timeframe and one description (strategyForTf changes nothing on 4h since #3793, row 364); the English name is "EMA 9/20/50/100 + MA 200"
 *   L5  the Arena narrows the chart's ribbon to the EMA lengths only while the EMA stack is picked, on every timeframe; no strategy picked: null (the user's own ribbon stays)
 *   L6  too few candles: under 60 the detector answers wait without throwing (from 60 a signal is possible, 1W and 1M included since #3793), and the line stubs label the 200 as MA
 *   L7  a saved pick "ema_stack" still resolves to the strategy
 * WHAT IT CANNOT PROVE: the picture (before/after pictures do that), the signal rule of commit 2 (its own cells). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEmaStack, emaStackLines, emaStackRibbonLengths, EMA_STACK } from '../lib/strategies/emaStack.ts';
import { STRATEGIES, strategyForTf } from '../lib/strategies/index.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const raw = JSON.parse(read('qa/fixtures/chart/btc-4h-real.json')) as Array<[number, number, number, number, number, number]>;
const candles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
const TFS = ['5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M'];
const ctx = (tf: string) => ({ coin: 'btc', tf, tfMs: 3_600_000 });
const EXPECT = [{ n: 9, ma: false }, { n: 20, ma: false }, { n: 50, ma: false }, { n: 100, ma: false }, { n: 200, ma: true }];
function emaOracle(cl: number[], p: number): number[] { const out = new Array(cl.length).fill(NaN); if (cl.length < p) return out; let s = 0; for (let i = 0; i < p; i++) s += cl[i]; let e = s / p; out[p - 1] = e; const k = 2 / (p + 1); for (let i = p; i < cl.length; i++) { e = cl[i] * k + e * (1 - k); out[i] = e; } return out; }

test('L1. the same five lines for every timeframe and for none; ribbon 9, 20, 50, 100', () => {
  for (const tf of [...TFS, null, undefined, '', 'nonsense'] as Array<string | null | undefined>) {
    assert.deepEqual(emaStackLines(tf).map((l) => ({ n: l.n, ma: l.ma })), EXPECT, `lines on ${String(tf)}`);
    assert.deepEqual([...emaStackRibbonLengths(tf)], [9, 20, 50, 100], `ribbon lengths on ${String(tf)}`);
  }
});

test('L2. drawn lines are the real averages: EMA 9/20/50/100 as an oracle EMA, the 200 as the plain mean of 200 closes', () => {
  let checked = 0;
  for (const tf of ['5m', '15m', '1h', '4h', '1d']) for (const k of [700, 850, 999]) {
    const cs = candles.slice(0, k + 1); const cl = cs.map((c) => c.close); const r = detectEmaStack(cs, ctx(tf)); const lines = r.overlay?.lines ?? [];
    assert.equal(lines.length, 5, `${tf}@${k}: five lines`);
    assert.deepEqual(lines.map((l) => `${l.labelKey}:${l.labelParams?.n}`), ['STRAT_OV_EMA:9', 'STRAT_OV_EMA:20', 'STRAT_OV_EMA:50', 'STRAT_OV_EMA:100', 'STRAT_OV_MA:200'], `${tf}@${k}: labels`);
    EXPECT.forEach((spec, i) => {
      const pts = lines[i].points; assert.equal(pts.length, 120, `${tf}@${k}: ${spec.n} covers the last 120 bars`);
      pts.forEach((p, j) => {
        const idx = cs.length - pts.length + j; assert.equal(p.ts, cs[idx].time, `${tf}@${k}: ${spec.n} point ${j} is on the wrong candle`);
        let want: number; if (spec.ma) { let s = 0; for (let q = idx - 199; q <= idx; q++) s += cl[q]; want = s / 200; } else want = emaOracle(cl, spec.n)[idx];
        assert.ok(Math.abs(p.price - want) <= 1e-6 * Math.abs(want), `${tf}@${k}: ${spec.ma ? 'MA' : 'EMA'} ${spec.n} at ${idx}: ${p.price} vs ${want}`); checked++;
      });
    });
  }
  assert.ok(checked > 4000, `CONTROL: only ${checked} points were compared`);
});

test('L3. no EMA 200 line anywhere; the 4h-only constant and the 4h name are gone', () => {
  for (const tf of TFS) for (const l of detectEmaStack(candles.slice(0, 800), ctx(tf)).overlay?.lines ?? []) assert.ok(!(l.labelKey === 'STRAT_OV_EMA' && l.labelParams?.n === '200'), `an EMA 200 line on ${tf}`);
  assert.deepEqual([...(EMA_STACK.lineOnlyPeriods ?? [])], [9, 20, 50, 100, 200]); assert.deepEqual([...(EMA_STACK.lineOnlyMa ?? [])], [200]);
  assert.ok(!read('lib/strategies/emaStack.ts').includes('EMA_STACK_4H_LENGTHS'), 'the 4h-only length list is still in the strategy file');
  for (const f of ['lib/labelKeys.ts', 'lib/labelDefaults.en.json', 'lib/labelDefaults.critical.json', 'lib/chatPrompt.ts']) assert.ok(!read(f).includes('STRAT_EMASTACK_NAME_4H'), `${f} still names STRAT_EMASTACK_NAME_4H`);
  assert.equal(EMA_STACK.tfKeys?.['4h']?.nameKey, undefined, 'the 4h override still has its own name');
});

test('L4. one name on every timeframe; the English name is "EMA 9/20/50/100 + MA 200"', () => {
  for (const tf of [...TFS, null, undefined] as Array<string | null | undefined>) assert.equal(strategyForTf(EMA_STACK, tf as string).nameKey, EMA_STACK.nameKey, `name key on ${String(tf)}`);
  assert.equal(strategyForTf(EMA_STACK, '4h').descKey, EMA_STACK.descKey, 'the 4h description must be the one of every timeframe (one rule, row 364)');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.equal(en.STRAT_EMASTACK_NAME, 'EMA 9/20/50/100 + MA 200');
  assert.ok(!/200 stack|EMA 200/.test(en.STRAT_EMASTACK_NAME), 'the name still says EMA 200');
});

test('L5. the Arena narrows the ribbon only while the EMA stack is picked, on every timeframe', () => {
  const src = read('app/(main)/arena/page.tsx'); const m = /ribbonOnlyLengths=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/.exec(src); assert.ok(m, 'CONTROL: the ribbonOnlyLengths prop was not found');
  assert.equal(m![1].trim(), "arenaStrategy === 'ema_stack' ? emaStackRibbonLengths(readTf) : null");
  assert.ok(!/EMA_STACK_4H/.test(src), 'the 4h-only constant is still used');
});

test('L6. too few candles: wait without throwing; the stubs label the 200 as MA', () => {
  for (const tf of ['1w', '1M', '1d']) { for (const n of [0, 1, 20, 50, 59]) { const r = detectEmaStack(candles.slice(0, n), ctx(tf)); assert.equal(r.verdict, 'wait', `${tf} with ${n} candles`); assert.ok(!r.signalDir, `${tf} with ${n} candles carries a direction`); } for (const n of [60, 100, 199, 300, 600]) assert.doesNotThrow(() => detectEmaStack(candles.slice(0, n), ctx(tf)), `${tf} with ${n} candles throws`); }
  assert.match(read('lib/useStrategySignal.ts'), /def\.lineOnlyMa\?\.includes\(n\) \? 'STRAT_OV_MA' as const : 'STRAT_OV_EMA' as const/, 'the stubs do not label the MA 200 as MA');
});

test('L7. a saved pick "ema_stack" still resolves', () => {
  assert.equal(EMA_STACK.id, 'ema_stack'); assert.ok(STRATEGIES.some((s) => s.id === 'ema_stack'), 'the registry has no ema_stack'); assert.equal(strategyForTf(STRATEGIES.find((s) => s.id === 'ema_stack')!, '1h').id, 'ema_stack');
});
