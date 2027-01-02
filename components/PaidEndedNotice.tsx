'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { markNoticeReadDone, noticeReadKey } from '@/lib/noticeHold';
import { useLabels } from '@/lib/labels';
import { useServerNow } from '@/lib/useNow';
import { isProBuyable } from '@/lib/checkout';
import { getAuthToken } from '@/lib/supabase';
import { deadlineSignal } from '@/lib/deadlineSignal';
import CloseIcon from '@/components/CloseIcon';

/* PAID PRO HAS ENDED, AND THE APP SAYS SO (PM, next batch F): the trial's end had a notice (TrialEndedNotice); a paid plan that ran out, after a cancel
 * or a renewal that never went through, dropped to Free in silence, with only a Telegram line for a linked account. The same row, the same Upgrade link and
 * close button: "Your Pro plan has ended. You're on Free." Closable for good on this device, keyed on the period's end, so the same end never brings it
 * back and a later end shows its own. Shown for 14 days after the end. Not while the payment-failed banner shows (a renewal Whop may still charge says
 * that instead), and not together with the trial notice (the later of the two ends speaks). A Pro given by hand with no end never lapses, so it never
 * shows; one given by hand with an end has ended too, and the sentence is true for it as well. No mail. */
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const keyFor = (endsAt: number) => `lhq_paid_ended_seen_${endsAt}`;

export default function PaidEndedNotice() {
  const { user, paidLapsed, paidEndsAt, isTrial, trialEndsAt, entitlementsLoading } = useAuth();
  const { t } = useLabels();
  const now = useServerNow(60_000);
  const [seen, setSeen] = useState<boolean | undefined>(() => {
    if (typeof window === 'undefined' || paidEndsAt == null) return undefined;
    try { return window.localStorage.getItem(keyFor(paidEndsAt)) === '1'; } catch { return false; }
  });
  /* the payment-failed banner's own answer (/api/subscription paymentFailed): until it is known nothing shows, so the two never appear together */
  const [failed, setFailed] = useState<boolean | null>(null);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId || !paidLapsed) return;
    let alive = true;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const r = await fetch('/api/subscription', { headers: { Authorization: `Bearer ${token}` }, signal: deadlineSignal(15_000) });
        if (!r.ok) return;
        const sub = (await r.json()) as { paymentFailed?: boolean };
        if (alive) setFailed(sub.paymentFailed === true);
      } catch { /* unknown: nothing shows */ } finally { markNoticeReadDone(noticeReadKey('pe', userId)); }   // row 348: NoticeRows waits for this read
    })();
    return () => { alive = false; };
  }, [userId, paidLapsed]);

  if (!user || entitlementsLoading || !paidLapsed || isTrial || paidEndsAt == null || failed !== false) return null;
  if (paidEndsAt > now || now - paidEndsAt > WINDOW_MS) return null;
  if (trialEndsAt != null && trialEndsAt > paidEndsAt) return null;   // the trial ended later: its own notice speaks
  let dismissed = seen;
  if (dismissed === undefined) {
    try { dismissed = window.localStorage.getItem(keyFor(paidEndsAt)) === '1'; } catch { dismissed = false; }
  }
  if (dismissed) return null;
  const dismiss = () => {
    try { window.localStorage.setItem(keyFor(paidEndsAt), '1'); } catch { /* storage blocked: hidden for this visit only */ }
    setSeen(true);
  };
  return (
    <div role="status" data-testid="paid-ended-notice" data-notice-now="" className="notice-row notice-row-dismissable">
      <span className="notice-row-text">{t('PAID_ENDED_NOTICE')}</span>
      {isProBuyable() && <Link href="/upgrade" className="notice-row-link">{t('TRIAL_ENDED_UPGRADE')}</Link>}
      <button type="button" onClick={dismiss} aria-label={t('TRIAL_BANNER_DISMISS')} title={t('TRIAL_BANNER_DISMISS')} className="notice-row-x">
        <CloseIcon />
      </button>
    </div>
  );
}
