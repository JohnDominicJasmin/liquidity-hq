'use client';
import { useEffect, useState } from 'react';
import { useLabels } from '@/lib/labels';

/* The install offer, again (142cj): shown in Settings whenever the browser has offered to install (components/PWAInstallPrompt.tsx keeps that offer). */
export default function InstallAppRow() {
  const { t } = useLabels();
  const [offer, setOffer] = useState<BeforeInstallPromptEvent | null>(null);
  // 142eg: iPhone and iPad never send an install offer; the way is Share, then Add to Home Screen, so the row says that instead.
  const [appleHelp, setAppleHelp] = useState(false);

  useEffect(() => {
    const read = () => setOffer(window.__lhqInstall ?? null);
    read();
    setAppleHelp(/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches);
    window.addEventListener('lhq:install-ready', read);
    return () => window.removeEventListener('lhq:install-ready', read);
  }, []);

  if (!offer && appleHelp) {
    return (
      <div data-testid="settings-install-apple" className="st-desc" style={{ marginBottom: 16 }}>
        <strong>{t('PWA_INSTALL_TITLE')}</strong>: {t('PWA_INSTALL_APPLE_HELP')}
      </div>
    );
  }
  if (!offer) return null;

  const install = async () => {
    if (!offer) return;
    await offer.prompt();
    await offer.userChoice;
    // A browser's offer can be used once; it sends a new one if the app is still not installed.
    window.__lhqInstall = null;
    setOffer(null);
  };

  return (
    <button type="button" data-testid="settings-install-app" onClick={() => { void install(); }}
      style={{ width: '100%', padding: '9px 0', minHeight: 36, borderRadius: 8, marginBottom: 16, background: 'transparent', border: '0.5px solid var(--bdr)', color: 'var(--txt2)', fontSize: 'var(--fs-caption)', fontWeight: 600, cursor: 'pointer' }}>
      {t('PWA_INSTALL_TITLE')}
    </button>
  );
}
