import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { sendWelcomeEmail } from '@/lib/email';
import { welcomeEmailLocale } from '@/lib/emailCopy';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';
import { T } from '@/lib/tables';
import { hasPendingClaim } from '@/lib/whopGrant';
import { classifyWelcomeClaim, missingRowReport, welcomeIsTooLate } from '@/lib/signupIntegrity';
import { fetchAuthUser, getUserCompat } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';

export const dynamic = 'force-dynamic';

// POST /api/auth/welcome-email
// Called from AuthProvider on every SIGNED_IN event, for every signup method
// (password, magic-link, Google) - all three converge on the same auth.users
// insert, so there's no reliable "is this really new" signal on the client.
// Idempotency instead lives here: welcome_email_sent_at is claimed atomically
// (UPDATE ... WHERE ... IS NULL), so however many times this gets called for
// an account, the email itself only ever goes out once.
export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* #1397: SIGNED_IN fires on every page load of a signed-in user, and the email goes out once per account. So the token is checked locally,
     and once welcome_email_sent_at is set there is nothing to do: no Auth round trip. Only an account still waiting for its email (the
     first sign-in, or a missing row) takes the full path below, with Auth's own view of the address as before. */
  const { data: { user: local } } = await getUserCompat(token);
  if (!local) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const admin = getSupabaseAdmin();
    const { data: done } = await admin
      .from(T.user_subscriptions)
      .select('welcome_email_sent_at, trial_ends_at, role')
      .eq('user_id', local.id)
      .maybeSingle();
    if ((done as { welcome_email_sent_at?: string | null } | null)?.welcome_email_sent_at) {
      return NextResponse.json({ ok: true, sent: false, outcome: classifyWelcomeClaim(false, true) });
    }

    const user = await fetchAuthUser(token);
    if (!user?.email || user.id !== local.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    /* ONLY A CONFIRMED ADDRESS IS MAILED: the first sign-in of an account whose address is not confirmed yet gets no email, and its claim stays free, so the email goes out at the first sign-in after the address is confirmed. */
    if (!(user as { email_confirmed_at?: string | null }).email_confirmed_at) return NextResponse.json({ ok: true, sent: false, outcome: 'unconfirmed' });
    // The signup trigger (lhq_grant_signup_trial) inserts this row in the same
    // transaction as auth.users, so by the time a client can be signed in and
    // calling this route, the row already exists - .maybeSingle() still guards
    // gracefully if that's ever not true.
    const { data: claimed, error } = await admin
      .from(T.user_subscriptions)
      .update({ welcome_email_sent_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .is('welcome_email_sent_at', null)
      .select('user_id')
      .maybeSingle();

    if (error) return apiError('auth/welcome-email', error);

    if (!claimed) {
      /* `claimed` is null for two completely different reasons, and this route
         used to answer both with `{ ok: true, sent: false }`:

           - the row exists and the email already went out  -> normal
           - THERE IS NO ROW                                -> #127

         The second means the signup trigger did not run, so the account has no
         14-day trial - and nothing anywhere would say so, because
         getEntitlement() reads a missing row as `free` exactly as it reads an
         expired trial. This route is the only code every signup passes through
         that already looks at that row, so it is where the difference can be
         noticed at all. */
      const { data: row } = await admin
        .from(T.user_subscriptions)
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();

      const outcome = classifyWelcomeClaim(false, !!row);
      if (outcome === 'missing-subscription-row') {
        // Reported, not thrown. The user is signed in and their session is
        // fine; failing their first request would turn a silent defect into a
        // broken signup. Loud where it needs to be loud - GlitchTip - and
        // invisible where the user is concerned.
        apiError('auth/welcome-email', new Error(missingRowReport(user.id)));
      }

      return NextResponse.json({ ok: true, sent: false, outcome });
    }

    /* LATE IS NOT SENT: the claim above stays recorded (so this is never asked again) and nothing goes out, when fewer than 13 days of the trial are left or the trial is over. See welcomeIsTooLate. */
    if (welcomeIsTooLate((done as { trial_ends_at?: string | null } | null)?.trial_ends_at, Date.now())) return NextResponse.json({ ok: true, sent: false, outcome: 'late' });
    /* F1 (PM's review, 2026-12-25): after a payment nothing is sent and the claim stays taken. X4: an account without a trial (refused as a repeat or a
       temporary address) gets the welcome in its Free form, without the trial part, if it is less than 14 days old; an older one gets nothing. */
    const sub = done as { trial_ends_at?: string | null; role?: string | null } | null;
    if (sub?.role === 'pro') return NextResponse.json({ ok: true, sent: false, outcome: 'paid' });
    const created = Date.parse((user as { created_at?: string }).created_at ?? '');
    if (!sub?.trial_ends_at && !(Number.isFinite(created) && Date.now() - created < 14 * 86_400_000)) return NextResponse.json({ ok: true, sent: false, outcome: 'no-trial' });
    const form: 'trial' | 'free' = sub?.trial_ends_at ? 'trial' : 'free';
    /* NOT "YOU ARE ON FREE" TO SOMEBODY WHO HAS JUST PAID (PM, X4): a buyer whose payment waits for this address signs up, and this mail and the claim
       (/api/whop/claim) are asked for at the same moment. With a payment waiting, no Free form is sent and the claim stays taken: Pro arrives with the
       claim, and no second mail follows. If the check cannot be read, the claim goes back and the next sign-in decides (by then a granted Pro reads
       'paid'). Then the plan is read once more, right before the send, in case the claim was granted in between. */
    if (form === 'free') {
      const waiting = await hasPendingClaim(admin, user.email);
      if (waiting === null) {
        await admin.from(T.user_subscriptions).update({ welcome_email_sent_at: null }).eq('user_id', user.id);
        return NextResponse.json({ ok: true, sent: false, outcome: 'unknown' });
      }
      if (waiting) return NextResponse.json({ ok: true, sent: false, outcome: 'payment-waiting' });
      const { data: now, error: nowErr } = await admin.from(T.user_subscriptions).select('role').eq('user_id', user.id).maybeSingle();
      if (nowErr) {
        await admin.from(T.user_subscriptions).update({ welcome_email_sent_at: null }).eq('user_id', user.id);
        return NextResponse.json({ ok: true, sent: false, outcome: 'unknown' });
      }
      if ((now as { role?: string | null } | null)?.role === 'pro') return NextResponse.json({ ok: true, sent: false, outcome: 'paid' });
    }

    /* X1: the language the page was showing (sent with the request) is used when the account has no saved setting yet. */
    const sentLocale = await readJsonCapped(req, MAX_API_BODY_BYTES).then(r => (r.value as { locale?: unknown } | null)?.locale, () => undefined);   // no body (an older page): undefined
    const metaLang = (user as { user_metadata?: { lang?: unknown } }).user_metadata?.lang;
    const sent = await sendWelcomeEmail({ to: user.email, form, locale: await welcomeEmailLocale(user.id, sentLocale, metaLang) });
    /* The claim goes back when the send fails (#5), so the next sign-in tries again; it used to stay, and one failed send meant this account never got its welcome email. */
    if (!sent) await admin.from(T.user_subscriptions).update({ welcome_email_sent_at: null }).eq('user_id', user.id);
    return NextResponse.json({ ok: true, sent });
  } catch (e) {
    return apiError('auth/welcome-email', e);
  }
}
