/* QA, row 359 (Draw Structure, 1 Jan 2027): what the route and the library promise around the finder.
 *   B1 drawStructureBarOpen, 1w: the current candle opens on Monday 00:00 UTC; a read at 00:00:30 drops the new candle and keeps the one just closed; in the first CLOSE_SKEW_MS (3 s) the just-closed one is held back too; across the year change and every weekday
 *   B2 drawStructureBarOpen, 1M: the 1st 00:00 UTC; January to February, the year change, February in a leap year and not, the last second of a month
 *   B3 drawStructureBarOpen, 4h and 1d follow the same skew; a timeframe that is not offered (15m, 30m, 1m, 3d, garbage) gives null
 *   B4 with the route's own filter (candles before the bar open), a weekly and a monthly window keep exactly the closed candles
 *   O1 toDrawnShape: every point comes back as the timestamp of the candle array it was read from; an index outside the array (negative, equal to the length, fractional, NaN) or a non-finite price drops the whole shape; a break index outside gives no break time but keeps the shape
 *   R1 the route: no AI call or spend (no xAI, no usage reserve, no refund), Pro only, 20 a minute per account, too few candles is a 200 with tooFew true and no shapes
 *   R2 the chart sends only the last 600 candles
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRAW_STRUCTURE_TFS, drawStructureAvailable, drawStructureBarOpen, toDrawnShape } from '../lib/drawStructure.ts';
import { CLOSE_SKEW_MS } from '../lib/candles.ts';

const U = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s);
const bar = (tf: string, at: number) => drawStructureBarOpen(tf, at);

test('B1. 1w: Monday 00:00 UTC opens the candle; 00:00:30 drops the new one and keeps the one just closed', () => {
  assert.equal(CLOSE_SKEW_MS, 3_000);
  assert.equal(bar('1w', U(2027, 1, 4, 0, 0, 30)), U(2027, 1, 4), 'Monday 4 Jan 2027 00:00:30: this Monday');
  assert.equal(bar('1w', U(2027, 1, 4, 0, 0, 3)), U(2027, 1, 4), 'exactly the skew after the opening: the new week');
  assert.equal(bar('1w', U(2027, 1, 4, 0, 0, 2)), U(2026, 12, 28), 'inside the skew the week that just closed is held back too');
  assert.equal(bar('1w', U(2027, 1, 3, 23, 59, 59)), U(2026, 12, 28), 'the last second of Sunday: the week before');
  const week = [[2027, 1, 4], [2027, 1, 5], [2027, 1, 6], [2027, 1, 7], [2027, 1, 8], [2027, 1, 9], [2027, 1, 10]] as const;
  for (const [y, m, d] of week) assert.equal(bar('1w', U(y, m, d, 12)), U(2027, 1, 4), `${y}-${m}-${d} noon`);
  assert.equal(bar('1w', U(2027, 1, 11, 0, 0, 30)), U(2027, 1, 11), 'the next Monday');
  /* the year change: the week of Monday 28 Dec 2026 holds 1 Jan 2027 */
  assert.equal(bar('1w', U(2027, 1, 1, 12)), U(2026, 12, 28), 'Friday 1 Jan 2027 belongs to the week of 28 Dec 2026');
  assert.equal(bar('1w', U(2026, 12, 28, 0, 0, 30)), U(2026, 12, 28));
  assert.equal(bar('1w', U(2024, 12, 30, 0, 0, 30)), U(2024, 12, 30), 'Monday 30 Dec 2024 (a week that holds 1 Jan 2025)');
  assert.equal(bar('1w', U(2025, 1, 2, 12)), U(2024, 12, 30));
});

