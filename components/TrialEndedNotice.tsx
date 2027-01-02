'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { useServerNow } from '@/lib/useNow';
import { isProBuyable } from '@/lib/checkout';
import CloseIcon from '@/components/CloseIcon';

/* The trial is over and the app says so once (OWNER-RULES 30, 142ah): on the first visit after it ended, one compact row at the top (what changed and an Upgrade link, the
 * same height and text size as the trial countdown). Dismissed for good on this device (keyed on the trial's end, so a later trial would show its own). Shown for 14 days after the end,
 * only to a signed-in account on the Free plan, and the button only when Pro can be bought here. */
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const keyFor = (trialEndsAt: number) => `lhq_trial_ended_seen_${trialEndsAt}`;

export default function TrialEndedNotice() {
  const { user, isPro, isTrial, trialEndsAt, paidLapsed, paidEndsAt, entitlementsLoading } = useAuth();
  const { t } = useLabels();
  const now = useServerNow(60_000);
  // Read in the first client render (as TrialBanner does) so a dismissed notice never flashes. undefined only on the server, where nothing shows.
  const [seen, setSeen] = useState<boolean | undefined>(() => {
    if (typeof window === 'undefined' || trialEndsAt == null) return undefined;
    try { return window.localStorage.getItem(keyFor(trialEndsAt)) === '1'; } catch { return false; }
  });
  if (!user || entitlementsLoading || isPro || isTrial || trialEndsAt == null) return null;
  if (trialEndsAt > now || now - trialEndsAt > WINDOW_MS) return null;
  if (paidLapsed && paidEndsAt != null && paidEndsAt >= trialEndsAt) return null;   // a paid plan ended after the trial: PaidEndedNotice speaks, never both
  let dismissed = seen;
  if (dismissed === undefined) {
    try { dismissed = window.localStorage.getItem(keyFor(trialEndsAt)) === '1'; } catch { dismissed = false; }
  }
  if (dismissed) return null;
  const dismiss = () => {
    try { window.localStorage.setItem(keyFor(trialEndsAt), '1'); } catch { /* storage blocked: hidden for this visit only */ }
    setSeen(true);
  };
  return (
    <div role="status" data-testid="trial-ended-notice" data-notice-now="" className="notice-row notice-row-dismissable">
      <span className="notice-row-text">{t('TRIAL_ENDED_NOTICE')}</span>
      {isProBuyable() && <Link href="/upgrade" className="notice-row-link">{t('TRIAL_ENDED_UPGRADE')}</Link>}
      <button type="button" onClick={dismiss} aria-label={t('TRIAL_BANNER_DISMISS')} title={t('TRIAL_BANNER_DISMISS')} className="notice-row-x">
        <CloseIcon />
      </button>
    </div>
  );
}
