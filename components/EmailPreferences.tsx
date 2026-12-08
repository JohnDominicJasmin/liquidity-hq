'use client';
import { useEffect, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';

/* Settings > Account: product emails on or off (142aj). Emails about a payment or the account are always sent, and the line says so. Shows nothing
 * until the choice has been read, and nothing where this host cannot keep the choice (no opt-out secret). */
export default function EmailPreferences() {
  const { t } = useLabels();
  const [state, setState] = useState<'loading' | 'hidden' | 'on' | 'off'>('loading');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const r = await fetch('/api/email/preferences', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) });
        if (!r.ok) return;
        const d = (await r.json()) as { available?: boolean; productEmails?: boolean };
        if (alive) setState(d.available ? (d.productEmails ? 'on' : 'off') : 'hidden');
      } catch { /* shows nothing */ }
    })();
    return () => { alive = false; };
  }, []);

  if (state === 'loading' || state === 'hidden') return null;

  const change = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/email/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ productEmails: state === 'off' }),
        signal: deadlineSignal(15_000),
      });
      if (!r.ok) throw new Error('save failed');
      const d = (await r.json()) as { productEmails?: boolean };
      setState(d.productEmails ? 'on' : 'off');
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <div className="st-field" data-testid="email-preferences">
      <div className="st-field-label">{t('EMAIL_PREFS_LABEL')}</div>
      <div className="st-field-value">{t(state === 'on' ? 'EMAIL_PREFS_ON' : 'EMAIL_PREFS_OFF')}</div>
      <div className="st-desc" style={{ marginTop: 4, marginBottom: 8 }}>{t('EMAIL_PREFS_DESC')}</div>
      <button type="button" className="st-save-btn" disabled={busy} onClick={() => { void change(); }} style={{ marginTop: 0 }}>
        {t(state === 'on' ? 'EMAIL_PREFS_TURN_OFF' : 'EMAIL_PREFS_TURN_ON')}
      </button>
      {failed && <div className="st-desc" role="alert" style={{ marginTop: 8 }}>{t('EMAIL_PREFS_ERROR')}</div>}
    </div>
  );
}
