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
  const { user, isPro } = useAuth();
  const { t } = useLabels();
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || !isPro) return;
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
  }, [userId, isPro]);

  if (!isPro || !userId || failedFor !== userId) return null;
  return (
    <div role="alert" data-testid="payment-failed-banner"
         style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 12, padding: '10px 18px',
                  borderBottom: '2px solid var(--amber)', color: 'var(--txt)', lineHeight: 1.45 }}>
      <span>{t('PAYMENT_FAILED_BANNER')}</span>
      <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer"
         style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--txt)', textDecoration: 'underline', fontWeight: 700 }}>
        {t('PAYMENT_FAILED_LINK')}
      </a>
    </div>
  );
}
