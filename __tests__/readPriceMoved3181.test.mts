/* QA: #3181, an old read says by how much the price has moved since it was asked for. The Arena page is not renderable here (no DOM renderer), so the pieces are sliced from our own checked-in
 * source (never input) and run, and the wiring is pinned by text. WHAT IT CANNOT PROVE: the rendered line on the page (the PR's own how-to-test stubs a read and the live price).
 *   M1  the notice rule, sliced from the JSX: 1.2% away shows "1.2", 0.5% away shows nothing, exactly 1% shows, a price BELOW the read's price counts the same as above, no read price (0) or no live price shows nothing
 *   M2  the threshold is 1 percent (the constant)
 *   M3  the read keeps the price when the request STARTED (priceAtStart), not where it ended, falling back to the end price only when no start price was known
 *   M4  the line is a status notice with a stable test id and the label key
 * Each cell has a control that feeds the old shape and expects red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../app/(main)/arena/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function moveOf(src: string): ((p0: number | undefined, currentPrice: number | null) => number) | null {
  const a = src.indexOf('const p0 = cacheEntry?.priceAtAnalysis ?? 0;');
  const b = src.indexOf('return move >= PRICE_MOVED_NOTICE_PCT', a);
  if (a < 0 || b < 0) return null;
  const run = new Function('cacheEntry', 'currentPrice', `${src.slice(a, b)} return move;`) as (c: unknown, n: number | null) => number;
  return (p0, currentPrice) => run(p0 === undefined ? undefined : { priceAtAnalysis: p0 }, currentPrice);
}
const thresholdOf = (src: string) => { const m = /const PRICE_MOVED_NOTICE_PCT = (\d+(?:\.\d+)?);/.exec(src); return m ? Number(m[1]) : null; };
const shows = (src: string, p0: number | undefined, now: number | null) => { const mv = moveOf(src); const th = thresholdOf(src); if (!mv || th == null) throw new Error('rule not found'); const m = mv(p0, now); return m >= th ? m.toFixed(1) : null; };

test('M1. the notice rule: 1.2% shows "1.2", 0.5% shows nothing, exactly 1% shows, below counts like above, missing prices show nothing', () => {
  assert.equal(shows(SRC, 100, 101.2), '1.2'); assert.equal(shows(SRC, 100, 100.5), null);
  assert.equal(shows(SRC, 100, 101), '1.0', 'exactly 1% must show'); assert.equal(shows(SRC, 100, 100.99), null);
  assert.equal(shows(SRC, 100, 98.8), '1.2', 'a fall counts like a rise'); assert.equal(shows(SRC, 100, 99.5), null);
  assert.equal(shows(SRC, 0, 105), null, 'no read price'); assert.equal(shows(SRC, undefined, 105), null, 'no stored read');
  assert.equal(shows(SRC, 100, null), null, 'no live price'); assert.equal(shows(SRC, 100, 0), null, 'a zero live price');
  assert.equal(shows(SRC, 64000, 64640), '1.0'); assert.equal(shows(SRC, 0.0123, 0.0125), '1.6');
});

test('M2-M4. threshold 1 percent, the price kept is the one when the request started, and the line is a status notice with its key', () => {
  assert.equal(thresholdOf(SRC), 1, 'the notice threshold is not 1%');
  assert.ok(/const priceAtStart = store\.coins\[selectedCoin\]\?\.price \?\? 0;/.test(SRC), 'the start price is not taken from the store when the request starts');
  assert.ok(/priceAtAnalysis: priceAtStart > 0 \? priceAtStart : priceNow/.test(SRC), 'the read keeps the END price (a Deep read moves up to 200 s unnoticed)');
  assert.ok(/<div className="arena-override-notice" role="status" data-testid="read-price-moved">\{t\('ARENA_READ_PRICE_MOVED', \{ pct: move\.toFixed\(1\) \}\)\}<\/div>/.test(SRC), 'the notice markup changed');
});

test('controls: the old shapes are flagged', () => {
  const swap = (a: string, b: string) => { const s = SRC.replace(a, () => b); assert.notEqual(s, SRC, `CONTROL: ${a.slice(0, 40)} matched nothing`); return s; };
  assert.notEqual(shows(swap('const PRICE_MOVED_NOTICE_PCT = 1;', 'const PRICE_MOVED_NOTICE_PCT = 2;'), 100, 101.2), '1.2', 'a 2% threshold still showed 1.2');
  assert.equal(thresholdOf(swap('const PRICE_MOVED_NOTICE_PCT = 1;', 'const PRICE_MOVED_NOTICE_PCT = 2;')), 2);
  assert.equal(shows(swap('Math.abs(currentPrice - p0) / p0', '(currentPrice - p0) / p0'), 100, 98.8), null, 'a signed move hides a fall');
  assert.ok(!/priceAtAnalysis: priceAtStart > 0/.test(swap('priceAtAnalysis: priceAtStart > 0 ? priceAtStart : priceNow', 'priceAtAnalysis: priceNow')), 'the end-price shape was not flagged');
});
