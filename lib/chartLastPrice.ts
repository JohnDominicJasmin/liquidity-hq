/* THE ARENA'S TOP PRICE IS THE CHART'S OWN LAST PRICE (row 366): the same market and the same moment as the candle the trader is looking at.
   The chart publishes its newest close here; the header reads it through useSyncExternalStore, so only the price re-renders, never the page.
   The market store (lib/marketStore.ts) is not touched: every other page keeps reading it. */
import { useSyncExternalStore } from 'react';

type Last = { coin: string; price: number; at: number };
let last: Last | null = null;
const listeners = new Set<() => void>();

/** Called by the chart with each newest close (history load and every live bar). */
export function publishChartPrice(coin: string, price: number): void {
  if (!(Number.isFinite(price) && price > 0)) return;
  if (last && last.coin === coin && last.price === price) { last.at = Date.now(); return; }
  last = { coin, price, at: Date.now() };
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => last;

/** How old a chart price may be and still stand for the top price. */
export const CHART_PRICE_MAX_AGE_MS = 15_000;

/** The chart's last price for `coin` when it is fresh and in the same unit as `fallback` (within 5 %), else `fallback`. */
export function useChartPrice(coin: string, fallback: number): number {
  const v = useSyncExternalStore(subscribe, snapshot, () => null);
  if (!v || v.coin !== coin || Date.now() - v.at > CHART_PRICE_MAX_AGE_MS) return fallback;
  if (fallback > 0 && Math.abs(v.price / fallback - 1) > 0.05) return fallback;   // a different unit (a 1000x contract) is never shown as the price
  return v.price;
}
