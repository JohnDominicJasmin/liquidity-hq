import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { anonServerClient } from '@/lib/supabase-user';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { signedInRecently } from '@/lib/recentSignIn';
import { passwordMeetsPolicy } from '@/lib/passwordPolicy';

export const dynamic = 'force-dynamic';

/* CHANGE OR SET THE PASSWORD FROM SETTINGS (account hunt S3, PM 2026-12-10). Like the reset page, a change ends every OTHER session. And like a person standing at the keyboard:
 * with a current password the server checks it with Auth (a wrong one changes nothing); without one (an account that never set a password) the person must have signed in within
 * the last 10 minutes, checked here from the token's own sign-in time. The change itself is Auth's, started AS the person with their own token. */
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`account-password:${user.id}`, 5, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    const capped = await readJsonCapped(req, 2_048);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    const body = (capped.value ?? {}) as { newPassword?: unknown; currentPassword?: unknown; captchaToken?: unknown };
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const captchaToken = typeof body.captchaToken === 'string' && body.captchaToken ? body.captchaToken : undefined;
    if (!passwordMeetsPolicy(next)) return NextResponse.json({ error: 'weak_password' }, { status: 400 });

    /* With a current password the change is sent with the session that check has just opened (it counts as a fresh sign-in for Auth's own rules), and that
       session is ended again below; the visitor's browser session stays. Without one the visitor's own token is used, as before. */
    let changeToken = token;
    let freshToken: string | null = null;
    if (current) {
      if (!user.email) return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });
      const { data: signedIn, error: signInErr } = await anonServerClient().auth.signInWithPassword({ email: user.email, password: current, ...(captchaToken ? { options: { captchaToken } } : {}) });
      if (signInErr) {
        if (/captcha/i.test(signInErr.message)) return NextResponse.json({ error: 'captcha_failed' }, { status: 400 });
        if (/invalid login credentials|invalid_credentials/i.test(`${signInErr.message} ${(signInErr as { code?: string }).code ?? ''}`)) return NextResponse.json({ error: 'wrong_current_password' }, { status: 403 });
        return apiError('account/password', signInErr, 502, 'Could not check the password');
      }
      freshToken = signedIn?.session?.access_token ?? null;
      if (freshToken) changeToken = freshToken;
    } else if (!(await signedInRecently(token))) {
      return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });
    }

    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
    const headers = { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${token}` };
    /** Ends only the session the current-password check opened (scope=local on its own token). */
    const endFresh = async () => {
      if (!freshToken) return;
      const r = await fetch(`${base}/auth/v1/logout?scope=local`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${freshToken}` }, signal: AbortSignal.timeout(15_000) }).catch((e: unknown) => e);
      if (r instanceof Error || (r instanceof Response && !r.ok)) console.error('[account/password] the checking session was not ended');
    };
    type AuthRefusal = { error_code?: string; msg?: string; message?: string } | null;
    const putPassword = (bearer: string) => fetch(`${base}/auth/v1/user`, { method: 'PUT', headers: { ...headers, Authorization: `Bearer ${bearer}` }, body: JSON.stringify({ password: next }), signal: AbortSignal.timeout(15_000) });
    const refusalText = (j: AuthRefusal) => `${j?.error_code ?? ''} ${j?.msg ?? ''} ${j?.message ?? ''}`;
    let res = await putPassword(changeToken);
    let j: AuthRefusal = null;
    let retriedOwn = false;
    if (!res.ok) {
      j = (await res.json().catch(() => null)) as AuthRefusal;
      /* An account with a verified authenticator: the checking session is aal1 and Auth asks for aal2 (insufficient_aal). The visitor's own session may be aal2,
         so the change is tried once more with it. */
      if (changeToken !== token && /insufficient_aal/i.test(refusalText(j))) {
        retriedOwn = true;
        res = await putPassword(token);
        j = res.ok ? null : ((await res.json().catch(() => null)) as AuthRefusal);
      }
    }
    if (!res.ok) {
      await endFresh();
      const text = refusalText(j);
      // Refused with the visitor's own session as well: the page offers "Sign in again", not a signed-out answer.
      if (retriedOwn && (res.status === 401 || res.status === 403 || /insufficient_aal/i.test(text))) return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });
      // Auth's "secure password change": the session has to be a recent sign-in. The page then offers "Sign in again".
      if (/reauthentication_needed|reauthentication_not_valid/i.test(text)) return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });
      if (/same_password|different from the old/i.test(text)) return NextResponse.json({ error: 'same_password' }, { status: 422 });
      if (/weak_password|should (be|contain)/i.test(text)) return NextResponse.json({ error: 'weak_password' }, { status: 400 });
      if (res.status === 401 || res.status === 403) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      return apiError('account/password', new Error(`Auth refused the password change: ${res.status} ${j?.error_code ?? ''}`), 502, 'Could not change the password');
    }
    /* Every other session ends, as on the reset page: asked with the visitor's own token, so the visitor's browser session stays and the checking session goes with
       the others. A failure here is logged, not shown: the password HAS changed. If it failed, the checking session is ended on its own. */
    const out = await fetch(`${base}/auth/v1/logout?scope=others`, { method: 'POST', headers, signal: AbortSignal.timeout(15_000) }).catch((e: unknown) => e);
    if (out instanceof Error || (out instanceof Response && !out.ok)) { console.error('[account/password] other sessions not ended after a password change'); await endFresh(); }
    return NextResponse.json({ saved: true });
  } catch (e) {
    return apiError('account/password', e);
  }
}
