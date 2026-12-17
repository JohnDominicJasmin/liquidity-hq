'use client';
import { IconMail } from '@/components/icons';
import { useState, useRef } from 'react';
import Link from 'next/link';
import CaptchaStuckHint, { useCaptchaWidget } from '@/components/CaptchaStuckHint';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { getSupabase } from '@/lib/supabase';
import { friendlyAuthError } from '@/lib/authErrors';
import { useLabels } from '@/lib/labels';
import { focusOnDesktop } from '@/lib/focusOnDesktop';
import SkipToContent from '@/components/SkipToContent';

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

export default function ForgotPasswordPage() {
  const { t } = useLabels();
  const [email, setEmail]         = useState('');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [sent, setSent]           = useState(false);
  /* 142ga: the reset screen can send the link again, once per send, like the magic-link screen (#3069). */
  const [resend, setResend]       = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaErr, setCaptchaErr] = useState(false);
  const turnstileRef = useRef<TurnstileInstance>(null);
  const cap = useCaptchaWidget();
  // 142k: "Try again" on a security check that did not load builds the widget again (a new key), instead of asking the visitor to reload the page.
  const [captchaTry, setCaptchaTry] = useState(0);

  const submit = async () => {
    const trimmed = email.trim();
    if (!trimmed || loading) return;   // Enter is not the button: no second request while one runs
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError(t('LOGIN_ERROR_COMPLETE_VERIFICATION'));
      return;
    }
    const sb = getSupabase();
    if (!sb) { setError(t('LOGIN_ERROR_SUPABASE_NOT_CONFIGURED')); return; }
    setLoading(true);
    setError('');
    const { error } = await sb.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/reset-password`,
      ...(captchaToken ? { captchaToken } : {}),
    });
    setLoading(false);
    turnstileRef.current?.reset();
    setCaptchaToken('');
    // Same message whether or not the email exists - resetPasswordForEmail
    // doesn't leak that, and neither should this page (don't let the UI
    // become an account-enumeration oracle).
    if (error) setError(friendlyAuthError(error.message, t));
    else { setResend('idle'); setSent(true); }
  };

  /* The same call as the first send, from the screen that says it was sent. A fresh security check is needed each time, so that screen carries its own. */
  const resendLink = async () => {
    const trimmed = email.trim();
    const sb = getSupabase();
    if (!trimmed || !sb || (TURNSTILE_SITE_KEY && !captchaToken)) { setResend('failed'); return; }
    setResend('sending');
    const { error } = await sb.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/reset-password`,
      ...(captchaToken ? { captchaToken } : {}),
    });
    turnstileRef.current?.reset();
    setCaptchaToken('');
    setResend(error ? 'failed' : 'sent');
  };

  return (
    <div className="login-wrap login-term-wrap">
      <SkipToContent />
      <h1 className="sr-only">{t('AUTH_H1_FORGOT')}</h1>
      <div className="login-card" id="main-content" tabIndex={-1}>
        <div className="login-logo">Liquidity<span>HQ</span></div>
        <p className="login-sub">{t('FORGOT_PASSWORD_SUBTITLE')}</p>

        {sent ? (
          <div className="login-success">
            <div className="login-success-icon"><IconMail /></div>
            <div className="login-success-title">{t('FORGOT_PASSWORD_SENT_TITLE')}</div>
            <div className="login-success-desc">
              {t('FORGOT_PASSWORD_SENT_DESC_PRE')} <strong>{email}</strong>,<br />
              {t('FORGOT_PASSWORD_SENT_DESC_POST')}
            </div>
            <div className="login-success-desc" data-testid="login-check-spam">{t('LOGIN_CHECK_SPAM')}</div>
            {TURNSTILE_SITE_KEY && resend !== 'sent' && <CaptchaStuckHint waiting={!captchaToken} widgetId="cf-turnstile-forgot-resend" errored={captchaErr} onRetry={() => { setCaptchaErr(false); setCaptchaToken(''); setCaptchaTry(n => n + 1); }} />}
            {TURNSTILE_SITE_KEY && resend !== 'sent' && (
              <Turnstile
                key={captchaTry}
                id="cf-turnstile-forgot-resend"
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
              data-testid="forgot-resend-link"
              aria-live="polite"
              disabled={resend === 'sending' || resend === 'sent' || (!!TURNSTILE_SITE_KEY && !captchaToken)}
              onClick={resendLink}
            >
              {resend === 'sent' ? t('LOGIN_RESEND_LINK_SENT') : resend === 'failed' ? t('LOGIN_RESEND_CONFIRM_FAILED') : t('LOGIN_RESEND_LINK_BUTTON')}
            </button>
            <button type="button" className="login-back-btn" onClick={() => { setSent(false); setEmail(''); setResend('idle'); }}>
              {t('LOGIN_USE_DIFFERENT_EMAIL_BUTTON')}
            </button>
            <Link href="/login" className="login-back-btn">{t('FORGOT_PASSWORD_BACK_TO_LOGIN')}</Link>
          </div>
        ) : (
          <>
            <div className="login-email-wrap">
              {/* A placeholder is the accessible name only until the user types,
                  and then the field has no name at all. /login's fields were
                  given real labels; this page was missed in the same pass. */}
              <div className="login-field">
                <label className="login-field-label" htmlFor="forgot-email">
                  {t('LOGIN_FIELD_LABEL_EMAIL')}
                </label>
                <input
                  id="forgot-email"
                  aria-invalid={!!error || undefined}
                  aria-describedby={error ? 'forgot-error' : undefined}
                  type="email"
                  className="login-email-input" data-testid="login-email"
                  placeholder={t('LOGIN_EMAIL_INPUT_PLACEHOLDER')}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && submit()}
                  autoComplete="email"
                  ref={focusOnDesktop}
                />
              </div>
              <button
                className="login-email-btn"
                onClick={submit}
                disabled={loading || !email.trim() || (!!TURNSTILE_SITE_KEY && !captchaToken)}
              >
                {loading ? <span className="login-spinner" /> : t('FORGOT_PASSWORD_SEND_BUTTON')}
              </button>
            </div>

            {TURNSTILE_SITE_KEY && <CaptchaStuckHint waiting={!captchaToken} widgetId="cf-turnstile-forgot-password" errored={captchaErr} rendered={cap.rendered} interactive={cap.interactive} onRetry={() => { setCaptchaErr(false); setCaptchaToken(''); cap.reset(); setCaptchaTry(n => n + 1); }} />}
            {TURNSTILE_SITE_KEY && (
              <Turnstile
                key={captchaTry}
                id="cf-turnstile-forgot-password"
                {...cap.handlers}
                ref={turnstileRef}
                siteKey={TURNSTILE_SITE_KEY}
                onSuccess={t => { setCaptchaErr(false); setCaptchaToken(t); }}
                onExpire={() => setCaptchaToken('')}
                onError={() => { setCaptchaToken(''); setCaptchaErr(true); }}
                className="login-turnstile"
              />
            )}

            {/* Always rendered, empty until there is an error, so the live
                region exists before the text arrives. WCAG 2.2 SC 4.1.3.
                The original claim in the audit named /login only; this page
                does the same thing and has no live region either. */}
            <div className="login-error" id="forgot-error" data-testid="login-error" role="alert">{error}</div>

            {/* No display override here - .login-back-btn centres its own text
                via inline-flex, and `display: block` would defeat that. */}
            <Link href="/login" className="login-back-btn" style={{ marginTop: 14 }}>
              {t('FORGOT_PASSWORD_BACK_TO_LOGIN')}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