test('B2. 1M: the 1st 00:00 UTC; January to February, the year change, leap February', () => {
  assert.equal(bar('1M', U(2027, 2, 1, 0, 0, 30)), U(2027, 2, 1), 'the 1st at 00:00:30: this month');
  assert.equal(bar('1M', U(2027, 2, 1, 0, 0, 2)), U(2027, 1, 1), 'inside the skew the month that just closed is held back too');
  assert.equal(bar('1M', U(2027, 1, 31, 23, 59, 59)), U(2027, 1, 1), 'the last second of January');
  assert.equal(bar('1M', U(2027, 1, 1, 0, 0, 30)), U(2027, 1, 1), 'the year change: 1 Jan 00:00:30');
  assert.equal(bar('1M', U(2027, 1, 1, 0, 0, 2)), U(2026, 12, 1), 'the year change inside the skew: December');
  assert.equal(bar('1M', U(2026, 12, 31, 23, 59, 59)), U(2026, 12, 1));
  assert.equal(bar('1M', U(2027, 3, 1, 0, 0, 30)), U(2027, 3, 1), 'February 2027 (28 days) is over');
  assert.equal(bar('1M', U(2027, 2, 28, 23, 59, 59)), U(2027, 2, 1));
  assert.equal(bar('1M', U(2028, 2, 29, 12)), U(2028, 2, 1), 'leap day');
  assert.equal(bar('1M', U(2028, 3, 1, 0, 0, 30)), U(2028, 3, 1));
  assert.equal(bar('1M', U(2028, 3, 1, 0, 0, 2)), U(2028, 2, 1), 'leap February held back inside the skew');
});

test('B3. 4h and 1d follow the same skew; a timeframe that is not offered gives null', () => {
  assert.equal(bar('4h', U(2027, 1, 1, 4, 0, 30)), U(2027, 1, 1, 4), '04:00:30 opens the 04:00 candle');
  assert.equal(bar('4h', U(2027, 1, 1, 4, 0, 2)), U(2027, 1, 1, 0), 'inside the skew: the candle before');
  assert.equal(bar('1d', U(2027, 1, 1, 0, 0, 30)), U(2027, 1, 1));
  assert.equal(bar('1d', U(2027, 1, 1, 0, 0, 2)), U(2026, 12, 31));
  assert.equal(bar('1h', U(2027, 1, 1, 1, 0, 30)), U(2027, 1, 1, 1));
  assert.equal(bar('2h', U(2027, 1, 1, 2, 0, 30)), U(2027, 1, 1, 2));
  assert.deepEqual([...DRAW_STRUCTURE_TFS], ['1h', '2h', '4h', '1d', '1w', '1M']);
  for (const tf of ['15m', '30m', '1m', '5m', '3d', '', '1W', '1D', '4H', 'garbage']) { assert.equal(drawStructureAvailable(tf), false, tf); assert.equal(bar(tf, U(2027, 1, 1, 12)), null, tf); }
});

test('B4. the route\'s own filter keeps exactly the closed candles of a weekly and a monthly window', () => {
  const keep = (tss: number[], tf: string, at: number) => tss.filter((t) => t < (bar(tf, at) as number));
  const weeks = [U(2026, 12, 14), U(2026, 12, 21), U(2026, 12, 28), U(2027, 1, 4)];
  assert.deepEqual(keep(weeks, '1w', U(2027, 1, 4, 0, 0, 30)), weeks.slice(0, 3), 'Monday 00:00:30: the new week is dropped, the week that just closed is kept');
  assert.deepEqual(keep(weeks, '1w', U(2027, 1, 4, 0, 0, 2)), weeks.slice(0, 2), 'inside the skew the week that just closed is held back');
  assert.deepEqual(keep(weeks, '1w', U(2027, 1, 1, 12)), weeks.slice(0, 2), 'Friday 1 Jan: the week of 28 Dec is still forming');
  const months = [U(2026, 11, 1), U(2026, 12, 1), U(2027, 1, 1), U(2027, 2, 1)];
  assert.deepEqual(keep(months, '1M', U(2027, 2, 1, 0, 0, 30)), months.slice(0, 3), 'the 1st 00:00:30: February is dropped, January kept');
  assert.deepEqual(keep(months, '1M', U(2027, 1, 1, 0, 0, 30)), months.slice(0, 2), 'the year change: January is dropped, December kept');
});

const candles = Array.from({ length: 10 }, (_, i) => ({ timestamp: 1_000 + i * 100, open: 1, high: 2, low: 0.5, close: 1.5 }));
const P = (index: number, price = 1) => ({ index, price });
const found = (over: Record<string, unknown> = {}) => ({ kind: 'double_top', dir: 'bearish', variant: null, finished: false, touches: 3, path: [P(1, 2), P(3, 1), P(5, 2)], lines: [{ role: 'neckline', a: P(1, 1), b: P(8, 1) }], levels: [{ dir: 'short', entry: 1, stop: 2, target: 0.5, breakIndex: 7 }], ...over }) as unknown as Parameters<typeof toDrawnShape>[0];

