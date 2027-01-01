'use client';
import { useEffect, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { reportShownHttp, shownStatusOf } from '@/lib/shownErrors';
import { formatPlanDate } from '@/lib/planDate';
import DialogShell from '@/components/DialogShell';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { WHOP_MANAGE_URL } from '@/lib/checkout';
import SwitchToYearly from '@/components/SwitchToYearly';
import { isMonthlyPlan, isYearlyPlan, planPrice, usd, PLAN_IDS, type PlanId } from '@/lib/pricing';

/** Test sites only, never production (lib/whopCancel.ts), so it is not a translated label. */
const TEST_MODE_NOTE = 'Test mode: Whop is not called.';

/* Settings > Subscription for a Whop subscriber this host can cancel for: cancel here, with a confirm step, and undo.
 * The dialog's safe choice comes first in the page, so it takes focus; Escape and the backdrop keep the subscription. */
export default function SubscriptionCancel({ cancelled, untilDate, testMode, plan, onChanged, unpaid = false, renewsAt = null, untilLine = null }: {
  /** The line that names the paid-until date while the plan runs: "Paid until {date}", or, when a payment kept trial days, the line that names them (Settings decides). */
  untilLine?: { text: string; testId?: string } | null;
  /** Whop's own next charge date (GET /api/subscription), or null when no body gave it: then only the paid-until date is shown. */
  renewsAt?: string | null;
  /** Past the paid period with a renewal Whop could not charge: the card update and Cancel, no renewal date, no undo. */
  unpaid?: boolean;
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
  const [stopped, setStopped] = useState(false);
  const close = () => { if (!busy) setAsking(false); };
  const date = untilDate ? formatPlanDate(untilDate, locale) : null;
  /* Back from the yearly checkout (components/SwitchToYearly.tsx): `status` succeeded with a payment id says the payment arrived; failed or canceled says it did
     not; the `checkout=yearly` marker without a status is a checkout that finished in place. After a payment the button is hidden while Settings checks for the
     yearly plan (app/(main)/settings/page.tsx); once the plan reads yearly the line goes too. */
  const [back, setBack] = useState<'paid' | 'finished' | 'failed' | 'canceled' | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const status = q.get('status');
    const yearly = q.get('checkout') === 'yearly';
    if (status === 'succeeded' && /^pay_[A-Za-z0-9]+$/.test(q.get('payment') ?? '')) setBack('paid');
    else if (status === 'failed' || status === 'canceled') setBack(status);
    else if (yearly && !status) setBack('finished');
  }, []);
  const paid = (back === 'paid' || back === 'finished') && !isYearlyPlan(plan);
  const known = plan && (PLAN_IDS as readonly string[]).includes(plan) ? planPrice(plan as PlanId) : null;
  const planLine = known
    ? t(known.period === 'annual' ? 'SETTINGS_SUB_PRICE_YEARLY' : known.period === 'monthly' ? 'SETTINGS_SUB_PRICE_MONTHLY' : 'SETTINGS_SUB_PRICE_FORTNIGHTLY', { price: usd(known.usd) })
    : null;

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
      if (!r.ok) throw new Error(`cancel request failed ${r.status}`);
      if (unpaid) setStopped(true); else onChanged(!resume);
    } catch (e) {
      reportShownHttp('payments', resume ? 'SUBSCRIPTION_RESUME_FAILED' : 'SUBSCRIPTION_CANCEL_FAILED', shownStatusOf(e));
      setFailed(true);
    }
    setBusy(false);
    setAsking(false);
  };

  if (unpaid) {
    return (
      <>
        <div className="st-field-value" role="status">{stopped ? t('SETTINGS_SUB_UNPAID_DONE') : t('PAYMENT_FAILED_BANNER')}</div>
        {testMode && <div className="st-desc" style={{ marginTop: 4, marginBottom: 0 }}>{TEST_MODE_NOTE}</div>}
        {!stopped && (
          <>
            <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="st-plain-btn" aria-label={t('PAYMENT_FAILED_LINK_LABEL')} style={{ marginTop: 8, display: 'inline-block' }}>
              {t('PAYMENT_FAILED_LINK')}
            </a>
            <button type="button" className="st-plain-btn" disabled={busy} onClick={() => { setFailed(false); setAsking(true); }} style={{ marginTop: 8 }}>
              {t('SETTINGS_SUB_CANCEL_BUTTON')}
            </button>
          </>
        )}
        {failed && <div className="st-desc" role="alert" style={{ marginTop: 8 }}>{t('SETTINGS_SUB_ERROR2')}</div>}
        <DialogShell open={asking} title={t('SETTINGS_SUB_DIALOG_TITLE')} tone="danger" busy={busy}
                     safeLabel={t('SETTINGS_SUB_DIALOG_BACK')} actionLabel={t(busy ? 'SETTINGS_SUB_CANCELLING' : 'SETTINGS_SUB_DIALOG_CONFIRM')}
                     onSafe={close} onAction={() => { void send(false); }}>
          {t('SETTINGS_SUB_UNPAID_DIALOG_BODY')}
        </DialogShell>
      </>
    );
  }

  return (
    <>
      <div className="st-field-value" role="status">
        {cancelled
          ? (date ? t('SETTINGS_SUB_DONE', { date }) : t('SETTINGS_SUB_CANCELLED_NO_DATE'))
          : t('SETTINGS_SUB_ACTIVE')}
      </div>
      {testMode && <div className="st-desc" style={{ marginTop: 4, marginBottom: 0 }}>{TEST_MODE_NOTE}</div>}
      {/* #1630: what this member pays, from lib/pricing.ts and the plan their row records: a founding member reads their founding price, a member on a
          plan no longer sold (the two-week one) still reads its own words. Nothing when the plan is unknown. */}
      {!cancelled && planLine && <div className="st-desc" data-testid="settings-sub-price" style={{ marginTop: 4 }}>{planLine}</div>}
      {!cancelled && renewsAt && <div className="st-desc" style={{ marginTop: 4 }}>{t('SETTINGS_SUB_RENEWS_ON', { date: formatPlanDate(renewsAt, locale) })}</div>}
      {!cancelled && date && <div className="st-desc" data-testid={untilLine?.testId} style={{ marginTop: 4 }}>{untilLine?.text ?? t('SETTINGS_SUB_PAID_UNTIL', { date })}</div>}
      {back === 'paid' && !isYearlyPlan(plan) && <div className="st-desc" role="status" style={{ marginTop: 4 }}>{t('SWITCH_YEARLY_PAID')}</div>}
      {(back === 'failed' || back === 'canceled') && !isYearlyPlan(plan) && <div className="st-desc" role="status" style={{ marginTop: 4 }}>{t(back === 'failed' ? 'UPGRADE_RETURN_FAILED' : 'UPGRADE_RETURN_CANCELED')}</div>}
      {/* #1630: a member on any monthly plan (the old one, founding or standard) may switch to yearly. */}
      {!cancelled && isMonthlyPlan(plan) && !paid && <SwitchToYearly untilDate={untilDate} />}

      {cancelled ? (
        <button type="button" className="st-plain-btn" disabled={busy} onClick={() => { void send(true); }} style={{ marginTop: 8 }}>
          {t('SETTINGS_SUB_RESUME')}
        </button>
      ) : (
        <button type="button" className="st-plain-btn" disabled={busy} onClick={() => { setFailed(false); setAsking(true); }} style={{ marginTop: 10 }}>
          {t('SETTINGS_SUB_CANCEL_BUTTON')}
        </button>
      )}

      {failed && (
        <div className="st-desc" role="alert" style={{ marginTop: 8 }}>
          {t(cancelled ? 'SETTINGS_SUB_RESUME_ERROR2' : 'SETTINGS_SUB_ERROR2')}
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="st-desc">{t('SETTINGS_SUB_WHOP_LINK')}</a>
      </div>

      {/* Keep subscription is the safe choice (left, first focus); Cancel subscription is the danger one. Escape and the backdrop keep. */}
      <DialogShell open={asking} title={t('SETTINGS_SUB_DIALOG_TITLE')} tone="danger" busy={busy}
                   safeLabel={t('SETTINGS_SUB_DIALOG_BACK')} actionLabel={t(busy ? 'SETTINGS_SUB_CANCELLING' : 'SETTINGS_SUB_DIALOG_CONFIRM')}
                   onSafe={close} onAction={() => { void send(false); }}>
        {date ? t('SETTINGS_SUB_DIALOG_BODY', { date }) : t('SETTINGS_SUB_DIALOG_BODY_NO_DATE')}
      </DialogShell>
    </>
  );
}
