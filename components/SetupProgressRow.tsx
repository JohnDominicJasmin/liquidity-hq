'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useOnboarding } from './OnboardingProvider';
import { useAuth } from './AuthProvider';
import { useLabels } from '@/lib/labels';
import { SETUP_ITEMS, SETUP_DISMISS_KEY } from './SetupChecklist';

/* SETUP PROGRESS ON A PHONE IS ONE ROW AT THE TOP OF THE DASHBOARD, not a floating card (PM decision, 2026-12-10, after QA found the card over Replace oldest alert and over the Journal's Entry
 * and Stop Loss fields at 390). From 641px up the floating Setup card is unchanged and this row is hidden; under it the floating card is hidden (.ob-checklist, globals.css) and this row shows the
 * count, a progress bar and the next step as a link. It follows the same conditions and the same dismissal as the card. */
export default function SetupProgressRow() {
  const { user } = useAuth();
  const { t } = useLabels();
  const { state, loaded, allDone } = useOnboarding();
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem(SETUP_DISMISS_KEY) === '1') setDismissed(true); } catch { /* storage blocked: shown */ }
  }, []);
  if (!user || !loaded || !state.tourSeen || allDone || dismissed) return null;
  const done = SETUP_ITEMS.filter(i => state[i.key]).length;
  const next = SETUP_ITEMS.find(i => !state[i.key]);
  if (!next) return null;
  const dismiss = () => {
    try { localStorage.setItem(SETUP_DISMISS_KEY, '1'); } catch { /* hidden for this visit only */ }
    setDismissed(true);
  };
  return (
    <div className="setup-row" data-testid="setup-row">
      <Link href={next.href} className="setup-row-link">
        <span className="setup-row-count">{t('SETUP_CL_MINI', { done })}</span>
        <span className="ob-cl-mini-track" aria-hidden="true"><span className="ob-cl-mini-fill" style={{ display: 'block', width: `${(done / SETUP_ITEMS.length) * 100}%` }} /></span>
        <span className="setup-row-next">{t(next.labelKey)}</span>
      </Link>
      <button type="button" className="setup-row-x" onClick={dismiss} aria-label={t('SETUP_CL_DISMISS')}>×</button>
    </div>
  );
}
