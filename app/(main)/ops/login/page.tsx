'use client';
import { useEffect, useRef, useState } from 'react';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import CaptchaStuckHint, { useCaptchaWidget } from '@/components/CaptchaStuckHint';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { getSupabase } from '@/lib/supabase';
import { useLabels } from '@/lib/labels';
import styles from '../ops.module.css';

/* The same security check as the main login: Auth checks the captcha on a password sign-in when it is on, so the sign-in carries a fresh token. */
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

// Admin login. Uses Supabase Auth email+password (signInWithPassword) - the
// consumer app doesn't expose password login, but the same Supabase project
// handles it securely. Owners can also use Google.
//
// Both flows keep the user inside the (chromeless) /ops context: on success a
// session exists and the effect below hands off to /ops. Google returns here to
// /ops/login (not the consumer /auth/callback), so there's no intermediate
// full-chrome "normal app" screen - just a clean "Signing you in…" then the
// console.
export default function OpsLoginPage() {
  const router = useRouter();
  const { t } = useLabels();
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaErr, setCaptchaErr] = useState(false);
  const [captchaTry, setCaptchaTry] = useState(0);
  const turnstileRef = useRef<TurnstileInstance>(null);
  const cap = useCaptchaWidget();

  // Detect an OAuth return (code/token in the URL) to show a clean signing-in
  // state instead of briefly flashing the form.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasCode = window.location.hash.includes('access_token')
      || new URLSearchParams(window.location.search).has('code');
    if (hasCode) setReturning(true);
  }, []);

  // Once a session exists (password or OAuth), hand off to the gated console.
  useEffect(() => {
    if (user) router.replace('/ops');
  }, [user, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (TURNSTILE_SITE_KEY && !captchaToken) { setErr(t('LOGIN_ERROR_COMPLETE_VERIFICATION')); return; }
    setBusy(true);
    const sb = getSupabase();
    if (!sb) { setErr(t('OPS_LOGIN_ERROR_NOT_CONFIGURED')); setBusy(false); return; }
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password, ...(captchaToken ? { options: { captchaToken } } : {}) });
    setBusy(false);
    // Single use: a fresh check for the next try.
    turnstileRef.current?.reset();
    setCaptchaToken('');
    if (error) { setErr(error.message); return; }
    // Session is set - the effect above redirects to /ops.
  }

  async function onGoogle() {
    const sb = getSupabase();
    if (!sb) { setErr(t('OPS_LOGIN_ERROR_NOT_CONFIGURED')); return; }
    setErr(null);
    setReturning(true);
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/ops/login` },
    });
    // Google could not be opened: back to the form with the reason, not a spinner that never ends.
    if (error) { setReturning(false); setErr(error.message); }
  }

  if (returning || user) {
    return (
      <div className={styles.loginWrap}>
        <div className={styles.loginCard} style={{ alignItems: 'center', textAlign: 'center' }}>
          <div className={styles.loginTitle}>LiquidityHQ <b>Ops</b></div>
          <div className={styles.spinner} aria-hidden />
          <div className={styles.loginSub}>{t('OPS_LOGIN_SIGNING_IN')}</div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.loginWrap}>
      <form className={styles.loginCard} onSubmit={onSubmit}>
        <div className={styles.loginTitle}>LiquidityHQ <b>Ops</b></div>
        <div className={styles.loginSub}>{t('OPS_LOGIN_SUBTITLE')}</div>

        <label className={styles.loginLabel}>
          {t('OPS_LOGIN_EMAIL_LABEL')}
          <input
            className={styles.loginInput}
            type="email"
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
          />
        </label>

        <label className={styles.loginLabel}>
          {t('OPS_LOGIN_PASSWORD_LABEL')}
          <input
            className={styles.loginInput}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
          />
        </label>

        {TURNSTILE_SITE_KEY && <CaptchaStuckHint waiting={!captchaToken} widgetId="cf-turnstile-ops-login" errored={captchaErr} rendered={cap.rendered} interactive={cap.interactive} onRetry={() => { setCaptchaErr(false); setCaptchaToken(''); cap.reset(); setCaptchaTry(n => n + 1); }} />}
        {TURNSTILE_SITE_KEY && (
          <Turnstile
            key={captchaTry}
            id="cf-turnstile-ops-login"
            {...cap.handlers}
            ref={turnstileRef}
            siteKey={TURNSTILE_SITE_KEY}
            onSuccess={(tok) => { setCaptchaErr(false); setCaptchaToken(tok); }}
            onExpire={() => setCaptchaToken('')}
            onError={() => { setCaptchaToken(''); setCaptchaErr(true); }}
          />
        )}

        {err && <div className={styles.err}>{err}</div>}

        <button className={styles.loginBtn} type="submit" disabled={busy || (!!TURNSTILE_SITE_KEY && !captchaToken)}>
          {busy ? t('OPS_LOGIN_SUBMIT_BUSY') : t('OPS_LOGIN_SUBMIT_BUTTON')}
        </button>

        <div className={styles.loginDivider}>{t('OPS_LOGIN_DIVIDER_OR')}</div>

        <button className={styles.loginGoogle} type="button" onClick={onGoogle}>
          {t('OPS_LOGIN_GOOGLE_BUTTON')}
        </button>
      </form>
    </div>
  );
}
