'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLabels } from '@/lib/labels';
import { formatPlanDate } from '@/lib/planDate';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { WHOP_MANAGE_URL } from '@/lib/checkout';
import SwitchToYearly from '@/components/SwitchToYearly';

/** Test sites only, never production (lib/whopCancel.ts), so it is not a translated label. */
const TEST_MODE_NOTE = 'Test mode: Whop is not called.';

/* Settings > Subscription for a Whop subscriber this host can cancel for: cancel here, with a confirm step, and undo.
 * The dialog's safe choice comes first in the page, so it takes focus; Escape and the backdrop keep the subscription. */
export default function SubscriptionCancel({ cancelled, untilDate, testMode, plan, onChanged }: {
  /** The plan the account is on (`monthly`, `annual`, ...), or null when unknown. */
  plan: string | null;
  /** A test site without a Whop key: the server answers without calling Whop, and the screen says so. */
  testMode: boolean;
  cancelled: boolean;
  untilDate: string | null;
  onChanged: (cancelAtPeriodEnd: boolean) => void;
}) {
  const { t, locale } = useLabels();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => { if (!busy) setAsking(false); };
  const dialogRef = useDialogFocusTrap<HTMLDivElement>(asking, close);
  const date = untilDate ? formatPlanDate(untilDate, locale) : null;
  // Whop sends a buyer back to /settings with `status` after the yearly checkout; the line says only that the payment arrived.
  const [paid, setPaid] = useState(false);
  useEffect(() => { setPaid(new URLSearchParams(window.location.search).get('status') === 'succeeded'); }, []);

  const send = async (resume: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      const token = await getAuthToken();
      const r = await fetch('/api/subscription/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(resume ? { resume: true } : {}),
        signal: deadlineSignal(45_000),
      });
      if (!r.ok) throw new Error('cancel request failed');
      onChanged(!resume);
    } catch {
      setFailed(true);
    }
    setBusy(false);
    setAsking(false);
  };

  return (
    <>
      <div className="st-field-value" role="status">
        {cancelled
          ? (date ? t('SETTINGS_SUB_DONE', { date }) : t('SETTINGS_SUB_CANCELLED_NO_DATE'))
          : t('SETTINGS_SUB_ACTIVE')}
      </div>
      {testMode && <div className="st-desc" style={{ marginTop: 4, marginBottom: 0 }}>{TEST_MODE_NOTE}</div>}
      {!cancelled && date && <div className="st-desc" style={{ marginTop: 4 }}>{t('SETTINGS_SUB_RENEWS_ON', { date })}</div>}
      {paid && <div className="st-desc" role="status" style={{ marginTop: 4 }}>{t('SWITCH_YEARLY_PAID')}</div>}
      {!cancelled && plan === 'monthly' && <SwitchToYearly untilDate={untilDate} />}

      {cancelled ? (
        <button type="button" className="st-save-btn" disabled={busy} onClick={() => { void send(true); }} style={{ marginTop: 8 }}>
          {t('SETTINGS_SUB_RESUME')}
        </button>
      ) : (
        <button type="button" className="st-signout-btn" disabled={busy} onClick={() => { setFailed(false); setAsking(true); }}>
          {t('SETTINGS_SUB_CANCEL_BUTTON')}
        </button>
      )}

      {failed && (
        <div className="st-desc" role="alert" style={{ marginTop: 8 }}>
          {t(cancelled ? 'SETTINGS_SUB_RESUME_ERROR' : 'SETTINGS_SUB_ERROR')}{' '}
          <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="lt-inline-hit">{t('SETTINGS_SUB_OPEN_WHOP')}</a>
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="st-desc">{t('SETTINGS_SUB_WHOP_LINK')}</a>
      </div>

      {/* In the document body, so no transformed ancestor can trap the fixed panel. */}
      {asking && createPortal(
        <>
          <div className="smod-backdrop" onClick={close} />
          <div ref={dialogRef} tabIndex={-1} className="smod-panel" role="dialog" aria-modal="true" aria-label={t('SETTINGS_SUB_DIALOG_TITLE')}
               data-testid="settings-modal" style={{ width: 'min(420px, calc(100% - 24px))' }}>
            <div className="smod-header"><span className="smod-title">{t('SETTINGS_SUB_DIALOG_TITLE')}</span></div>
            <div className="smod-body">
              <div className="st-field-value" style={{ fontWeight: 400, lineHeight: 1.6 }}>
                {date ? t('SETTINGS_SUB_DIALOG_BODY', { date }) : t('SETTINGS_SUB_DIALOG_BODY_NO_DATE')}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <button type="button" className="st-save-btn" disabled={busy} onClick={close} style={{ marginTop: 0 }}>
                  {t('SETTINGS_SUB_CANCEL_CONFIRM_NO')}
                </button>
                <button type="button" className="st-signout-btn" disabled={busy} onClick={() => { void send(false); }} style={{ marginTop: 0 }}>
                  {t(busy ? 'SETTINGS_SUB_CANCELLING' : 'SETTINGS_SUB_CANCEL_BUTTON')}
                </button>
              </div>
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
