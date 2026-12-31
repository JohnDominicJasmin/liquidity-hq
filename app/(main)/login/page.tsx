'use client';
import { IconMail } from '@/components/icons';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { withSignInLimit } from '@/lib/signInDeadline';
import { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import CaptchaStuckHint, { useCaptchaWidget } from '@/components/CaptchaStuckHint';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { getSupabase } from '@/lib/supabase';
import { track } from '@/lib/analytics';
import { useAuth } from '@/components/AuthProvider';
import { friendlyAuthError, isEmailNotConfirmed } from '@/lib/authErrors';
import { safeNextPath } from '@/lib/safeNext';
import { isRecentSignIn } from '@/lib/authSession';
import LoadingState from '@/components/LoadingState';
import PasswordField from '@/components/PasswordField';
import { randomSignupPassword } from '@/lib/passwordPolicy';
import { useLabels } from '@/lib/labels';
import { focusOnDesktop } from '@/lib/focusOnDesktop';
import SkipToContent from '@/components/SkipToContent';
import { KEPT_PREFIX, useKeptChoice, useKeptText } from '@/lib/useKeptChoice';

// Only rendered once NEXT_PUBLIC_TURNSTILE_SITE_KEY is set - until then the
// magic-link form works exactly as before (no widget, no token required).
// Site keys are meant to be public (Cloudflare's own docs embed them
// client-side); the paired Secret key lives only in Supabase's Auth
// dashboard config and never touches this app.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

function LoginInner() {
  const searchParams = useSearchParams();
  const router       = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isSignup     = searchParams.get('signup') === '1';
  const nextUrl      = safeNextPath(searchParams.get('next'), '/dashboard');
  /* SIGN IN AGAIN TO CONTINUE (account hunt S4, PM 2026-12-10): a step that needs the person present (deleting the account, changing the sign-in email, a first password) sends them here with reauth=1. The form stays open for a signed-in
     visitor until they have signed in again, then they go on to `next`. */
  const reauth        = searchParams.get('reauth') === '1';
  const [email, setEmail]               = useState('');
  const [emailSent, setEmailSent]       = useState(false);
  /* 142qd6: the magic-link screen can send the link again, once per send (the same rule as the sign-up resend). */
  const [linkResend, setLinkResend]     = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [emailLoading, setEmailLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError]               = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaErr, setCaptchaErr] = useState(false);
  const turnstileRef = useRef<TurnstileInstance>(null);
  const magicCap = useCaptchaWidget();
  const linkCap = useCaptchaWidget();   // the check on the "Check your inbox" screen
  /* The check on the "Confirm your email" screen: Auth checks the captcha on a resend too, so the resend carries a fresh token like the link resend above. */
  const confirmCap = useCaptchaWidget();
  const [confirmCaptchaToken, setConfirmCaptchaToken] = useState('');
  const [confirmCaptchaErr, setConfirmCaptchaErr] = useState(false);
  const [confirmCaptchaTry, setConfirmCaptchaTry] = useState(0);
  const confirmTurnstileRef = useRef<TurnstileInstance>(null);
  // 142k: "Try again" on a security check that did not load builds the widget again (a new key), instead of asking the visitor to reload the page.
  const [captchaTry, setCaptchaTry] = useState(0);
  const [pwCaptchaTry, setPwCaptchaTry] = useState(0);
  const { t, locale } = useLabels();
  /* The page's language goes to the account with the sign-in email request, so the auth email template can speak it (data.lang is the new user's metadata). English is the template's own language, so it is not sent. */
  const langData = locale !== 'en' ? { data: { lang: locale } } : {};

  // ── Password auth - an alternative to the default magic-link flow above,
  // not a replacement. 'link' is the default every existing user already
  // knows; 'password' reveals a self-contained sign-in/create-account form
  // with its own Turnstile + submit. Kept as local UI state, not a route, so
  // switching is instant and doesn't lose the ?next= carry-through.
  /* V11 (navigation plan): the password form and the typed email stay when the visitor goes to Forgot password and comes Back (this tab only, cleared at
     sign-out). The password itself is never kept. */
  const [authMethod, setAuthMethod]     = useKeptChoice<'link' | 'password'>('login-method', 'link', ['link', 'password']);
  const [pwMode, setPwMode]             = useState<'signin' | 'signup'>(isSignup ? 'signup' : 'signin');
  const [pwEmail, setPwEmail]           = useKeptText('login-email');
  // The kept email is only for coming Back to this form: once someone is signed in it is removed (security review of the navigation batch).
  useEffect(() => { if (user) { try { sessionStorage.removeItem(KEPT_PREFIX + 'login-email'); sessionStorage.removeItem(KEPT_PREFIX + 'login-method'); } catch { /* storage blocked */ } } }, [user]);
  const [password, setPassword]         = useState('');
  const [pwLoading, setPwLoading]       = useState(false);
  const [pwError, setPwError]           = useState('');
  /* Set when a password sign-in failed because the email was never confirmed: shows the resend action (#10). */
  const [needsConfirm, setNeedsConfirm]   = useState(false);
  const [resendState, setResendState]     = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  /* A confirmation that never arrived can be sent again after 30 seconds (it used to be disabled for good once sent). */
  useEffect(() => {
    if (resendState !== 'sent') return;
    const id = setTimeout(() => setResendState('idle'), 30_000);
    return () => clearTimeout(id);
  }, [resendState]);
  const [pwCaptchaToken, setPwCaptchaToken] = useState('');
  const [pwCaptchaErr, setPwCaptchaErr] = useState(false);
  const [confirmEmailSent, setConfirmEmailSent] = useState(false);
  const pwTurnstileRef = useRef<TurnstileInstance>(null);
  const pwCap = useCaptchaWidget();
  /* A sign-in refused as banned asks the server why, once there is a fresh Turnstile token: the one used to sign in is spent. */
  const [banAsk, setBanAsk] = useState<{ email: string; password: string; message: string } | null>(null);

  useEffect(() => {
    if (!banAsk || (TURNSTILE_SITE_KEY && !pwCaptchaToken)) return;
    const ask = banAsk;
    const token = pwCaptchaToken;
    setBanAsk(null);
    // This token is spent by the question, so the form gets another.
    if (token) { pwTurnstileRef.current?.reset(); setPwCaptchaToken(''); }
    fetch('/api/auth/ban-reason', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ask.email, password: ask.password, ...(token ? { captchaToken: token } : {}) }),
      signal: deadlineSignal(15_000),   // row 310: a slow answer ends like a failed one (the plain blocked line)
    })
      .then(res => res.json())
      .then((j: { reason?: string | null }) => {
        if (j.reason) setPwError(t('LOGIN_BAN_REASON', { message: ask.message, reason: j.reason }));
      })
      .catch(() => {});
  }, [banAsk, pwCaptchaToken]);

  // Already signed in - the login form has nothing to offer, go where the
  // user was headed (?next=) or to the dashboard.
  const settled = !!user && (!reauth || isRecentSignIn(user.last_sign_in_at));
  useEffect(() => {
    if (!authLoading && settled) router.replace(nextUrl);
  }, [authLoading, settled, nextUrl, router]);

  // Carry ?next= through the OAuth/magic-link round trip so /auth/callback
  // can land the user where they originally wanted to go.
  const callbackUrl = () =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextUrl)}`;

  /* A password sign-up: its confirmation link leads on to the password screen (lib/passwordSetup.ts). */
  const passwordCallbackUrl = () => `${callbackUrl()}&pw=1`;

  /* Back to this page from Google's (back/forward cache): the page comes back with its state, so the Google button is not left spinning. Same as /upgrade. */
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) setGoogleLoading(false); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  /* Send the sign-up confirmation again, with the captcha token of the widget on the same screen (single use: reset after). */
  const resendConfirmation = async (token: string, reset: () => void) => {
    const sb = getSupabase();
    if (!sb || (TURNSTILE_SITE_KEY && !token)) { setResendState('failed'); return; }
    setResendState('sending');
    const { error } = await withSignInLimit(sb.auth.resend({ type: 'signup', email: pwEmail.trim(), options: { emailRedirectTo: passwordCallbackUrl(), ...(token ? { captchaToken: token } : {}) } }));
    reset();
    setResendState(error ? 'failed' : 'sent');
  };

  const signInWithGoogle = async () => {
    const sb = getSupabase();
    if (!sb) { setError(t('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED')); return; }
    setGoogleLoading(true);
    setError('');
    track.signIn('google');
    const { error } = await withSignInLimit(sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: callbackUrl(),
      },
    }));
    if (error) { setError(friendlyAuthError(error.message, t)); setGoogleLoading(false); }
    // On success, browser navigates away - no need to reset loading
  };

  const sendMagicLink = async () => {
    const trimmed = email.trim();
    if (!trimmed || emailLoading) return;   // Enter is not the button: no second request while one runs
    // Once a site key is configured, Supabase's server-side CAPTCHA
    // protection (once you enable it in the dashboard) rejects any
    // signInWithOtp call with no/invalid captchaToken - block submission
    // client-side too so the user sees "complete the check" instead of a
    // raw server error.
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError(t('LOGIN_ERROR_COMPLETE_VERIFICATION'));
      return;
    }
    const sb = getSupabase();
    if (!sb) { setError(t('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED')); return; }
    setEmailLoading(true);
    setError('');
    track.signIn('magic_link');
    const { error } = await withSignInLimit(sb.auth.signInWithOtp({
      email: trimmed,
      options: {
        emailRedirectTo: callbackUrl(),
        ...langData,
        ...(captchaToken ? { captchaToken } : {}),
      },
    }));
    setEmailLoading(false);
    // Turnstile tokens are single-use - reset regardless of outcome so a
    // retry (e.g. after a typo) gets a fresh token instead of a stale one.
    turnstileRef.current?.reset();
    setCaptchaToken('');
    if (error) setError(friendlyAuthError(error.message, t));
    else { setLinkResend('idle'); linkCap.reset(); setEmailSent(true); }
  };

  /* Same call as the first send, from the screen that says it was sent. A fresh security check is needed each time, so that screen carries its own. */
  const resendMagicLink = async () => {
    const trimmed = email.trim();
    const sb = getSupabase();
    if (!trimmed || !sb || (TURNSTILE_SITE_KEY && !captchaToken)) { setLinkResend('failed'); return; }
    setLinkResend('sending');
    const { error } = await withSignInLimit(sb.auth.signInWithOtp({
      email: trimmed,
      options: { emailRedirectTo: callbackUrl(), ...langData, ...(captchaToken ? { captchaToken } : {}) },
    }));
    turnstileRef.current?.reset();
    setCaptchaToken('');
    setLinkResend(error ? 'failed' : 'sent');
  };

  const submitPassword = async () => {
    const trimmed = pwEmail.trim();
    if (!trimmed || (pwMode === 'signin' && !password) || pwLoading) return;   // Enter is not the button: no second request while one runs
    if (TURNSTILE_SITE_KEY && !pwCaptchaToken) {
      setPwError(t('LOGIN_ERROR_COMPLETE_VERIFICATION'));
      return;
    }
    const sb = getSupabase();
    if (!sb) { setPwError(t('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED')); return; }
    setPwLoading(true);
    setPwError('');
    setBanAsk(null);

    if (pwMode === 'signup') {
      track.signIn('password_signup');
      /* THE SIGN-UP ASKS FOR THE EMAIL ONLY (first-hour bug hunt #6): the password is chosen once, on the screen after the confirmation link (the database blanks the one given here until then), so the
         account is created with a password nobody knows instead of making the visitor type one twice for nothing. */
      const { data, error } = await withSignInLimit(sb.auth.signUp({
        email: trimmed,
        password: randomSignupPassword(),
        options: {
          emailRedirectTo: passwordCallbackUrl(),
          ...langData,
          ...(pwCaptchaToken ? { captchaToken: pwCaptchaToken } : {}),
        },
      }));
      setPwLoading(false);
      pwTurnstileRef.current?.reset();
      setPwCaptchaToken('');
      if (error) { setPwError(friendlyAuthError(error.message, t)); return; }
      // Same account-creation path as magic-link (auth.users insert), so the
      // existing signup trial / disposable-domain / IP-velocity protections
      // all apply here too - nothing bypasses them just because this is a
      // different frontend form.
      if (data.session) {
        // Confirm-email is off for this project - already signed in, the
        // redirect effect above fires once `user` updates.
        return;
      }
      /* THE SAME SCREEN FOR AN ADDRESS THAT ALREADY HAS AN ACCOUNT (account hunt S1, PM 2026-12-10): Auth answers a repeat sign-up in the same shape on purpose, and this page used to read `identities: []` and say
         "already registered", which let anyone find out who has an account. The confirmation screen below is now the answer for every address, worded so it is true for both. */
      // Confirm-email is on - Supabase created the user but withheld a
      // session until the emailed link is clicked. Show the same "check your
      // inbox" pattern the magic-link flow already uses.
      setResendState('idle');
      setConfirmEmailSent(true);
    } else {
      track.signIn('password_signin');
      const { error } = await withSignInLimit(sb.auth.signInWithPassword({
        email: trimmed,
        password,
        ...(pwCaptchaToken ? { options: { captchaToken: pwCaptchaToken } } : {}),
      }));
      setPwLoading(false);
      pwTurnstileRef.current?.reset();
      setPwCaptchaToken('');
      if (error) {
        setPwError(friendlyAuthError(error.message, t));
        setNeedsConfirm(isEmailNotConfirmed(error.message));
        setResendState('idle');
        // Password + this exact failure together prove account ownership -
        // the ban-reason endpoint re-verifies both server-side before ever
        // touching ban_reason, so this is safe to fire eagerly.
        if (/banned/i.test(error.message)) setBanAsk({ email: trimmed, password, message: friendlyAuthError(error.message, t) });
      }
      // On success, onAuthStateChange updates `user` and the redirect effect fires.
    }
  };

  // While the session is resolving (or a redirect is in flight), show the
  // spinner card instead of flashing the sign-in form at a signed-in user.
  if (authLoading || settled) return <LoginFallback />;

  return (
    <div className="login-wrap login-term-wrap">
      <SkipToContent />
      <h1 className="sr-only">{isSignup ? t('AUTH_H1_SIGN_UP') : t('AUTH_H1_SIGN_IN')}</h1>
      <div className="login-card" id="main-content" tabIndex={-1}>

        {/* Logo */}
        <div className="login-logo">Liquidity<span>HQ</span></div>
        <p className="login-sub">{reauth ? t('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE') : isSignup ? t('LOGIN_SUBTITLE_SIGNUP') : t('LOGIN_SUBTITLE_SIGNIN')}</p>

        {authMethod === 'link' ? (
          emailSent ? (
            /* ── Magic link sent ── */
            <div className="login-success">
              <div className="login-success-icon"><IconMail /></div>
              <div className="login-success-title">{t('LOGIN_SUCCESS_TITLE')}</div>
              <div className="login-success-desc">
                {t('LOGIN_SUCCESS_DESC_PRE')} <strong>{email}</strong>.<br />
                {t('LOGIN_SUCCESS_DESC_POST')}
              </div>
              <div className="login-success-desc" data-testid="login-check-spam">{t('LOGIN_CHECK_SPAM')}</div>
              {TURNSTILE_SITE_KEY && linkResend !== 'sent' && <CaptchaStuckHint waiting={!captchaToken} widgetId="cf-turnstile-link-resend" errored={captchaErr} rendered={linkCap.rendered} interactive={linkCap.interactive} onRetry={() => { setCaptchaErr(false); setCaptchaToken(''); linkCap.reset(); setCaptchaTry(n => n + 1); }} />}
              {TURNSTILE_SITE_KEY && linkResend !== 'sent' && (
                <Turnstile
                  key={captchaTry}
                  id="cf-turnstile-link-resend"
                  {...linkCap.handlers}
                  ref={turnstileRef}
                  siteKey={TURNSTILE_SITE_KEY}
                  onSuccess={t => { setCaptchaErr(false); setCaptchaToken(t); }}
                  onExpire={() => setCaptchaToken('')}
                  onError={() => { setCaptchaToken(''); setCaptchaErr(true); }}
                  className="login-turnstile"
                />
              )}
              <button
                type="button"
                className="login-back-btn"
                data-testid="login-resend-link"
                aria-live="polite"
                disabled={linkResend === 'sending' || linkResend === 'sent' || (!!TURNSTILE_SITE_KEY && !captchaToken)}
                onClick={resendMagicLink}
              >
                {linkResend === 'sent' ? t('LOGIN_RESEND_LINK_SENT') : linkResend === 'failed' ? t('LOGIN_RESEND_CONFIRM_FAILED') : t('LOGIN_RESEND_LINK_BUTTON')}
              </button>
              <button className="login-back-btn" onClick={() => { setEmailSent(false); setEmail(''); setLinkResend('idle'); }}>
                {t('LOGIN_USE_DIFFERENT_EMAIL_BUTTON')}
              </button>
            </div>
          ) : (
            <>
              {/* ── Google OAuth ── */}
              <button
                className="login-google-btn"
                onClick={signInWithGoogle}
                disabled={googleLoading}
              >
                {googleLoading
                  ? <span className="login-spinner" />
                  : (
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908C16.658 14.253 17.64 11.945 17.64 9.2z" fill="#4285F4"/>
                      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
                      <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
                      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
                    </svg>
                  )
                }
                {googleLoading ? t('LOGIN_GOOGLE_SIGNING_IN') : t('LOGIN_GOOGLE_CONTINUE_BUTTON')}
              </button>

              {/* ── Divider ── */}
              <div className="login-divider"><span>{t('LOGIN_DIVIDER_OR')}</span></div>

              {/* ── Email magic link ── */}
              <div className="login-email-wrap">
                <div className="login-field">
                  <label className="login-field-label" htmlFor="magic-email">
                    {t('LOGIN_FIELD_LABEL_EMAIL')}
                  </label>
                  <input
                    id="magic-email"
                    aria-invalid={!!error || undefined}
                    aria-describedby={error ? 'magic-error' : undefined}
                    type="email"
                    className="login-email-input" data-testid="login-email"
                    placeholder={t('LOGIN_EMAIL_INPUT_PLACEHOLDER')}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && sendMagicLink()}
                    autoComplete="email"
                    ref={focusOnDesktop}
                  />
                </div>
                <button
                  className="login-email-btn"
                  onClick={sendMagicLink}
                  disabled={emailLoading || !email.trim() || (!!TURNSTILE_SITE_KEY && !captchaToken)}
                >
                  {emailLoading ? <span className="login-spinner" /> : t('LOGIN_SEND_MAGIC_LINK_BUTTON')}
                </button>
              </div>

              {/* CAPTCHA - only rendered once a site key is configured, so the
                  form works unchanged until Turnstile is actually set up. */}
              {TURNSTILE_SITE_KEY && <CaptchaStuckHint waiting={!captchaToken} widgetId="cf-turnstile-magiclink" errored={captchaErr} rendered={magicCap.rendered} interactive={magicCap.interactive} onRetry={() => { setCaptchaErr(false); setCaptchaToken(''); magicCap.reset(); setCaptchaTry(n => n + 1); }} googleAbove />}
              {TURNSTILE_SITE_KEY && (
                <Turnstile
                  key={captchaTry}
                  id="cf-turnstile-magiclink"
                  {...magicCap.handlers}
                  ref={turnstileRef}
                  siteKey={TURNSTILE_SITE_KEY}
                  onSuccess={t => { setCaptchaErr(false); setCaptchaToken(t); }}
                  onExpire={() => setCaptchaToken('')}
                  onError={() => { setCaptchaToken(''); setCaptchaErr(true); }}
                  className="login-turnstile"
                />
              )}

              {/* Rendered unconditionally, empty until there is an error.
                  WCAG 2.2 SC 4.1.3 Status Messages (AA): this used to be
                  `{error && <div className="login-error">}` with no role, so a
                  screen reader user submitted, heard nothing, and had no way to
                  tell whether anything had happened.
                  The container must be in the DOM BEFORE the text arrives - a
                  live region inserted at the same moment as its content is
                  unreliably announced, which is why this is not simply
                  `role="alert"` bolted onto the conditional version.
                  `.login-error:empty` collapses it visually without
                  `display: none`, which would remove it from the accessibility
                  tree and reintroduce the bug. */}
              <div className="login-error" id="magic-error" data-testid="login-error" role="alert">{error}</div>

              <button
                className="login-back-btn"
                style={{ marginTop: 14 }}
                onClick={() => { setAuthMethod('password'); setPwError(''); }}
              >
                {t('LOGIN_USE_PASSWORD_LINK')}
              </button>
            </>
          )
        ) : (
          confirmEmailSent ? (
            /* ── Sign-up confirmation email sent ── */
            <div className="login-success">
              <div className="login-success-icon"><IconMail /></div>
              <div className="login-success-title">{t('LOGIN_CONFIRM_EMAIL_TITLE')}</div>
              <div className="login-success-desc" data-testid="signup-neutral">
                {t('AUTH_SIGNUP_NEUTRAL_SENT')}<br />
                {t('AUTH_SIGNUP_NEUTRAL_HAVE_ACCOUNT')}{' '}
                <button type="button" className="login-back-btn" style={{ display: 'inline', minHeight: 44, padding: '0 6px' }} onClick={() => { setConfirmEmailSent(false); setPwMode('signin'); setPassword(''); }}>{t('LOGIN_TAB_SIGNIN')}</button>
                {' '}<Link href="/forgot-password" className="login-back-btn" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 6px' }}>{t('AUTH_SIGNUP_NEUTRAL_RESET')}</Link>
              </div>
              <div className="login-success-desc" data-testid="login-check-spam">{t('LOGIN_CHECK_SPAM')}</div>
              {/* 142qd6: the confirmation can be sent again from here (the same call as the resend under a refused sign-in), with this screen's own check. */}
              {TURNSTILE_SITE_KEY && resendState !== 'sent' && <CaptchaStuckHint waiting={!confirmCaptchaToken} widgetId="cf-turnstile-confirm-resend" errored={confirmCaptchaErr} rendered={confirmCap.rendered} interactive={confirmCap.interactive} onRetry={() => { setConfirmCaptchaErr(false); setConfirmCaptchaToken(''); confirmCap.reset(); setConfirmCaptchaTry(n => n + 1); }} />}
              {TURNSTILE_SITE_KEY && resendState !== 'sent' && (
                <Turnstile
                  key={confirmCaptchaTry}
                  id="cf-turnstile-confirm-resend"
                  {...confirmCap.handlers}
                  ref={confirmTurnstileRef}
                  siteKey={TURNSTILE_SITE_KEY}
                  onSuccess={t => { setConfirmCaptchaErr(false); setConfirmCaptchaToken(t); }}
                  onExpire={() => setConfirmCaptchaToken('')}
                  onError={() => { setConfirmCaptchaToken(''); setConfirmCaptchaErr(true); }}
                  className="login-turnstile"
                />
              )}
              <button
                type="button"
                className="login-back-btn"
                data-testid="login-resend-confirmation"
                disabled={resendState === 'sending' || resendState === 'sent' || (!!TURNSTILE_SITE_KEY && !confirmCaptchaToken)}
                onClick={() => { void resendConfirmation(confirmCaptchaToken, () => { confirmTurnstileRef.current?.reset(); setConfirmCaptchaToken(''); }); }}
              >
                {resendState === 'sent' ? t('LOGIN_RESEND_CONFIRM_SENT') : resendState === 'failed' ? t('LOGIN_RESEND_CONFIRM_FAILED') : t('LOGIN_RESEND_CONFIRM_BUTTON')}
              </button>
              <button className="login-back-btn" onClick={() => { setConfirmEmailSent(false); setPwEmail(''); setPassword(''); }}>
                {t('LOGIN_USE_DIFFERENT_EMAIL_BUTTON')}
              </button>
            </div>
          ) : (
            <>
              {/* ── Sign in / Create account tabs ── */}
              <div className="login-pw-tabs">
                <button
                  className={`login-pw-tab${pwMode === 'signin' ? ' on' : ''}`}
                  onClick={() => { setPwMode('signin'); setPwError(''); }}
                >
                  {t('LOGIN_TAB_SIGNIN')}
                </button>
                <button
                  className={`login-pw-tab${pwMode === 'signup' ? ' on' : ''}`}
                  onClick={() => { setPwMode('signup'); setPwError(''); }}
                >
                  {t('LOGIN_TAB_SIGNUP')}
                </button>
              </div>

              <div className="login-email-wrap">
                <div className="login-field">
                  <label className="login-field-label" htmlFor="pw-email">
                    {t('LOGIN_FIELD_LABEL_EMAIL')}
                  </label>
                  <input
                    id="pw-email"
                    aria-invalid={!!pwError || undefined}
                    aria-describedby={pwError ? 'pw-error' : undefined}
                    type="email"
                    className="login-email-input" data-testid="login-email"
                    placeholder={t('LOGIN_EMAIL_INPUT_PLACEHOLDER')}
                    value={pwEmail}
                    onChange={e => setPwEmail(e.target.value)}
                    autoComplete="email"
                    ref={focusOnDesktop}
                  />
                </div>
                {pwMode === 'signin' ? (
                  <PasswordField
                    label={t('LOGIN_PASSWORD_PLACEHOLDER')}
                    value={password}
                    onChange={setPassword}
                    onEnter={submitPassword}
                    autoComplete="current-password"
                    invalid={!!pwError}
                    describedBy="pw-error"
                  />
                ) : (
                  <p className="login-sub" data-testid="signup-password-later" style={{ margin: 0 }}>{t('LOGIN_SIGNUP_PASSWORD_LATER')}</p>
                )}
                <button
                  className="login-email-btn"
                  onClick={submitPassword}
                  disabled={pwLoading || !pwEmail.trim() || (pwMode === 'signin' && !password) || (!!TURNSTILE_SITE_KEY && !pwCaptchaToken)}
                >
                  {pwLoading ? <span className="login-spinner" /> : (pwMode === 'signup' ? t('LOGIN_CREATE_ACCOUNT_BUTTON') : t('LOGIN_SIGNIN_BUTTON'))}
                </button>
              </div>

              {pwMode === 'signin' && (
                <Link href="/forgot-password" className="login-forgot-link">
                  {t('LOGIN_FORGOT_PASSWORD_LINK')}
                </Link>
              )}

              {TURNSTILE_SITE_KEY && <CaptchaStuckHint waiting={!pwCaptchaToken} widgetId="cf-turnstile-password" errored={pwCaptchaErr} rendered={pwCap.rendered} interactive={pwCap.interactive} onRetry={() => { setPwCaptchaErr(false); setPwCaptchaToken(''); pwCap.reset(); setPwCaptchaTry(n => n + 1); }} googleAbove />}
              {TURNSTILE_SITE_KEY && (
                <Turnstile
                  key={pwCaptchaTry}
                  id="cf-turnstile-password"
                  {...pwCap.handlers}
                  ref={pwTurnstileRef}
                  siteKey={TURNSTILE_SITE_KEY}
                  onSuccess={t => { setPwCaptchaErr(false); setPwCaptchaToken(t); }}
                  onExpire={() => setPwCaptchaToken('')}
                  onError={() => { setPwCaptchaToken(''); setPwCaptchaErr(true); }}
                  className="login-turnstile"
                />
              )}

              {/* Same as the magic-link form above - always present, empty
                  until it has something to say. See that comment. */}
              <div className="login-error" id="pw-error" data-testid="login-error" role="alert">{pwError}</div>
              {needsConfirm && (
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="login-back-btn"
                    data-testid="login-resend-confirmation"
                    disabled={resendState === 'sending' || resendState === 'sent' || (!!TURNSTILE_SITE_KEY && !pwCaptchaToken)}
                    onClick={() => { void resendConfirmation(pwCaptchaToken, () => { pwTurnstileRef.current?.reset(); setPwCaptchaToken(''); }); }}
                  >
                    {resendState === 'sent' ? t('LOGIN_RESEND_CONFIRM_SENT') : resendState === 'failed' ? t('LOGIN_RESEND_CONFIRM_FAILED') : t('LOGIN_RESEND_CONFIRM_BUTTON')}
                  </button>
                </div>
              )}

              <button
                className="login-back-btn"
                style={{ marginTop: 14 }}
                onClick={() => { setAuthMethod('link'); setPwError(''); }}
              >
                {t('LOGIN_USE_MAGIC_LINK_LINK')}
              </button>
            </>
          )
        )}

        {/* Sign-in-wrap consent. PlatformFooter returns null on /login, so this
            was the only page in the app showing no terms at all - and the one
            where the account, and with it the agreement, is actually created.
            Rendered outside the auth-method branches so it covers all three
            paths (Google OAuth, magic link, email+password) rather than just
            the password form. Links open in a new tab so reading the terms
            never discards a half-filled form. */}
        <div className="login-legal">
          <p className="login-legal-text">{t('LOGIN_LEGAL_CONSENT')}</p>
          <div className="login-legal-links">
            <a href="/terms" target="_blank" rel="noopener noreferrer">{t('LOGIN_LEGAL_TERMS')}</a>
            <a href="/privacy" target="_blank" rel="noopener noreferrer">{t('LOGIN_LEGAL_PRIVACY')}</a>
            <a href="/disclaimer" target="_blank" rel="noopener noreferrer">{t('LOGIN_LEGAL_DISCLAIMER')}</a>
          </div>
        </div>
      </div>

      {/* Skip link */}
      <div className="login-footer">
        <Link href="/" className="login-skip">{t('LOGIN_SKIP_LINK2')}</Link>
      </div>
    </div>
  );
}

function LoginFallback() {
  const { t } = useLabels();
  return <LoadingState message={t('LOGIN_LOADING')} fullPage />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginInner />
    </Suspense>
  );
}
