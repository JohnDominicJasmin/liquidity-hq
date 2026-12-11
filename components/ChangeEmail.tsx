'use client';
import { useId, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { getSupabase } from '@/lib/supabase';
import { friendlyAuthError } from '@/lib/authErrors';

/* Settings > Account: change the sign-in email (142f). Supabase sends the confirmation link; the address changes only when it is opened. Hidden for an
 * account that signs in with Google, where the address belongs to Google. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ChangeEmail() {
  const { user } = useAuth();
  const { t } = useLabels();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inputId = useId();   // hooks stay above the early return below (rules-of-hooks)
  const helpId = useId();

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
    const sb = getSupabase();
    if (!sb) { setError(t('ACCOUNT_EMAIL_CHANGE_ERROR')); return; }
    setBusy(true);
    try {
      const { error: err } = await sb.auth.updateUser({ email: next }, { emailRedirectTo: `${window.location.origin}/auth/callback?next=/settings` });
      if (err) setError(friendlyAuthError(err.message, t) || t('ACCOUNT_EMAIL_CHANGE_ERROR'));
      else { setSentTo(next); setValue(''); }
    } catch {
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
      <div id={helpId} className="st-desc" style={{ marginTop: 6 }}>{t('ACCOUNT_EMAIL_CHANGE_HELP')}</div>
      <button type="button" className="st-save-btn" disabled={busy || !value.trim()} onClick={() => { void submit(); }} style={{ marginTop: 8 }}>
        {t('ACCOUNT_EMAIL_CHANGE_BUTTON')}
      </button>
      {sentTo && <div className="login-success-desc" role="status" style={{ marginTop: 8 }}>{t('ACCOUNT_EMAIL_CHANGE_SENT2', { email: sentTo })}</div>}
      {error && <div className="login-error" data-testid="login-error" role="alert" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
