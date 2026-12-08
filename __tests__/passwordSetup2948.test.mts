/* QA: PR #2948, the one-time pass from the confirmation page into the password screen. The REAL lib/passwordSetup.ts over a stand-in sessionStorage.
 * Browser behaviour of the screen was checked separately. */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startPasswordSetup, readPasswordSetup, endPasswordSetup } from '../lib/passwordSetup.ts';

const KEY = 'lhq_password_setup_v1';
let store = new Map<string, string>();
const g = globalThis as unknown as { sessionStorage?: unknown };
const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
const standIn = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
beforeEach(() => { store = new Map(); Object.defineProperty(globalThis, 'sessionStorage', { value: standIn, configurable: true, writable: true }); });
after(() => { if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved); else delete g.sessionStorage; });

test('a pass is kept, read back and ended', () => {
  assert.equal(readPasswordSetup(), null);
  startPasswordSetup({ userId: 'u1', next: '/arena' });
  assert.deepEqual(readPasswordSetup(), { userId: 'u1', next: '/arena' });
  endPasswordSetup();
  assert.equal(readPasswordSetup(), null);
});

test('a broken pass or one without an account is no pass', () => {
  for (const raw of ['not json', 'null', '{}', '{"next":"/arena"}', '{"userId":""}', '{"userId":5}']) { store.set(KEY, raw); assert.equal(readPasswordSetup(), null, raw); }
});

test('the destination cannot leave the site', () => {
  for (const next of ['https://example.com', '//example.com', '/\\example.com', 5]) {
    store.set(KEY, JSON.stringify({ userId: 'u1', next }));
    assert.deepEqual(readPasswordSetup(), { userId: 'u1', next: '/dashboard' }, String(next));
  }
});

test('no storage: nothing throws and there is no pass', () => {
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw new Error('blocked'); }, configurable: true });
  startPasswordSetup({ userId: 'u1', next: '/arena' });
  assert.equal(readPasswordSetup(), null);
  endPasswordSetup();
});
