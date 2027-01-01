'use client';
import { safeNextPath } from '@/lib/safeNext';
import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getSupabase } from '@/lib/supabase';
import { friendlyAuthError, isExpiredLink } from '@/lib/authErrors';
import { startPasswordSetup } from '@/lib/passwordSetup';
import { wipeAuthFragment } from '@/lib/urlTokens';
import LoadingState from '@/components/LoadingState';
import { useLabels } from '@/lib/labels';
import SkipToContent from '@/components/SkipToContent';

function CallbackInner() {
  const { t } = useLabels();
  const router = useRouter();
  const params = useSearchParams();
  const [errMsg, setErrMsg] = useState('');
  // The link is out of date or was used already: plain words and a way to get a new one, not the raw text.
  const [expired, setExpired] = useState(false);
  const fail = (raw: string) => { if (isExpiredLink(raw)) setExpired(true); setErrMsg(friendlyAuthError(raw, t)); };

  useEffect(() => {
    const code = params.get('code');
    // Implicit-flow errors (magic-link redemption, Google OAuth) land in the
    // URL hash fragment, not the query string - useSearchParams() only ever
    // sees the query, so a ban rejection on those two paths was silently
    // swallowed here (falls into the `else` below, redirects with no session
    // and no explanation). Check both; query wins if somehow both are set.
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const error = params.get('error_description') ?? params.get('error')
      ?? hashParams.get('error_description') ?? hashParams.get('error');

    // Honor the ?next= the login page threaded through - same-origin paths
    // only, so the callback can't be turned into an open redirect. Shared with
    // the login page (lib/safeNext.ts) because both had the same backslash
    // hole: `/\evil.com` passed a startsWith('/') check and the browser then
    // resolved it off-origin.
    const dest = safeNextPath(params.get('next'), '/arena');

    const sb = getSupabase();
    /* AN ALREADY SIGNED-IN VISITOR IS NOT TOLD THE LINK RAN OUT (#1185 account hunt): a link opened a second time, in a second tab, or by a mail app after the first click used up its one-time code answers with an
       error although the person is in. The session is looked for first (bounded); only without one is the message shown. */
    if (error) {
      /* J5 (PM's review, 2026-12-25): a signed-in person whose link expired (an email change opened too late) goes to Settings, which says the link expired, instead
         of landing elsewhere with nothing said. */
      /* ROW 311: only the email-change link (it returns to /settings?email=1, app/api/account/email; a link sent before that returns to /settings) goes to Settings' "That email link has expired". A sign-up
         or sign-in link opened a second time (a mail app's preview, a second tab) by someone already signed in goes where it was going (the plan picked on
         /upgrade, the coin they were on), and nothing false is said. */
      const settle = (signedIn: boolean) => { if (signedIn) router.replace(isExpiredLink(error) && (dest === '/settings' || dest.startsWith('/settings?email=1')) ? '/settings?link=expired' : dest); else fail(error); };
      if (!sb) { settle(false); return; }
      Promise.race([sb.auth.getSession(), new Promise<null>(resolve => setTimeout(() => resolve(null), 4000))])
        .then(found => settle(!!found?.data.session))
        .catch(() => settle(false));
      return;
    }

    if (!sb) { router.push('/'); return; }

    if (code) {
      // PKCE flow: exchange auth code for session
      sb.auth.exchangeCodeForSession(code).then(({ error }) => {
        if (error) fail(error.message);
        else router.push(dest);
      }).catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
    } else if (params.get('pw') === '1') {
      /* A confirmed password sign-up chooses its password now. getSession() waits for the link's token to be taken in; it can hang
         (#727), so it is bounded. */
      Promise.race([sb.auth.getSession(), new Promise<null>(resolve => setTimeout(() => resolve(null), 8000))])
        .then(found => {
          wipeAuthFragment();
          const userId = found?.data.session?.user.id;
          if (!userId) { router.replace(dest); return; }
          startPasswordSetup({ userId, next: dest });
          /* The way on is also carried in the address, so a screen opened where this tab's storage is not kept (a mail app's own browser, another tab) still knows where to go. */
          router.replace(`/reset-password?next=${encodeURIComponent(dest)}&pw=1`);
        })
        .catch(() => { wipeAuthFragment(); router.replace(dest); });
    } else {
      /* Implicit flow: Supabase picks the token up from the URL hash. The client takes the session out of the fragment first; only then is the address cleaned and the page left, so the callback
         address with the session in it is not kept in history (account hunt S2, PM 2026-12-10). */
      Promise.race([sb.auth.getSession(), new Promise<null>(resolve => setTimeout(() => resolve(null), 8000))])
        .then(() => { wipeAuthFragment(); router.replace(dest); })
        .catch(() => { wipeAuthFragment(); router.replace(dest); });
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  if (errMsg) {
    return (
      <div className="login-wrap">
      <SkipToContent />
        <div className="login-card" id="main-content" tabIndex={-1}>
          <div className="login-logo">Liquidity<span>HQ</span></div>
          <div className="login-error" data-testid="login-error" style={{ marginTop: 24, textAlign: 'left' }}>
            {expired ? t('AUTH_CALLBACK_LINK_EXPIRED') : t('AUTH_CALLBACK_FAILED', { message: errMsg })}
          </div>
          {/*
            Deliberately a plain <a>, not next/link. This branch only renders
            after a sign-in attempt already failed, and this page can be reached
            with error tokens sitting in the URL hash and a Supabase client left
            half-initialised by a failed exchangeCodeForSession. A client-side
            navigation would carry that state into the retry; a full document
            load is what actually gives "Try again" a clean slate.
          */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/login" className="login-back-btn" style={{ display: 'block', textAlign: 'center', marginTop: 16 }}>
            {expired ? t('AUTH_CALLBACK_NEW_LINK') : t('COMMON_TRY_AGAIN')}
          </a>
        </div>
      </div>
    );
  }

  return <LoadingState message={t('AUTH_CALLBACK_SIGNING_IN')} fullPage />;
}

// useSearchParams requires a Suspense boundary in Next.js App Router
export default function AuthCallbackPage() {
  const { t } = useLabels();
  return (
    <Suspense fallback={<LoadingState message={t('COMMON_LOADING')} fullPage />}>
      <CallbackInner />
    </Suspense>
  );
}
