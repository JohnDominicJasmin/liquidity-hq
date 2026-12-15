'use client';
/* SAYS WHY YOU ARE SIGNED OUT (#2875 item 12). After 7 idle days the app ends the session (components/AuthProvider.tsx); until now the
   next visit just looked signed out. Shape of the offline notice, but in the page's flow, under the
   price-feed pill: as a floating toast it covered that pill on a phone. It goes on dismiss or on the next sign-in. */
import { signInReturnHref } from '@/lib/signInWall';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { useLabels } from '@/lib/labels';
import { IDLE_SIGNOUT_EVENT, IDLE_SIGNOUT_KEY } from '@/lib/authSession';

export default function IdleSignOutNotice() {
  const { t } = useLabels();
  const { user } = useAuth();
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const sync = () => { try { setShow(localStorage.getItem(IDLE_SIGNOUT_KEY) === '1'); } catch { /* storage blocked */ } };
    sync();
    window.addEventListener(IDLE_SIGNOUT_EVENT, sync);
    return () => window.removeEventListener(IDLE_SIGNOUT_EVENT, sync);
  }, []);

  const forget = () => {
    try { localStorage.removeItem(IDLE_SIGNOUT_KEY); } catch { /* storage blocked */ }
    setShow(false);
  };

  /* Signed in again: forget it. Nothing is drawn while there is a user, so only the stored mark needs removing. */
  useEffect(() => { if (user) { try { localStorage.removeItem(IDLE_SIGNOUT_KEY); } catch { /* storage blocked */ } } }, [user]);

  /* The live region exists, empty, before the message, or it is not announced (the same rule as OfflineNotice). */
  return (
    <div role="status">
      {show && !user && (
        /* .st-save-toast ignores the pointer (only its error form takes it back), and this one has a link and a close button. */
        <div className="st-save-toast conflict idle-notice" data-testid="idle-signout-notice" style={{ pointerEvents: 'auto' }}>
          <span className="st-save-toast-text">{t('SESSION_IDLE_SIGNED_OUT')}</span>
          <Link href={signInReturnHref(pathname)} style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>{t('NAV_SIGN_IN')}</Link>
          <button type="button" onClick={forget} aria-label={t('SETTINGS_SAVE_DISMISS_ARIA')} style={{ minWidth: 28, minHeight: 28, background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>✕</button>
        </div>
      )}
    </div>
  );
}
