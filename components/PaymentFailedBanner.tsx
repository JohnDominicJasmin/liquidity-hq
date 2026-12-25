'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { WHOP_MANAGE_URL } from '@/lib/checkout';

/* A renewal payment did not go through: said once, at the top of the page, with the way to fix it. Asked only for a paying account,
 * so everybody else costs no request. A failed read shows nothing. */
export default function PaymentFailedBanner() {
  const { user, isPro, paidLapsed } = useAuth();
  // A renewal that stays unpaid past the grace time reads Free, and the card update is still offered while Whop may charge it.
  const paying = isPro || paidLapsed;
  const { t } = useLabels();
  const [failedFor, setFailedFor] = useState<string | null>(null);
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
        const sub = (await r.json()) as { paymentFailed?: boolean };
        if (alive && sub.paymentFailed === true) setFailedFor(userId);
      } catch { /* nothing to say */ }
    })();
    return () => { alive = false; };
  }, [userId, paying]);

  if (!paying || !userId || failedFor !== userId) return null;
  return (
    <div role="alert" data-testid="payment-failed-banner" className="notice-row notice-row-warn">
      <span className="notice-row-text">{t('PAYMENT_FAILED_BANNER')}</span>
      <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="notice-row-link" aria-label={t('PAYMENT_FAILED_LINK_LABEL')}>
        {t('PAYMENT_FAILED_LINK')}
      </a>
    </div>
  );
}
