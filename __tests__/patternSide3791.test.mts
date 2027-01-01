/* QA, #3791 rows 360 and 361: a chart pattern is coloured by the name that is SHOWN, and a strategy zone's name runs right of a narrow zone.
 *   P1 patternSide: the exact table (6 bullish, 6 bearish names), the " (...)" note ignored, every other name (Doji, Long upper wick, Tight consolidation, unknown, empty, null) has no side; matching is exact (case, spelling)
 *   P2 firstPattern: the first name of a "; " list, trimmed; empty for null / undefined / empty
 *   P3 the customer's cases: "Double top; Double bottom" is bearish, "Double bottom; Bearish engulfing" is bullish, "Hanging man" is bearish, a list that starts with a name that has no side has no side (it does not fall through to a later name)
 *   P4 the table only names patterns detectPatterns can emit (every key is in RANK), and every other RANK name has no side
 *   W1 the Dashboard sidebar and the Arena notification judge ONLY the shown name (no word match over the list any more), title and text from the same name
 *   W2 an Arena AI read pill with no tag takes its side from the table when its name is in it; a tagged pill keeps its tag; "Hanging man" is bearish there too
 *   Z1 the chart: a zone name wider than its zone starts at the zone's left edge and runs right if it fits before the pane's right edge; else it stays right-aligned
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstPattern, patternSide } from '../lib/patterns.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BULL = ['Higher highs + higher lows', 'Bull flag', 'Double bottom', 'Bullish engulfing', 'Hammer', 'Inverted hammer'];
const BEAR = ['Lower highs + lower lows', 'Bear flag', 'Double top', 'Bearish engulfing', 'Shooting star', 'Hanging man'];

test('P1. patternSide: the exact table', () => {
  for (const n of BULL) assert.equal(patternSide(n), 'bull', n);
  for (const n of BEAR) assert.equal(patternSide(n), 'bear', n);
  assert.equal(patternSide('Bull flag (sharp rally + tight consolidation)'), 'bull', 'the note in brackets is ignored');
  assert.equal(patternSide('Bear flag (sharp drop + tight consolidation)'), 'bear');
  assert.equal(patternSide('  Hammer  '), 'bull', 'spaces around the name are ignored');
  for (const n of ['Doji', 'Long upper wick', 'Long lower wick', 'Tight consolidation', 'Something new', '', '   ', null, undefined]) assert.equal(patternSide(n as string), null, String(n));
  for (const n of ['hammer', 'HAMMER', 'Hanging Man', 'Double  top', 'Bull', 'Bullish', 'Engulfing', 'Hammer man']) assert.equal(patternSide(n), null, `${n}: matching is exact`);
});

test('P2. firstPattern: the name that is shown', () => {
  assert.equal(firstPattern('Double top; Double bottom'), 'Double top');
  assert.equal(firstPattern('Double bottom; Bearish engulfing'), 'Double bottom');
  assert.equal(firstPattern('  Hammer ;Doji'), 'Hammer');
  assert.equal(firstPattern('Doji'), 'Doji');
  for (const v of [null, undefined, '']) assert.equal(firstPattern(v as string), '');
});

test('P3. the customer\'s cases', () => {
  assert.equal(patternSide(firstPattern('Double top; Double bottom')), 'bear', 'a Double top must not show green because a Double bottom follows it');
  assert.equal(patternSide(firstPattern('Double bottom; Bearish engulfing')), 'bull');
  assert.equal(patternSide(firstPattern('Hanging man')), 'bear');
  assert.equal(patternSide(firstPattern('Doji; Double bottom')), null, 'the shown name (Doji) has no side; a later name does not decide');
  assert.equal(patternSide(firstPattern('Tight consolidation')), null);
});

test('P4. the table names only patterns that can be detected', () => {
  const src = read('lib/patterns.ts'); const m = /const RANK[^=]*=\s*\[([\s\S]*?)\];/.exec(src); assert.ok(m, 'CONTROL: RANK not found');
  const rank = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1].split('(')[0].trim());   /* RANK holds the names with their note in brackets; the side is by the name */ assert.ok(rank.length >= 12, `CONTROL: ${rank.length} names read from RANK`);
  for (const n of [...BULL, ...BEAR]) assert.ok(rank.includes(n), `${n} is in the side table but not in RANK (detectPatterns cannot emit it)`);
  for (const n of rank.filter((x) => ![...BULL, ...BEAR].includes(x))) assert.equal(patternSide(n), null, `${n} is a pattern with no side`);
});

test('W1. the Dashboard sidebar and the Arena notification judge only the shown name', () => {
  const dash = read('components/DashboardTerminal.tsx'), arena = read('app/(main)/arena/page.tsx');
  assert.match(dash, /const shown\s+= firstPattern\(d\.chartPattern\);\s*const side\s+= patternSide\(shown\);\s*const isBull = side === 'bull', isBear = side === 'bear';/, 'the sidebar does not judge the shown name by the table');
  assert.match(dash, /patternWord\(t, shown\.split\('\('\)\[0\]\.trim\(\)\)/, 'the sidebar label is not built from the shown name');
  assert.doesNotMatch(dash, /hammer\(\?! man\)/, 'the old word match over the whole list is back in the sidebar');
  assert.match(arena, /const shown = firstPattern\(coin\.chartPattern\);\s*const side = patternSide\(shown\);\s*if \(side === 'bull'\)/, 'the notification does not judge the shown name by the table');
  assert.match(arena, /t\('ARENA_NOTIF_PATTERN_BULL_BODY', \{ pattern: shown \}\)/); assert.match(arena, /t\('ARENA_NOTIF_PATTERN_BEAR_BODY', \{ pattern: shown \}\)/);
  assert.doesNotMatch(arena, /isBull = \/bull\|higher high\|engulf\.\*bull\|hammer\(\?! man\)\|double bot\/i\.test\(coin\.chartPattern\)/, 'the old whole-list word match is back in the notification');
});

test('W2. an AI read pill with no tag takes its side from the table; a tagged pill keeps its tag', () => {
  const arena = read('app/(main)/arena/page.tsx');
  assert.match(arena, /const known = tag \? null : englishRead \? patternSide\(p\) : null;/, 'an untagged English pill does not ask the table');
  assert.match(arena, /const isBull = tag \? tag === 'BULLISH' : known \? known === 'bull' : englishRead && \//, 'the bull side: tag first, then the table, then the old word match');
  assert.match(arena, /const isBear = tag \? tag === 'BEARISH' : known \? known === 'bear' : englishRead && \/bear\|lower high\|engulf\.\*bear\|shooting\|hanging\|evening/, 'the bear side: tag first, then the table, then the word match with "hanging"');
});

test('Z1. a zone name wider than its zone starts at the zone and runs right, if it fits', () => {
  const k = read('components/KLineProChart.tsx');
  assert.match(k, /const zw = text \? textW\(text, 10\) \+ 2 \* BOX_TEXT_PAD_X : 0;/, 'the name width is not measured before the place is chosen');
  assert.match(k, /if \(text && zw > x1 - x0 && x0 \+ 2 \+ zw <= \(bounding\?\.width \?\? 9999\) - 2\) zx = x0 \+ 2 \+ zw;/, 'a name wider than its zone is not moved to run right of the zone (or the pane-edge test is gone)');
});
