/* QA, bug list row 65 (#3614): the whale feed's "last hour" window after a break in the feed. markLive(lastFrameAt) is cut out of components/WhaleTradesFeed.tsx and run with stand-ins for its refs and clock; nothing is sent.
 *   W1  a laptop that slept: the socket is dropped on resume WITHOUT its close handler, so no close event is ever seen. The break is read from the last frame received: a last frame 10 minutes ago starts the window again, and the totals are rebuilt from nothing
 *   W2  a failed connection that comes back after three minutes: same
 *   W3  a break of 30 seconds keeps the window (the covered time and the trades stay)
 *   W4  the first open (no frame before it) starts the window once and keeps it on a later open inside two minutes
 *   W5  source shape: BOTH open handlers read the old last-frame time BEFORE overwriting it and hand it to markLive (a handler that overwrote it first would always see a break of zero)
 * NOT unit-testable here: the real socket, the real sleep, the picture of the labels (a browser check on the merged head). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/WhaleTradesFeed.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let i = m!.index + m![0].length - 1, d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
const markLiveSrc = strip(cut(SRC, /function markLive\(lastFrameAt: number \| null\) \{/));
/* the limit is written as `2 * 60_000` in the component: read the two factors and multiply them (no eval) */
const factors = /const FEED_BREAK_RESET_MS = (\d+) \* ([\d_]+);/.exec(SRC); const resetMs = factors ? Number(factors[1]) * Number(factors[2].replace(/_/g, '')) : NaN;

type Trade = { ts: number; usd: number; side: 'BUY' | 'SELL' };
function world(now: number) {
  const liveSinceRef = { current: null as number | null }; const historyRef = { current: [{ ts: now - 5 * 60_000, usd: 1_000_000, side: 'BUY' }] as Trade[] }; const rebuilt: Trade[][] = [];
  const scope = { FEED_BREAK_RESET_MS: resetMs, liveSinceRef, historyRef, rebuildStats: (h: Trade[]) => { rebuilt.push([...h]); }, Date: { now: () => now } };
  /* the source cut out above is this repository's own component text, never user input */
  const markLive = new Function('scope', `with (scope) { ${markLiveSrc}\nreturn markLive; }`)(scope) as (lastFrameAt: number | null) => void;
  return { markLive, liveSinceRef, historyRef, rebuilt };
}
const NOW = 1_900_000_000_000;

test('W0. CONTROL: the break limit is two minutes and markLive was found', () => {
  assert.equal(resetMs, 120_000, 'the limit the PR names is two minutes'); assert.ok(markLiveSrc.includes('lastFrameAt'));
});
test('W1. a laptop that slept (no close event): the last frame was 10 minutes ago, the window starts again and the totals are rebuilt empty', () => {
  const w = world(NOW); w.liveSinceRef.current = NOW - 40 * 60_000;
  w.markLive(NOW - 10 * 60_000);
  assert.equal(w.liveSinceRef.current, NOW, 'the covered time did not start again at the moment the feed came back');
  assert.deepEqual(w.historyRef.current, [], 'the trades from before the gap are still counted');
  assert.equal(w.rebuilt.length, 1, 'the totals were not rebuilt'); assert.deepEqual(w.rebuilt[0], []);
});
test('W2. a failed connection that comes back after three minutes starts the window again', () => {
  const w = world(NOW); w.liveSinceRef.current = NOW - 30 * 60_000;
  w.markLive(NOW - 3 * 60_000);
  assert.equal(w.liveSinceRef.current, NOW); assert.deepEqual(w.historyRef.current, []);
});
test('W3. a break of 30 seconds keeps the window: the covered time and the trades stay', () => {
  const w = world(NOW); w.liveSinceRef.current = NOW - 25 * 60_000; const before = [...w.historyRef.current];
  w.markLive(NOW - 30_000);
  assert.equal(w.liveSinceRef.current, NOW - 25 * 60_000, 'a short break moved the covered time'); assert.deepEqual(w.historyRef.current, before, 'a short break dropped trades'); assert.equal(w.rebuilt.length, 0);
});
test('W4. the first open starts the window once; a later open within two minutes keeps it', () => {
  const w = world(NOW);
  w.markLive(null); assert.equal(w.liveSinceRef.current, NOW, 'the first open did not start the window');
  const t0 = w.liveSinceRef.current; const w2 = world(NOW + 60_000); w2.liveSinceRef.current = t0; w2.markLive(NOW + 30_000);
  assert.equal(w2.liveSinceRef.current, t0, 'a later open inside two minutes moved the start');
});
test('W5. both open handlers read the old last-frame time before overwriting it and give it to markLive', () => {
  const reads = [...SRC.matchAll(/const lastFrameAt = lastMsgAt;\s*\n\s*lastMsgAt = Date\.now\(\);/g)].length;
  const calls = [...SRC.matchAll(/markLive\(lastFrameAt\)/g)].length;
  assert.equal(reads, 2, `the two open handlers (Binance and Bybit) must each read lastMsgAt before overwriting it (found ${reads})`);
  assert.equal(calls, 2, `both open handlers must hand it to markLive (found ${calls})`);
  assert.ok(!/downSinceRef|markDown/.test(SRC), 'the close-event bookkeeping (downSinceRef, markDown) is still there: a break seen only through a close event is zero after a sleep');
});
