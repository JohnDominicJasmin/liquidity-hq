'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { reportShownHttp } from '@/lib/shownErrors';
import { getAuthToken, getSupabase } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { isRecentSignIn } from '@/lib/authSession';

const REOPEN_KEY = 'lhq_after_reauth';

/* Settings > Account: change the sign-in email (142f). With Auth's "secure email change" on, a link goes to the new address AND one to the current address, and
 * the address changes only once both are opened; the lines below say so, also when one of the two has been opened. Hidden for an account that signs in with
 * Google, where the address belongs to Google. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ChangeEmail() {
  const { user, retryEntitlements } = useAuth();
  const { t } = useLabels();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  /* Back to the same step after signing in again (account hunt S4): the typed address is kept for the trip. */
  useEffect(() => {
    try {
      const kept = sessionStorage.getItem(REOPEN_KEY);
      if (kept?.startsWith('email:') && isRecentSignIn(user?.last_sign_in_at)) { sessionStorage.removeItem(REOPEN_KEY); setValue(kept.slice(6)); }
    } catch { /* storage blocked */ }
  }, [user?.last_sign_in_at]);

  const inputId = useId();   // hooks stay above the early return below (rules-of-hooks)
  /* 142y: a buyer who paid with another email changes the account address to it, here, and opens the link. This page then notices the address changed
     (asked of Auth, not read from the old token) and has the waiting payment claimed for the new address, so Pro shows without a sign-out. Only while a change is
     waiting for its link, only while the tab is visible, and for at most an hour. The link opened in a new tab also claims, on that tab's own sign-in. */
  const waiting = !!sentTo || !!((user as { new_email?: string | null } | null)?.new_email);
  const startEmail = useRef<string | null>(null);
  useEffect(() => {
    if (!waiting) return;
    const sb = getSupabase();
    if (!sb) return;
    if (startEmail.current === null) startEmail.current = (user?.email ?? '').toLowerCase();
    let stopped = false;
    let tries = 0;
    let changed = false;
    let claims = 0;
    const check = async () => {
      if (stopped || document.visibilityState !== 'visible') return;
      if (++tries > 240) { stopped = true; return; }
      try {
        if (!changed) {
          const { data } = await sb.auth.getUser();
          const now = (data?.user?.email ?? '').toLowerCase();
          if (!now || now === startEmail.current) return;
          changed = true;
        }
        /* The address changed: ask for the claim, and again on the next ticks (up to 5 asks) while it grants nothing, since the payment may land a moment later. */
        if (++claims > 5) { stopped = true; return; }
        const token = await getAuthToken();
        if (!token) return;
        const r = await fetch('/api/whop/claim', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ recheck: true }), signal: deadlineSignal(20_000) });
        const b = r.ok ? ((await r.json().catch(() => null)) as { granted?: number } | null) : null;
        if (b && typeof b.granted === 'number' && b.granted > 0) { stopped = true; retryEntitlements(); }
      } catch { /* offline: the next tick or the next sign-in claims it */ }
    };
    const id = window.setInterval(() => { void check(); }, 15_000);
    return () => { stopped = true; window.clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  const helpId = useId();

  /* A change that is waiting for its link is still on the account after a reload (Auth keeps it as new_email). */
  const pendingEmail = (user as { new_email?: string | null } | null)?.new_email ?? null;
  const providers = (user?.app_metadata as { providers?: string[]; provider?: string } | undefined);
  const usesEmail = providers?.providers ? providers.providers.includes('email') : providers?.provider === 'email';
  /* Once a link has been sent this block stays, whatever the user object does next: the confirmation is the answer to the press. */
  if ((!user?.email || !usesEmail) && !sentTo) return null;

  const submit = async () => {
    const next = value.trim();
    setError(null);
    setSentTo(null);
    if (!EMAIL.test(next)) { setError(t('ACCOUNT_EMAIL_CHANGE_INVALID')); return; }
    if (next.toLowerCase() === (user?.email ?? '').toLowerCase()) { setError(t('ACCOUNT_EMAIL_CHANGE_SAME')); return; }
    setBusy(true);
    setNeedsSignIn(false);
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/account/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ email: next }),
        signal: deadlineSignal(30_000),
      });
      if (r.ok) { setSentTo(next); setValue(''); }
      else {
        const code = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
        if (code === 'recent_signin_required') { try { sessionStorage.setItem(REOPEN_KEY, `email:${next}`); } catch { /* storage blocked */ } setNeedsSignIn(true); }
        else if (code === 'bad_email') setError(t('ACCOUNT_EMAIL_CHANGE_INVALID'));
        else if (code === 'same_email') setError(t('ACCOUNT_EMAIL_CHANGE_SAME'));
        else { reportShownHttp('account', 'ACCOUNT_EMAIL_CHANGE_ERROR', r.status); setError(t('ACCOUNT_EMAIL_CHANGE_ERROR')); }
      }
    } catch {
      reportShownHttp('account', 'ACCOUNT_EMAIL_CHANGE_ERROR', null);
      setError(t('ACCOUNT_EMAIL_CHANGE_ERROR'));
    }
    setBusy(false);
  };

  return (
    <div className="st-field" data-testid="change-email">
      <label className="st-field-label" htmlFor={inputId}>{t('ACCOUNT_EMAIL_CHANGE_LABEL')}</label>
      <input
        id={inputId}
        type="email"
        className="login-email-input"
        aria-describedby={helpId}
        autoComplete="email"
        inputMode="email"
        placeholder={t('ACCOUNT_EMAIL_CHANGE_PLACEHOLDER')}
        aria-label={t('ACCOUNT_EMAIL_CHANGE_PLACEHOLDER')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !busy) void submit(); }}
        style={{ marginTop: 6, minHeight: 48 }}
      />
      <div id={helpId} className="st-desc" style={{ marginTop: 6 }}>{t('ACCOUNT_EMAIL_CHANGE_HELP2')}</div>
      <button type="button" className="st-save-btn" disabled={busy || !value.trim()} onClick={() => { void submit(); }} style={{ marginTop: 8 }}>
        {t('ACCOUNT_EMAIL_CHANGE_BUTTON')}
      </button>
      {sentTo && <div className="login-success-desc" role="status" style={{ marginTop: 8 }}>{t('ACCOUNT_EMAIL_CHANGE_SENT4', { email: sentTo })}</div>}
      {!sentTo && pendingEmail && <div className="login-success-desc" data-testid="email-change-pending" role="status" style={{ marginTop: 8 }}>{t('ACCOUNT_EMAIL_CHANGE_PENDING2', { email: pendingEmail })}</div>}
      {needsSignIn && (
        <div className="login-error" data-testid="login-error" role="alert" style={{ marginTop: 8 }}>
          {t('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE')}{' '}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href={`/login?reauth=1&next=${encodeURIComponent('/settings')}`} data-testid="email-sign-in-again" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>{t('SIGN_IN_AGAIN_LINK')}</a>
        </div>
      )}
      {error && <div className="login-error" data-testid="login-error" role="alert" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
