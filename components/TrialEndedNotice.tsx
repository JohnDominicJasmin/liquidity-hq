'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { useNow } from '@/lib/useNow';
import { isProBuyable } from '@/lib/checkout';
import CloseIcon from '@/components/CloseIcon';

/* The trial is over and the app says so once (OWNER-RULES 30, 142ah): on the first visit after it ended, a line at the top with what changed and
 * "Keep Pro". Dismissed for good on this device (keyed on the trial's end, so a later trial would show its own). Shown for 14 days after the end,
 * only to a signed-in account on the Free plan, and the button only when Pro can be bought here. */
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const keyFor = (trialEndsAt: number) => `lhq_trial_ended_seen_${trialEndsAt}`;

export default function TrialEndedNotice() {
  const { user, isPro, isTrial, trialEndsAt, entitlementsLoading } = useAuth();
  const { t } = useLabels();
  const now = useNow(60_000);
  // Read in the first client render (as TrialBanner does) so a dismissed notice never flashes. undefined only on the server, where nothing shows.
  const [seen, setSeen] = useState<boolean | undefined>(() => {
    if (typeof window === 'undefined' || trialEndsAt == null) return undefined;
    try { return window.localStorage.getItem(keyFor(trialEndsAt)) === '1'; } catch { return false; }
  });
  if (!user || entitlementsLoading || isPro || isTrial || trialEndsAt == null) return null;
  if (trialEndsAt > now || now - trialEndsAt > WINDOW_MS) return null;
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
    <div role="status" data-testid="trial-ended-notice"
         style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 14, padding: '10px 56px 10px 18px',
                  borderBottom: '2px solid var(--bdr3)', color: 'var(--txt)', lineHeight: 1.45 }}>
      <span>{t('TRIAL_ENDED_NOTICE')}</span>
      {isProBuyable() && (
        <Link href="/upgrade" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--txt)', textDecoration: 'underline', fontWeight: 700 }}>
          {t('TRIAL_BANNER_CTA')}
        </Link>
      )}
      <button type="button" onClick={dismiss} aria-label={t('TRIAL_BANNER_DISMISS')} title={t('TRIAL_BANNER_DISMISS')}
              style={{ position: 'absolute', insetInlineEnd: 6, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 'none', background: 'transparent', color: 'var(--txt3)', borderRadius: 8, cursor: 'pointer' }}>
        <CloseIcon />
      </button>
    </div>
  );
}
