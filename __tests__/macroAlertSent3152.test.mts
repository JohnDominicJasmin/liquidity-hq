/* QA: PR #3152 (hunt D7): who was already sent a macro event is kept in the database, sends are batched and stop in time.
 * R1-R3 run the real helpers; S1 pins the order inside the route from source. WHAT THIS CANNOT PROVE: a real run with a database and Telegram, or the 18 s guard under load. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pendingChats, pruneSent, MACRO_SENT_TTL_MS } from '../lib/macroAlertSent.ts';

const ROUTE = readFileSync(new URL('../app/api/macro-alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('R1. only the chats not yet reached are owed a message', () => {
  assert.deepEqual(pendingChats(undefined, ['1', '2']), ['1', '2']);
  assert.deepEqual(pendingChats({ at: 0, chats: ['1'] }, ['1', '2', '3']), ['2', '3']);
  assert.deepEqual(pendingChats({ at: 0, chats: ['1', '2'] }, ['1', '2']), []);
});

test('R2. entries older than four hours are dropped, younger ones kept', () => {
  const now = 10 * MACRO_SENT_TTL_MS;
  assert.equal(MACRO_SENT_TTL_MS, 4 * 60 * 60 * 1000);
  const out = pruneSent({ old: { at: now - MACRO_SENT_TTL_MS - 1, chats: ['1'] }, edge: { at: now - MACRO_SENT_TTL_MS, chats: ['2'] }, fresh: { at: now, chats: ['3', 4] } }, now);
  assert.deepEqual(Object.keys(out).sort(), ['edge', 'fresh']);
  assert.deepEqual(out.fresh.chats, ['3'], 'a non-string chat survived');
});

test('R3. a damaged record is dropped, not trusted', () => {
  for (const bad of [null, 'x', 5, [], { a: null }, { a: { at: 'now', chats: [] } }, { a: { at: 1 } }]) assert.deepEqual(pruneSent(bad, 1), {}, JSON.stringify(bad));
});

test('S1. the route claims before it sends, releases what failed or was not reached, and stops starting batches at 18 s', () => {
  const at = (s: string) => { const i = ROUTE.indexOf(s); assert.ok(i >= 0, `not found: ${s}`); return i; };
  const claim = at('entry.chats.push(...todo);'), saved = ROUTE.indexOf('await persist();', claim), send = at('await Promise.all(part.map(');
  assert.ok(claim < saved && saved < send, 'a message goes out before the claim is saved');
  const release = at('const release = new Set([...failed, ...todo.slice(i)]);');
  assert.ok(send < release, 'release comes before the send');
  assert.ok(ROUTE.indexOf('await persist();', release) > release, 'the release is never saved');
  at('const SEND_DEADLINE_MS = 18_000;');
  assert.match(ROUTE, /if \(Date\.now\(\) - startedAt > SEND_DEADLINE_MS\) \{ cutShort = true; break; \}/);
});
