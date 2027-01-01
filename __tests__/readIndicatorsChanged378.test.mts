import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

/* QA, #3807 (row 378): RUN AGAIN MAKES A NEW READ WHEN THE INDICATORS OR THEIR SETTINGS CHANGED. The page's ONE answer, readIndicatorsChanged(entry, selection, settingsSig) (app/(main)/arena/page.tsx), is cut out of the source and run; the expectations are the PR's words.
 * The same answer decides the "Settings changed since this read" line (selectionChanged) and whether readMarket may serve the kept read again, so after an indicator change the button does not sit silent for the 30 s the kept read lives.
 *   R1 the same selection in any order with the same settings signature: not changed     R2 an indicator added or taken away, or the signature changed: changed
 *   R3 an entry that recorded no selection (older than #985): not changed, whatever else differs     R4 an entry that recorded no settings signature: the selection alone decides
 *   R5 readMarket serves a kept read only when the helper says nothing changed, together with its age, its price and its timeframe     R6 the "Settings changed" line asks the same helper (one answer, two uses)
 * The browser proof (chip on, Quick at once: a request goes out and carries the chip) is qa/e2e/arena-gate-a3.spec.ts, Q5a. */
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../app/(main)/arena/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type Entry = { selectionAtAnalysis?: readonly string[]; paramsAtAnalysis?: string };
function helper() {
  const at = SRC.indexOf('function readIndicatorsChanged('); assert.ok(at >= 0, 'the page has no readIndicatorsChanged');
  const end = SRC.indexOf('\n}\n', at); assert.ok(end > at, 'CONTROL: the helper\'s end was not found');
  return new Function(`${strip(SRC.slice(at, end + 2))}\nreturn readIndicatorsChanged;`)() as (e: Entry, selection: readonly string[], sig: string) => boolean;
}
test('R1. the same selection in any order with the same settings signature is not a change', () => {
  const f = helper(); assert.equal(f({ selectionAtAnalysis: ['macd', 'sma'], paramsAtAnalysis: 'a' }, ['sma', 'macd'], 'a'), false);
  assert.equal(f({ selectionAtAnalysis: [], paramsAtAnalysis: 'a' }, [], 'a'), false, 'no indicator before, none now'); assert.equal(f({ selectionAtAnalysis: ['bb'], paramsAtAnalysis: 'p1' }, ['bb'], 'p1'), false);
});
test('R2. an indicator added or taken away, or the settings signature changed, is a change', () => {
  const f = helper();
  assert.equal(f({ selectionAtAnalysis: [], paramsAtAnalysis: 'a' }, ['psar'], 'a'), true, 'an indicator switched on'); assert.equal(f({ selectionAtAnalysis: ['psar'], paramsAtAnalysis: 'a' }, [], 'a'), true, 'an indicator switched off');
  assert.equal(f({ selectionAtAnalysis: ['sma'], paramsAtAnalysis: 'a' }, ['sma', 'macd'], 'a'), true, 'a second indicator'); assert.equal(f({ selectionAtAnalysis: ['sma'], paramsAtAnalysis: 'a' }, ['sma'], 'b'), true, 'a setting of an indicator changed');
});
test('R3. an entry that recorded no selection is not called changed, whatever else differs', () => {
  const f = helper(); assert.equal(f({}, ['psar'], 'x'), false); assert.equal(f({ paramsAtAnalysis: 'a' }, ['psar'], 'b'), false);
});
test('R4. an entry that recorded no settings signature: the selection alone decides', () => {
  const f = helper(); assert.equal(f({ selectionAtAnalysis: ['sma'] }, ['sma'], 'anything'), false, 'same selection, no signature recorded'); assert.equal(f({ selectionAtAnalysis: ['sma'] }, ['sma', 'macd'], 'anything'), true, 'a different selection still is');
});
test('R5. readMarket serves the kept read only when nothing about the indicators changed, its age, price and timeframe still holding', () => {
  const m = /if \(([^\n]*readIndicatorsChanged\([^\n]*)\) \{\n\s*readInFlightRef\.current = false;\n\s*console\.info\('\[arena\] read served from the cached one/.exec(SRC); assert.ok(m, 'the cache-serve condition does not ask readIndicatorsChanged');
  const cond = m![1]; assert.match(cond, /ageSecs < getCacheTTL\(\) \/ 1000/, 'the age still counts'); assert.match(cond, /pricePct < PRICE_MOVE_PCT/, 'the price still counts'); assert.match(cond, /entry\.result\.tf === readTf/, 'the timeframe still counts'); assert.match(cond, /&& !readIndicatorsChanged\(entry, selection, settingsSig\)/, 'the kept read is served although its indicators or settings changed');
});
test('R6. the "Settings changed since this read" line asks the same helper with the same three values', () => {
  const at = SRC.indexOf('const selectionChanged = (() => {'); assert.ok(at >= 0, 'CONTROL: selectionChanged was not found'); const body = SRC.slice(at, SRC.indexOf('\n  })();', at));
  assert.match(body, /readIndicatorsChanged\(cacheEntry, strategySelection, settingsSig\)/, 'selectionChanged does not ask the shared helper'); assert.doesNotMatch(body, /\.sort\(\)\.join/, 'selectionChanged still compares the selections by itself');
});
