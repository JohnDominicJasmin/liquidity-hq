/* QA: PR #3226 (first-hour bug hunt): a checklist tick that could not be saved is tried again once by itself and, if that fails too, kept in this browser (per account) and sent again on the next load. components/OnboardingProvider.tsx.
 * K1-K2 run the REAL readPending / writePending (cut out of the component) against a stand-in localStorage; K3-K5 pin the rules around them in the source.
 * WHAT THIS CANNOT PROVE: the provider in a browser, the 2-second wait on a real clock, or the database write (a browser cell with the write blocked). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../components/OnboardingProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = SRC.indexOf('const PENDING_KEY'); const to = SRC.indexOf('\n}\n', SRC.indexOf('function writePending')) + 3;
assert.ok(from > 0 && to > from, 'CONTROL: the pending helpers were not found');
const snippet = SRC.slice(from, to);
const DB_COL_KEYS = ['tg_test', 'price_alert', 'journal_entry'];
function load(store: Record<string, string>, blocked = false) {
  const ls = { getItem: (k: string) => { if (blocked) throw new Error('blocked'); return k in store ? store[k] : null; }, setItem: (k: string, v: string) => { if (blocked) throw new Error('blocked'); store[k] = v; }, removeItem: (k: string) => { if (blocked) throw new Error('blocked'); delete store[k]; } };
  /* the snippet has only a few type annotations; they are removed by hand so this runs on any Node */
  const js = snippet.split(': OnboardingKey[]').join('').split('(k): k is OnboardingKey').join('(k)').split('userId: string').join('userId').split('keys: OnboardingKey[]').join('keys').split('): void').join(')').split(' k in DB_COL').join(' DB_COL_KEYS.includes(k)');
  return new Function('localStorage', 'DB_COL_KEYS', js + '\nreturn { readPending, writePending, PENDING_KEY };')(ls, DB_COL_KEYS) as { readPending: (u: string) => string[]; writePending: (u: string, k: string[]) => void; PENDING_KEY: string };
}

test('K1. a pending tick is kept per account under lhq_onb_pending_v1:<id>, once each, and writing none removes the entry', () => {
  const store: Record<string, string> = {}; const p = load(store);
  assert.equal(p.PENDING_KEY, 'lhq_onb_pending_v1');
  p.writePending('u1', ['tg_test', 'tg_test', 'price_alert']); assert.deepEqual(JSON.parse(store['lhq_onb_pending_v1:u1']), ['tg_test', 'price_alert']);
  assert.deepEqual(p.readPending('u1'), ['tg_test', 'price_alert']); assert.deepEqual(p.readPending('u2'), [], 'another account sees this one\'s ticks');
  p.writePending('u1', []); assert.ok(!('lhq_onb_pending_v1:u1' in store), 'an empty list leaves an entry behind');
});
test('K2. a damaged, foreign or blocked store reads as nothing and never throws; unknown keys are dropped', () => {
  const store: Record<string, string> = { 'lhq_onb_pending_v1:u1': 'not json', 'lhq_onb_pending_v1:u2': '{"a":1}', 'lhq_onb_pending_v1:u3': JSON.stringify(['tg_test', 'nonsense', 7, null]) };
  const p = load(store); assert.deepEqual(p.readPending('u1'), []); assert.deepEqual(p.readPending('u2'), []); assert.deepEqual(p.readPending('u3'), ['tg_test']);
  const b = load({}, true); assert.deepEqual(b.readPending('u1'), []); assert.doesNotThrow(() => b.writePending('u1', ['tg_test']));
});
test('K3. a failed save is tried ONCE more after 2 seconds, and only a second failure writes the key down', () => {
  const m = SRC.slice(SRC.indexOf('const save = () =>'), SRC.indexOf('void save().then') + 400);
  assert.ok(m.includes('.then(r => !r.error, () => false);'), 'a thrown error or an error answer no longer counts as a failed save');
  assert.ok(/void save\(\)\.then\(async ok => \{\s*if \(ok\) return;\s*await new Promise\(r => setTimeout\(r, 2000\)\);[^\n]*\n\s*if \(!\(await save\(\)\)\) writePending\(userId, \[\.\.\.readPending\(userId\), key\]\);/.test(m), 'the retry rule changed: one retry after 2000 ms, then remember the key');
});
test('K4. on the next load the pending ticks are shown, sent again in one write, and forgotten only when that write succeeded', () => {
  const m = SRC.slice(SRC.indexOf('const pending = readPending(user.id);'), SRC.indexOf('const pending = readPending(user.id);') + 700);
  assert.ok(m.includes("setState(prev => ({ ...prev, ...Object.fromEntries(pending.map(k => [k, true])) }));"), 'the pending ticks are not shown');
  assert.ok(m.includes("onConflict: 'user_id' });") && m.includes('if (!resyncErr) writePending(user.id, []);'), 'the entry is cleared without checking the write');
  assert.ok(!/writePending\(user\.id, \[\]\);[\s\S]{0,40}upsert/.test(m), 'the entry is cleared BEFORE the write');
});
test('K5. nothing is shown to the customer: the failed save adds no alert, toast, dialog or console error', () => {
  const body = SRC.slice(SRC.indexOf('const userId = user.id;'), SRC.indexOf('const userId = user.id;') + 700);
  assert.ok(!/alert\(|toast|console\.(error|warn)|setError/.test(body), 'the retry path now says something');
});
