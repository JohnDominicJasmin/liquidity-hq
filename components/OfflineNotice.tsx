'use client';
import { useEffect, useState } from 'react';
import { useLabels } from '@/lib/labels';

/* SAYS SO WHEN THE CONNECTION DROPS (#1185, QA staging run 44074316335): after the network went away for 8 s, /markets and /news kept their old figures and said nothing, which reads as live data.
 * Mounted app-wide (AppShell), top-centre, in the same place and style as the amber "updated from another device" toast, so it cannot meet the Ask AI button or the tab bar. It is passive status
 * (role="status"), never moves focus, and leaves by itself the moment the browser reports the connection back. */
export default function OfflineNotice() {
  const { t } = useLabels();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    sync();
    window.addEventListener('offline', sync);
    window.addEventListener('online', sync);
    return () => {
      window.removeEventListener('offline', sync);
      window.removeEventListener('online', sync);
    };
  }, []);

  /* A TAP THAT GOES NOWHERE (142qa3): offline, a link to a page not already loaded did nothing. The app is left to open what it can; if the address has not moved after a
     moment the browser loads it, and the service worker answers with the offline screen, which returns here by itself. Only where a service worker controls the page:
     without one that load would be the browser's own error page. */
  useEffect(() => {
    let timer: number | undefined;
    const onClick = (e: MouseEvent) => {
      if (navigator.onLine !== false || !navigator.serviceWorker?.controller || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank' || link.hasAttribute('download') || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname && link.search === window.location.search) return;
      const from = window.location.href;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (window.location.href === from) window.location.assign(link.href); }, 1500);
    };
    document.addEventListener('click', onClick, true);
    return () => { window.clearTimeout(timer); document.removeEventListener('click', onClick, true); };
  }, []);

  /* THE LIVE REGION EXISTS, EMPTY, BEFORE THE MESSAGE (WCAG 4.1.3; QA a11y rule U5): a role="status" node created together with its text is not announced, so the container is always mounted and the amber box is rendered inside it. */
  return (
    <div role="status" className="offline-notice-region" data-testid="offline-notice-region">
      {offline && (
        <div className="st-save-toast conflict" data-testid="offline-notice">
          <span className="st-save-toast-text">{t('OFFLINE_NOTICE')}</span>
        </div>
      )}
    </div>
  );
}
