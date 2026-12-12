/* QA: PR #3218 (security, account hunt S4): deleting the account needs a sign-in within 10 minutes. Server rule: lib/recentSignIn.ts (route pins: accountRoutes2967 R1-R5). This file pins the shared helpers and the two screens:
 * A1 the client rule (isRecentSignIn) at its edges   A2 the server's reading of the token (authTimeMs)   A3 the delete dialog sends the person to sign in again and reopens   A4 the login page does not settle a stale session when asked to re-authenticate
 * WHAT THIS CANNOT PROVE: the pages in a browser (picture run on the PR) or Auth's real sign-in times. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isRecentSignIn } from '../lib/authSession.ts';
import { authTimeMs, RECENT_SIGN_IN_MS } from '../lib/recentSignIn.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.parse('2026-12-10T12:00:00Z');

test('A1. isRecentSignIn: ten minutes exactly is recent, one millisecond more is not, and nothing readable is never recent', () => {
  assert.equal(RECENT_SIGN_IN_MS, 10 * 60_000);
  assert.equal(isRecentSignIn(new Date(NOW - 10 * 60_000).toISOString(), undefined, NOW), true);
  assert.equal(isRecentSignIn(new Date(NOW - 10 * 60_000 - 1).toISOString(), undefined, NOW), false);
  assert.equal(isRecentSignIn(new Date(NOW - 60_000).toISOString(), undefined, NOW), true);
  for (const bad of [null, undefined, '', 'not a date']) assert.equal(isRecentSignIn(bad as never, undefined, NOW), false, String(bad));
});

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/[+]/g, '-').replace(/[/]/g, '_');
const tok = (claims: unknown) => `${b64({ alg: 'none' })}.${b64(claims)}.sig`;
test('A2. authTimeMs reads the NEWEST amr timestamp in milliseconds, and nothing else counts', () => {
  assert.equal(authTimeMs(tok({ amr: [{ method: 'password', timestamp: 1000 }, { method: 'otp', timestamp: 3000 }, { method: 'x', timestamp: 2000 }] })), 3_000_000);
  assert.equal(authTimeMs(tok({ iat: 5000 })), null, 'iat is a refresh time, not a sign-in time');
  assert.equal(authTimeMs(tok({ amr: [] })), null);
  assert.equal(authTimeMs(tok({ amr: [{ method: 'p', timestamp: 'soon' }, { method: 'q' }] })), null);
  assert.equal(authTimeMs(tok({ amr: 'password' })), null);
  for (const junk of ['', 'abc', 'a.b.c', 'a..c']) assert.equal(authTimeMs(junk), null, junk);
});

const DEL = read('components/DeleteAccount.tsx');
test('A3. the delete dialog: recent_signin_required shows the sign-in-again line with a link, remembers to reopen, and reopens only after a fresh sign-in', () => {
  assert.ok(DEL.includes("if (code === 'recent_signin_required') { try { sessionStorage.setItem(REOPEN_KEY, 'delete'); }"), 'the dialog does not remember the step');
  assert.ok(DEL.includes("setError(code === 'recent_signin_required' ? 'signin'"), 'the code does not choose the sign-in message');
  assert.ok(DEL.includes("sessionStorage.getItem(REOPEN_KEY) === 'delete' && isRecentSignIn(user?.last_sign_in_at)"), 'the dialog reopens without checking the sign-in is fresh');
  assert.ok(DEL.includes('sessionStorage.removeItem(REOPEN_KEY); setAsking(true);'), 'the key is not cleared when it reopens');
  assert.ok(DEL.includes("/login?reauth=1&next=${encodeURIComponent('/settings')}") && DEL.includes('data-testid="delete-sign-in-again"'), 'the link to sign in again is gone');
  assert.ok(DEL.includes("t('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE')"));
  const d = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.equal(d.ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE, 'Sign in again to continue');
});

test('A4. the login page, asked to re-authenticate, does not treat an old session as signed in', () => {
  const L = read('app/(main)/login/page.tsx');
  assert.ok(L.includes("const reauth        = searchParams.get('reauth') === '1';") || /const reauth\s+= searchParams\.get\('reauth'\) === '1';/.test(L), 'the reauth flag is not read');
  assert.ok(L.includes('const settled = !!user && (!reauth || isRecentSignIn(user.last_sign_in_at));'), 'a stale session counts as settled under ?reauth=1');
});
