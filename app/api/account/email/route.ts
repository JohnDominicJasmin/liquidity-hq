import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { rateLimit } from '@/lib/rateLimit';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { signedInRecently } from '@/lib/recentSignIn';
import { isOptedOut, emailFingerprint, setOptedOut } from '@/lib/emailOptOut';

export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* CHANGE THE SIGN-IN EMAIL (account hunt S1 and S4, PM 2026-12-10). The change itself is Auth's: this route asks Auth to start it AS THE PERSON (their own token), so the confirmation
 * links and the "secure email change" setting work exactly as before. What it adds: (S4) the person must have signed in within 10 minutes, checked here from the token's own sign-in time;
 * (S1) the answer is the same whether or not the new address already has an account, so this cannot be used to find out who is registered. */
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const user = await fetchAuthUser(token);
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!rateLimit(`account-email:${user.id}`, 5, 10 * 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

    const capped = await readJsonCapped(req, 1_024);
    if (capped.tooLarge) return NextResponse.json({ error: 'too_large' }, { status: 413 });
    const email = typeof (capped.value as { email?: unknown } | null)?.email === 'string' ? ((capped.value as { email: string }).email).trim() : '';
    if (!email || email.length > 254 || !EMAIL.test(email)) return NextResponse.json({ error: 'bad_email' }, { status: 400 });
    if (email.toLowerCase() === (user.email ?? '').toLowerCase()) return NextResponse.json({ error: 'same_email' }, { status: 400 });
    if (!(await signedInRecently(token))) return NextResponse.json({ error: 'recent_signin_required' }, { status: 403 });

    /* THE CONFIRMATION LINK RETURNS TO OUR OWN ADDRESS, never to one the request names (an Origin header is the caller's to set); the auth service's redirect allowlist stays the second guard. */
    const origin = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || new URL(req.url).origin;
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
    const res = await fetch(`${base}/auth/v1/user?redirect_to=${encodeURIComponent(`${origin}/auth/callback?next=${encodeURIComponent('/settings?email=1')}`)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      /* The product-mail choice follows the account to its new address (code review, PM 2 Jan 2027). Best effort: the change itself has started either way. */
      try {
        if (user.email && (await isOptedOut(user.email)) === true) { const fp = await emailFingerprint(email); if (fp) await setOptedOut(fp, true); }
      } catch { /* the change stands; the choice can be set again in Settings */ }
      return NextResponse.json({ sent: true });
    }
    const j = (await res.json().catch(() => null)) as { error_code?: string; msg?: string; message?: string } | null;
    const text = `${j?.error_code ?? ''} ${j?.msg ?? ''} ${j?.message ?? ''}`;
    /* An address that already has an account answers exactly like success (S1). */
    if (/email_exists|already been registered|already registered/i.test(text)) return NextResponse.json({ sent: true });
    if (res.status === 429 || /rate_limit|too many|after \d+ seconds/i.test(text)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    if (res.status === 401 || res.status === 403) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return apiError('account/email', new Error(`Auth refused the email change: ${res.status} ${j?.error_code ?? ''}`), 502, 'Could not start the change');
  } catch (e) {
    return apiError('account/email', e);
  }
}
