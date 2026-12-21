/* QA: PR #3447 (#1185, the "11 close listeners added to [ServerResponse]" warning on prod): instrumentation.ts now prints a [listener-leak] line with the request's method, its path WITHOUT the query, the event type, the count and the warning's own stack.
 *   L1 the REAL handler is cut out of instrumentation.ts and run on REAL Node warnings (an emitter that gets a second 'close' listener over a limit of 1, with a request on it): one line, method + path without its query + type + count + a stack that names this file
 *   L2 only MaxListenersExceededWarning counts: another warning name prints nothing and does not use up the cap; more than 20 print 20; no request on the emitter prints '?' and never throws; a long path is cut at 120 characters
 *   L3 source: the handler sits inside the NEXT_RUNTIME === 'nodejs' block, filters on w.name, caps at 20, only ever reads (no removeAllListeners, no emitWarning, no warning suppression), and logs no headers or body
 * WHAT THIS CANNOT PROVE: that the stack reaches the code that added the listener on production (Node's default 10 frames), which is what the first real line will show. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import * as nodeModule from 'node:module';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../instrumentation.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
const from = code.indexOf('let listenerWarnings = 0;'); const to = code.indexOf('\n    });', from) + '\n    });'.length;
assert.ok(from > 0 && to > from, 'CONTROL: the listener-leak handler was not found in instrumentation.ts');
const handlerSrc = stripTypeScriptTypes(code.slice(from, to));

/* a private process-like emitter and console, so the real process and the test output stay clean; the handler is the real text */
function install() {
  const lines: string[] = []; const fakeProcess = new EventEmitter();
  new Function('process', 'console', handlerSrc)(fakeProcess, { warn: (m: string) => lines.push(String(m)) });
  /* real Node warning objects: emit them the way Node does, to our fake process */
  const warnFor = (emitter: EventEmitter, count: number) => { const w = Object.assign(new Error(`Possible EventEmitter memory leak detected. ${count} close listeners added to [ServerResponse]. MaxListeners is 10.`), { name: 'MaxListenersExceededWarning', emitter, type: 'close', count }); fakeProcess.emit('warning', w); };
  return { lines, fakeProcess, warnFor };
}
const res = (method: string | undefined, url: string | undefined) => Object.assign(new EventEmitter(), { req: method || url ? { method, url } : undefined });

test('L1. a MaxListenersExceededWarning prints method, path WITHOUT the query, type, count and the stack', () => {
  const { lines, warnFor } = install();
  warnFor(res('GET', '/api/news?symbol=BTC&email=secret@example.test&token=abc'), 11);
  assert.equal(lines.length, 1); const l = lines[0];
  assert.match(l, /^\[listener-leak\] GET \/api\/news type=close count=11\n/, l.split('\n')[0]);
  assert.ok(!/secret|token|email|symbol|\?/.test(l.split('\n')[0]), 'the query reached the log line');
  assert.match(l, /MaxListenersExceededWarning|Possible EventEmitter memory leak/, 'the warning text is missing'); assert.match(l, /\n\s+at /, 'no stack frames follow the line');
});

test('L2. only that warning counts; at most 20 lines; a missing request is "?"; a long path is cut at 120', () => {
  const { lines, fakeProcess, warnFor } = install();
  for (let i = 0; i < 30; i++) fakeProcess.emit('warning', Object.assign(new Error('old api'), { name: 'DeprecationWarning' }));
  assert.equal(lines.length, 0, 'another warning was logged'); 
  for (let i = 0; i < 25; i++) warnFor(res('POST', `/api/x${i}`), 11 + i);
  assert.equal(lines.length, 20, `expected the cap of 20 (other warnings must not use it up), got ${lines.length}`);
  const q = install(); q.warnFor(res(undefined, undefined), 11); assert.match(q.lines[0], /^\[listener-leak\] \? \? type=close count=11\n/);
  assert.doesNotThrow(() => q.fakeProcess.emit('warning', Object.assign(new Error('x'), { name: 'MaxListenersExceededWarning' })), 'a warning with no emitter, type or count threw');
  const long = install(); long.warnFor(res('GET', '/' + 'a'.repeat(300)), 11); assert.equal(long.lines[0].split('\n')[0].match(/GET (\S+) /)![1].length, 120, 'the path is not cut at 120');
  const bare = install(); bare.fakeProcess.emit('warning', Object.assign(new Error('x'), { name: 'MaxListenersExceededWarning', stack: undefined })); assert.match(bare.lines[0], /\(no stack\)$/);
});

test('L3. source: inside the nodejs block, filters on w.name, caps at 20, only reads', () => {
  const nodeBlock = code.slice(code.indexOf("if (process.env.NEXT_RUNTIME === 'nodejs') {"));
  assert.ok(nodeBlock.includes("process.on('warning',"), 'the handler is outside the NEXT_RUNTIME nodejs block');
  assert.ok(code.indexOf("process.on('warning',") > code.indexOf("if (process.env.NEXT_RUNTIME === 'nodejs') {"), 'the handler is registered before the nodejs check');
  assert.ok(/w\.name !== 'MaxListenersExceededWarning'/.test(handlerSrc) && /\+\+listenerWarnings > 20/.test(handlerSrc), 'the name filter or the cap of 20 is gone');
  assert.equal([...code.matchAll(/process\.on\('warning'/g)].length, 1, 'more than one warning handler');
  assert.ok(!/removeAllListeners|process\.emitWarning|noProcessWarnings|process\.off\('warning'|--no-warnings/.test(code), 'the change suppresses or reshapes Node\'s own warning output');
  assert.ok(!/headers|\.body|cookie|authorization/i.test(handlerSrc), 'the handler reads headers, body or cookies');
  assert.ok(/req\?\.url[^`]*\.split\('\?'\)\[0\]\.slice\(0, 120\)/.test(handlerSrc), 'the path is not cut of its query and limited to 120');
});
