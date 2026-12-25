/**
 * THE CHANNEL BOX IS PAINTED LAST, TAKES NO EVENTS, AND THE RAILS ARE DRAWN ONCE (#3542, release #3529 round 5).
 *
 * Sweep finding (QA runs 51405684588..51414127003): with the Channel strategy picked and Draw Structure clicked, "Channel bottom" lay over the Stop price in about 105 of 110 draws and every chip stood twice: the Draw Structure click drew the strategy's
 * rails again, created AFTER the box, so painted on top of it. Three rules, pinned in the source of components/KLineProChart.tsx (the browser side is channel-box-heights and channel-box-interact):
 *   Z  both creations of the positionBox overlay (the picked strategy's own box and Draw Structure's) carry zLevel BOX_Z_LEVEL (50; klinecharts paints a higher zLevel on top, the default is 0), so nothing created later covers the box's texts
 *   E  every figure of the positionBox overlay ignores events (figure.ignoreEvent = true): a click, hover or drag on an alert line, a user drawing or the crosshair UNDER the box still reaches it (the behavioural half is P11 in positionBoxLabels2654)
 *   R  Draw Structure's own rails (the strategy's measured channel lines) are skipped when the picked strategy already draws them (its lines carry STRAT_OV_CHANNEL_TOP): never two sets of chips
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8');
const LINES = SRC.split('\n');

test('Z1. BOX_Z_LEVEL is a z level above the default 0 and large enough to clear every other overlay the chart creates', () => {
  const m = /const BOX_Z_LEVEL = (\d+);/.exec(SRC); assert.ok(m, 'CONTROL: BOX_Z_LEVEL was not found');
  const z = Number(m![1]); assert.ok(z >= 10, `BOX_Z_LEVEL ${z} is not clearly above the default 0`);
  const others = [...SRC.matchAll(/zLevel:\s*(\d+)/g)].map((x) => Number(x[1])).filter((v) => v !== z);
  assert.ok(others.every((v) => v < z), `another overlay has a zLevel at or above the box's (${JSON.stringify(others)}): it would paint over the box`);
});
test('Z2. BOTH creations of the positionBox overlay carry zLevel BOX_Z_LEVEL', () => {
  const creations = LINES.filter((l) => /name: 'positionBox', groupId:/.test(l));
  assert.equal(creations.length, 2, `CONTROL: expected the strategy box and Draw Structure's box, found ${creations.length} creations`);
  for (const l of creations) assert.match(l, /zLevel: BOX_Z_LEVEL/, `a positionBox creation has no zLevel: ${l.trim().slice(0, 120)}`);
});
test('E1. every figure of the positionBox overlay is marked ignoreEvent right before it is returned', () => {
  const a = SRC.indexOf("name: 'positionBox', totalStep: 3,"); assert.ok(a > 0, 'CONTROL: the positionBox overlay template was not found');
  const c = SRC.indexOf('createPointFigures:', a), r = SRC.indexOf('return out;', c);
  assert.ok(c > a && r > c, 'CONTROL: the end of the positionBox figure function was not found');
  const tail = SRC.slice(Math.max(c, r - 900), r);
  assert.match(tail, /out\.forEach\(\(f\) => \{ f\.ignoreEvent = true; \}\);\s*$/, 'the figures are not all marked ignoreEvent right before `return out;`');
});
test('R1. Draw Structure draws the strategy\'s channel rails only when the picked strategy does not already draw them', () => {
  assert.match(SRC, /const strategyDrawsRails = !!strategyOverlay\?\.lines\.some\(l => l\.labelKey === 'STRAT_OV_CHANNEL_TOP'\);/, 'the "the strategy already draws the rails" test changed or went');
  assert.match(SRC, /for \(const l of strategyDrawsRails \? \[\] : res\.overlay\?\.lines \?\? \[\]\) \{/, 'Draw Structure draws the rails even when the strategy already did');
});
