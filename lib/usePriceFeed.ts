'use client';
import { useEffect, useRef, useState } from 'react';
import { useMarket } from '@/lib/marketStore';
import { feedState, CONNECTING_GRACE_MS, type FeedState } from '@/lib/feedStatus';

/* THE PRICE FEED'S STATE, ONE READING FOR EVERY PLACE THAT SAYS IT (PM, Y1): the top chip (components/FeedStatusChip.tsx), the age line under the
 * Markets and Scanner titles (components/DataAge.tsx) and the liquidation map's "Live" words (components/LiqTerminal.tsx). It goes by the age of the
 * last price change as well as by the socket's status (lib/feedStatus.ts), so a connection that drops while the device still reports online (Wi-Fi
 * up, no internet) is seen too. The age counts only time the tab was showing: a hidden tab gets no prices, and coming back is not a delay. */
export function usePriceFeed(): { state: FeedState; priceAt: number | null; now: number } {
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

  /* The clock, once a second while the tab is showing, and the moment it last became visible. */
  const [now, setNow] = useState(() => Date.now());
  const [visibleSince, setVisibleSince] = useState(0);   // Infinity while hidden
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'visible') { setVisibleSince(Infinity); return; }
      const t = Date.now();
      setVisibleSince(v => (v === Infinity ? t : v));
      setNow(t);
    };
    const id = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const priceAgeMs = priceAt == null || visibleSince === Infinity ? null : Math.max(0, now - Math.max(priceAt, visibleSince));
  const state = feedState(store.wsStatus, store.pricesFailed, connecting && waited ? CONNECTING_GRACE_MS : 0, priceAgeMs);
  return { state, priceAt, now };
}
