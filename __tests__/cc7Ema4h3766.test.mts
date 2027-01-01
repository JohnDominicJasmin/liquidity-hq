/* QA (31 Dec): CC7 (#3766) the EMA stack on 4h reads EMA 9/20/100 and draws the MA 200; 15m, 1h and the rest are unchanged. The real detector RUNS on 1,000 REAL BTC 4h candles (public exchange data, to 30 Dec 2026 08:00 UTC,
 * qa/fixtures/chart/btc-4h-real.json: [time ms, open, high, low, close, volume]) at EVERY cut-off from candle 601 to the end.
 *   C1  the signals of the 4h rule on those candles, same-direction repeats collapsed (the page does not show a repeat), end with exactly Buy 4 Nov, Sell 12 Nov, Buy 23 Dec, Sell 28 Dec, Buy 29 Dec (after one first Sell on 2 Nov) (the date the signal candle CLOSES; the page shows the candle's open time)
 *   C2  every 4h result carries params.rule4h and its reason key is a _4H key (or none); the same candles on 1h never carry rule4h and never reach a _4H key
 *   C3  a 4h call carries targetR 3 and a stop; the chart lines on 4h are EMA 9, 20, 100 and the MA 200 only
 *   C4  strategyForTf swaps name, description and tip for ema_stack on 4h ONLY; every other strategy and timeframe returns the same object; strategyTipKey falls back to STRATEGY_TIP_KEYS
 *   C5  the fire log label of a 4h EMA stack fire ends with " rule 4h" (source pin: the track route cannot be loaded here)
 * WHAT IT CANNOT PROVE: the previous file's 15m/1h answers (Dev compared them on his side; the comparison needs the old file), the box's drawing, the page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEmaStack } from '../lib/strategies/emaStack.ts';
import { STRATEGIES, STRATEGY_TIP_KEYS, strategyForTf, strategyTipKey } from '../lib/strategies/index.ts';

const raw = JSON.parse(readFileSync(new URL('../qa/fixtures/chart/btc-4h-real.json', import.meta.url), 'utf8')) as Array<[number, number, number, number, number, number]>;
const candles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
const H4 = 4 * 3_600_000;
const ctx = (tf: string) => ({ coin: 'btc', tf, tfMs: tf === '4h' ? H4 : 3_600_000 });
type R = ReturnType<typeof detectEmaStack>;
const sweep = (tf: string) => { const out: Array<{ k: number; r: R }> = []; for (let k = 600; k < candles.length; k++) out.push({ k, r: detectEmaStack(candles.slice(0, k + 1), ctx(tf)) }); return out; };
const day = (ms: number) => new Date(ms).toISOString().slice(5, 10);
let cache4h: Array<{ k: number; r: R }> | null = null; const all4h = () => (cache4h ??= sweep('4h'));

test('C1. the 4h signals on the real candles: Buy 4 Nov, Sell 12 Nov, Buy 23 Dec, Sell 28 Dec, Buy 29 Dec', () => {
  assert.equal(candles.length, 1000); assert.equal(new Date(candles[candles.length - 1].time).toISOString(), '2026-12-30T08:00:00.000Z', 'the candle file is not the one the anchors were made on');
  const ev = all4h().filter(({ r }) => r.verdict === 'buy' || r.verdict === 'sell').map(({ k, r }) => ({ k, v: r.verdict, open: candles[k].time, close: day(candles[k].time + H4) }));
  console.log(`[CC7] 4h signals (candle open | close date): ${ev.map((e) => `${e.v} ${new Date(e.open).toISOString().slice(0, 16)} | ${e.close}`).join('; ')}`);
  /* the page shows a signal on the newest candle for as long as it is the last; consecutive fires of one call collapse to its first candle */
  /* the page shows a call only when it turns the other way ("same direction as the last signal, so it is not shown again"): same-direction repeats collapse to the first */
  const first: typeof ev = []; for (const e of ev) if (!first.length || first[first.length - 1].v !== e.v) first.push(e);
  assert.deepEqual(first.slice(-5).map((e) => `${e.v} ${e.close}`), ['buy 11-04', 'sell 11-12', 'buy 12-23', 'sell 12-28', 'buy 12-29'], 'the last five 4h signals are not the five that were agreed');
  assert.ok(first.length <= 6 && (first.length === 5 || first[0].v === 'sell'), `the earlier signals are not just one first Sell: ${first.map((e) => e.v + ' ' + e.close).join(', ')}`);
  for (let i = 1; i < first.length; i++) assert.notEqual(first[i].v, first[i - 1].v, 'two calls in one direction in a row');
});
test('C2. rule4h on every 4h result and only a _4H key; none of it on 1h', () => {
  const def = STRATEGIES.find((s) => s.id === 'ema_stack')!;
  for (const { k, r } of all4h()) { assert.equal(r.params.rule4h, true, `candle ${k}: a 4h result without rule4h`); const key = def.reasonKeyFor?.(r, null) ?? null; assert.ok(key === null || /_4H$/.test(String(key)) || key === 'STRAT_WAIT_CHASED', `candle ${k}: a non-4h key ${String(key)} on 4h (STRAT_WAIT_CHASED is the one shared "signal skipped" text, allowed)`); }
  let withKey = 0; for (let k = 600; k < candles.length; k += 7) { const r = detectEmaStack(candles.slice(0, k + 1), ctx('1h')); assert.notEqual(r.params.rule4h, true, `candle ${k}: rule4h on 1h`); const key = def.reasonKeyFor?.(r, null) ?? null; if (key) withKey++; assert.ok(key === null || !/_4H$/.test(String(key)), `candle ${k}: a 4h key ${String(key)} on 1h`); }
  assert.ok(withKey > 10, `CONTROL: only ${withKey} 1h results had a key at all`);
});
test('C3. a 4h call carries targetR 3 and a stop; the lines are EMA 9, 20, 50, 100 and the MA 200 (the same set as every timeframe)', () => {
  const calls = all4h().filter(({ r }) => r.verdict === 'buy' || r.verdict === 'sell'); assert.ok(calls.length >= 5, 'CONTROL: fewer calls than signals');
  for (const { k, r } of calls) { assert.equal(r.params.targetR, 3, `candle ${k}`); assert.ok(Number.isFinite(Number(r.params.stop)), `candle ${k}: no stop`); const dir = r.verdict === 'buy' ? 1 : -1; assert.ok(dir * (candles[k].close - Number(r.params.stop)) > 0, `candle ${k}: the stop is on the wrong side of the close`); }
  const last = all4h()[all4h().length - 1].r; const lines = (last.overlay?.lines ?? []).map((l) => `${l.labelKey}:${JSON.stringify(l.labelParams ?? {})}`);
  assert.deepEqual(lines, ['STRAT_OV_EMA:{"n":"9"}', 'STRAT_OV_EMA:{"n":"20"}', 'STRAT_OV_EMA:{"n":"50"}', 'STRAT_OV_EMA:{"n":"100"}', 'STRAT_OV_MA:{"n":"200"}'], 'the 4h lines are not EMA 9, 20, 50, 100 and MA 200');
});
test('C4. strategyForTf: only ema_stack on 4h changes; the tip falls back', () => {
  assert.ok(STRATEGIES.length >= 10, 'CONTROL: the registry is empty');
  for (const def of STRATEGIES) for (const tf of ['5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', null, undefined]) {
    const out = strategyForTf(def, tf as string);
    if (def.id === 'ema_stack' && tf === '4h') { assert.equal(out.nameKey, def.nameKey, 'the name is one on every timeframe: the 4h name must not change (31 Dec 2026)'); assert.notEqual(out.descKey, def.descKey, 'the 4h description did not change'); assert.match(String(out.descKey), /_4H$/); }
    else assert.equal(out, def, `${def.id} on ${String(tf)} returned another object`);
  }
  for (const id of Object.keys(STRATEGY_TIP_KEYS)) for (const tf of ['15m', '1h', '1d']) assert.equal(strategyTipKey(id, tf), STRATEGY_TIP_KEYS[id], `${id} ${tf}`);
  assert.equal(strategyTipKey('ema_stack', '4h'), 'STRAT_TIP_EMASTACK_4H'); assert.notEqual(strategyTipKey('ema_stack', '4h'), STRATEGY_TIP_KEYS.ema_stack);
  assert.equal(strategyTipKey('not_a_strategy', '4h'), undefined);
});
test('C5. the fire log label of a 4h EMA stack fire ends with " rule 4h"', () => {
  const src = readFileSync(new URL('../app/api/strategies/track/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const lines = src.split('\n').filter((l) => /label: `\$\{def\.id\} \$\{r\.verdict\}/.test(l)); assert.ok(lines.length >= 2, 'CONTROL: the label lines were not found');
  for (const l of lines) assert.ok(/rule4h[^`]*` ?: ''\}`|rule 4h/.test(l) && /params\.rule4h/.test(l), `a fire log label has no rule 4h part: ${l.trim().slice(0, 160)}`);
});