test('O1. toDrawnShape: timestamps of the array read; an index outside drops the shape', () => {
  const s = toDrawnShape(found(), candles);
  assert.ok(s, 'a good shape is drawn');
  assert.deepEqual(s.path.map((p) => p.timestamp), [1_100, 1_300, 1_500]); assert.deepEqual(s.path.map((p) => p.price), [2, 1, 2]);
  assert.deepEqual([s.lines[0].a.timestamp, s.lines[0].b.timestamp], [1_100, 1_800]);
  assert.equal(s.levels[0].breakTimestamp, 1_700); assert.equal(s.touches, 3); assert.equal(s.kind, 'double_top');
  for (const bad of [-1, 10, 1.5, NaN, Infinity]) {
    assert.equal(toDrawnShape(found({ path: [P(1, 2), P(bad, 1), P(5, 2)] }), candles), null, `path index ${bad}`);
    assert.equal(toDrawnShape(found({ lines: [{ role: 'neckline', a: P(1, 1), b: P(bad, 1) }] }), candles), null, `line end index ${bad}`);
    assert.equal(toDrawnShape(found({ lines: [{ role: 'neckline', a: P(bad, 1), b: P(8, 1) }] }), candles), null, `line start index ${bad}`);
  }
  assert.equal(toDrawnShape(found({ path: [P(1, NaN), P(3, 1), P(5, 2)] }), candles), null, 'a non-finite price');
  assert.equal(toDrawnShape(found({ lines: [{ role: 'neckline', a: P(1, 1), b: { index: 8, price: Infinity } }] }), candles), null, 'a non-finite line price');
  const out = toDrawnShape(found({ levels: [{ dir: 'short', entry: 1, stop: null, target: 0.5, breakIndex: 99 }] }), candles);
  assert.ok(out, 'a break index outside keeps the shape'); assert.equal(out.levels[0].breakTimestamp, null); assert.equal(out.levels[0].stop, null);
  assert.equal(toDrawnShape(found({ levels: [{ dir: 'short', entry: 1, stop: 2, target: 0.5, breakIndex: null }] }), candles)?.levels[0].breakTimestamp, null);
});

const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const ROUTE = code(readFileSync(new URL('../app/api/draw-structure/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
const CHART = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('R1. the route: no AI call, Pro only, 20 a minute per account, too few candles is a 200', () => {
  assert.ok(ROUTE.length > 500, 'CONTROL: the route was read');
  for (const word of ['xai', 'grok', 'aiEngine', 'aiUsage', 'incrementToolUsage', 'incrementUsageColumn', 'refund', 'cachedOwn', 'RateLimitError', 'api.x.ai']) assert.ok(!new RegExp(word, 'i').test(ROUTE), `the route mentions "${word}": it must make no AI call and spend or refund nothing`);
  assert.match(ROUTE, /requireProPlan\(token, authData\.user\.id,/, 'the Pro check is gone');
  assert.match(ROUTE, /const RATE_LIMIT = 20;/); assert.match(ROUTE, /const RATE_WINDOW_MS = 60_000;/);
  assert.match(ROUTE, /rateLimit\(`draw-structure:\$\{authData\.user\.id\}`, RATE_LIMIT, RATE_WINDOW_MS\)/, 'the limit is per account');
  assert.match(ROUTE, /\{ error: 'rate_limited', code: 'RATE_LIMIT' \}, \{ status: 429 \}/, 'the limited answer is 429');
  assert.match(ROUTE, /if \(read\.tooFew\) return NextResponse\.json\(\{ shapes: \[\], tooFew: true, coin, tf \}\);/, 'too few candles is a 200 with tooFew true and no shapes (no status given: 200)');
  assert.ok(ROUTE.indexOf('await requireProPlan(') < ROUTE.indexOf('rateLimit(') && ROUTE.indexOf('rateLimit(') < ROUTE.indexOf('findPatterns(parsed.candles, tf)'), 'order: Pro, limit, then the finder');
  assert.match(ROUTE, /out\.filter\(c => c\.timestamp < barOpen\)\.slice\(-WINDOW\)/, 'the forming candle is dropped and only the last WINDOW closed ones are read');
});

test('R2. the chart sends only the last 600 candles', () => {
  assert.match(CHART, /const candles = data0\.slice\(-600\)\.map\(d => \(\{/, 'the chart sends more (or fewer) than its last 600 candles');
});
