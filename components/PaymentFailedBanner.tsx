'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { markNoticeReadDone, noticeReadKey } from '@/lib/noticeHold';
import { useLabels } from '@/lib/labels';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { WHOP_MANAGE_URL } from '@/lib/checkout';
import { paidEndsAtMs } from '@/lib/paidPeriod';
import { dateLocale } from '@/lib/dateLocale';
import { localZoneAbbr } from '@/lib/resetTime';

/* A renewal payment did not go through: said once, at the top of the page, with the way to fix it. Asked only for a paying account,
 * so everybody else costs no request. A failed read shows nothing. */
export default function PaymentFailedBanner() {
  const { user, isPro, paidLapsed } = useAuth();
  // A renewal that stays unpaid past the grace time reads Free, and the card update is still offered while Whop may charge it.
  const paying = isPro || paidLapsed;
  const { t, locale } = useLabels();
  const [failedFor, setFailedFor] = useState<string | null>(null);
  /* X3: when Pro ends if the renewal stays unpaid, from the same function that ends it (lib/paidPeriod.ts paidEndsAtMs) */
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || !paying) return;
    let alive = true;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const r = await fetch('/api/subscription', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) });
        if (!r.ok) return;
        const sub = (await r.json()) as { paymentFailed?: boolean; currentPeriodEnd?: string | null; cancelAtPeriodEnd?: boolean };
        if (alive && sub.paymentFailed === true) { setEndsAt(paidEndsAtMs(sub.currentPeriodEnd ?? null, sub.cancelAtPeriodEnd === true)); setFailedFor(userId); }
      } catch { /* nothing to say */ } finally { markNoticeReadDone(noticeReadKey('pf', userId)); }   // row 348: NoticeRows waits for this read
    })();
    return () => { alive = false; };
  }, [userId, paying]);

  if (!paying || !userId || failedFor !== userId) return null;
  return (
    <div role="alert" data-testid="payment-failed-banner" data-notice-now="" className="notice-row notice-row-warn">
      <span className="notice-row-text">{
        /* X3, one story with the mail and Telegram: after the grace Pro has ended and the card update still lets the renewal through; before it, the date
           Pro ends if it stays unpaid, in the reader's own clock. */
        paidLapsed ? t('PAYMENT_FAILED_BANNER_ENDED')
          : endsAt != null ? t('PAYMENT_FAILED_BANNER_UNTIL', { date: `${new Date(endsAt).toLocaleString(dateLocale(locale), { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} ${localZoneAbbr(new Date(endsAt), locale)}` })
          : t('PAYMENT_FAILED_BANNER')
      }</span>
      <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="notice-row-link" aria-label={t('PAYMENT_FAILED_LINK_LABEL')}>
        {t('PAYMENT_FAILED_LINK')}
      </a>
    </div>
  );
}
