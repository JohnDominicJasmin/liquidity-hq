/* #3583 D6 (runner, local database): A SIGN-IN OLDER THAN 10 MINUTES IS ASKED FOR AGAIN, AND THE STEP WORKS AFTER IT. The three sensitive steps the PR names (lib/recentSignIn.ts: POST /api/account/password without a current password, POST /api/account/email, POST /api/account/delete)
 * all read how long ago the person signed in. The session is made old the way a real one gets old: on the LOCAL Auth database the sign-in's own records are set back 11 minutes (auth.mfa_amr_claims.created_at of the session, auth.users.last_sign_in_at) and the
 * token is refreshed, so the new access token carries the old sign-in time in its amr claim (printed, and checked to be at least 10 minutes old). A THROWAWAY local account is created and removed by this spec: no fixture account is touched, and the delete step never deletes anything (its last call is
 * stubbed by sending confirm:false, which the route answers 400 after the sign-in check).
 *   S1  CONTROL: the old session's amr time is 10 minutes or more in the past
 *   S2  with the old session: password change (no current password), email change and delete answer 403 recent_signin_required, and change nothing
 *   S3  after a fresh sign-in: the password change saves (200), the email change is sent (200 sent), the delete passes the sign-in check (400 bad_request for confirm:false, nothing deleted)
 * Local stack only (psql on the runner, the local service key). Red when a step does not check the sign-in time or never lets the fresh sign-in through; green on the PR head. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { ANON, KEY, LOCAL, LOCAL_ONLY_REASON, claims, psql, signIn } from './_pay3583';

test.describe('D6: sign in again (local stack)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
  test.describe.configure({ timeout: 240_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

  test('S1 to S3', async ({}, ti) => {
    const base = String(ti.project.use.baseURL ?? '').replace(/\/$/, ''); expect(base, 'no base URL').not.toBe('');
    const email = `qa-d6-${Date.now()}@example.test`; const pw = 'Qa-d6-first-pass-123!'; const pw2 = 'Qa-d6-second-pass-456!';
    const adminH = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
    const made = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { method: 'POST', headers: adminH, body: JSON.stringify({ email, password: pw, email_confirm: true }) });
    expect(made.ok, `the throwaway local account could not be made: ${made.status}`).toBe(true);
    const userId = ((await made.json()) as { id: string }).id;
    const api = (path: string, token: string, body: unknown) => fetch(`${base}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = async (r: Response) => ({ status: r.status, error: ((await r.json().catch(() => ({}))) as { error?: string }).error });
    try {
      const s = await signIn(email, pw); const sid = String(claims(s.access_token).session_id ?? '');
      expect(sid, 'the session id of the sign-in').not.toBe('');
      const back = psql(`update auth.mfa_amr_claims set created_at = now() - interval '11 minutes', updated_at = now() - interval '11 minutes' where session_id = '${sid}'; update auth.users set last_sign_in_at = now() - interval '11 minutes' where id = '${userId}';`);
      expect(back.ok, `the sign-in time could not be set back on the local database: ${back.err.slice(0, 200)}`).toBe(true);
      const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
      const old = (await r.json()) as { access_token?: string }; expect(old.access_token, 'the old session could not be refreshed').toBeTruthy();
      const amr = (claims(old.access_token!).amr as Array<{ timestamp?: number }> | undefined) ?? [];
      const newest = Math.max(0, ...amr.map((a) => a.timestamp ?? 0)); const ageMin = (Date.now() / 1000 - newest) / 60;
      console.log(`[D6] the old session's newest sign-in claim is ${ageMin.toFixed(1)} minutes old`);
      expect(ageMin, 'CONTROL: the session is not old enough (the sign-in claim is under 10 minutes old), so the cell would test nothing').toBeGreaterThanOrEqual(10);
      /* S2: with the old session, the three steps ask for a new sign-in */
      const stale = old.access_token!;
      const pwOld = await answer(await api('/api/account/password', stale, { newPassword: pw2 }));
      const emOld = await answer(await api('/api/account/email', stale, { email: `new-${email}` }));
      const dlOld = await answer(await api('/api/account/delete', stale, { confirm: false }));
      console.log(`[D6] old session: password ${JSON.stringify(pwOld)}, email ${JSON.stringify(emOld)}, delete ${JSON.stringify(dlOld)}`);
      for (const [what, a] of [['password change', pwOld], ['email change', emOld], ['delete account', dlOld]] as const) expect([a.status, a.error], `${what} with a sign-in older than 10 minutes was not sent to sign in again`).toEqual([403, 'recent_signin_required']);
      expect((await signIn(email, pw)).user.id, 'the password was changed by a refused request').toBe(userId);
      /* S3: after a fresh sign-in the same three steps go through the sign-in check */
      const fresh = (await signIn(email, pw)).access_token;
      const pwNew = await answer(await api('/api/account/password', fresh, { newPassword: pw2 }));
      const emNew = await answer(await api('/api/account/email', fresh, { email: `new-${email}` }));
      const dlNew = await answer(await api('/api/account/delete', fresh, { confirm: false }));
      console.log(`[D6] fresh sign-in: password ${JSON.stringify(pwNew)}, email ${JSON.stringify(emNew)}, delete(confirm:false) ${JSON.stringify(dlNew)}`);
      expect(pwNew.status, 'the password change did not work after signing in again').toBe(200);
      expect(emNew.status, 'the email change did not work after signing in again').toBe(200);
      expect([dlNew.status, dlNew.error], 'delete (stubbed with confirm:false) must pass the sign-in check and stop at the confirmation').toEqual([400, 'bad_request']);
      expect((await signIn(email, pw2)).user.id, 'the new password does not work').toBe(userId);
    } finally { await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: adminH }).catch(() => undefined); }
  });
});
