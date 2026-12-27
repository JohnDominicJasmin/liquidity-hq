import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { symbolDenominationFactor } from '../lib/coins.ts';

/* #2697 (QA drawings audit #1263, PEPE: 0 of ~190 cells had an overlay in view): THE STRATEGY OVERLAYS ARE DRAWN IN THE CHART'S PRICE UNIT. Written rule (Dev's cause + PR body): a 1000x contract (1000PEPE, 1000BONK, 10000SATS...) is charted on the exchange's own scaled series on purpose; the strategy reads candles per token (divided by the denomination), so every price handed to the chart (zone edges, line points, level prices, the label price text) is multiplied by 1 / symbolDenominationFactor of the symbol the chart actually drew (the Bybit symbol when the history came from Bybit, else Binance); an ordinary coin is multiplied by 1; markers use the chart's own bars and are not scaled.
 *   U1 symbolDenominationFactor on a table (the factor the unit comes from)   U2 the REAL conversion block cut from components/KLineProChart.tsx, run with a recording chart: zones, lines, levels (price, rank prices, label text), the unit follows the history venue, ordinary coins are unchanged, a non-finite price draws nothing
 * NOT covered (browser cells after deploy): that PEPE / BONK / FLOKI / MOG overlays are in view on the real chart. */
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('U1. symbolDenominationFactor: 1000x, 10000x and 1000000x contracts are 1/n, ordinary symbols and non-power-of-ten prefixes are 1', () => {
  for (const [sym, want] of [['1000PEPEUSDT', 0.001], ['1000BONKUSDT', 0.001], ['10000SATSUSDT', 0.0001], ['1000000MOGUSDT', 0.000001], ['BTCUSDT', 1], ['SOLUSDT', 1], ['1INCHUSDT', 1], ['100XYZUSDT', 1], ['2000FOOUSDT', 1], ['', 1]] as const) assert.equal(symbolDenominationFactor(sym), want, sym);
});

/* RE-WRITTEN FOR #3646 (row 158, PM design B): the chart now draws every coin in ONE unit, the Bybit symbol's when the coin has one, else the Binance symbol's, and a Binance history is converted once before it is applied. The strategy's prices are in that same primary unit, so the conversion block this
 * pin used to run (chartUnit and the overlay's unit, a factor that was 1 for every coin) is gone. The property that remains, and is pinned here: the strategy's prices reach the chart UNCHANGED, and nothing in the component can multiply them again. */
test('U2. the strategy\'s prices are drawn unchanged: no unit factor is left in the component, and each overlay takes the strategy\'s own numbers', () => {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.equal(/\bchartUnit\b/.test(code), false, 'chartUnit is back');
  assert.equal(/const unit = /.test(code.slice(code.indexOf("ov.zones.forEach") - 1200, code.indexOf("ov.levels.forEach") + 600)), false, 'a unit factor is back in the strategy overlay');
  assert.match(code, /ov\.zones\.forEach\(\(z, zi\) => add\('strategyZone', \[\{ timestamp: z\.fromTs, value: z\.top \}, \{ timestamp: z\.toTs, value: z\.bottom \}\]/, 'zone edges are the strategy\'s own top and bottom');
  assert.match(code, /ov\.levels\.forEach\(l => add\('strategyLevelLine', \[\{ timestamp: l\.fromTs, value: l\.price \}\]/, 'level lines are drawn at the strategy\'s own price');
  assert.match(code, /readDrawing\.levels\.forEach\(l => add\('strategyLevelLine', \[\{ timestamp: fromTs, value: l\.price \}\]/, 'the read\'s levels are drawn at its own price');
  assert.equal(/\* unit\b|fmtPx\([^)]*\* unit|price \* unit|value: l\.price \* unit/.test(code), false, 'a unit factor multiplies a price before it is drawn');
});
