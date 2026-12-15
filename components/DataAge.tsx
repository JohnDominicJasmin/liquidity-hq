'use client';
import { useEffect, useRef, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { useMarket } from '@/lib/marketStore';
import { feedState, CONNECTING_GRACE_MS } from '@/lib/feedStatus';
import { dateLocale } from '@/lib/dateLocale';
import { ageWords } from '@/lib/dataAge';

/* HOW OLD THE FIGURES ON THE PAGE ARE (owner's last page, PM 2026-12-15): one quiet line under the Scanner's and Markets' titles, "Updated 12 s ago",
 * counting up by itself. A relative time needs no time zone. When the price feed is late it says what the feed chip says ("Delayed, as of 14:05"),
 * on the reader's own clock. The same price-change clock as components/FeedStatusChip.tsx; nothing is shown until a first price has arrived.
 * Plain text, not a live region: a count that changes every second must not be read out. */
export default function DataAge({ style }: { style?: React.CSSProperties }) {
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

  /* "Connecting" only counts once it has lasted, as on the feed chip. */
  const connecting = store.wsStatus === 'Connecting...';
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!connecting) { setWaited(false); return; }
    const timer = setTimeout(() => setWaited(true), CONNECTING_GRACE_MS);
    return () => clearTimeout(timer);
  }, [connecting]);

  /* The count follows the clock once a second, and only while the tab is showing. */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    const id = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const state = feedState(store.wsStatus, store.pricesFailed, connecting && waited ? CONNECTING_GRACE_MS : 0);
  /* The feed chip is not drawn on the pages that carry this line, so a feed that never delivered a price still says "Delayed" here (without a time). */
  if (priceAt == null) return state === 'delayed' ? <div className="data-age" data-testid="data-age" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', ...style }}>{t('FEED_STATUS_DELAYED')}</div> : null;
  const clock = new Date(priceAt).toLocaleTimeString(dateLocale(locale), { hour: '2-digit', minute: '2-digit' });
  const age = ageWords(now - priceAt);
  const text = state === 'delayed'
    ? `${t('FEED_STATUS_DELAYED')} ${t('FEED_STATUS_AS_OF', { time: clock })}`
    : t(age.unit === 's' ? 'DATA_UPDATED_SECONDS' : age.unit === 'm' ? 'DATA_UPDATED_MINUTES' : 'DATA_UPDATED_HOURS', { n: age.n });
  return <div className="data-age" data-testid="data-age" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', ...style }}>{text}</div>;
}
