/* #3589 S1/S3/S4 (PM's review): A CHANGE MADE JUST BEFORE HIDING THE PAGE, AND WHAT HAPPENS WHEN THAT ONE REQUEST FAILS. Expectations are PM's asserts on the PR, written as literals.
 * WHAT RUNS: the REAL effect of components/SettingsProvider.tsx that sends a waiting change when the page is hidden (cut out of the source, types stripped), with the browser stood in for: `document`, `window` (listeners recorded), `fetch` (answers chosen per cell), the refs it closes over, and the real `tokenSubject` cut from the same file.
 *   A  edit, hide: ONE request, with the person's own token, keepalive, only the waiting keys; nothing is sent without a token of this account
 *   B  S1: the request fails while hidden: the keys go back to the pending change; shown again: the normal save runs once with them
 *   C  S3: the failure is answered AFTER the page is shown: the normal save runs at once, once (not at the next hide and show)
 *   D  a refusal (400, 403, 409, 422) is final: nothing is put back, nothing is saved again
 *   E  S4: the account switched or signed out: a failure answered later puts nothing back and saves nothing
 * If the effect is rewritten so that it cannot be cut out, the cell stops with CONTROL "re-point". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const src = readFileSync(new URL('../components/SettingsProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const startMarker = 'if (!user?.id) return;\n    const forUser = user.id;';
const a = src.indexOf(startMarker); assert.ok(a > 0, 'CONTROL re-point: the page-hide effect start was not found');
const z = src.indexOf('\n  }, [user?.id]);', a); assert.ok(z > a, 'CONTROL re-point: the page-hide effect end was not found');
const effectBody = src.slice(a, z + '\n  '.length);
const tsA = src.indexOf('function tokenSubject('); assert.ok(tsA >= 0, 'CONTROL re-point: tokenSubject was not found');
const tokenSubjectSrc = src.slice(tsA, src.indexOf('\n}\n', tsA) + 3);
const jwt = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;

type Settings = Record<string, unknown>;
function world(opts: { user?: string; tokenFor?: string; tokenSub?: string } = {}) {
  const listeners: Record<string, Array<() => void>> = {};
  const doc = { visibilityState: 'visible' as 'visible' | 'hidden', addEventListener: (k: string, f: () => void) => { (listeners['d:' + k] ??= []).push(f); }, removeEventListener() {} };
  const win = { addEventListener: (k: string, f: () => void) => { (listeners['w:' + k] ??= []).push(f); }, removeEventListener() {} };
  const requests: Array<{ url: string; init: { method?: string; keepalive?: boolean; headers: Record<string, string>; body: string } }> = [];
  let answer: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> = async () => ({ ok: true, status: 200, json: async () => ({ accepted: [], settings: null }) });
  const fetchStub = (url: string, init: never) => { requests.push({ url, init }); return answer(); };
  const pendingRef = { current: null as Settings | null }, debounceRef = { current: null as ReturnType<typeof setTimeout> | null }, fieldUpdatedAtRef = { current: {} as Record<string, string> };
  const leaveTokenRef = { current: { u: opts.tokenFor ?? opts.user ?? 'u1', tk: jwt(opts.tokenSub ?? opts.tokenFor ?? opts.user ?? 'u1') } as { u: string; tk: string } | undefined };
  const flushed: Settings[] = []; const flushRef = { current: (p: Settings) => { flushed.push(p); return Promise.resolve(); } };
  const stored: Record<string, Settings> = {};
  const tokenSubject = new Function(`${strip(tokenSubjectSrc)}\nreturn tokenSubject;`)() as (t: string) => string | null;
  const factory = new Function('user', 'document', 'window', 'fetch', 'pendingRef', 'debounceRef', 'fieldUpdatedAtRef', 'leaveTokenRef', 'flushRef', 'lastFailedRef', 'tokenSubject', 'loadUnconfirmed', 'saveUnconfirmed', 'clearTimeout',
    `return (function () {\n${strip(`function _e() {${effectBody}}`)}\nreturn _e();\n})();`) as (...v: unknown[]) => unknown;
  const cleanup = factory({ id: opts.user ?? 'u1' }, doc, win, fetchStub, pendingRef, debounceRef, fieldUpdatedAtRef, leaveTokenRef, flushRef, { current: null }, tokenSubject,
    (u: string) => ({ ...(stored[u] ?? {}) }), (u: string, v: Settings) => { stored[u] = v; }, clearTimeout) as (() => void) | undefined;
  return {
    doc, requests, pendingRef, flushed, stored, cleanup, setAnswer: (f: typeof answer) => { answer = f; },
    fire: (k: string) => { for (const f of listeners[k] ?? []) f(); },
    hide() { doc.visibilityState = 'hidden'; this.fire('d:visibilitychange'); },
    show() { doc.visibilityState = 'visible'; this.fire('d:visibilitychange'); },
  };
}
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

test('A. edit, hide: one keepalive request with this account\'s token and only the waiting keys', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000, default_tf: '4h' };
  w.hide(); await tick();
  assert.equal(w.requests.length, 1, 'CONTROL: the hide sends once');
  const r = w.requests[0]; assert.equal(r.url, '/api/settings'); assert.equal(r.init.method, 'PATCH'); assert.equal(r.init.keepalive, true);
  assert.equal(r.init.headers.Authorization, `Bearer ${jwt('u1')}`); const body = JSON.parse(r.init.body); assert.equal(body.account_size, 5000); assert.equal(body.default_tf, '4h');
  assert.equal(w.pendingRef.current, null, 'the sent keys are no longer waiting');
});
test('A2. nothing waiting, or a token of another account: nothing is sent', async () => {
  const none = world(); none.hide(); await tick(); assert.equal(none.requests.length, 0, 'a hide with nothing waiting sent a request');
  const other = world({ user: 'u1', tokenFor: 'u9' }); other.pendingRef.current = { account_size: 1 }; other.hide(); await tick();
  assert.equal(other.requests.length, 0, 'a token of another account was used for this account\'s change');
});
test('A3. the kept token is filed under this account but its own subject is another: nothing is sent', async () => {
  const w = world({ user: 'u1', tokenSub: 'u9' }); w.pendingRef.current = { account_size: 1 }; w.hide(); await tick();
  assert.equal(w.requests.length, 0, 'a token whose subject is another account was used');
});
test('B. S1: the request fails while hidden: the keys go back, and showing the page runs the normal save once with them', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000 };
  w.setAnswer(() => Promise.reject(new TypeError('Failed to fetch')));
  w.hide(); await tick();
  assert.deepEqual(w.pendingRef.current, { account_size: 5000 }, 'the keys did not go back to the pending change after the failed send');
  assert.equal(w.flushed.length, 0, 'CONTROL: nothing is saved while the page is hidden');
  w.show(); await tick();
  assert.deepEqual(w.flushed, [{ account_size: 5000 }], 'showing the page did not run the normal save once with the kept keys');
});
test('B2. S1: a key edited again since is not overwritten by the put-back', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000 };
  w.setAnswer(() => new Promise((_, rej) => setTimeout(() => rej(new TypeError('x')), 5)));
  w.hide(); w.pendingRef.current = { account_size: 6000, default_tf: '1h' }; await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.pendingRef.current?.account_size, 6000, 'a newer edit was replaced by the older failed one');
  assert.equal(w.pendingRef.current?.default_tf, '1h');
});
test('C. S3: the failed answer arrives AFTER the page was shown: the normal save runs at once, once', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000 };
  let fail: (e: unknown) => void = () => {}; w.setAnswer(() => new Promise((_, rej) => { fail = rej; }));
  w.hide(); await tick(); w.show(); await tick();
  assert.equal(w.flushed.length, 0, 'CONTROL: nothing was kept yet, so showing the page saves nothing');
  fail(new TypeError('Failed to fetch')); await tick();
  assert.deepEqual(w.flushed, [{ account_size: 5000 }], 'a failure answered while the page is visible did not run the normal save at once');
  assert.equal(w.pendingRef.current, null, 'the keys were saved but are still waiting');
});
for (const status of [400, 403, 409, 422]) {
  test(`D. a ${status} answer is final: nothing is put back and nothing is saved again`, async () => {
    const w = world(); w.pendingRef.current = { account_size: 5000 };
    w.setAnswer(async () => ({ ok: false, status, json: async () => ({}) }));
    w.hide(); await tick(); w.show(); await tick();
    assert.equal(w.pendingRef.current, null); assert.equal(w.flushed.length, 0);
  });
}
test('D2. a 500 answer is NOT final: the keys go back and are saved when the page is shown', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000 };
  w.setAnswer(async () => ({ ok: false, status: 500, json: async () => ({}) }));
  w.hide(); await tick(); w.show(); await tick();
  assert.deepEqual(w.flushed, [{ account_size: 5000 }]);
});
test('E. S4: the account switched or signed out before the failed answer: nothing is put back and nothing is saved', async () => {
  const w = world(); w.pendingRef.current = { account_size: 5000 };
  let fail: (e: unknown) => void = () => {}; w.setAnswer(() => new Promise((_, rej) => { fail = rej; }));
  w.hide(); await tick();
  w.cleanup?.();                                              // the effect of the old account ends (sign-out or another account)
  w.show(); fail(new TypeError('Failed to fetch')); await tick();
  assert.equal(w.pendingRef.current, null, 'the old account\'s keys were put back for the next account');
  assert.equal(w.flushed.length, 0, 'the old account\'s change was saved after the account changed');
});
