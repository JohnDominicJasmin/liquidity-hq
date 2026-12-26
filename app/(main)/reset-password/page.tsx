'use client';
import { IconDone } from '@/components/icons';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase';
import { friendlyAuthError } from '@/lib/authErrors';
import { updatePassword, signOutOtherSessions, isRecentSignIn } from '@/lib/authSession';
import LoadingState from '@/components/LoadingState';
import PasswordField from '@/components/PasswordField';
import { passwordMeetsPolicy } from '@/lib/passwordPolicy';
import { useLabels } from '@/lib/labels';
import { readPasswordSetup, endPasswordSetup, type PasswordSetup } from '@/lib/passwordSetup';
import SkipToContent from '@/components/SkipToContent';
import { wipeAuthFragment } from '@/lib/urlTokens';
import { safeNextPath } from '@/lib/safeNext';

// Landed on directly from the password-reset email link
// (resetPasswordForEmail's redirectTo), not routed through /auth/callback -
// a recovery link needs its own "set a new password" form, not the normal
// "sign in and go to the dashboard" handling that page does. Supabase's
// client SDK auto-detects the access_token in the URL hash (implicit flow,
// same as everywhere else in this app) and fires a PASSWORD_RECOVERY auth
// event once it's parsed - that's the signal this form is safe to show.
export default function ResetPasswordPage() {
  const router = useRouter();
  const { t } = useLabels();
  const [ready, setReady]     = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword]               = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [done, setDone]       = useState(false);
  /** Set when the visitor came from confirming their address rather than from a reset email. */
  const [setup, setSetup]     = useState<PasswordSetup | null>(null);
  /** Where the confirmation sends the visitor next, from the address (?next=, a same-site path only). Read before the tab's stored copy: that one is missing when the link was opened in a different browser or tab. '' for a reset email, which has none. */
  const [urlNext, setUrlNext] = useState('');
  const goTo = urlNext || setup?.next || '/dashboard';

  useEffect(() => {
    setUrlNext(safeNextPath(new URLSearchParams(window.location.search).get('next'), ''));
    const sb = getSupabase();
    if (!sb) { setInvalid(true); return; }

    // A recovery link's redirect carries type=recovery in the URL hash.
    // Without that marker there's no possibility this visit came from an
    // actual reset email - e.g. someone opened this URL directly, or a
    // prior user on a shared device left an ordinary session behind. In
    // that case getSession() below would still resolve truthy (their
    // regular session, not a recovery one), which would wrongly let this
    // form treat "already signed in" as "link verified" and skip the
    // invalid-link gate entirely.
    const isRecoveryRedirect = window.location.hash.includes('type=recovery');
    if (!isRecoveryRedirect) {
      // The other way in: this tab has just confirmed an address, and the session is that same account's.
      const pending = readPasswordSetup();
      if (!pending) {
        /* NO STORED PASS (a mail app's own browser, a tab with storage off): the address still says this is a sign-up confirmation (?pw=1, put there by /auth/callback), and the session in this tab must be the one the link just made: an address confirmed, and a sign-in within the last 10 minutes (the same recent-sign-in rule Settings applies before a first password). A session left behind on a shared device is neither, and ?next= alone proves nothing. A reset email carries type=recovery and never gets here. */
        if (new URLSearchParams(window.location.search).get('pw') !== '1') { setInvalid(true); return; }
        const fallbackLimit = setTimeout(() => setReady(r => { if (!r) setInvalid(true); return r; }), 4000);
        sb.auth.getSession().then(({ data }) => {
          const u = data.session?.user;
          if (u && u.email_confirmed_at && isRecentSignIn(u.last_sign_in_at)) {
            setSetup({ userId: u.id, next: safeNextPath(new URLSearchParams(window.location.search).get('next'), '/dashboard') });
            setReady(true);
          } else setInvalid(true);
        });
        return () => clearTimeout(fallbackLimit);
      }
      const limit = setTimeout(() => setReady(r => { if (!r) setInvalid(true); return r; }), 4000);
      sb.auth.getSession().then(({ data }) => {
        if (data.session?.user.id === pending.userId) { setSetup(pending); setReady(true); }
        else { endPasswordSetup(); setInvalid(true); }
      });
      return () => clearTimeout(limit);
    }

    const { data: { subscription } } = sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setReady(true);
    });

    // If the hash was already parsed before this listener attached (e.g. a
    // fast reload), a recovery session may already be live - check directly
    // rather than waiting for an event that already fired. Safe here since
    // isRecoveryRedirect already confirmed this navigation came from the
    // reset email link.
    sb.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });

    // No valid recovery link within a few seconds - either it's expired,
    // already used, or this page was opened directly with nothing to act on.
    const timeout = setTimeout(() => setReady(r => { if (!r) setInvalid(true); return r; }), 4000);

    return () => { subscription.unsubscribe(); clearTimeout(timeout); };
  }, []);

  /* The link's session is in the client now: take it out of the address (account hunt S2). */
  useEffect(() => { if (ready) wipeAuthFragment(); }, [ready]);

  const submit = async () => {
    if (!password) return;
    if (password !== confirmPassword) { setError(t('LOGIN_PASSWORD_MISMATCH')); return; }
    if (!passwordMeetsPolicy(password)) { setError(t('LOGIN_PASSWORD_POLICY_ERROR')); return; }
    const sb = getSupabase();
    if (!sb) { setError(t('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED')); return; }
    setLoading(true);
    setError('');
    // Bounded (#1173) - same hang as Settings' password form.
    const { error } = await updatePassword(sb, password);
    // The 15 s bound fired, so the password may have changed anyway: end the other sessions in that case too (harmless if it
    // did not). Not awaited, never throws (signOutOtherSessions returns its error), and this session is kept (QA review of #2587).
    if (error?.unconfirmed) void signOutOtherSessions(sb).then(e => { if (e) console.error('[auth] ending other sessions after an unconfirmed reset failed:', e); });
    if (error) { setLoading(false); setError(friendlyAuthError(error.message, t)); return; }
    // A reset is how someone takes an account back: end the sessions opened
    // with the old password, keep this one (#1113). Best effort - the password
    // has already changed, so a failure here is logged, not shown.
    const othersError = await signOutOtherSessions(sb);
    if (othersError) console.error('[auth] ending other sessions after reset failed:', othersError);
    setLoading(false);
    setDone(true);
    endPasswordSetup();
    setTimeout(() => router.replace(goTo), 1500);   // V12: replace, so Back does not show the finished form again
  };

  if (invalid) {
    return (
      <div className="login-wrap login-term-wrap">
      <SkipToContent />
        <div className="login-card" id="main-content" tabIndex={-1}>
          <div className="login-logo">Liquidity<span>HQ</span></div>
          <div className="login-error" data-testid="login-error" style={{ marginTop: 16 }}>{t('RESET_PASSWORD_INVALID_LINK')}</div>
          <Link href="/forgot-password" className="login-back-btn" style={{ display: 'block', marginTop: 14 }}>
            {t('RESET_PASSWORD_REQUEST_NEW_LINK')}
          </Link>
        </div>
      </div>
    );
  }

  if (!ready) return <LoadingState message={t('LOGIN_LOADING')} fullPage />;

  return (
    <div className="login-wrap login-term-wrap">
      <SkipToContent />
      <h1 className="sr-only">{t('AUTH_H1_RESET')}</h1>
      <div className="login-card" id="main-content" tabIndex={-1}>
        <div className="login-logo">Liquidity<span>HQ</span></div>
        <p className="login-sub">{t(setup ? 'AUTH_CONFIRMED_CHOOSE_PASSWORD' : 'RESET_PASSWORD_SUBTITLE')}</p>

        {done ? (
          <div className="login-success">
            <div className="login-success-icon"><IconDone /></div>
            <div className="login-success-title">{t('RESET_PASSWORD_SUCCESS_TITLE')}</div>
            {/* It names the dashboard, so it is shown only when that is where the visitor goes. */}
            {goTo === '/dashboard' && <div className="login-success-desc">{t('RESET_PASSWORD_SUCCESS_DESC')}</div>}
          </div>
        ) : (
          <>
            <div className="login-email-wrap">
              <PasswordField
                label={t('LOGIN_PASSWORD_NEW_PLACEHOLDER')}
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                showRules
                invalid={!!error}
                describedBy="reset-error"
              />
              <PasswordField
                label={t('LOGIN_PASSWORD_CONFIRM_PLACEHOLDER')}
                value={confirmPassword}
                onChange={setConfirmPassword}
                /* No second submit while one runs (QA review of #2587): the button is disabled while loading, Enter was not, and the
                   others-call made that window up to ~8 s longer. Guarded here, beside the button's own `disabled={loading}`. */
                onEnter={() => { if (!loading) void submit(); }}
                autoComplete="new-password"
                invalid={!!error}
                describedBy="reset-error"
              />
              <button
                className="login-email-btn"
                onClick={submit}
                disabled={loading || !password || !confirmPassword}
              >
                {loading ? <span className="login-spinner" /> : t('RESET_PASSWORD_SUBMIT_BUTTON')}
              </button>
            </div>

            {/* The alert container is always in the page, empty, and the error text lands in it (WCAG 4.1.3; the /login and /forgot-password pattern: .login-error:empty collapses it). A role="alert" created together with its text is not announced. */}
            <div className="login-error" id="reset-error" data-testid="login-error" role="alert">{error}</div>
          </>
        )}
      </div>
    </div>
  );
}
