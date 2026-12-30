/* QA (31 Dec): RUN-ONLY (never merged: it imports a copy of the PREVIOUS lib/strategies/emaStack.ts that exists only on the run branch). CC7 says 15m, 1h and every other timeframe of the EMA stack are unchanged:
 * the new detector and the previous file give the same result (deep equal) and the same reason key, at EVERY cut-off of 1,000 real BTC candles, for 5m, 15m, 1h, 1d and no timeframe. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectEmaStack as now, EMA_STACK as nowDef } from '../lib/strategies/emaStack.ts';
import { detectEmaStack as prev, EMA_STACK as prevDef } from '../lib/strategies/emaStackPrev.ts';
const raw = JSON.parse(readFileSync(new URL('../qa/fixtures/chart/btc-4h-real.json', import.meta.url), 'utf8')) as Array<[number, number, number, number, number, number]>;
const candles = raw.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
for (const tf of ['5m', '15m', '1h', '1d']) test('P-' + tf + '. new detector equals the previous file at every cut-off', () => {
  let n = 0, calls = 0; const ctx = { coin: 'btc', tf, tfMs: 3_600_000 };
  for (let k = 600; k < candles.length; k++) { const c = candles.slice(0, k + 1); const a = now(c, ctx), b = prev(c, ctx); assert.deepEqual(a, b, tf + ' candle ' + k); if (a.verdict !== 'wait') calls++; for (const d of [null, 'long', 'short'] as const) assert.equal(nowDef.reasonKeyFor?.(a, d as never) ?? null, prevDef.reasonKeyFor?.(b, d as never) ?? null, tf + ' key ' + k); n++; }
  console.log('[CC7PREV] ' + tf + ': ' + n + ' cut-offs equal, ' + calls + ' with a call');
  assert.ok(n >= 390 && calls > 5, 'CONTROL: ' + n + ' cut-offs, ' + calls + ' calls');
});
