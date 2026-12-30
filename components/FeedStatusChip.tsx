'use client';
import { usePathname } from 'next/navigation';
import { useLabels } from '@/lib/labels';
import { usePriceFeed } from '@/lib/usePriceFeed';
import { dateLocale } from '@/lib/dateLocale';

/* SAYS WHEN THE PRICES ON SCREEN ARE NOT LIVE (#1651, PM): nothing on a healthy screen; otherwise "Backup feed" or "Delayed", with the
 * time of the last price change on the viewer's own clock. Passive status, like OfflineNotice: the live region is always mounted. */
export default function FeedStatusChip({ where = 'top' }: { where?: 'top' | 'footer' }) {
  const { t, locale } = useLabels();
  /* THE SCANNER AND MARKETS SAY "DELAYED, AS OF ..." ON THEIR OWN LINE under the title (components/DataAge.tsx); the chip at the top would say it a second time (owner, page 14). */
  const onOwnLinePage = /^\/(markets|scanner)(\/|$)/.test(usePathname() ?? '');

  const { state, priceAt } = usePriceFeed();   // lib/usePriceFeed.ts: the socket's status and the last price's age (Y1)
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
      {state === 'delayed' && !onOwnLinePage && (
        <div className="feed-status-chip" data-testid="feed-status" data-state={state}>
          {t('FEED_STATUS_DELAYED')}
          {time != null && <> {t('FEED_STATUS_AS_OF', { time })}</>}
        </div>
      )}
    </div>
  );
}
