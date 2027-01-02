/* fix/settings-unsaved-change-is-sent-again (Dev 1864fdcad, PM 2 Jan 2027): an unsaved settings change (kept in the browser as "unconfirmed") is sent again after a reload, with the server time the device knew when the edit was MADE, so a newer edit from another device still wins.
 * THE REAL LIB RUNS (lib/settings.ts and the accept rule lib/settingsFieldConcurrency.ts) on an in-memory localStorage.
 *   U1  unsaved change, reload, the server's row differs: it is sent again (the value) with the time known when it was made
 *   U2  a newer change from another device meanwhile: the resend carries the OLD known time, so the server's accept rule refuses it (the newer one stays); CONTROL: had the resend carried the time just read, the accept rule would take it and overwrite the newer one
 *   U3  the row already holds the value: nothing is sent, and the value and its time leave the unsaved set (storage emptied)
 *   U4  the time recorded: a key not yet unsaved records the time known now, a second edit of the same key keeps the FIRST time, a never-saved field records null (and a server with no time for it accepts), the anonymous user records nothing
 *   U5  a field the row no longer has is left as it is (not sent, not dropped)
 *   U6  the page wires it: the read sends again, the edit notes its time BEFORE the keys are added, and the send sets what the device knew (pins)
 * What it cannot prove: the page end to end (reload with the unsaved value, the newer one shown): a browser cell owed to the next batch, named here, not claimed. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadUnconfirmed, saveUnconfirmed, loadUnconfirmedAsOf, noteUnconfirmedAsOf, unconfirmedToResend } from '../lib/settings.ts';
import { shouldAcceptFieldWrite } from '../lib/settingsFieldConcurrency.ts';

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string): void { this.store.set(key, value); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
  key(index: number): string | null { return [...this.store.keys()][index] ?? null; }
  get length(): number { return this.store.size; }
}
(globalThis as unknown as { window: unknown }).window = globalThis;
const mem = () => (globalThis as unknown as { localStorage: MemoryStorage }).localStorage;
beforeEach(() => { (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage(); });

const U = 'user-a'; const T1 = '2027-01-02T10:00:00.000Z'; const T2 = '2027-01-02T11:00:00.000Z'; const T3 = '2027-01-02T12:00:00.000Z';
/** the device makes an edit: what the page does, in its order (note the time BEFORE the keys join the unsaved values) */
const edit = (partial: Record<string, unknown>, known: Record<string, string>) => { const before = loadUnconfirmed(U); noteUnconfirmedAsOf(U, before, Object.keys(partial), known); saveUnconfirmed(U, { ...before, ...partial }); };

test('U1. an unsaved change is sent again after a reload, with the time known when it was made', () => {
  edit({ account_size: 100 }, { account_size: T1 });
  const r = unconfirmedToResend(U, { account_size: 50, risk_pct: 2 });   // the reload read a row that still holds 50
  assert.ok(r, 'the unsaved change is to be sent again'); assert.deepEqual(r!.partial, { account_size: 100 }); assert.deepEqual(r!.asOf, { account_size: T1 }, 'with the time known when the edit was made');
  assert.deepEqual(loadUnconfirmed(U), { account_size: 100 }, 'it stays unsaved until the server answers');
});
test('U2. a newer change from another device meanwhile stays: the resend carries the OLD time and the accept rule refuses it', () => {
  edit({ account_size: 100 }, { account_size: T1 });
  const r = unconfirmedToResend(U, { account_size: 75 })!;   // another device saved 75 at T2 (later than this device's knowledge T1)
  assert.equal(shouldAcceptFieldWrite(T2, r.asOf.account_size), false, 'the server refuses the resend: the newer edit from the other device stays (and is then shown by the page)');
  assert.equal(shouldAcceptFieldWrite(T2, T3), true, 'CONTROL: had the resend carried the time just read (or later), the rule would take it and overwrite the newer edit');
  assert.equal(shouldAcceptFieldWrite(T1, r.asOf.account_size), true, 'CONTROL: when nothing newer happened (server still at T1) the resend is accepted');
});
test('U3. a value the row already holds is saved: nothing is sent and the unsaved set is emptied', () => {
  edit({ account_size: 100 }, { account_size: T1 });
  assert.equal(unconfirmedToResend(U, { account_size: 100 }), null, 'nothing to send'); assert.deepEqual(loadUnconfirmed(U), {}, 'the value left the unsaved set'); assert.deepEqual(loadUnconfirmedAsOf(U), {}, 'its time left too'); assert.equal(mem().length, 0, 'nothing left in storage');
  edit({ watchlist: ['btc', 'eth'] }, {}); assert.equal(unconfirmedToResend(U, { watchlist: ['btc', 'eth'] }), null, 'an object value is compared by content, not by identity');
});
test('U4. the time recorded: first edit records the known time, a second edit of the same key keeps it, never-saved records null, anon records nothing', () => {
  edit({ account_size: 100 }, { account_size: T1 }); edit({ account_size: 120 }, { account_size: T2 });
  assert.deepEqual(loadUnconfirmedAsOf(U), { account_size: T1 }, 'the second edit of an unsaved key keeps the FIRST time (the device has not heard from the server since)');
  edit({ risk_pct: 3 }, {}); assert.equal(loadUnconfirmedAsOf(U).risk_pct, null, 'a field never saved before records null'); const r = unconfirmedToResend(U, { account_size: 50, risk_pct: 1 })!; assert.deepEqual(r.asOf, { account_size: T1, risk_pct: null });
  assert.equal(shouldAcceptFieldWrite(undefined, r.asOf.risk_pct), true, 'a server with no time for it takes the resend'); assert.equal(shouldAcceptFieldWrite(T2, r.asOf.risk_pct), false, 'a server that has a time for it by then does not');
  noteUnconfirmedAsOf('anon', {}, ['account_size'], { account_size: T1 }); assert.deepEqual(loadUnconfirmedAsOf('anon'), {}, 'the anonymous user records nothing');
});
test('U5. a field the row no longer has is left as it is', () => {
  edit({ gone_field: 1, account_size: 100 }, { account_size: T1 }); const r = unconfirmedToResend(U, { account_size: 50 })!;
  assert.deepEqual(r.partial, { account_size: 100 }, 'only the fields the row has are sent'); assert.equal(loadUnconfirmed(U).gone_field, 1, 'the other one is not dropped');
});
test('U6. the page wires it: resend on the read, the time noted before the keys join, and the send sets what the device knew', () => {
  const p = readFileSync(new URL('../components/SettingsProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(p, /const resend = unconfirmedToResend\(user\.id, s as unknown as Record<string, unknown>(, leftoverRef\.current\); leftoverRef\.current = new Set\(\)|\)); if \(resend\) void flushToDb\(resend\.partial as Partial<UserSettings>, undefined, resend\.asOf\);/, 'after a read of the row the unsaved change is sent again with its time');
  const notes = [...p.matchAll(/noteUnconfirmedAsOf\(unconfirmedUserId, unconfirmed, Object\.keys\(partial\), fieldUpdatedAtRef\.current\);/g)]; assert.equal(notes.length, 2, 'both edit paths note the time');
  assert.match(p, /if \(asOf\) flushChainRef\.current = flushChainRef\.current\.then\(\(\) => \{\n\s*const known = \{ \.\.\.fieldUpdatedAtRef\.current \};\n\s*for \(const \[k, ts\] of Object\.entries\(asOf\)\) \{ if \(ts\) known\[k\] = ts; else delete known\[k\]; \}/, 'the send sets the known times from asOf (null = none known)');
});
