'use client';
import { useEffect, useRef, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { useMarket } from '@/lib/marketStore';
import { feedState, CONNECTING_GRACE_MS } from '@/lib/feedStatus';
import { dateLocale } from '@/lib/dateLocale';

/* SAYS WHEN THE PRICES ON SCREEN ARE NOT LIVE (#1651, PM): nothing on a healthy screen; otherwise "Backup feed" or "Delayed", with the
 * time of the last price change on the viewer's own clock. Passive status, like OfflineNotice: the live region is always mounted. */
export default function FeedStatusChip({ where = 'top' }: { where?: 'top' | 'footer' }) {
  const { t, locale } = useLabels();
  const { store } = useMarket();

  /* When a price last changed while this page was open. */
  const prices = Object.values(store.coins).map(c => c?.price ?? '').join('|');
  const [priceAt, setPriceAt] = useState<number | null>(null);
  const seen = useRef('');
  useEffect(() => {
    if (prices === seen.current) return;
    seen.current = prices;
    if (Object.values(store.coins).some(c => Number.isFinite(c?.price))) setPriceAt(Date.now());
  }, [prices, store.coins]);

  /* "Connecting" only counts once it has lasted: a normal first connect says nothing. */
  const connecting = store.wsStatus === 'Connecting...';
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!connecting) { setWaited(false); return; }
    const timer = setTimeout(() => setWaited(true), CONNECTING_GRACE_MS);
    return () => clearTimeout(timer);
  }, [connecting]);

  /* QA CAN FORCE THE STATE FOR A PICTURE (test builds only): set window.__LHQ_QA_FORCE_FEED_STATE__ = 'backup' or 'delayed' on any page (it is read twice a second, so no reload). NEXT_PUBLIC_APP_ENV is
     inlined at build, so on a production build this is always null and the branch is removed, the same shape as the other forced states. */
  const [qaForced, setQaForced] = useState<'backup' | 'delayed' | null>(null);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') return;
    const read = () => {
      const v = (window as unknown as { __LHQ_QA_FORCE_FEED_STATE__?: unknown }).__LHQ_QA_FORCE_FEED_STATE__;
      setQaForced(v === 'backup' || v === 'delayed' ? v : null);
    };
    read();
    const id = window.setInterval(read, 500);
    return () => window.clearInterval(id);
  }, []);
  const state = qaForced ?? feedState(store.wsStatus, store.pricesFailed, connecting && waited ? CONNECTING_GRACE_MS : 0);
  const time = priceAt != null ? new Date(priceAt).toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' }) : null;

  /* TWO PLACES (PM-B50): "Delayed" is a fault and stays a chip at the top of the page. "Backup feed" is a working second source (a visitor whose network cannot reach Binance is on it all the time), so it is a plain note at the foot of the page, not a pill above every screen. */
  if (where === 'footer') {
    return (
      <div role="status" className="feed-note-region" data-testid="feed-note-region">
        {state === 'backup' && <p className="feed-note" data-testid="feed-note">{time ? t('FEED_STATUS_BACKUP_NOTE', { time }) : t('FEED_STATUS_BACKUP')}</p>}
      </div>
    );
  }
  return (
    <div role="status" className="feed-status-region" data-testid="feed-status-region">
      {state === 'delayed' && (
        <div className="feed-status-chip" data-testid="feed-status" data-state={state}>
          {t('FEED_STATUS_DELAYED')}
          {time != null && <> {t('FEED_STATUS_AS_OF', { time })}</>}
        </div>
      )}
    </div>
  );
}
