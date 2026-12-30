/* QA: PR #3457 (owner, 2026-12-21: "the Arena lags, FPS dropping"). The price socket delivers about 50 ticker messages a second and each one was one store write and one React commit of the whole tree; the chat
 * button's window listener was also removed and added again on every store change. Now the ticks are merged per coin and written ONCE every 250 ms through updateCoins, and the chat listener is added once.
 *
 * THE REAL CODE RUNS: queueTick (with its buffer and its timer) is cut OUT of components/MarketProvider.tsx and run with stand-ins for the React hooks, updateCoins and the timer. The rest are readings of the
 * source around it, each tied to what the fix says.
 *   T1 two ticks for one coin merge, the newest value of each field wins, a figure that could not be read (NaN, Infinity) leaves the last good one; two coins go out in ONE updateCoins call
 *   T2 nothing is written before 250 ms; one write at 250 ms; a tick after that starts a new 250 ms window (not a second write per tick, not a dead timer)
 *   T3 the ticker's onmessage calls queueTick, not updateCoin, and queueTick is in the socket effect's dependency list
 *   T4 the buffer is dropped when the provider unmounts (the timer is cleared)
 *   T5 GrokChat: the grok-chat effect has an EMPTY dependency list, its handler calls the latest sendMsg through a ref, and the ref is refreshed every render
 * WHAT THIS CANNOT PROVE: the frame rate itself (the runner probe measures that) or that a price on screen is never older than 250 ms in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const mp = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const gc = readFileSync(new URL('../components/GrokChat.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const from = mp.indexOf('const tickBufRef = useRef');
const endMark = '}, [updateCoins]);';
const to = mp.indexOf(endMark, from) + endMark.length;
assert.ok(from > 0 && to > from + 100, 'CONTROL: the tick buffer code was not found in components/MarketProvider.tsx');
const body = stripTypeScriptTypes(mp.slice(from, to));

type Patch = Record<string, number>;
function world() {
  const writes: Array<Record<string, Patch>> = []; const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  const make = new Function('useRef', 'useCallback', 'updateCoins', 'setTimeout', 'clearTimeout', `${body}\nreturn { queueTick, tickBufRef, tickTimerRef };`) as (...a: unknown[]) => {
    queueTick: (id: string, p: Patch) => void; tickBufRef: { current: Record<string, Patch> }; tickTimerRef: { current: unknown };
  };
  const api = make(
    (v: unknown) => ({ current: v }), (f: unknown) => f, (b: Record<string, Patch>) => { writes.push(JSON.parse(JSON.stringify(b))); },
    (fn: () => void, ms: number) => { const t = { fn, ms, live: true }; timers.push(t); return t; }, (t: { live: boolean }) => { if (t) t.live = false; },
  );
  const fire = () => { const t = timers.find((x) => x.live); if (t) { t.live = false; t.fn(); } return !!t; };
  return { ...api, writes, timers, fire };
}

test('T1 ticks merge per coin, the newest value wins, an unreadable figure keeps the last good one, one write carries every coin', () => {
  const w = world();
  w.queueTick('btc', { price: 100, change: 1, high: 110, low: 90 });
  w.queueTick('btc', { price: 101, change: Number.NaN, high: 111, low: Number.POSITIVE_INFINITY });
  w.queueTick('eth', { price: 5, change: 0.5, high: 6, low: 4 });
  w.queueTick('btc', { price: 102, change: 2, high: 111, low: 89 });
  assert.equal(w.fire(), true, 'a write was scheduled');
  assert.equal(w.writes.length, 1, 'exactly one store write for four ticks and two coins');
  assert.deepEqual(w.writes[0].btc, { price: 102, change: 2, high: 111, low: 89 }, 'btc: the newest value of each field');
  assert.deepEqual(w.writes[0].eth, { price: 5, change: 0.5, high: 6, low: 4 }, 'eth rides in the same write');
});

test('T1b NaN / Infinity never reach the write; the earlier good value stays', () => {
  const w = world();
  w.queueTick('btc', { price: 100, change: 1, high: 110, low: 90 });
  w.queueTick('btc', { price: Number.NaN, change: Number.NaN, high: Number.NaN, low: Number.NaN });
  w.fire();
  assert.deepEqual(w.writes[0].btc, { price: 100, change: 1, high: 110, low: 90 }, 'the unreadable tick changed nothing');
});

test('T2 nothing before 250 ms, one write at 250 ms, then a new window', () => {
  const w = world();
  w.queueTick('btc', { price: 1 }); w.queueTick('btc', { price: 2 }); w.queueTick('eth', { price: 3 });
  assert.equal(w.timers.length, 1, 'one timer for all the ticks of a window, not one per tick');
  assert.equal(w.timers[0].ms, 250, 'the window is 250 ms');
  assert.equal(w.writes.length, 0, 'no write before the timer fires');
  w.fire();
  assert.equal(w.writes.length, 1);
  assert.equal(w.tickTimerRef.current, null, 'the timer slot is free again');
  assert.deepEqual(w.tickBufRef.current, {}, 'the buffer is empty after the write');
  w.queueTick('btc', { price: 4 });
  assert.equal(w.timers.length, 2, 'a tick after the write starts a new window');
  w.fire();
  assert.equal(w.writes.length, 2);
  assert.deepEqual(w.writes[1], { btc: { price: 4 } }, 'the second write carries only the second window');
});

const sock = (() => { const a = mp.indexOf('ws.onmessage = (e) => {'); const b = mp.indexOf('ws.onclose = () => {', a); assert.ok(a > 0 && b > a, 'CONTROL: the ticker socket handler was not found'); return mp.slice(a, b); })();

test('T3 the ticker handler calls queueTick, not updateCoin, and the effect lists queueTick', () => {
  assert.match(sock, /queueTick\(id, \{/, 'the handler queues the tick');
  assert.doesNotMatch(sock, /updateCoin\(/, 'the handler no longer writes one coin per message');
  assert.match(mp, /\}, \[restPoll, updateCoin, queueTick\]\);/, 'the socket callback depends on queueTick');
});

test('T4 the timer is cleared when the provider unmounts', () => {
  assert.match(mp, /useEffect\(\(\) => \(\) => \{ if \(tickTimerRef\.current !== null\) \{ clearTimeout\(tickTimerRef\.current\); tickTimerRef\.current = null; \} \}, \[\]\);/);
});

test('T5 GrokChat: listener added once, handler reads the latest sendMsg through a ref', () => {
  const a = gc.indexOf("window.addEventListener('grok-chat', handler);"); assert.ok(a > 0, 'CONTROL: the grok-chat listener was not found');
  const effStart = gc.lastIndexOf('useEffect(() => {', a);
  const effEnd = gc.indexOf("return () => window.removeEventListener('grok-chat', handler);", a);
  const tail = gc.slice(effEnd, effEnd + 160);
  assert.match(tail, /\}, \[\]\);/, 'the effect has an empty dependency list: it runs once');
  const eff = gc.slice(effStart, effEnd);
  assert.match(eff, /sendMsgRef\.current\(prompt, evCoin, undefined, ev\.detail\.origin === 'news' \? 'news' : 'own'\)/, 'the handler calls the latest sendMsg through the ref');
  assert.doesNotMatch(eff, /[^.\w]sendMsg\(/, 'the handler does not close over sendMsg itself');
  assert.match(gc, /const sendMsgRef = useRef\(sendMsg\);\n\s*useEffect\(\(\) => \{ sendMsgRef\.current = sendMsg; \}\);/, 'the ref is refreshed after every render');
});
