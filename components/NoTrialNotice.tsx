'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { useServerNow } from '@/lib/useNow';
import { isProBuyable } from '@/lib/checkout';
import CloseIcon from '@/components/CloseIcon';

/* AN ACCOUNT THAT GOT NO TRIAL IS TOLD WHY, ONCE (PM, X4): the trial is given once per address and never to a temporary one, and an account made again
 * with the same address, or with a temporary one, starts on Free with nothing saying so. The same closable row as the trial and paid notices, in the
 * account's first 14 days, only for a signed-in account whose plan read answered Free with no trial and no paid plan behind it. Dismissed for good on this
 * device. */
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const keyFor = (userId: string) => `lhq_no_trial_seen_${userId}`;

export default function NoTrialNotice() {
  const { user, isPro, isTrial, trialEndsAt, paidLapsed, paidEndsAt, entitlementsLoading, entitlementStatus } = useAuth();
  const { t } = useLabels();
  const now = useServerNow(60_000);
  const userId = user?.id ?? null;
  const [seen, setSeen] = useState<boolean | undefined>(() => {
    if (typeof window === 'undefined' || !userId) return undefined;
    try { return window.localStorage.getItem(keyFor(userId)) === '1'; } catch { return false; }
  });
  if (!user || !userId || entitlementsLoading || entitlementStatus !== 'not_entitled') return null;
  if (isPro || isTrial || trialEndsAt != null || paidLapsed || paidEndsAt != null) return null;
  const created = Date.parse((user as { created_at?: string }).created_at ?? '');
  if (!Number.isFinite(created) || now - created > WINDOW_MS) return null;
  let dismissed = seen;
  if (dismissed === undefined) {
    try { dismissed = window.localStorage.getItem(keyFor(userId)) === '1'; } catch { dismissed = false; }
  }
  if (dismissed) return null;
  const dismiss = () => {
    try { window.localStorage.setItem(keyFor(userId), '1'); } catch { /* storage blocked: hidden for this visit only */ }
    setSeen(true);
  };
  return (
    <div role="status" data-testid="no-trial-notice" className="notice-row notice-row-dismissable">
      <span className="notice-row-text">{t('NO_TRIAL_NOTICE')}</span>
      {isProBuyable() && <Link href="/upgrade" className="notice-row-link">{t('TRIAL_ENDED_UPGRADE')}</Link>}
      <button type="button" onClick={dismiss} aria-label={t('TRIAL_BANNER_DISMISS')} title={t('TRIAL_BANNER_DISMISS')} className="notice-row-x">
        <CloseIcon />
      </button>
    </div>
  );
}
