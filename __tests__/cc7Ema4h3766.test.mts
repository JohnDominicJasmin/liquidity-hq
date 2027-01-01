/* QA (31 Dec, MOVED 1 Jan 2027 for #3793 row 364: the EMA stack reads the ribbon's rule on EVERY timeframe, 4h included; the 4h rule, its keys and its name are gone): CC7 (#3766) the EMA stack on 4h; C1, C2 and C4 are rewritten, C3 and C5 stand. The real detector RUNS on 1,000 REAL BTC 4h candles (public exchange data, to 30 Dec 2026 08:00 UTC,
 * qa/fixtures/chart/btc-4h-real.json: [time ms, open, high, low, close, volume]) at EVERY cut-off from candle 601 to the end.
 *   C1  the signals of the rule on those candles, same-direction repeats collapsed (the page does not show a repeat), end with Sell 21 Dec, Buy 22 Dec (20:00 candle), Sell 28 Dec (the PR's own list for 4h, candle open times, read on the same candles; the date here is the date the signal candle CLOSES)
 *   C2  no 4h result carries params.rule4h and no reason key is a _4H key (the 4h wording is gone); the same candles on 1h the same
 *   C3  a 4h call carries targetR 3 and a stop; the chart lines on 4h are EMA 9, 20, 100 and the MA 200 only
 *   C4  strategyForTf returns the same object for every strategy and timeframe (ema_stack on 4h included); strategyTipKey is STRATEGY_TIP_KEYS for every one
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

test('C1. the 4h signals on the real candles end with Sell 21 Dec, Buy 22 Dec, Sell 28 Dec (the PR list)', () => {
  assert.equal(candles.length, 1000); assert.equal(new Date(candles[candles.length - 1].time).toISOString(), '2026-12-30T08:00:00.000Z', 'the candle file is not the one the anchors were made on');
  const ev = all4h().filter(({ r }) => r.verdict === 'buy' || r.verdict === 'sell').map(({ k, r }) => ({ k, v: r.verdict, open: candles[k].time, close: day(candles[k].time + H4) }));
  console.log(`[CC7] 4h signals (candle open | close date): ${ev.map((e) => `${e.v} ${new Date(e.open).toISOString().slice(0, 16)} | ${e.close}`).join('; ')}`);
  /* the page shows a signal on the newest candle for as long as it is the last; consecutive fires of one call collapse to its first candle */
  /* the page shows a call only when it turns the other way ("same direction as the last signal, so it is not shown again"): same-direction repeats collapse to the first */
  const first: typeof ev = []; for (const e of ev) if (!first.length || first[first.length - 1].v !== e.v) first.push(e);
  assert.deepEqual(first.slice(-3).map((e) => `${e.v} ${e.close}`), ['sell 12-21', 'buy 12-23', 'sell 12-28'], 'the last three 4h signals are not the three the PR lists (Sell 21 Dec 00:00, Buy 22 Dec 20:00, Sell 28 Dec 00:00, candle open)');
  assert.ok(first.length >= 5, `CONTROL: only ${first.length} signals on the real candles`);
  for (let i = 1; i < first.length; i++) assert.notEqual(first[i].v, first[i - 1].v, 'two calls in one direction in a row');
});
test('C2. no rule4h and no _4H reason key on any result, on 4h or on 1h', () => {
  const def = STRATEGIES.find((s) => s.id === 'ema_stack')!;
  for (const { k, r } of all4h()) { assert.ok(!('rule4h' in r.params), `candle ${k}: rule4h on 4h`); const key = def.reasonKeyFor?.(r, null) ?? null; assert.ok(key === null || !/_4H$/.test(String(key)), `candle ${k}: a 4h key ${String(key)} on 4h`); }
  let withKey = 0; for (let k = 600; k < candles.length; k += 2) { const r = detectEmaStack(candles.slice(0, k + 1), ctx('1h')); assert.ok(!('rule4h' in r.params), `candle ${k}: rule4h on 1h`); const key = def.reasonKeyFor?.(r, null) ?? null; if (key) withKey++; assert.ok(key === null || !/_4H$/.test(String(key)), `candle ${k}: a 4h key ${String(key)} on 1h`); }
  assert.ok(withKey > 10, `CONTROL: only ${withKey} 1h results had a key at all`);
});
test('C3. a 4h call carries targetR 3 and a stop; the lines are EMA 9, 20, 50, 100 and the MA 200 (the same set as every timeframe)', () => {
  const calls = all4h().filter(({ r }) => r.verdict === 'buy' || r.verdict === 'sell'); assert.ok(calls.length >= 5, 'CONTROL: fewer calls than signals');
  for (const { k, r } of calls) { assert.equal(r.params.targetR, 3, `candle ${k}`); assert.ok(Number.isFinite(Number(r.params.stop)), `candle ${k}: no stop`); const dir = r.verdict === 'buy' ? 1 : -1; assert.ok(dir * (candles[k].close - Number(r.params.stop)) > 0, `candle ${k}: the stop is on the wrong side of the close`); }
  const last = all4h()[all4h().length - 1].r; const lines = (last.overlay?.lines ?? []).map((l) => `${l.labelKey}:${JSON.stringify(l.labelParams ?? {})}`);
  assert.deepEqual(lines, ['STRAT_OV_EMA:{"n":"9"}', 'STRAT_OV_EMA:{"n":"20"}', 'STRAT_OV_EMA:{"n":"50"}', 'STRAT_OV_EMA:{"n":"100"}', 'STRAT_OV_MA:{"n":"200"}'], 'the 4h lines are not EMA 9, 20, 50, 100 and MA 200');
});
test('C4. strategyForTf changes nothing, for any strategy and timeframe; the tip is the one of STRATEGY_TIP_KEYS', () => {
  assert.ok(STRATEGIES.length >= 10, 'CONTROL: the registry is empty');
  for (const def of STRATEGIES) for (const tf of ['5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', null, undefined]) assert.equal(strategyForTf(def, tf as string), def, `${def.id} on ${String(tf)} returned another object`);
  for (const id of Object.keys(STRATEGY_TIP_KEYS)) for (const tf of ['15m', '1h', '4h', '1d']) assert.equal(strategyTipKey(id, tf), STRATEGY_TIP_KEYS[id], `${id} ${tf}`);
  assert.equal(strategyTipKey('not_a_strategy', '4h'), undefined);
});
test('C5. the fire log label of a 4h EMA stack fire ends with " rule 4h"', () => {
  const src = readFileSync(new URL('../app/api/strategies/track/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const lines = src.split('\n').filter((l) => /label: `\$\{def\.id\} \$\{r\.verdict\}/.test(l)); assert.ok(lines.length >= 2, 'CONTROL: the label lines were not found');
  for (const l of lines) assert.ok(/rule4h[^`]*` ?: ''\}`|rule 4h/.test(l) && /params\.rule4h/.test(l), `a fire log label has no rule 4h part: ${l.trim().slice(0, 160)}`);
});
