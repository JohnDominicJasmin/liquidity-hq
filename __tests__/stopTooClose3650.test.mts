/* QA, #3650 (row 219, the owner's decision): a strategy call whose stop is within 0.30 % of its entry gets no trade box; the Buy or Sell call stays with one plain line that says why.
 *   T1 stopTooClose: a long and a short, just under, on and just over the edge (100 vs 99.70001 / 99.7 / 99.69999 and 100 vs 100.29999 / 100.3 / 100.30001), the same on a very small price (0.0000673): under and on are too close, over is not; a missing, zero, negative, NaN, infinite, string or null entry or stop is NOT too close; the constants are 0.1 % and 0.3 %
 *   T2 strategyCallFrom: null when too close (the chart's position box is gone), the same call as before otherwise; callTooClose: true only when the overlay's own Entry and Stop are too close
 *   T3 the call box: the sentence in the place of "Wrong if beyond" when too close, unchanged otherwise (the source of both branches, with their test ids)
 *   T4 the chart: the plain Entry, Stop and Target lines are left out for a too-close call; the channel setup box is not drawn when too close but its rails are; the Draw structure menu shows the sentence, once, and it is cleared at the start of every run so an early return never keeps the previous chart's line
 *   T5 the AI read: a too-close call has no "Levels:" and carries the instruction sentence (the cells are in arenaReadUsesStrategy2597, S1); the strategies log is not touched by this change
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stopTooClose, TRADE_COST_PCT, STOP_TOO_CLOSE_PCT } from '../lib/strategies/shared.ts';
import { strategyCallFrom, callTooClose } from '../lib/readOnChart.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CHART = read('components/KLineProChart.tsx'), BOX = read('components/StrategyCallBox.tsx'), GROK = read('lib/grok.ts');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

test('T1. stopTooClose: the edge, both directions, a tiny price, and every input that is not a price', () => {
  assert.equal(TRADE_COST_PCT, 0.001); assert.ok(Math.abs(STOP_TOO_CLOSE_PCT - 0.003) < 1e-15, 'three times the cost');
  for (const [entry, stop, want] of [[100, 99.70001, true], [100, 99.7, true], [100, 99.69999, false], [100, 100.29999, true], [100, 100.3, true], [100, 100.30001, false]] as const) assert.equal(stopTooClose(entry, stop), want, `${entry} vs ${stop}`);
  for (const [stop, want] of [[0.0000673 * 0.9971, true], [0.0000673 * 0.997, true], [0.0000673 * 0.9969, false], [0.0000673 * 1.003, true], [0.0000673 * 1.0031, false]] as const) assert.equal(stopTooClose(0.0000673, stop), want, `a tiny price: 0.0000673 vs ${stop}`);
  assert.equal(stopTooClose(100, 100), true, 'a stop on the entry is the closest of all');
  for (const bad of [undefined, null, NaN, Infinity, -Infinity, 0, -5, '99.8', {}]) { assert.equal(stopTooClose(bad, 99.8), false, `entry ${String(bad)}`); assert.equal(stopTooClose(100, bad), false, `stop ${String(bad)}`); }
});

test('T2. strategyCallFrom is null for a too-close call and unchanged otherwise; callTooClose reads the overlay\'s own Entry and Stop', () => {
  const ov = (entry: number, stop: number, target = 110) => ({ levels: [{ price: entry, labelKey: 'STRAT_OV_ENTRY' }, { price: stop, labelKey: 'STRAT_OV_STOP' }, { price: target, labelKey: 'STRAT_OV_TARGET' }], marker: { ts: 1_000, dir: 'long' as const } });
  assert.equal(strategyCallFrom(ov(100, 99.8)), null, 'a stop 0.2 % away: no box'); assert.equal(strategyCallFrom(ov(100, 99.7)), null, 'on the edge: no box');
  const wide = strategyCallFrom(ov(100, 99)); assert.deepEqual(wide, { ts: 1_000, dir: 'long', entry: 100, stop: 99, target: 110, rr: 10 }, 'a stop 1 % away: the same call as before');
  assert.equal(strategyCallFrom(null), null); assert.equal(strategyCallFrom({ levels: ov(100, 99).levels, marker: null }), null, 'no marker: no call (as before)');
  assert.equal(callTooClose(ov(100, 99.8)), true); assert.equal(callTooClose(ov(100, 99)), false); assert.equal(callTooClose(null), false); assert.equal(callTooClose(undefined), false);
  assert.equal(callTooClose({ levels: [{ price: 100, labelKey: 'STRAT_OV_ENTRY' }], marker: null }), false, 'no Stop level: not too close'); assert.equal(callTooClose({ levels: [{ price: 99.8, labelKey: 'STRAT_OV_STOP' }, { price: 100, labelKey: 'STRAT_OV_WATCH' }], marker: null }), false, 'no Entry level: not too close');
});

test('T3. the call box swaps "Wrong if beyond" for the sentence when too close, and only then', () => {
  assert.match(BOX, /import \{ stopTooClose \} from '@\/lib\/strategies\/shared';/);
  assert.match(BOX, /\(stopTooClose\(r\.params\.entry, r\.params\.stop \?\? r\.params\.inv\)\n\s*\/\*[^\n]*\*\/\n\s*\? <span data-testid="strategy-call-no-box">\{t\('STRAT_NO_BOX_STOP_TOO_CLOSE'\)\}<\/span>\n\s*: <span data-testid="strategy-call-invalidation">\{t\('STRAT_INVALIDATION', \{ price: money\(priceText\(r\.params\.inv\)\) \}\)\}<\/span>/, 'the sentence for a too-close call, the invalidation line for the rest');
  assert.match(BOX, /r\.verdict !== 'wait' && typeof r\.params\.inv === 'number' && \(stopTooClose/, 'only a Buy or Sell call with a stop');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.equal(en.STRAT_NO_BOX_STOP_TOO_CLOSE, 'No trade box: stop too close to cover costs.', 'the English line'); assert.ok(/STRAT_NO_BOX_STOP_TOO_CLOSE/.test(read('lib/labelKeys.ts')), 'the key is registered');
});

test('T4. the chart: no plain Entry/Stop/Target lines, no channel box, the rails stay, the menu line shows once and starts clear', () => {
  assert.match(CHART, /const ov = \(boxShown \|\| callTooClose\(strategyOverlay\)\) && strategyOverlay \? \{ \.\.\.strategyOverlay, levels: strategyOverlay\.levels\.filter\(l => l\.labelKey !== 'STRAT_OV_ENTRY' && l\.labelKey !== 'STRAT_OV_STOP' && l\.labelKey !== 'STRAT_OV_TARGET'\) \} : strategyOverlay;/, 'the plain lines are left out for a too-close call');
  assert.match(CHART, /const tooClose = stopTooClose\(p\.entry, p\.stop\);/); assert.match(CHART, /if \(tooClose\) setDsBoxTooClose\(true\);/); assert.match(CHART, /if \(!sameAsStrategyBox && !tooClose\) create\(\{ name: 'positionBox'/, 'the channel box is not drawn when too close');
  const code = strip(CHART); const run = code.indexOf('setDsBoxTooClose(false);'); assert.ok(run > 0, 'the line is cleared at the start of a run'); assert.ok(run < code.indexOf('setDsBoxTooClose(true);'), 'cleared BEFORE it can be set, so every early return starts clear');
  assert.equal([...code.matchAll(/setDsBoxTooClose\(true\)/g)].length, 1, 'set in one place only'); assert.equal([...code.matchAll(/\{dsBoxTooClose && !dsError && <div className="klc-draw-item">\{tl\('STRAT_NO_BOX_STOP_TOO_CLOSE'\)\}<\/div>\}/g)].length, 1, 'the sentence is drawn once');
  assert.match(CHART, /const dsMenuShown = dsMenuOpen && \(proposals\.length > 0 \|\| !!dsError \|\| dsNone \|\| dsBoxTooClose\);/, 'the menu opens for the sentence alone');
});

test('T5. the AI read carries the instruction sentence, never levels, for a too-close call; the strategies log is untouched', () => {
  assert.match(GROK, /if \(stopTooClose\(s\.entry, s\.stop\)\) return `\$\{s\.name\}: \$\{s\.verdict\}\. Reason: \$\{s\.reason\} No trade levels for this call: its stop is too close to the price to cover trading costs\. Do not give an entry, stop or target for this call\.\$\{age\}`;/);
  assert.equal(/stopTooClose/.test(read('app/api/strategies/track/route.ts')), false, 'the log records every call with its levels');
});
