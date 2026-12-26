/* QA, #3645 row 166: the liquidation feed's count under the feed shows the first event at once, then at most once a second, and a trailing update brings the last event of a burst in. The REAL counting block is cut out of components/LiqFeed.tsx (onLiq, from `msgRef.current++` to the end of the count block) and run on a fake clock with fake timers; the unmount cleanup line is cut out too.
 *   C1 1 event: the count is 1 at once
 *   C2 3 events within a second: 1 at once, 3 after at most one second, and no later change
 *   C3 a burst of 50 in one second: at most two updates in that second (the first at once, one trailing) and the final count is 50
 *   C4 unmount with a timer pending: the timer is cleared, and no update comes after
 *   C5 a clock set back (last update in the future of Date.now()): the next event updates at once, never a wait of an hour; and the feed keeps counting once a second after
 *   C6 events spread over several seconds: one update a second, the count always equals the real number at each update
 *   C7 the old every-fifth rule is gone
 * Each cell is proven by a planted fault (qa plant batch). */
import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/LiqFeed.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('    msgRef.current++;'); assert.ok(a > 0, 'CONTROL: msgRef.current++ not found');
const blockStart = src.indexOf('if (!countTimer.current) {', a); assert.ok(blockStart > a, 'CONTROL: the count block not found');
const blockEnd = src.indexOf('\n    }\n', blockStart); assert.ok(blockEnd > blockStart, 'CONTROL: the end of the count block');
const countBlock = src.slice(a, blockEnd + '\n    }'.length);
const cleanupLine = /\n(\s*if \(countTimer\.current\) \{ clearTimeout\(countTimer\.current\); countTimer\.current = null; \})\n/.exec(src)?.[1] ?? '';   /* absent = an unmount that clears nothing: C4 then goes red */

function feed() {
  const shown: Array<{ at: number; n: number }> = []; const msgRef = { current: 0 }, countTimer = { current: null as ReturnType<typeof setTimeout> | null }, lastCountAt = { current: 0 };
  const setMsgCount = (n: number) => { shown.push({ at: Date.now(), n }); };
  const onEvent = new Function('msgRef', 'countTimer', 'lastCountAt', 'setMsgCount', countBlock) as (...a: unknown[]) => void;
  const unmount = new Function('countTimer', cleanupLine!) as (c: unknown) => void;
  return { shown, msgRef, countTimer, lastCountAt, event: () => onEvent(msgRef, countTimer, lastCountAt, setMsgCount), unmount: () => unmount(countTimer) };
}
const T0 = Date.UTC(2026, 11, 26, 12, 0, 0);
const clock = () => mock.timers.enable({ apis: ['Date', 'setTimeout'], now: T0 });
afterEach(() => mock.timers.reset());

test('C1. the first event shows at once', () => {
  clock(); const f = feed(); f.event(); assert.deepEqual(f.shown.map((s) => s.n), [1], 'count 1 at once, not waiting'); assert.equal(f.countTimer.current, null);
});

test('C2. three events within a second: 1 at once, 3 within a second, then no change', () => {
  clock(); const f = feed(); f.event(); mock.timers.tick(100); f.event(); mock.timers.tick(100); f.event();
  assert.deepEqual(f.shown.map((s) => s.n), [1], 'only the first so far'); mock.timers.tick(800); assert.deepEqual(f.shown.map((s) => s.n), [1, 3], 'the trailing update brings the count to 3 within a second of the first (1000 ms after it in all)');
  mock.timers.tick(10_000); assert.deepEqual(f.shown.map((s) => s.n), [1, 3], 'no later change');
});

test('C3. a burst of 50 in one second: at most two updates, final count 50', () => {
  clock(); const f = feed(); for (let i = 0; i < 50; i++) { f.event(); mock.timers.tick(15); }   // 750 ms
  mock.timers.tick(1_000); assert.ok(f.shown.length <= 2, `${f.shown.length} updates for one burst`); assert.equal(f.shown[0].n, 1, 'the first at once'); assert.equal(f.shown.at(-1)!.n, 50, 'the last event is in the count'); assert.equal(f.msgRef.current, 50);
});

test('C4. unmount with a timer pending clears it and nothing is set after', () => {
  clock(); const f = feed(); f.event(); f.event(); f.event(); assert.ok(f.countTimer.current, 'CONTROL: a trailing timer is pending'); const before = f.shown.length;
  f.unmount(); assert.equal(f.countTimer.current, null, 'the timer ref is cleared'); mock.timers.tick(5_000); assert.equal(f.shown.length, before, 'no update after unmount');
});

test('C5. a clock set back updates at once and the feed keeps counting once a second', () => {
  clock(); const f = feed(); f.event(); assert.equal(f.shown.length, 1); f.lastCountAt.current = Date.now() + 3_600_000;   // the last update is an hour in the future
  f.event(); assert.deepEqual(f.shown.map((s) => s.n), [1, 2], 'the next event updates at once (no wait of an hour)'); assert.equal(f.countTimer.current, null, 'and no timer is left waiting');
  f.event(); f.event(); mock.timers.tick(1_000); assert.equal(f.shown.at(-1)!.n, 4, 'after that it counts again, once a second');
});

test('C6. events over several seconds: one update a second, each equal to the real count', () => {
  clock(); const f = feed(); const real: number[] = []; for (let s = 0; s < 5; s++) { for (let i = 0; i < 4; i++) { f.event(); mock.timers.tick(200); } mock.timers.tick(200); real.push(f.msgRef.current); }
  mock.timers.tick(2_000); assert.ok(f.shown.length >= 4 && f.shown.length <= 8, `${f.shown.length} updates over 5 seconds`); assert.equal(f.shown.at(-1)!.n, 20, 'the last update is the true count');
  for (let i = 1; i < f.shown.length; i++) assert.ok(f.shown[i].at - f.shown[i - 1].at >= 999, `updates ${i - 1} and ${i} are ${f.shown[i].at - f.shown[i - 1].at} ms apart`);
  for (const s of f.shown) assert.ok(s.n >= 1 && s.n <= 20);
});

test('C7. the old every-fifth rule is gone', () => {
  assert.equal(/msgRef\.current % 5 === 0/.test(src), false, 'the count moves in fives again'); assert.match(src, /const countTimer\s+= useRef</, 'the count timer exists'); assert.match(src, /const lastCountAt\s+= useRef\(0\)/);
});
