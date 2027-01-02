/* A SHORTER HELD SET IS NOT THE WHOLE HISTORY (Dev's branch fix/chart-live-dot-and-short-history, PM 2 Jan 2027: "a strategy never says 'needs 601, has 498' from a shortened answer").
 * app/api/market/klines/route.ts answers a closed-candle read from the server's held set (lib/ribbonCandles.ts getClosedCandles) only when that set is the whole of what was asked: it holds `historyEnded` (the venue has no older candle) or at least min(limit, LONG_SET_LIMIT - 1) - 2 candles (two of give: right after a close the set may hold one fewer). A shorter set with history NOT ended is what the held short answer looks like after a refused longer read: the read goes on to the venue path instead.
 *   K1  THE RULE'S TEXT IS THE ROUTE'S: the `whole` expression in the route is compared, whitespace removed, with the rule run below (so the route changing turns this red instead of a stale copy passing)
 *   K2  THE TABLE: 498 held of 601 asked, history not ended -> NOT whole (the fault: it said "needs 601, has 498"); the same with history ended -> whole (a young coin really has 498); 599 held of 601 -> whole (two of give); 598 -> not; a request above the set's own cap (LONG_SET_LIMIT, 1500) is judged against the cap less one; an empty set is not whole
 *   K3  THE CAP IS READ FROM THE SOURCE: LONG_SET_LIMIT is read from lib/ribbonCandles.ts, not typed here
 * What this cannot prove: the route run end to end against a refused longer read (the held set and the venue are private to the server); the shape of the fallback path. The live proof: a strategy that needs 600+ candles on a coin with 1000+ history opens without "needs N, has M" after a venue refuses the long read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const route = src('app/api/market/klines/route.ts'), ribbon = src('lib/ribbonCandles.ts');
const LONG_SET_LIMIT = Number(/export const LONG_SET_LIMIT = (\d+);/.exec(ribbon)?.[1]);
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
const MIRROR = '!!set && (set.historyEnded || set.candles.length >= Math.min(limitRaw, LONG_SET_LIMIT - 1) - 2)';
const whole = (set: { historyEnded: boolean; candles: unknown[] } | null, limitRaw: number) => !!set && (set.historyEnded || set.candles.length >= Math.min(limitRaw, LONG_SET_LIMIT - 1) - 2);
const held = (n: number, historyEnded: boolean) => ({ historyEnded, candles: new Array(n).fill(0) });

test('K3. the cap is read from the source', () => { assert.ok(Number.isInteger(LONG_SET_LIMIT) && LONG_SET_LIMIT > 600, `CONTROL: LONG_SET_LIMIT read as ${LONG_SET_LIMIT}`); });
test('K1. the route\'s `whole` expression is the rule tested here, and the route uses it', () => {
  const m = /const whole = ([^;]+);/.exec(route); assert.ok(m, 'CONTROL: `const whole = ...;` found in the route'); assert.equal(norm(m![1]), MIRROR);
  assert.match(route, /if \(set && whole\) \{/, 'the held set answers only when it is whole'); assert.ok(route.replace(/\\s+/g, '').includes("getClosedCandles({coin:setCoin,tf:intervalasEMASignalTF,limit:Math.min(limitRaw+1,LONG_SET_LIMIT),caller:'visitor'})"),  'the set is asked for one more than the limit, capped');
});
test('K2. the table: a shorter held set with history not ended is not the whole history', () => {
  assert.equal(whole(held(498, false), 601), false, '498 held of 601 asked, history not ended: NOT whole (the fault: "needs 601, has 498")');
  assert.equal(whole(held(498, true), 601), true, 'the same short set with the history ended is the whole history of a young coin');
  assert.equal(whole(held(599, false), 601), true, '599 of 601: two of give'); assert.equal(whole(held(598, false), 601), false, '598 of 601 is short by more than two');
  assert.equal(whole(held(601, false), 601), true, 'all of it'); assert.equal(whole(held(0, false), 601), false, 'an empty set is not whole'); assert.equal(whole(null, 601), false, 'no set at all');
  const cap = LONG_SET_LIMIT; assert.equal(whole(held(cap - 3, false), cap + 400), true, 'a request above the cap: the set of cap - 3 (one less than the cap, less two) is the most there is'); assert.equal(whole(held(cap - 4, false), cap + 400), false);
  assert.equal(whole(held(1, false), 3), true, 'a tiny read is judged the same way'); assert.equal(whole(held(0, true), 3), true, 'an empty set whose history has ended (a coin with no candles) is answered as it is');
});
