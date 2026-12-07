/* QA: PR #2886 (#2875 item 14), a sign-in call has a 15 second limit. The REAL lib/signInDeadline.ts and lib/authErrors.ts run; timers are moved by hand.
 * WHAT IT CANNOT PROVE: the login screen on a dead connection (a browser check). */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGN_IN_LIMIT_MS, withSignInLimit } from '../lib/signInDeadline.ts';
import { SIGN_IN_TIMED_OUT, friendlyAuthError } from '../lib/authErrors.ts';

const settled = async <T,>(p: Promise<T>) => { let value: T | 'pending' = 'pending'; void p.then((v) => { value = v; }); for (let i = 0; i < 10; i++) await Promise.resolve(); return value as T | 'pending'; };

/* the test's own timeout: without a limit in the code the call never answers, and the run must fail rather than hang */
test('a call that never answers gives the timed-out error at 15 seconds, not before', { timeout: 5_000 }, async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    assert.equal(SIGN_IN_LIMIT_MS, 15_000);
    const limited = withSignInLimit(new Promise<never>(() => {}));
    mock.timers.tick(14_999);
    assert.equal(await settled(limited), 'pending');
    mock.timers.tick(1);
    assert.deepEqual(await limited, { data: { user: null, session: null }, error: { message: SIGN_IN_TIMED_OUT } });
  } finally { mock.timers.reset(); }
});

test('a call that answers gives its own result, one that fails still fails, and no timer is left behind', async () => {
  const cleared = mock.method(globalThis, 'clearTimeout');
  try {
    const answer = { data: { user: { id: 'u' }, session: {} }, error: null };
    assert.equal(await withSignInLimit(Promise.resolve(answer), 60_000), answer);
    await assert.rejects(withSignInLimit(Promise.reject(new Error('network down')), 60_000), /network down/);
    assert.equal(cleared.mock.callCount(), 2);
  } finally { cleared.mock.restore(); }
});

test('the timed-out error is worded for the visitor, in their language when a label function is given', () => {
  assert.equal(friendlyAuthError(SIGN_IN_TIMED_OUT), 'Sign-in is taking too long. Check your connection, then try again.');
  assert.equal(friendlyAuthError(SIGN_IN_TIMED_OUT, (key) => `label:${key}`), 'label:AUTH_ERR_TIMED_OUT');
  assert.notEqual(friendlyAuthError('Invalid login credentials'), friendlyAuthError(SIGN_IN_TIMED_OUT));
});

test('every sign-in call on the login page goes through the limit', () => {
  const page = readFileSync(new URL('../app/(main)/login/page.tsx', import.meta.url), 'utf8');
  for (const method of ['signInWithOAuth', 'signInWithOtp', 'signUp', 'signInWithPassword', 'resend']) {
    const all = page.split(`sb.auth.${method}(`).length - 1, limited = page.split(`withSignInLimit(sb.auth.${method}(`).length - 1;
    assert.ok(all > 0, `CONTROL: the login page no longer calls ${method}`);
    assert.equal(limited, all, `${method} is called without the time limit`);
  }
});
