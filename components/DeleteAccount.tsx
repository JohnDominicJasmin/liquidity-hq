'use client';
import { useEffect, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { reportShownHttp } from '@/lib/shownErrors';
import DialogShell from '@/components/DialogShell';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useAuth } from '@/components/AuthProvider';
import { useServerNow } from '@/lib/useNow';
import { isRecentSignIn } from '@/lib/authSession';

const REOPEN_KEY = 'lhq_after_reauth';

/* Settings > delete the account (OWNER-RULES 30): a button, a dialog that says what goes, and the safe choice first so it has focus.
 * `paying` adds the sentence about the subscription. After success the session is ended and the page is reloaded onto the sign-in screen. */
export default function DeleteAccount({ paying, paidUntil = null }: { paying: boolean; paidUntil?: string | null }) {
  const { t } = useLabels();
  /* PAID TIME LEFT IS SAID TO BE LOST (PM, next batch G): a paying account deleted before its period ends gets no refund of the rest (the refund policy),
     and the dialog is where that is decided, so it says so - only when the paid period has not ended yet. */
  const now = useServerNow(60_000);
  const paidEnd = paidUntil ? Date.parse(paidUntil) : NaN;
  const paidTimeLeft = paying && Number.isFinite(paidEnd) && paidEnd > now;
  const { signOut, user } = useAuth();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<'delete' | 'cancel' | 'signin' | null>(null);
  /* Back to the same step after signing in again (account hunt S4): the dialog opens again once the person is back on Settings with a fresh sign-in. */
  useEffect(() => {
    try {
      if (sessionStorage.getItem(REOPEN_KEY) === 'delete' && isRecentSignIn(user?.last_sign_in_at)) { sessionStorage.removeItem(REOPEN_KEY); setAsking(true); }
    } catch { /* storage blocked */ }
  }, [user?.last_sign_in_at]);
  const close = () => { if (!busy && !done) setAsking(false); };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ confirm: true }),
        signal: deadlineSignal(60_000),
      });
      if (!r.ok) {
        const code = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
        if (code === 'recent_signin_required') { try { sessionStorage.setItem(REOPEN_KEY, 'delete'); } catch { /* storage blocked */ } }
        if (code !== 'recent_signin_required' && code !== 'cancel_first') reportShownHttp('account', code === 'cancel_failed' ? 'ACCOUNT_DELETE_CANCEL_FAILED' : 'ACCOUNT_DELETE_FAILED', r.status);
        setError(code === 'recent_signin_required' ? 'signin' : code === 'cancel_failed' || code === 'cancel_first' ? 'cancel' : 'delete');
        setBusy(false);
        return;
      }
      setDone(true);
      const accountId = user?.id;
      await signOut().catch(() => {});
      /* What this browser kept for the account goes with it: journal theses, trading rules and AI chat history, under the account's own name and the earlier one
         (lib/accountStorage.ts names them). After signOut, which tidies the earlier names into the account's own. */
      for (const name of ['lhq_theses', 'lhq_trading_rules', 'grok-chat-history-v1']) {
        try { localStorage.removeItem(name); if (accountId) localStorage.removeItem(`${name}:${accountId}`); } catch { /* storage blocked */ }
      }
      setTimeout(() => window.location.assign('/login'), 1800);
    } catch {
      reportShownHttp('account', 'ACCOUNT_DELETE_FAILED', null);
      setError('delete');
      setBusy(false);
    }
  };

  return (
    <>
      <div className="st-desc" style={{ marginTop: 18, marginBottom: 6 }}>{t('ACCOUNT_DELETE_HINT')}</div>
      <button type="button" className="st-signout-btn" style={{ marginTop: 0 }} onClick={() => { setError(null); setAsking(true); }}>
        {t('ACCOUNT_DELETE_BUTTON')}
      </button>

      {/* Keep my account is the safe choice (left, first focus); Delete my account is the danger one. After success only the message stays. */}
      <DialogShell open={asking} title={t(done ? 'ACCOUNT_DELETE_DONE' : 'ACCOUNT_DELETE_TITLE')} tone="danger" busy={busy || done} hideActions={done}
                   safeLabel={t('ACCOUNT_DELETE_KEEP')} actionLabel={t(busy ? 'ACCOUNT_DELETE_WORKING' : 'ACCOUNT_DELETE_BUTTON')}
                   onSafe={close} onAction={() => { void remove(); }}>
        {!done && (
          <>
            {t('ACCOUNT_DELETE_BODY')}
            {paying && <> {t('ACCOUNT_DELETE_BODY_PRO')}</>}
            {paidTimeLeft && <> {t('ACCOUNT_CLOSE_PAID_TIME_NOT_REFUNDED')}</>}
            {error && <div role="alert" style={{ marginTop: 12, color: 'var(--red)' }}>{error === 'signin'
              ? <>{t('ACCOUNT_SIGN_IN_AGAIN_TO_CONTINUE')}{' '}{/* eslint-disable-next-line @next/next/no-html-link-for-pages */}<a href={`/login?reauth=1&next=${encodeURIComponent('/settings')}`} data-testid="delete-sign-in-again" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>{t('SIGN_IN_AGAIN_LINK')}</a></>
              : t(error === 'cancel' ? 'ACCOUNT_DELETE_CANCEL_ERROR' : 'ACCOUNT_DELETE_ERROR')}</div>}
          </>
        )}
      </DialogShell>
    </>
  );
}
