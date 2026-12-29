'use client';
/* NEVER A BLANK PAGE (#2875 items 10 and 13). Panels with nothing to show are left out, not filled with failure sentences (failure-text
   ruling, 2026-11-19). When that would leave the whole page empty, this says so once and offers a retry. */
import { useLabels } from '@/lib/labels';
import { useMarket } from '@/lib/marketStore';
import { useEffect, useState } from 'react';

/** `alsoEmpty` lets a page with other data (Briefing) say that it is empty too. */
export default function FeedDownNotice({ alsoEmpty = true }: { alsoEmpty?: boolean }) {
  const { t } = useLabels();
  const { store } = useMarket();
  /* OFFLINE IS OfflineNotice's TO SAY (PM, item O): this line speaks only while the browser is online, so it names the exchanges, not the reader's connection. */
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine !== false);
    sync();
    window.addEventListener('online', sync); window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  /* Every price source failed and nothing ever arrived. It clears by itself as soon as one price lands. */
  const down = store.pricesFailed && !Object.values(store.coins).some(c => Number.isFinite(c?.price));
  if (!down || !alsoEmpty || !online) return null;

  return (
    <div role="alert" data-testid="feed-down-notice" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '32px 16px', textAlign: 'center' }}>
      <p style={{ margin: 0, fontSize: 'var(--fs-body)', color: 'var(--txt2)' }}>{t('MARKET_DATA_EXCHANGES_DOWN')}</p>
      <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: '0 24px', background: 'var(--accent-solid)', color: 'var(--on-accent)', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 'var(--fs-body)', fontFamily: 'inherit' }}>
        {t('COMMON_TRY_AGAIN')}
      </button>
    </div>
  );
}
